import WebKit

@MainActor protocol StudioActions: AnyObject {
    func export(_ file: URL, share: Bool) async throws
}

// WebKit may discard POST bodies on custom schemes. Use a message port
// for editor operations and reserve the URL handler for ordinary files.
@MainActor final class PhoneBridge: NSObject, WKScriptMessageHandlerWithReply {
    let assets = LocalAssets()
    weak var host: StudioActions?
    private let engine: SingingEngine
    private var requests = [UUID: Task<Void, Never>]()
    private var uploads = [UUID: Transfer]()
    private let invalid = PhoneError("That request could not be read.")
    private struct ScoreError: Error {
        let reply: SingingEngine.Reply
    }

    init(engine: SingingEngine) { self.engine = engine }

    func stop() {
        for request in requests.values { request.cancel() }
        uploads.removeAll()
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler: @escaping (Any?, String?) -> Void) {
        guard message.frameInfo.isMainFrame, message.frameInfo.request.url?.scheme == "ditty",
              message.frameInfo.request.url?.host == "app", let values = message.body as? [String: Any],
              let action = values["action"] as? String else { return replyHandler(nil, invalid.localizedDescription) }
        guard let key = values["id"] as? String, let id = UUID(uuidString: key) else {
            return replyHandler(nil, invalid.localizedDescription)
        }
        if action == "cancel" {
            requests[id]?.cancel()
            uploads[id] = nil
            return replyHandler(true, nil)
        }
        guard requests[id] == nil else { return replyHandler(nil, invalid.localizedDescription) }
        if action == "write" {
            do {
                guard uploads[id] != nil || uploads.count < 6 else {
                    throw PhoneError("Finish the current import first.")
                }
                if uploads[id] == nil { uploads[id] = try Transfer() }
                try uploads[id]?.append(values)
                return replyHandler(true, nil)
            } catch {
                uploads[id] = nil
                return replyHandler(nil, error.localizedDescription)
            }
        }
        let upload = uploads.removeValue(forKey: id)
        requests[id] = Task {
            defer { requests[id] = nil }
            do {
                if action == "version" {
                    replyHandler(Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String, nil)
                } else if action == "release" {
                    let release = try await latestRelease()
                    try Task.checkCancellation()
                    replyHandler(release, nil)
                } else if action == "request" {
                    let result = try await route(values, upload)
                    try Task.checkCancellation()
                    replyHandler(result, nil)
                } else if ["share", "download"].contains(action), let file = upload?.files["export"], let host {
                    try await host.export(file, share: action == "share")
                    replyHandler(true, nil)
                } else { throw invalid }
            } catch {
                replyHandler(nil, error.localizedDescription)
            }
        }
    }

