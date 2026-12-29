import Foundation
import WebKit

// A private WebKit scheme supplies bundled pages, fonts, GIFs and local
// video bytes. It does not listen on a socket or expose a file server.
@MainActor final class LocalAssets: NSObject, WKURLSchemeHandler {
    static let home = URL(string: "ditty://app/")!
    private let root: URL
    private var generated = [String: (Data, String)]()
    private let types = [
        "html": "text/html; charset=utf-8", "js": "application/javascript", "css": "text/css",
        "svg": "image/svg+xml", "gif": "image/gif", "webp": "image/webp", "jpg": "image/jpeg",
        "png": "image/png", "ttf": "font/ttf", "webmanifest": "application/manifest+json",
        "mp4": "video/mp4",
    ]

    init(root: URL = Bundle.main.resourceURL!.appendingPathComponent("web")) {
        self.root = root
    }

    func publish(_ data: Data, as mime: String) -> String {
        let key = "/render/" + UUID().uuidString
        generated[key] = (data, mime)
        // Normally consumed on the very next fetch. Expire a cancelled
        // request even if WebKit no longer has a live document to fetch it.
        Task { [weak self] in
            try? await Task.sleep(for: .seconds(30))
            self?.generated.removeValue(forKey: key)
        }
        return key
    }

    private func contents(_ path: String) throws -> (Data, String) {
        if let result = generated.removeValue(forKey: path) { return result }
        let file: String
        switch path {
        case "/", "": file = "index.html"
        case "/about", "/products/ditty": file = "about.html"
        default: file = String(path.dropFirst())
        }
        guard !file.contains("\0"),
              file.split(separator: "/", omittingEmptySubsequences: false).allSatisfy({
                  !$0.isEmpty && $0 != "." && $0 != ".."
              }) else { throw URLError(.badURL) }
        let source = root.appendingPathComponent(file)
        guard let mime = types[source.pathExtension] else { throw URLError(.fileDoesNotExist) }
        return try (Data(contentsOf: source, options: .mappedIfSafe), mime)
    }

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        do {
            guard let url = task.request.url, url.scheme == "ditty", url.host == "app",
                  ["GET", "HEAD"].contains(task.request.httpMethod) else { throw URLError(.badURL) }
            let (data, mime) = try contents(url.path(percentEncoded: false))
            var status = 200
            var slice = data[...]
            var headers = [
                "Content-Type": mime, "Cache-Control": "no-store",
                "X-Content-Type-Options": "nosniff",
                "Content-Security-Policy": "default-src 'self'; media-src 'self' blob:; " +
                    "img-src 'self' blob:; style-src 'self' 'unsafe-inline'; " +
                    "object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'",
            ]
            if mime == "video/mp4" {
                headers["Accept-Ranges"] = "bytes"
                if let value = task.request.value(forHTTPHeaderField: "Range"),
                   let range = value.wholeMatch(of: #/bytes=(\d+)-(\d*)/#),
                   let start = Int(range.1) {
                    let end = min(Int(range.2) ?? data.count - 1, data.count - 1)
                    if start <= end {
                        slice = data[start...end]
                        status = 206
                        headers["Content-Range"] = "bytes \(start)-\(end)/\(data.count)"
                    } else {
                        status = 416
                        slice = Data()
                        headers["Content-Range"] = "bytes */\(data.count)"
                    }
                }
            }
            headers["Content-Length"] = String(slice.count)
            guard let response = HTTPURLResponse(url: url, statusCode: status, httpVersion: "HTTP/1.1",
                                                 headerFields: headers) else { throw URLError(.badServerResponse) }
            task.didReceive(response)
            if task.request.httpMethod != "HEAD", !slice.isEmpty { task.didReceive(slice) }
            task.didFinish()
        } catch {
            task.didFailWithError(error)
        }
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {
        // All file responses finish synchronously on the main actor.
    }
}
