import Foundation

struct VoiceStore {
    let root: URL
    let packs: [VoicePack]

    static func open() throws -> VoiceStore {
        let data = try Data(contentsOf: Bundle.main.resourceURL!.appendingPathComponent("singers.json"))
        let packs = try JSONDecoder().decode([VoicePack].self, from: data)
        var root = URL.applicationSupportDirectory.appending(path: "Voices", directoryHint: .isDirectory)
        let manager = FileManager.default
        try manager.createDirectory(at: root, withIntermediateDirectories: true)
        // Models are downloadable again. Keep them out of the user's backup.
        var options = URLResourceValues()
        options.isExcludedFromBackup = true
        try root.setResourceValues(options)
        for folder in try manager.contentsOfDirectory(at: root, includingPropertiesForKeys: nil)
            where folder.lastPathComponent.hasPrefix(".install-") {
            try? manager.removeItem(at: folder)
        }
        return Self(root: root, packs: packs)
    }

    private func folder(_ pack: VoicePack) -> URL {
        root.appendingPathComponent(pack.id).appendingPathComponent(pack.folder)
    }

    func ready(_ pack: VoicePack) -> Bool {
        let bank = folder(pack)
        return pack.releases.allSatisfy { release in
            let parent = bank.appendingPathComponent(release.target)
            return release.files.allSatisfy { file in
                let path = parent.appendingPathComponent(file)
                return ((try? path.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0) > 0
            }
        }
    }

    func install(_ pack: VoicePack, files: [URL]? = nil,
                 report: @escaping @Sendable (Int, String) -> Void) async throws {
        let manager = FileManager.default
        let destination = folder(pack)
        let staging = root.appendingPathComponent(".install-" + UUID().uuidString)
        let bank = staging.appendingPathComponent(pack.folder)
        try manager.createDirectory(at: bank, withIntermediateDirectories: true)
        defer { try? manager.removeItem(at: staging) }
        let scoped = files?.filter { $0.startAccessingSecurityScopedResource() } ?? []
        defer { scoped.forEach { $0.stopAccessingSecurityScopedResource() } }
        var total = 0
        for release in pack.releases {
            try Task.checkCancellation()
            let archive: URL
            if let files {
                guard let file = files.first(where: {
                    (try? $0.resourceValues(forKeys: [.fileSizeKey]).fileSize) == release.size
                }) else {
                    throw PhoneError(pack.releases.count == 1
                        ? "Choose the original Nishiren v2.1 ZIP in Files."
                        : "Select both Aceloid 01 Act 4 v1.3 ZIP and the OpenVPI .oudep file together.")
                }
                archive = file
            } else {
                archive = staging.appendingPathComponent("archive")
                let start = total
                try await release.download(to: archive) { report(start + $0, "Downloading") }
            }
            total += release.bytes
            report(total, "Verifying and installing")
            try release.install(from: archive, in: bank)
            if files == nil { try manager.removeItem(at: archive) }
        }
        try Task.checkCancellation()
        try manager.createDirectory(at: destination.deletingLastPathComponent(), withIntermediateDirectories: true)
        if manager.fileExists(atPath: destination.path) {
            _ = try manager.replaceItemAt(destination, withItemAt: bank)
        } else {
            try manager.moveItem(at: bank, to: destination)
        }
    }
}

extension VoiceRelease {
    // Resolve only the creator's public download link. Never execute the
    // page, forward cookies or accept a different host as a model source.
    private func source() async throws -> URL {
        guard url.host == "www.mediafire.com" else { return url }
        let session = URLSession(configuration: .ephemeral)
        defer { session.invalidateAndCancel() }
        let (bytes, response) = try await session.bytes(from: url)
        let error = PhoneError("The creator’s download is unavailable. You can install from Files.")
        guard let http = response as? HTTPURLResponse, http.statusCode == 200,
              http.url?.host == url.host, http.mimeType == "text/html" else { throw error }
        var data = Data()
        for try await byte in bytes {
            if data.count >= 2_000_000 { throw error }
            data.append(byte)
        }
        let page = String(decoding: data, as: UTF8.self)
        guard let match = try #/aria-label="Download file"\s+href="(https:\/\/download\d+\.mediafire\.com\/[^"]+)"/#.firstMatch(in: page),
              let link = URL(string: String(match.1).replacingOccurrences(of: "&amp;", with: "&"))
        else { throw error }
        return link
    }

