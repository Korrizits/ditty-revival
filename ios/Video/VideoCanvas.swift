import Foundation
import WebKit

enum VideoError: LocalizedError {
    case missingAssets, badTiming, badFrame, badMedia, badAudio, badCrop, failed, timeout

    var errorDescription: String? {
        switch self {
        case .missingAssets: return "Missing animation assets. Reinstall Ditty to restore them."
        case .badTiming: return "Could not read the song timing. Try the preview again."
        case .badFrame: return "Could not draw the lyrics. Try making the video again."
        case .badMedia: return "Could not read this background. Try a photo, GIF, MP4 or MOV."
        case .badAudio: return "Could not read this take. Try making the song again."
        case .badCrop: return "Choose a shorter clip or reset the crop."
        case .failed: return "Could not encode the movie. Check free space and try again."
        case .timeout: return "The video encoder stopped responding. Try making the movie again."
        }
    }
}

struct VideoScene {
    let size: CGSize
    let fps: Int
    let duration: Double
    let matrix: [[Double]]
    let tags: [String: String]
}

@MainActor
final class VideoCanvas {
    let view: WKWebView

    init() {
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .nonPersistent()
        #if os(iOS)
        configuration.allowsInlineMediaPlayback = true
        #endif
        view = WKWebView(frame: .zero, configuration: configuration)
    }

    func configure(_ configuration: [String: Any]) async throws -> [String: Any] {
        guard let file = Bundle.main.resourceURL?.appendingPathComponent("web/export-canvas.js"),
              let script = try? String(contentsOf: file, encoding: .utf8) else { throw VideoError.missingAssets }
        let result = try await view.callAsyncJavaScript(
            script + "\nreturn await globalThis.prepareCanvas(configuration)",
            arguments: ["configuration": configuration], in: nil, contentWorld: .page)
        guard let setup = result as? [String: Any] else { throw VideoError.badFrame }
        return setup
    }

    func prepare(timingJSON: Data, options: [String: String], hasBackground: Bool) async throws -> VideoScene {
        guard let timing = try JSONSerialization.jsonObject(with: timingJSON) as? [String: Any],
              let duration = timing["duration"] as? Double,
              duration.isFinite, duration > 0, duration <= 120,
              let words = timing["words"] as? [Any], !words.isEmpty
        else { throw VideoError.badTiming }
        guard let root = Bundle.main.resourceURL?.appendingPathComponent("web")
        else { throw VideoError.missingAssets }
        let files = try FileManager.default.contentsOfDirectory(
            at: root.appendingPathComponent("fonts"), includingPropertiesForKeys: nil)
        var fonts: [String: String] = [:]
        for url in files where url.pathExtension == "ttf" {
            fonts[url.lastPathComponent] = try Data(contentsOf: url).base64EncodedString()
        }

        // Frame numbers drive the offscreen scene. The encoder and preview
        // may run at different speeds without drifting out of sync.
        let setup = try await configure([
            "timing": timing, "options": options, "hasBackground": hasBackground, "fonts": fonts,
        ])
        guard let size = setup["size"] as? Int,
              let fps = setup["fps"] as? Int, let matrix = setup["matrix"] as? [[Double]]
        else { throw VideoError.badFrame }
        let credit = timing["credit"] as? String ?? options["credit"] ?? ""
        let tags = timing["tags"] as? [String: String] ?? [
            "title": timing["title"] as? String ?? "Ditty",
            "artist": credit.replacingOccurrences(of: "voice: ", with: ""),
            "comment": credit,
        ]
        return VideoScene(size: CGSize(width: size, height: size), fps: fps, duration: duration, matrix: matrix, tags: tags)
    }

    func image(frame: Int) async throws -> Data {
        guard let text = try await view.callAsyncJavaScript(
            "return await globalThis.renderFrame(frame)", arguments: ["frame": frame], in: nil, contentWorld: .page
        ) as? String, let data = Data(base64Encoded: text), !data.isEmpty else { throw VideoError.badFrame }
        return data
    }
}