    // Never accept a destination, headers or app data from the web view.
    // The offline studio and renderer don't depend on this optional check.
    private func latestRelease() async throws -> [String: Any] {
        let url = URL(string: "https://api.github.com/repos/Korrizits/ditty-revival/releases/latest")!
        var request = URLRequest(url: url, timeoutInterval: 10)
        request.setValue("Ditty-Revival-iPhone", forHTTPHeaderField: "User-Agent")
        request.setValue("application/vnd.github+json", forHTTPHeaderField: "Accept")
        let session = URLSession(configuration: .ephemeral)
        defer { session.invalidateAndCancel() }
        let (data, response) = try await session.data(for: request)
        guard response.url == url, (response as? HTTPURLResponse)?.statusCode == 200,
              data.count <= 1_000_000,
              let release = try JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            throw URLError(.badServerResponse)
        }
        return release
    }

    private func route(_ request: [String: Any], _ upload: Transfer?) async throws -> [String: Any] {
        guard let path = request["path"] as? String, path.utf8.count < 16_384, path.hasPrefix("/"),
              let url = URLComponents(string: path), url.host == nil, url.scheme == nil,
              let method = request["method"] as? String else { throw invalid }
        if url.path.hasPrefix("/song/progress/") {
            let progress = try JSONEncoder().encode(["phase": engine.phase])
            return ["text": String(decoding: progress, as: UTF8.self), "status": 200]
        }
        if url.path == "/song/import" {
            return try await addSong(request, upload: upload)
        }
        if url.path == "/song/video.mp4" || url.path == "/media/loop.mp4" {
            let video: URL
            do {
                video = try await makeVideo(url, file: upload?.files["background"],
                                            type: request["type"] as? String ?? "")
            } catch let error as ScoreError {
                // The editor uses a 404 to restore imported songs from
                // IndexedDB after the native renderer releases its cache.
                return try response(error.reply)
            }
            defer { try? FileManager.default.removeItem(at: video) }
            try Task.checkCancellation()
            #if DEBUG
            if CommandLine.arguments.contains("-testSingers"), url.path == "/song/video.mp4" {
                try Data(contentsOf: video).write(to: URL.documentsDirectory.appendingPathComponent("PhoneCheck.mp4"))
            }
            #endif
            return ["asset": assets.publish(try Data(contentsOf: video, options: .mappedIfSafe), as: "video/mp4")]
        }
        return try await response(engine.request(path, method: method))
    }

    private func response(_ reply: SingingEngine.Reply) throws -> [String: Any] {
        if let wav = reply.wav {
            #if DEBUG
            if CommandLine.arguments.contains("-testSingers"), let id = reply.headers?["X-Render-Id"],
               id.allSatisfy(\.isHexDigit) {
                try wav.write(to: URL.documentsDirectory.appendingPathComponent("PhoneCheck-\(id).wav"))
            }
            #endif
            return ["asset": assets.publish(wav, as: "audio/wav")]
        }
        guard let text = reply.text else { throw invalid }
        return ["status": reply.status, "headers": reply.headers ?? [:], "text": text]
    }

    private func addSong(_ values: [String: Any], upload: Transfer?) async throws -> [String: Any] {
        guard let fields = values["fields"] as? [String: String], let upload,
              let files = values["files"] as? [String: [String: String]], files["source"] != nil else {
            throw PhoneError("Choose a melody first.")
        }
        var audio = [String: Recording]()
        var metadata = [String: [String: Any]]()
        for (key, info) in files {
            guard let file = upload.files[key], let name = info["name"],
                  let size = try file.resourceValues(forKeys: [.fileSizeKey]).fileSize else { throw invalid }
            var part: [String: Any] = ["name": name, "size": size, "type": info["type"] ?? ""]
            if key == "source", ["mid", "midi"].contains(file.pathExtension) {
                guard size <= 1_500_000 else { throw PhoneError("Choose a MIDI file smaller than 1.5 MB.") }
                part["base64"] = try Data(contentsOf: file).base64EncodedString()
            } else {
                audio[key] = try await Recording(file: file)
            }
            metadata[key] = part
        }
        return try await response(engine.request("/song/import", method: "POST",
                                                  body: ["fields": fields, "files": metadata], audio: audio))
    }

    private func makeVideo(_ url: URLComponents, file: URL?, type: String) async throws -> URL {
        let background = try file.map { try Data(contentsOf: $0, options: .mappedIfSafe) }
        var options = [String: String]()
        for field in url.queryItems ?? [] where options[field.name] == nil { options[field.name] = field.value }
        options["type"] = type
        let optionsJSON = try JSONEncoder().encode(options)
        if url.path == "/media/loop.mp4" {
            guard let background else { throw PhoneError("Choose a photo or video first.") }
            return try await prepareLoop(background: background, optionsJSON: optionsJSON)
        }
        // Keep the original query encoding and the same cached take as the
        // preview. In particular, literal '+' and emoji must survive export.
        let query = "?" + (url.percentEncodedQuery ?? "")
        let timing = try await engine.request("/song/timing" + query)
        guard timing.status == 200, let json = timing.text else { throw ScoreError(reply: timing) }
        let track = try await engine.request("/song/play.wav" + query)
        guard let wav = track.wav else { throw ScoreError(reply: track) }
        try Task.checkCancellation()
        return try await exportVideo(wav: wav, timingJSON: Data(json.utf8), optionsJSON: optionsJSON,
                                     background: background, progress: { _ in })
    }

}

private final class Transfer {
    private let folder = FileManager.default.temporaryDirectory.appendingPathComponent("transfer-" + UUID().uuidString)
    private var size = 0
    private(set) var files = [String: URL]()

    init() throws {
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: false)
    }
    deinit { try? FileManager.default.removeItem(at: folder) }

    func append(_ values: [String: Any]) throws {
        guard let key = values["key"] as? String, ["source", "backing", "background", "export"].contains(key),
              let name = values["name"] as? String, let encoded = values["bytes"] as? String,
              encoded.utf8.count <= 524_288, let bytes = Data(base64Encoded: encoded),
              size + bytes.count <= 50_000_000 else { throw PhoneError("Choose files under 50 MB combined.") }
        size += bytes.count
        let file: URL
        if let existing = files[key] { file = existing }
        else {
            if key == "export" {
                guard ["ditty.wav", "ditty.mp4", "song.ditty"].contains(name) else { throw PhoneError("Invalid export format.") }
                file = folder.appendingPathComponent(name)
            } else {
                let ext = (name as NSString).pathExtension.lowercased()
                let valid = ["mid", "midi", "wav", "m4a", "aac", "mp3", "mp4", "mov", "aif", "aiff", "flac", "caf"]
                file = folder.appendingPathComponent(key).appendingPathExtension(valid.contains(ext) ? ext : "data")
            }
            try Data().write(to: file, options: .withoutOverwriting)
            files[key] = file
        }
        let handle = try FileHandle(forWritingTo: file)
        defer { try? handle.close() }
        try handle.seekToEnd()
        try handle.write(contentsOf: bytes)
    }
}