    func download(to archive: URL, progress: @escaping @Sendable (Int) -> Void) async throws {
        let source = try await source()
        try Data().write(to: archive, options: .withoutOverwriting)
        let handle = try FileHandle(forWritingTo: archive)
        defer { try? handle.close() }
        try handle.truncate(atOffset: UInt64(size))
        var count = 0
        for block in blocks {
            let offset = count
            try await block.receive(into: handle) { part in
                let received = offset + part.start - block.start
                let transfer = VoiceTransfer(part: part, size: size, output: handle) { progress(received + $0) }
                try await transfer.download(source)
            }
            count += block.count
        }
    }
}

extension VoiceRelease.Block {
    // One range can span hundreds of MB. If the connection drops, request
    // only the unwritten tail. The installer still verifies the digest of
    // the whole original range before extracting any model.
    func receive(into file: FileHandle, request: (Self) async throws -> Void) async throws {
        try Task.checkCancellation()
        try file.seek(toOffset: UInt64(start))
        var cursor = start
        var retries = 0
        while cursor < end {
            let remainder = Self(start: cursor, end: end, digest: digest)
            do {
                try await request(remainder)
                guard try file.offset() == end else { throw VoiceRelease.changed }
                return
            } catch let error as URLError {
                try Task.checkCancellation()
                guard retries < 3, [.timedOut, .networkConnectionLost, .notConnectedToInternet,
                                    .cannotConnectToHost, .dnsLookupFailed].contains(error.code)
                else { throw error }
                let written = try file.offset()
                guard written >= cursor && written <= end else { throw VoiceRelease.changed }
                cursor = Int(written)
                if cursor == end { return }
                try await Task.sleep(for: .seconds(1 << retries))
                retries += 1
            }
        }
    }
}

// Use a serial delegate to validate each response before accepting a
// single byte. Hosts that ignore Range must not deliver the entire ZIP.
private final class VoiceTransfer: NSObject, URLSessionDataDelegate, @unchecked Sendable {
    let part: VoiceRelease.Block
    let size: Int
    let output: FileHandle
    let progress: @Sendable (Int) -> Void
    private var count = 0
    private var lastUpdate = 0
    private var issue: Error?
    private var resume: CheckedContinuation<Void, Error>?

    init(part: VoiceRelease.Block, size: Int, output: FileHandle,
         progress: @escaping @Sendable (Int) -> Void) {
        self.part = part
        self.size = size
        self.output = output
        self.progress = progress
    }

    func download(_ url: URL) async throws {
        var request = URLRequest(url: url, timeoutInterval: 60)
        if part.count != size {
            request.setValue("bytes=\(part.start)-\(part.end - 1)", forHTTPHeaderField: "Range")
        }
        request.setValue("identity", forHTTPHeaderField: "Accept-Encoding")
        // A cancelled parent can cancel the URL task synchronously, before
        // the continuation is installed. Hold the callbacks until it's set.
        let callbacks = OperationQueue()
        callbacks.maxConcurrentOperationCount = 1
        callbacks.isSuspended = true
        let session = URLSession(configuration: .ephemeral, delegate: self, delegateQueue: callbacks)
        defer { session.finishTasksAndInvalidate() }
        let task = session.dataTask(with: request)
        try await withTaskCancellationHandler {
            try await withCheckedThrowingContinuation { continuation in
                resume = continuation
                if Task.isCancelled { task.cancel() }
                task.resume()
                callbacks.isSuspended = false
            }
        } onCancel: {
            task.cancel()
        }
    }

    func urlSession(_ session: URLSession, task: URLSessionTask,
                    willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        guard let url = request.url, url.scheme == "https", let host = url.host,
              host.hasSuffix(".githubusercontent.com") || host.hasSuffix(".mediafire.com") || host == "github.com"
        else { return completionHandler(nil) }
        var redirected = request
        for field in ["Range", "Accept-Encoding"] {
            redirected.setValue(task.originalRequest?.value(forHTTPHeaderField: field), forHTTPHeaderField: field)
        }
        completionHandler(redirected)
    }

    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive response: URLResponse,
                    completionHandler: @escaping (URLSession.ResponseDisposition) -> Void) {
        let expected = "bytes \(part.start)-\(part.end - 1)/\(size)"
        guard let http = response as? HTTPURLResponse,
              part.count == size ? http.statusCode == 200 :
                http.statusCode == 206 && http.value(forHTTPHeaderField: "Content-Range") == expected
        else {
            issue = VoiceRelease.changed
            return completionHandler(.cancel)
        }
        completionHandler(.allow)
    }

    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
        guard issue == nil else { return }
        do {
            guard count + data.count <= part.count else { throw VoiceRelease.changed }
            try output.write(contentsOf: data)
            count += data.count
            if count - lastUpdate > 500_000 || count == part.count {
                lastUpdate = count
                progress(count)
            }
        } catch {
            issue = error
            dataTask.cancel()
        }
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        if let failure = issue ?? error { resume?.resume(throwing: failure) }
        else if count != part.count { resume?.resume(throwing: VoiceRelease.changed) }
        else { resume?.resume() }
        resume = nil
    }
}
