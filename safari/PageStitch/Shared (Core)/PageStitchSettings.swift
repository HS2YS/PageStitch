import Foundation

public struct PageStitchSettings: Codable, Equatable, Sendable {
    public static let validFormats: Set<String> = ["png", "jpeg", "pdf"]
    public static let validPdfFormats: Set<String> = ["a4", "letter"]
    public static let validPdfOrientations: Set<String> = ["portrait", "landscape"]
    public static let validThemes: Set<String> = ["system", "light", "dark"]
    public static let validToolbarActions: Set<String> = ["capture", "menu"]

    public var format: String
    public var jpegQuality: Double
    public var captureDelay: Int
    public var fileNameTemplate: String
    public var pdfFormat: String
    public var pdfOrientation: String
    public var pdfMetadata: Bool
    public var keepHistory: Int
    public var theme: String
    public var toolbarAction: String
    public var autoDownload: Bool
    public var saveAs: Bool
    public var downloadSubfolder: String

    public init(
        format: String = "png",
        jpegQuality: Double = 1.0,
        captureDelay: Int = 450,
        fileNameTemplate: String = "{title}-{date}",
        pdfFormat: String = "a4",
        pdfOrientation: String = "portrait",
        pdfMetadata: Bool = true,
        keepHistory: Int = 10,
        theme: String = "system",
        toolbarAction: String = "capture",
        autoDownload: Bool = false,
        saveAs: Bool = true,
        downloadSubfolder: String = ""
    ) {
        self.format = Self.validFormats.contains(format) ? format : "png"
        self.jpegQuality = min(1.0, max(0.5, jpegQuality))
        self.captureDelay = min(2000, max(100, captureDelay))
        self.fileNameTemplate = fileNameTemplate.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
            ? "{title}-{date}"
            : String(fileNameTemplate.prefix(100))
        self.pdfFormat = Self.validPdfFormats.contains(pdfFormat) ? pdfFormat : "a4"
        self.pdfOrientation = Self.validPdfOrientations.contains(pdfOrientation) ? pdfOrientation : "portrait"
        self.pdfMetadata = pdfMetadata
        self.keepHistory = min(100, max(1, keepHistory))
        self.theme = Self.validThemes.contains(theme) ? theme : "system"
        self.toolbarAction = Self.validToolbarActions.contains(toolbarAction) ? toolbarAction : "capture"
        self.autoDownload = autoDownload
        self.saveAs = saveAs
        self.downloadSubfolder = String(downloadSubfolder.prefix(80))
    }

    public static let `default` = PageStitchSettings()

    public func sanitized() -> PageStitchSettings {
        PageStitchSettings(
            format: format,
            jpegQuality: jpegQuality,
            captureDelay: captureDelay,
            fileNameTemplate: fileNameTemplate,
            pdfFormat: pdfFormat,
            pdfOrientation: pdfOrientation,
            pdfMetadata: pdfMetadata,
            keepHistory: keepHistory,
            theme: theme,
            toolbarAction: toolbarAction,
            autoDownload: autoDownload,
            saveAs: saveAs,
            downloadSubfolder: downloadSubfolder
        )
    }

    public func toDictionary() -> [String: Any] {
        [
            "format": format,
            "jpegQuality": jpegQuality,
            "captureDelay": captureDelay,
            "fileNameTemplate": fileNameTemplate,
            "pdfFormat": pdfFormat,
            "pdfOrientation": pdfOrientation,
            "pdfMetadata": pdfMetadata,
            "keepHistory": keepHistory,
            "theme": theme,
            "toolbarAction": toolbarAction,
            "autoDownload": autoDownload,
            "saveAs": saveAs,
            "downloadSubfolder": downloadSubfolder
        ]
    }

    public static func merging(_ base: PageStitchSettings, with dictionary: [String: Any]) -> PageStitchSettings {
        var next = base
        if let value = dictionary["format"] as? String { next.format = value }
        if let value = dictionary["jpegQuality"] as? Double {
            next.jpegQuality = value
        } else if let value = dictionary["jpegQuality"] as? NSNumber {
            next.jpegQuality = value.doubleValue
        }
        if let value = dictionary["captureDelay"] as? Int {
            next.captureDelay = value
        } else if let value = dictionary["captureDelay"] as? NSNumber {
            next.captureDelay = value.intValue
        }
        if let value = dictionary["fileNameTemplate"] as? String { next.fileNameTemplate = value }
        if let value = dictionary["pdfFormat"] as? String { next.pdfFormat = value }
        if let value = dictionary["pdfOrientation"] as? String { next.pdfOrientation = value }
        if let value = dictionary["pdfMetadata"] as? Bool { next.pdfMetadata = value }
        if let value = dictionary["keepHistory"] as? Int {
            next.keepHistory = value
        } else if let value = dictionary["keepHistory"] as? NSNumber {
            next.keepHistory = value.intValue
        }
        if let value = dictionary["theme"] as? String { next.theme = value }
        if let value = dictionary["toolbarAction"] as? String { next.toolbarAction = value }
        if let value = dictionary["autoDownload"] as? Bool { next.autoDownload = value }
        if let value = dictionary["saveAs"] as? Bool { next.saveAs = value }
        if let value = dictionary["downloadSubfolder"] as? String { next.downloadSubfolder = value }
        return next.sanitized()
    }
}

public final class PageStitchSettingsStore: @unchecked Sendable {
    private static let settingsKey = "pagestitch.settings.json"
    private static let updatedAtKey = "pagestitch.settings.updatedAt"

    private let defaults: UserDefaults
    private let encoder = JSONEncoder()
    private let decoder = JSONDecoder()

    public init(defaults: UserDefaults = PageStitchConfig.sharedUserDefaults()) {
        self.defaults = defaults
    }

    public func load() -> (settings: PageStitchSettings, updatedAt: Int64) {
        let updatedAt = Int64(defaults.double(forKey: Self.updatedAtKey))
        guard let data = defaults.data(forKey: Self.settingsKey),
              let decoded = try? decoder.decode(PageStitchSettings.self, from: data) else {
            return (.default, updatedAt)
        }
        return (decoded.sanitized(), updatedAt)
    }

    @discardableResult
    public func save(_ settings: PageStitchSettings, updatedAt: Int64? = nil) -> (settings: PageStitchSettings, updatedAt: Int64) {
        let clean = settings.sanitized()
        let timestamp = updatedAt ?? Int64(Date().timeIntervalSince1970 * 1000)
        if let data = try? encoder.encode(clean) {
            defaults.set(data, forKey: Self.settingsKey)
            defaults.set(Double(timestamp), forKey: Self.updatedAtKey)
        }
        return (clean, timestamp)
    }
}
