import SwiftUI

enum AppDestination: String, CaseIterable, Identifiable, Hashable {
    case overview
    case captures
    case settings
    case privacy

    var id: String { rawValue }

    var titleKey: LocalizedStringKey {
        switch self {
        case .overview: return "tab.overview"
        case .captures: return "tab.captures"
        case .settings: return "tab.settings"
        case .privacy: return "tab.privacy"
        }
    }

    var systemImage: String {
        switch self {
        case .overview: return "safari"
        case .captures: return "photo.stack"
        case .settings: return "slider.horizontal.3"
        case .privacy: return "hand.raised.fill"
        }
    }
}

struct RootView: View {
    @Environment(AppModel.self) private var appModel
    #if os(iOS)
    @Environment(\.horizontalSizeClass) private var horizontalSizeClass
    #endif
    @State private var selection: AppDestination = .overview
    @State private var splitSelection: AppDestination? = .overview

    var body: some View {
        #if os(macOS)
        splitLayout
        #else
        if horizontalSizeClass == .regular {
            splitLayout
        } else {
            tabLayout
        }
        #endif
    }

    private var tabLayout: some View {
        TabView(selection: $selection) {
            ForEach(AppDestination.allCases) { destination in
                NavigationStack {
                    destinationView(for: destination)
                }
                .tabItem {
                    Label(destination.titleKey, systemImage: destination.systemImage)
                }
                .tag(destination)
            }
        }
        .tint(PageStitchPalette.violet)
    }

    private var splitLayout: some View {
        NavigationSplitView {
            List(AppDestination.allCases, selection: $splitSelection) { destination in
                Label(destination.titleKey, systemImage: destination.systemImage)
                    .tag(destination)
            }
            .navigationTitle("PageStitch")
            #if os(macOS)
            .navigationSplitViewColumnWidth(min: 200, ideal: 220)
            #endif
        } detail: {
            NavigationStack {
                destinationView(for: splitSelection ?? .overview)
            }
        }
        .tint(PageStitchPalette.violet)
    }

    @ViewBuilder
    private func destinationView(for destination: AppDestination) -> some View {
        switch destination {
        case .overview:
            OverviewView()
        case .captures:
            CapturesGalleryView()
        case .settings:
            SettingsView()
        case .privacy:
            PrivacyView()
        }
    }
}
