import SwiftUI
import Capacitor
import WebKit

/// Folio's screen: the web app in a web view, set up to behave like an iOS app.
final class FolioViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        guard let webView else { return }
        // Swipe in from the left edge to go back, as everywhere else on iOS.
        webView.allowsBackForwardNavigationGestures = true
        // The app sizes itself to the screen and scrolls its own lists, so the page as a whole
        // must not rubber-band or shift under the status bar.
        webView.scrollView.bounces = false
        webView.scrollView.contentInsetAdjustmentBehavior = .never
    }
}

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        FolioViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}
