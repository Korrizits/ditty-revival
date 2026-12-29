import Foundation

// macOS exercises the production streaming installer without a device.
// Optionally pass three publisher archives or sparse setup downloads.
@main struct VoiceTests {
    static func main() async throws {
        let args = CommandLine.arguments
        let packs = try JSONDecoder().decode([VoicePack].self,
            from: Data(contentsOf: URL(fileURLWithPath: args[1])))
        let manager = FileManager.default
        let temp = manager.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try manager.createDirectory(at: temp, withIntermediateDirectories: true)
        defer { try? manager.removeItem(at: temp) }
        let store = VoiceStore(root: temp, packs: packs)
        for pack in packs {
            precondition(!store.ready(pack))
            for release in pack.releases {
                precondition(release.blocks.last?.end == release.size)
                precondition(release.files.count == Set(release.files).count)
                precondition(release.files.allSatisfy { !$0.contains("..") && !$0.hasPrefix("/") })
            }
        }
        let corrupt = temp.appendingPathComponent("corrupt")
        try Data().write(to: corrupt)
        let output = try FileHandle(forWritingTo: corrupt)
        try output.truncate(atOffset: UInt64(packs[0].releases[0].size))
        try output.close()
        do {
            try await store.install(packs[0], files: [corrupt]) { _,_ in }
            fatalError("Accepted invalid archive")
        } catch is PhoneError {
            precondition(!store.ready(packs[0]))
        }
        print("Verified rejection of incomplete voice releases")
        try await verifyResume(in: temp)
        if args.contains("--probe") {
            for pack in packs {
                for release in pack.releases {
                    let block = release.blocks[0]
                    let sample = VoiceRelease.Block(start: block.start, end: block.start + 256, digest: "")
                    let probe = VoiceRelease(url: release.url, size: release.size, blocks: [sample],
                                             prefix: "", target: "", files: [])
                    let download = temp.appendingPathComponent(UUID().uuidString)
                    try await probe.download(to: download) { _ in }
                    let handle = try FileHandle(forReadingFrom: download)
                    try handle.seek(toOffset: UInt64(block.start))
                    let prefix = try handle.read(upToCount: 256)
                    try handle.close()
                    precondition(prefix?.count == 256 && prefix != Data(count: 256))
                    print("Verified byte range for \(release.url.lastPathComponent)")
                }
            }
        }
        let archives = args.dropFirst(2).filter { $0 != "--probe" }.map { URL(fileURLWithPath: $0) }
        if !archives.isEmpty {
            for pack in packs {
                try await store.install(pack, files: archives) { _,_ in }
                precondition(store.ready(pack))
                print("Installed \(pack.name) and all notices.")
            }
        }
    }

    static func verifyResume(in folder: URL) async throws {
        let file = folder.appendingPathComponent("interrupted")
        try Data(count: 64).write(to: file)
        let output = try FileHandle(forWritingTo: file)
        defer { try? output.close() }
        let block = VoiceRelease.Block(start: 8, end: 40, digest: "test")
        var starts = [Int]()
        try await block.receive(into: output) { part in
            starts.append(part.start)
            precondition(part.end == 40)
            if starts.count == 1 {
                try output.write(contentsOf: Data(repeating: 1, count: 11))
                throw URLError(.networkConnectionLost)
            }
            try output.write(contentsOf: Data(repeating: 2, count: part.count))
        }
        let bytes = try Data(contentsOf: file)
        precondition(starts == [8, 19] && bytes.count == 64)
        precondition(bytes == Data(count: 8) + Data(repeating: 1, count: 11)
                     + Data(repeating: 2, count: 21) + Data(count: 24))
        for code in [URLError.Code.cancelled, .badServerResponse] {
            var calls = 0
            do {
                try await block.receive(into: output) { _ in calls += 1; throw URLError(code) }
                fatalError("Ignored a failed request")
            } catch let error as URLError {
                precondition(error.code == code && calls == 1)
            }
        }
        do {
            try await block.receive(into: output) { _ in }
            fatalError("Accepted a short response")
        } catch is PhoneError {}
        print("Verified interrupted transfers resume at the first missing byte and never retry cancellation")
    }
}
