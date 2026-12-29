import Foundation
import JavaScriptCore
import AVFoundation

// WebKit owns the editor. A separate JavaScriptCore context on a serial
// queue owns the score compiler, voice sessions, recording cache and mixer.
// All exchange with the editor is typed data, never executable source.
final class SingingEngine: @unchecked Sendable {
    struct Reply: Decodable {
        let status: Int
        let headers: [String: String]?
        let text, base64: String?
        var wav: Data? { base64.flatMap { Data(base64Encoded: $0) } }
    }

    private final class Cancellation: @unchecked Sendable {
        private let lock = NSLock()
        private var flag = false
        func cancel() { lock.withLock { flag = true } }
        var cancelled: Bool { lock.withLock { flag } }
    }

    private let queue = DispatchQueue(label: "it.ditty.render", qos: .userInitiated)
    private let voices: URL
    private let resources: URL
    private var context: JSContext?
    private var inference: DittyInference?
    private var ticket: Cancellation?
    private var recordings: [String: Recording] = [:]
    private var release: DispatchWorkItem?
    private let lock = NSLock()
    private var current = "queued"
    var phase: String { lock.withLock { current } }

    init(voices: URL, resources: URL = Bundle.main.resourceURL!) {
        self.voices = voices
        self.resources = resources
    }

    func reset() {
        queue.async {
            self.release?.cancel()
            self.inference?.reset()
            self.inference = nil
            self.context = nil
        }
    }

    // Drop weight tensors between sessions, while retaining the exact
    // preview audio selected by the user for their upcoming video export.
    func unloadModels() {
        queue.async {
            self.release?.cancel()
            self.inference?.reset()
        }
    }

    private func onIdle() {
        let cleanup = DispatchWorkItem { [weak self] in self?.inference?.reset() }
        release = cleanup
        queue.asyncAfter(deadline: .now() + 75, execute: cleanup)
    }

    func request(_ path: String, method: String = "GET", body: [String: Any]? = nil,
                 audio: [String: Recording] = [:]) async throws -> Reply {
        var request: [String: Any] = ["method": method, "path": path]
        request["body"] = body
        let data = try JSONSerialization.data(withJSONObject: request)
        let ticket = Cancellation()
        return try await withTaskCancellationHandler {
            try await withCheckedThrowingContinuation { continuation in
                queue.async {
                    autoreleasepool {
                        do {
                            if ticket.cancelled { throw CancellationError() }
                            self.release?.cancel()
                            self.ticket = ticket
                            self.recordings = audio
                            defer {
                                self.ticket = nil
                                self.recordings.removeAll()
                                self.onIdle()
                            }
                            let reply = try self.run(String(decoding: data, as: UTF8.self))
                            if ticket.cancelled { throw CancellationError() }
                            continuation.resume(returning: reply)
                        } catch {
                            continuation.resume(throwing: error)
                        }
                    }
                }
            }
        } onCancel: { ticket.cancel() }
    }

    private func run(_ request: String) throws -> Reply {
        if context == nil { context = try start() }
        // All native operations called by the engine run synchronously
        // on this queue. JSCore drains promise jobs when the call returns.
        guard let js = context, let call = js.objectForKeyedSubscript("handleRequest") else {
            throw PhoneError("The song engine could not start.")
        }
        js.exception = nil
        call.call(withArguments: [request])
        guard js.exception == nil, let value = js.objectForKeyedSubscript("songResult"),
              value.isString, let json = value.toString() else {
            throw PhoneError("The song engine could not finish this take.")
        }
        js.setObject(NSNull(), forKeyedSubscript: "songResult" as NSString)
        return try JSONDecoder().decode(Reply.self, from: Data(json.utf8))
    }

