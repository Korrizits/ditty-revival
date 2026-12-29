import SwiftUI
import WebKit

@main struct DittyApp: App {
    var body: some Scene {
        WindowGroup {
            Studio()
                .ignoresSafeArea()
                .preferredColorScheme(.light)
        }
    }
}

private struct Studio: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> StudioController { StudioController() }
    func updateUIViewController(_ controller: StudioController, context: Context) {}
}

@MainActor final class StudioController: UIViewController, WKNavigationDelegate, WKUIDelegate,
                                         UIDocumentPickerDelegate, StudioActions {
    private var web: WKWebView!
    private var store: VoiceStore!
    private var engine: SingingEngine!
    private var bridge: PhoneBridge!
    private var pickerReply: CheckedContinuation<Void, Error>?

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(red: 0.99, green: 0.27, blue: 0.39, alpha: 1)
        do {
            store = try VoiceStore.open()
            engine = SingingEngine(voices: store.root)
            bridge = PhoneBridge(engine: engine)
            bridge.host = self
            let config = WKWebViewConfiguration()
            config.websiteDataStore = .default()
            config.setURLSchemeHandler(bridge.assets, forURLScheme: "ditty")
            config.allowsInlineMediaPlayback = true
            config.mediaTypesRequiringUserActionForPlayback = []
            let scripts = config.userContentController
            scripts.addScriptMessageHandler(bridge, contentWorld: .page, name: "ditty")
            let script = try String(contentsOf: Bundle.main.resourceURL!.appendingPathComponent("phone.js"),
                                    encoding: .utf8)
            scripts.addUserScript(WKUserScript(source: script, injectionTime: .atDocumentStart, forMainFrameOnly: true))
            #if DEBUG
            SmokeTests.configure(scripts)
            #endif
            web = WKWebView(frame: view.bounds, configuration: config)
            web.autoresizingMask = [.flexibleWidth, .flexibleHeight]
            web.scrollView.contentInsetAdjustmentBehavior = .never
            web.scrollView.bounces = false
            web.navigationDelegate = self
            web.uiDelegate = self
            web.isOpaque = false
            web.backgroundColor = .clear
            view.addSubview(web)
            web.load(URLRequest(url: LocalAssets.home))
        } catch {
            let label = UILabel(frame: view.bounds.insetBy(dx: 32, dy: 0))
            label.autoresizingMask = [.flexibleWidth, .flexibleHeight]
            label.font = .preferredFont(forTextStyle: .headline)
            label.textColor = .white
            label.numberOfLines = 0
            label.textAlignment = .center
            label.text = "Ditty could not start. Check your storage or reinstall the app.\n\n" + error.localizedDescription
            view.addSubview(label)
        }
    }

    override func didReceiveMemoryWarning() {
        super.didReceiveMemoryWarning()
        engine?.unloadModels()
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { return decisionHandler(.cancel) }
        if url.scheme == "ditty", url.host == "app" {
            if action.targetFrame == nil {
                webView.load(action.request)
                return decisionHandler(.cancel)
            }
            return decisionHandler(.allow)
        }
        // The native message port belongs to our bundled content only.
        // Explicitly tapped publisher and credit links open in the browser.
        if url.scheme == "https", action.navigationType == .linkActivated {
            UIApplication.shared.open(url)
        }
        decisionHandler(.cancel)
    }

    func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin,
                 initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType,
                 decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        decisionHandler(frame.isMainFrame && origin.protocol == "ditty" && origin.host == "app" ? .prompt : .deny)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        bridge.stop()
        engine.reset()
        webView.reload()
    }

    #if DEBUG
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        SmokeTests.run(web: webView, engine: engine)
    }
    #endif

    func singers() async throws -> Bool {
        guard presentedViewController == nil else { throw PhoneError("Close the open sheet first.") }
        return await withCheckedContinuation { continuation in
            let sheet = UIHostingController(rootView: SingersView(store: store) { [weak self] changed in
                guard let self else { return continuation.resume(returning: false) }
                if changed { self.engine.reset() }
                self.dismiss(animated: true) { continuation.resume(returning: changed) }
            })
            sheet.isModalInPresentation = true
            present(sheet, animated: true)
        }
    }

    func export(_ file: URL, share: Bool) async throws {
        guard presentedViewController == nil else { throw PhoneError("Close the open sheet first.") }
        try await withCheckedThrowingContinuation { (reply: CheckedContinuation<Void, Error>) in
            if share {
                let sheet = UIActivityViewController(activityItems: [file], applicationActivities: nil)
                sheet.popoverPresentationController?.sourceView = view
                sheet.popoverPresentationController?.sourceRect = CGRect(x: view.bounds.midX, y: 60, width: 1, height: 1)
                sheet.completionWithItemsHandler = { _, _, _, error in
                    if let error { reply.resume(throwing: error) } else { reply.resume() }
                }
                present(sheet, animated: true)
            } else {
                let picker = UIDocumentPickerViewController(forExporting: [file], asCopy: true)
                picker.delegate = self
                pickerReply = reply
                present(picker, animated: true)
            }
        }
    }

    func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        pickerReply?.resume()
        pickerReply = nil
    }
    func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        pickerReply?.resume()
        pickerReply = nil
    }
}
