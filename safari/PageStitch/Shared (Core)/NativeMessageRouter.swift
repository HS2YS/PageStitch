import Foundation

public final class NativeMessageRouter: @unchecked Sendable {
    private let settingsStore: PageStitchSettingsStore
    private let captureStore: AppGroupCaptureStore
    private let platform: String
    private let version: String

    public init(
        settingsStore: PageStitchSettingsStore = PageStitchSettingsStore(),
        captureStore: AppGroupCaptureStore = AppGroupCaptureStore(),
        platform: String = PageStitchConfig.platformName,
        version: String = PageStitchConfig.appVersion
    ) {
        self.settingsStore = settingsStore
        self.captureStore = captureStore
        self.platform = platform
        self.version = version
    }

    public func handle(_ message: [String: Any]) -> [String: Any] {
        guard let command = message["command"] as? String else {
            return ["ok": false, "error": "Missing native message command."]
        }

        do {
            switch command {
            case "ping":
                return [
                    "ok": true,
                    "platform": platform,
                    "version": version
                ]

            case "getSettings":
                let loaded = settingsStore.load()
                return [
                    "ok": true,
                    "settings": loaded.settings.toDictionary(),
                    "updatedAt": loaded.updatedAt
                ]

            case "setSettings":
                let current = settingsStore.load().settings
                let patch = message["settings"] as? [String: Any] ?? [:]
                let merged = PageStitchSettings.merging(current, with: patch)
                let updatedAt = (message["updatedAt"] as? NSNumber)?.int64Value
                let saved = settingsStore.save(merged, updatedAt: updatedAt)
                return [
                    "ok": true,
                    "settings": saved.settings.toDictionary(),
                    "updatedAt": saved.updatedAt
                ]

            case "saveCaptureStart":
                guard let uploadId = message["uploadId"] as? String,
                      let capture = message["capture"] as? [String: Any] else {
                    return ["ok": false, "error": "Missing uploadId or capture metadata."]
                }
                let totalChunks = (message["totalChunks"] as? NSNumber)?.intValue ?? 1
                try captureStore.startUpload(
                    uploadId: uploadId,
                    id: (capture["id"] as? String) ?? uploadId,
                    title: (capture["title"] as? String) ?? "Capture",
                    url: (capture["url"] as? String) ?? "",
                    filename: (capture["filename"] as? String) ?? "capture.png",
                    mimeType: (capture["mimeType"] as? String) ?? "image/png",
                    format: (capture["format"] as? String) ?? "png",
                    width: (capture["width"] as? NSNumber)?.intValue ?? 0,
                    height: (capture["height"] as? NSNumber)?.intValue ?? 0,
                    createdAt: (capture["createdAt"] as? String) ?? "",
                    totalChunks: totalChunks,
                    thumbnailBase64: message["thumbnailBase64"] as? String
                )
                return ["ok": true, "uploadId": uploadId]

            case "saveCaptureChunk":
                guard let uploadId = message["uploadId"] as? String,
                      let index = (message["index"] as? NSNumber)?.intValue,
                      let dataBase64 = message["dataBase64"] as? String else {
                    return ["ok": false, "error": "Missing chunk transfer parameters."]
                }
                try captureStore.appendChunk(uploadId: uploadId, index: index, dataBase64: dataBase64)
                return ["ok": true, "uploadId": uploadId, "index": index]

            case "saveCaptureFinish":
                guard let uploadId = message["uploadId"] as? String else {
                    return ["ok": false, "error": "Missing uploadId."]
                }
                let keepHistory = settingsStore.load().settings.keepHistory
                let saved = try captureStore.finishUpload(uploadId: uploadId, historyLimit: keepHistory)
                return [
                    "ok": true,
                    "captureId": saved.id,
                    "capture": saved.toDictionary()
                ]

            case "saveCaptureAbort":
                if let uploadId = message["uploadId"] as? String {
                    captureStore.abortUpload(uploadId: uploadId)
                }
                return ["ok": true]

            case "listCaptures":
                let captures = try captureStore.listCaptures()
                return [
                    "ok": true,
                    "captures": captures.map { $0.toDictionary() }
                ]

            case "deleteCapture":
                guard let id = message["id"] as? String else {
                    return ["ok": false, "error": "Missing capture id."]
                }
                try captureStore.deleteCapture(id: id)
                return ["ok": true]

            default:
                return ["ok": false, "error": "Unknown command: \(command)"]
            }
        } catch {
            return ["ok": false, "error": error.localizedDescription]
        }
    }
}
