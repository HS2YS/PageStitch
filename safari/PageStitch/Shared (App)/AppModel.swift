import Foundation
import Observation
import SafariServices
import SwiftUI
#if os(iOS)
import UIKit
#endif

@MainActor
@Observable
final class AppModel {
    enum ExtensionState: Equatable {
        case unknown
        case enabled
        case disabled
        case unavailable
    }

    var settings: PageStitchSettings
    var captures: [SavedCapture] = []
    var extensionState: ExtensionState = .unknown
    var isRefreshing = false
    var statusMessage: String?

    private let settingsStore: PageStitchSettingsStore
    private let captureStore: AppGroupCaptureStore

    init(
        settingsStore: PageStitchSettingsStore = PageStitchSettingsStore(),
        captureStore: AppGroupCaptureStore = AppGroupCaptureStore()
    ) {
        self.settingsStore = settingsStore
        self.captureStore = captureStore
        self.settings = settingsStore.load().settings
    }

    var preferredColorScheme: ColorScheme? {
        switch settings.theme {
        case "light": return .light
        case "dark": return .dark
        default: return nil
        }
    }

    var totalStorageBytes: Int {
        captures.reduce(0) { $0 + $1.byteSize }
    }

    var formattedStorageSize: String {
        ByteCountFormatter.string(fromByteCount: Int64(totalStorageBytes), countStyle: .file)
    }

    func refreshAll() async {
        isRefreshing = true
        defer { isRefreshing = false }
        reloadSettings()
        reloadCaptures()
        await refreshExtensionStatus()
    }

    func reloadSettings() {
        settings = settingsStore.load().settings
    }

    func saveSettings(_ updated: PageStitchSettings) {
        let saved = settingsStore.save(updated)
        settings = saved.settings
    }

    func reloadCaptures() {
        captures = (try? captureStore.listCaptures()) ?? []
    }

    func fileURL(for capture: SavedCapture) -> URL {
        captureStore.fileURL(for: capture)
    }

    func thumbnailURL(for capture: SavedCapture) -> URL? {
        captureStore.thumbnailURL(for: capture)
    }

    func deleteCapture(_ capture: SavedCapture) {
        do {
            try captureStore.deleteCapture(id: capture.id)
            captures.removeAll { $0.id == capture.id }
        } catch {
            statusMessage = error.localizedDescription
        }
    }

    func refreshExtensionStatus() async {
        let bundleID = PageStitchConfig.extensionBundleIdentifier
        #if os(macOS)
        extensionState = await withCheckedContinuation { continuation in
            SFSafariExtensionManager.getStateOfSafariExtension(withIdentifier: bundleID) { state, error in
                if error != nil || state == nil {
                    continuation.resume(returning: .unavailable)
                } else if state?.isEnabled == true {
                    continuation.resume(returning: .enabled)
                } else {
                    continuation.resume(returning: .disabled)
                }
            }
        }
        #elseif os(iOS)
        if #available(iOS 26.2, *) {
            do {
                let state = try await SFSafariExtensionManager.stateOfExtension(withIdentifier: bundleID)
                extensionState = state.isEnabled ? .enabled : .disabled
            } catch {
                extensionState = .unavailable
            }
        } else {
            extensionState = .unavailable
        }
        #else
        extensionState = .unavailable
        #endif
    }

    func openSafariExtensionPreferences() {
        let bundleID = PageStitchConfig.extensionBundleIdentifier
        #if os(macOS)
        SFSafariApplication.showPreferencesForExtension(withIdentifier: bundleID) { _ in }
        #elseif os(iOS)
        if #available(iOS 26.2, *) {
            SFSafariSettings.openExtensionsSettings(forIdentifiers: [bundleID]) { error in
                guard error != nil else { return }
                Task { @MainActor in
                    if let url = URL(string: UIApplication.openSettingsURLString) {
                        UIApplication.shared.open(url)
                    }
                }
            }
        } else if let url = URL(string: UIApplication.openSettingsURLString) {
            UIApplication.shared.open(url)
        }
        #endif
    }
}
