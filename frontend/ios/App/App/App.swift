import SwiftUI
import Capacitor

@main
struct CapacitorApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) var appDelegate

    var body: some Scene {
        WindowGroup {
            // Draw under the status bar and home indicator (the page pads itself), but not under
            // the keyboard: SwiftUI then shrinks the web view as the keyboard slides up, so the
            // page's own layout, toolbars and sheets all end exactly at the keyboard's top edge.
            CapacitorView()
                .ignoresSafeArea(.container)
                .onOpenURL { url in
                    SceneDelegateProxy.shared.handle(openURL: url)
                }
                .onContinueUserActivity(NSUserActivityTypeBrowsingWeb) { activity in
                    SceneDelegateProxy.shared.handle(userActivity: activity)
                }
        }
    }
}
