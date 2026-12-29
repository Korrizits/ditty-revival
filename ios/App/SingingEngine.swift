import Foundation
import JavaScriptCore
import AVFoundation

struct PhoneError: LocalizedError {
    let errorDescription: String?
    init(_ message: String) { errorDescription = message }
}

// WebKit owns the editor. A separate JavaScriptCore context on a serial
// queue owns the score compiler, singers, recording cache and mixer.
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
    private let resources: URL
    private var context: JSContext?
    private var ticket: Cancellation?
    private var recordings: [String: Recording] = [:]
    private let lock = NSLock()
    private var current = "queued"
    var phase: String { lock.withLock { current } }

    init(resources: URL = Bundle.main.resourceURL!) {
        self.resources = resources
    }

    func reset() {
        queue.async { self.context = nil }
    }

    // Keep the user's current take and locally imported songs available.
    // Run everything, including GC, on the same queue as synthesis.
    func trimMemory() {
        queue.async {
            guard let js = self.context else { return }
            js.evaluateScript("DittyEngine.trimMemory()")
            JSGarbageCollect(js.jsGlobalContextRef)
        }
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
                            self.ticket = ticket
                            self.recordings = audio
                            defer {
                                self.ticket = nil
                                self.recordings.removeAll()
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

        let root = self.resources
        let soundFont = "backend/instruments/generaluser-gs/GeneralUser-GS.sf2"
        func locate(_ path: String) -> URL? {
            guard path == "song_catalog.csv" || path == "backend/assets/english/cmudict.dict" ||
                    path == soundFont else { return nil }
            return root.appendingPathComponent(path)
        }

        let readText: @convention(block) (String) -> String? = { path in
            guard let url = locate(path) else { return nil }
            return try? String(contentsOf: url, encoding: .utf8)
        }
        // Access the bundled SoundFont once as bytes. A base64 round trip
        // would allocate multiple copies of the largest file in the app.
        let instrument: @convention(block) (String) -> JSValue? = { path in
            guard path == soundFont, let url = locate(path), let vm = JSContext.current(),
                  let data = try? Data(contentsOf: url, options: .mappedIfSafe),
                  let array = JSObjectMakeTypedArray(vm.jsGlobalContextRef, kJSTypedArrayTypeUint8Array,
                                                     data.count, nil),
                  let bytes = JSObjectGetTypedArrayBytesPtr(vm.jsGlobalContextRef, array, nil) else { return nil }
            data.copyBytes(to: bytes.assumingMemoryBound(to: UInt8.self), count: data.count)
            return JSValue(jsValueRef: array, in: vm)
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
        js.setObject(instrument, forKeyedSubscript: "__dittyReadBytes" as NSString)
        js.setObject(fileSize, forKeyedSubscript: "__dittyFileSize" as NSString)
        js.setObject(progress, forKeyedSubscript: "__dittyProgress" as NSString)
        js.setObject(cancelled, forKeyedSubscript: "__dittyCancelled" as NSString)
        js.setObject(decode, forKeyedSubscript: "__dittyDecodeRecording" as NSString)
        AudioKernels.install(in: js)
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
