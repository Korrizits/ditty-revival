import WebKit
#if os(iOS)
import UIKit
#elseif os(macOS)
import AppKit
#endif

// WebKit can decode local VP8/VP9 files that AVAssetReader rejects. Its
// video element needs a window, even though it stays paused and offscreen.
@MainActor
final class WebMClip {
    let canvas = VideoCanvas()
    private let folder = FileManager.default.temporaryDirectory.appendingPathComponent(
        "ditty-webm-" + UUID().uuidString, isDirectory: true)
    #if os(macOS)
    private var holder: NSWindow?
    #endif

    func close() {
        canvas.view.stopLoading()
        canvas.view.removeFromSuperview()
        try? FileManager.default.removeItem(at: folder)
    }

    func prepare(_ data: Data, crop: VideoCrop) async throws -> VideoScene {
        guard data.starts(with: [0x1a, 0x45, 0xdf, 0xa3]) else { throw VideoError.badMedia }
        let view = canvas.view
        view.frame = CGRect(x: -4, y: -4, width: 2, height: 2)
        #if os(iOS)
        guard let host = UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene })
            .compactMap({ $0.keyWindow }).first else { throw VideoError.badMedia }
        view.isUserInteractionEnabled = false
        view.accessibilityElementsHidden = true
        host.addSubview(view)
        #elseif os(macOS)
        holder = NSWindow(contentRect: view.frame, styleMask: .borderless, backing: .buffered, defer: false)
        holder?.contentView = view
        #endif

        // Grant read access only to this one clip and a static document.
        let page = folder.appendingPathComponent("index.html")
        let html = """
        <!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; media-src file:">
        <body></body>
        """
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        try html.write(to: page, atomically: true, encoding: .utf8)
        try data.write(to: folder.appendingPathComponent("clip.webm"))
        try Task.checkCancellation()
        view.loadFileURL(page, allowingReadAccessTo: folder)
        let limit = ContinuousClock.now + .seconds(15)
        while view.isLoading {
            guard ContinuousClock.now < limit else { throw VideoError.timeout }
            try await Task.sleep(for: .milliseconds(25))
        }
        let values: [String: Any] = [
            "x": crop.x, "y": crop.y, "zoom": crop.zoom, "start": crop.start,
            "length": crop.length, "overview": crop.overview,
        ]
        let result = try await canvas.configure(["crop": values])
        guard let width = result["width"] as? Int, let height = result["height"] as? Int,
              let fps = result["fps"] as? Int, let duration = result["duration"] as? Double,
              (0...20).contains(duration), duration > 0 else { throw VideoError.badMedia }
        return VideoScene(size: CGSize(width: width, height: height), fps: fps, duration: duration, matrix: [], tags: [:])
    }
}
