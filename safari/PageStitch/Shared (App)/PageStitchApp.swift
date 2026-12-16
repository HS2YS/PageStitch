import SwiftUI

@main
struct PageStitchApp: App {
    @State private var appModel = AppModel()
    @Environment(\.scenePhase) private var scenePhase

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(appModel)
                .preferredColorScheme(appModel.preferredColorScheme)
                .task {
                    await appModel.refreshAll()
                }
                .onChange(of: scenePhase) { _, newPhase in
                    if newPhase == .active {
                        Task {
                            await appModel.refreshAll()
                        }
                    }
                }
        }
        #if os(macOS)
        .defaultSize(width: 940, height: 660)
        .windowResizability(.contentMinSize)
        #endif
    }
}
