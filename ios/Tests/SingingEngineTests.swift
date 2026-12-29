import Foundation

// Exercise the actual Swift / JavaScriptCore bridge with the resources
// staged for the phone, without launching the editor or a simulator.
@main struct SingingEngineTests {
    struct Voice: Decodable { let bank, id, language: String }
    struct Score: Decodable { let song, voice, text: String }
    struct Studio: Decodable { let voices: [Voice] }
    struct Timing: Decodable { let id, voice: String }

    static func check(_ value: Bool, _ explanation: String) throws {
        if !value { throw PhoneError(explanation) }
    }

    static func compare(_ rendered: Data, _ voice: String, _ path: String) throws {
        let file = URL(fileURLWithPath: path, isDirectory: true).appendingPathComponent("expected-\(voice).wav")
        let expected = try Data(contentsOf: file)
        try check(rendered.count == expected.count && rendered.count.isMultiple(of: 2), "WAV length differs")
        // A different math library can move a sample across a rounding
        // boundary. Measure all 16-bit words including the header and tags.
        var peak = 0, squared = 0.0
        for i in stride(from: 0, to: expected.count, by: 2) {
            let a = Int(Int16(bitPattern: UInt16(rendered[i]) | UInt16(rendered[i+1]) << 8))
            let b = Int(Int16(bitPattern: UInt16(expected[i]) | UInt16(expected[i+1]) << 8))
            peak = max(peak, abs(a-b))
            squared += Double((a-b)*(a-b))
        }
        let rms = sqrt(2 * squared / Double(expected.count))
        print("\(voice) vs. portable engine, maximum difference \(peak), RMS \(rms) in 16-bit units.")
        try check(peak <= 3 && rms < 0.1, "Native audio differs from the portable synthesizer")
    }

    static func main() async throws {
        guard (2...3).contains(CommandLine.arguments.count) else { throw PhoneError("Pass the staged resource folder.") }
        let engine = SingingEngine(resources: URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true))
        func json<T: Decodable>(_ path: String) async throws -> T {
            let reply = try await engine.request(path)
            guard reply.status == 200, let text = reply.text else {
                throw PhoneError("Missing data for \(path). \(reply.text ?? "")")
            }
            return try JSONDecoder().decode(T.self, from: Data(text.utf8))
        }
        let studio: Studio = try await json("/studio")
        try check(studio.voices.count == 19 && studio.voices.allSatisfy { $0.bank == "classic" }, "Voices missing")
        var first: Data?
        var lastID: String?
        let file = URL(fileURLWithPath: #filePath).deletingLastPathComponent().appendingPathComponent("Arrangements.json")
        let scores = try JSONDecoder().decode([Score].self, from: Data(contentsOf: file))
        let auditions = studio.voices.map { singer in
            let text = singer.language == "es" ? "Bruno canta para su hermana" : "Bob baked a cake for my brother after school"
            return Score(song: "readreceipt", voice: singer.id, text: text)
        }
        for score in auditions + scores {
            let voice = score.voice
            let explicit = score.song == "readreceipt"
            let name = explicit ? voice : score.song
            let text = score.text.addingPercentEncoding(withAllowedCharacters: .alphanumerics)!
            let query = "?song=" + score.song + "&text=" + text + (explicit ? "&voice=" + voice : "")
            let plan: Timing = try await json("/song/timing" + query)
            try check(plan.voice == voice && plan.id != lastID, "Incorrect voice selection")
            let start = Date()
            let render = try await engine.request("/song/play.wav" + query)
            guard render.status == 200, let wav = render.wav else {
                throw PhoneError("Render failed. \(render.text ?? "")")
            }
            try check(render.headers?["X-Render-Id"] == plan.id, "Unexpected render ID")
            try check(wav.count > 1_000_000 && wav.starts(with: "RIFF".utf8), "Invalid WAV")
            try check(wav.prefix(512).range(of: Data("Ditty Revival Classic".utf8)) != nil, "Missing credit")
            if CommandLine.arguments.count == 3 { try compare(wav, name, CommandLine.arguments[2]) }
            let samples = wav.dropFirst(2048).prefix(360_000)
            try check(samples.contains { $0 != 0 }, "Empty mix")
            if let first {
                try check(!first.dropFirst(2048).prefix(samples.count).elementsEqual(samples), "Identical singers")
            } else { first = wav }
            engine.trimMemory()
            let repeatTake = try await engine.request("/song/play/" + plan.id + ".wav")
            try check(repeatTake.wav == wav, "Lost or changed current take on memory warning")
            if let lastID {
                let expired = try await engine.request("/song/play/" + lastID + ".wav")
                try check(expired.status == 404, "Old take retained")
            }
            lastID = plan.id
            let seconds = String(format: "%.2f", -start.timeIntervalSinceNow)
            print("Verified \(name) and exact replay in \(seconds)s, \(wav.count) bytes.")
        }
        engine.reset()
        let afterReset: Studio = try await json("/studio")
        try check(afterReset.voices.map(\.id) == studio.voices.map(\.id), "Failed to restart the engine")
    }
}
