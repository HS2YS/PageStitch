import Foundation

public enum PageStitchConfig {
    public static let defaultAppBundleIdentifier = "com.pagestitch.PageStitch"
    public static let defaultExtensionBundleIdentifier = "com.pagestitch.PageStitch.Extension"
    public static let defaultIOSAppGroupIdentifier = "group.com.pagestitch.PageStitch"

    public static var appGroupIdentifier: String {
        if let configured = Bundle.main.object(forInfoDictionaryKey: "PageStitchAppGroupIdentifier") as? String {
            let trimmed = configured.trimmingCharacters(in: .whitespacesAndNewlines)
            if !trimmed.isEmpty && !trimmed.contains("$(") {
                return trimmed
            }
        }
        return defaultIOSAppGroupIdentifier
    }

    public static var extensionBundleIdentifier: String {
        if let configured = Bundle.main.object(forInfoDictionaryKey: "PageStitchExtensionBundleIdentifier") as? String {
            let trimmed = configured.trimmingCharacters(in: .whitespacesAndNewlines)
            if !trimmed.isEmpty && !trimmed.contains("$(") {
                return trimmed
            }
        }
        return defaultExtensionBundleIdentifier
    }

    public static var appVersion: String {
        (Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String) ?? "0.4.1"
    }

    public static var platformName: String {
        #if os(macOS)
        return "macOS"
        #else
        return "iOS"
        #endif
    }

    public static func sharedUserDefaults() -> UserDefaults {
        if let defaults = UserDefaults(suiteName: appGroupIdentifier) {
            return defaults
        }
        return .standard
    }

    public static func sharedContainerDirectory(fileManager: FileManager = .default) -> URL {
        if let groupURL = fileManager.containerURL(forSecurityApplicationGroupIdentifier: appGroupIdentifier) {
            return groupURL.appendingPathComponent("PageStitch", isDirectory: true)
        }
        let fallbackBase = fileManager.urls(for: .applicationSupportDirectory, in: .userDomainMask).first
            ?? fileManager.temporaryDirectory
        return fallbackBase.appendingPathComponent("PageStitch", isDirectory: true)
    }
}