    private func start() throws -> JSContext {
        let failure = PhoneError("The song engine is missing or damaged. Reinstall Ditty.")
        guard let js = JSContext() else { throw failure }
        js.name = "Ditty on device"
        #if DEBUG
        js.exceptionHandler = { ctx, exception in
            print("Song engine exception:", exception?.toString() ?? "")
            ctx?.exception = exception
        }
        let log: @convention(block) (String) -> Void = { print("Song engine:", $0) }
        js.setObject(log, forKeyedSubscript: "__dittyLog" as NSString)
        #endif

        let voices = self.voices, root = self.resources
        func locate(_ path: String) -> URL? {
            guard path.utf8.count < 512, !path.contains(".."), !path.contains("\0") else { return nil }
            let prefix = "backend/singers/diffsinger/voices/"
            if path.hasPrefix(prefix) {
                return voices.appendingPathComponent(String(path.dropFirst(prefix.count)))
            }
            guard path == "song_catalog.csv" || path.hasPrefix("backend/assets/") ||
                    path.hasPrefix("backend/instruments/") else { return nil }
            return root.appendingPathComponent(path)
        }

        let readText: @convention(block) (String) -> String? = { path in
            guard let url = locate(path) else { return nil }
            return try? String(contentsOf: url, encoding: .utf8)
        }
        let readData: @convention(block) (String) -> String? = { path in
            guard let url = locate(path) else { return nil }
            return try? Data(contentsOf: url, options: .mappedIfSafe).base64EncodedString()
        }
        let fileSize: @convention(block) (String) -> NSNumber? = { path in
            guard let url = locate(path),
                  let size = try? url.resourceValues(forKeys: [.fileSizeKey]).fileSize else { return nil }
            return NSNumber(value: size)
        }
        let decode: @convention(block) (String, Double, Double, Int32) -> String? = { [weak self] key, start, length, rate in
            self?.recordings[key]?.decode(start: start, length: length, rate: Int(rate))?.base64EncodedString()
        }
        let progress: @convention(block) (String) -> Void = { [weak self] phase in
            guard let self else { return }
            self.lock.withLock { self.current = phase }
        }
        let cancelled: @convention(block) () -> Bool = { [weak self] in self?.ticket?.cancelled ?? false }
        js.setObject(readText, forKeyedSubscript: "__dittyReadText" as NSString)
        js.setObject(readData, forKeyedSubscript: "__dittyReadBase64" as NSString)
        js.setObject(fileSize, forKeyedSubscript: "__dittyFileSize" as NSString)
        js.setObject(progress, forKeyedSubscript: "__dittyProgress" as NSString)
        js.setObject(cancelled, forKeyedSubscript: "__dittyCancelled" as NSString)
        js.setObject(decode, forKeyedSubscript: "__dittyDecodeRecording" as NSString)
        let runtime = DittyInference(voicesRoot: voices)
        runtime.install(in: js)
        let file = root.appendingPathComponent("engine.js")
        js.evaluateScript(try String(contentsOf: file, encoding: .utf8), withSourceURL: file)
        guard js.exception == nil else { throw failure }
        js.evaluateScript("""
            function handleRequest(message) {
                globalThis.songResult = null
                DittyEngine.request(message).then(value => { globalThis.songResult = value })
            }
            """)
        guard js.exception == nil else { throw failure }
        inference = runtime
        return js
    }
}

struct Recording {
    let asset: AVURLAsset
    let track: AVAssetTrack

    init(file: URL) async throws {
        let asset = AVURLAsset(url: file)
        guard let track = try await asset.loadTracks(withMediaType: .audio).first else {
            throw PhoneError("Pick a recording with an audio track.")
        }
        self.asset = asset
        self.track = track
    }

    // Keep only the selected excerpt. The JS pitch tracker takes 16 kHz
    // mono float samples, the backing player uses the native 44.1 kHz mix.
    func decode(start: Double, length: Double, rate: Int) -> Data? {
        guard start.isFinite, (0...3700).contains(start), length.isFinite, (0...20).contains(length),
              [16000, 44100].contains(rate), let reader = try? AVAssetReader(asset: asset) else { return nil }
        reader.timeRange = CMTimeRange(start: CMTime(seconds: start, preferredTimescale: 44100),
                                       duration: CMTime(seconds: length, preferredTimescale: 44100))
        let output = AVAssetReaderAudioMixOutput(audioTracks: [track], audioSettings: [
            AVFormatIDKey: kAudioFormatLinearPCM, AVNumberOfChannelsKey: 1, AVSampleRateKey: rate,
            AVLinearPCMBitDepthKey: 32, AVLinearPCMIsFloatKey: true, AVLinearPCMIsBigEndianKey: false,
            AVLinearPCMIsNonInterleaved: false,
        ])
        output.alwaysCopiesSampleData = false
        guard reader.canAdd(output) else { return nil }
        reader.add(output)
        guard reader.startReading() else { return nil }
        defer { reader.cancelReading() }
        let limit = Int(ceil(length * Double(rate))) * 4
        var data = Data(count: limit)
        var offset = 0
        while offset < limit, let buffer = output.copyNextSampleBuffer() {
            guard let block = CMSampleBufferGetDataBuffer(buffer) else { return nil }
            let count = min(CMBlockBufferGetDataLength(block), limit - offset)
            guard count > 0 else { break }
            let result = data.withUnsafeMutableBytes { (target: UnsafeMutableRawBufferPointer) in
                CMBlockBufferCopyDataBytes(block, atOffset: 0, dataLength: count,
                                           destination: target.baseAddress!.advanced(by: offset))
            }
            if result != noErr { return nil }
            offset += count
        }
        return reader.status == .failed ? nil : data.prefix(offset)
    }
}
