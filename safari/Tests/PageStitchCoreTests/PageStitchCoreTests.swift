import XCTest
@testable import PageStitchCore

final class PageStitchCoreTests: XCTestCase {
    private var tempDir: URL!
    private var defaultsSuiteName: String!
    private var defaults: UserDefaults!

    override func setUpWithError() throws {
        tempDir = URL(fileURLWithPath: "/tmp", isDirectory: true)
            .appendingPathComponent("PageStitchCoreTests-\(UUID().uuidString)", isDirectory: true)
        try FileManager.default.createDirectory(at: tempDir, withIntermediateDirectories: true)
        defaultsSuiteName = "com.pagestitch.tests.\(UUID().uuidString)"
        defaults = UserDefaults(suiteName: defaultsSuiteName)!
    }

    override func tearDownWithError() throws {
        defaults.removePersistentDomain(forName: defaultsSuiteName)
        try? FileManager.default.removeItem(at: tempDir)
    }

    func testSettingsRoundtripAndSanitization() {
        let store = PageStitchSettingsStore(defaults: defaults)
        let initial = store.load()
        XCTAssertEqual(initial.settings, .default)

        let merged = PageStitchSettings.merging(.default, with: [
            "format": "jpeg",
            "jpegQuality": 0.85,
            "theme": "dark",
            "keepHistory": 25,
            "pdfMetadata": false,
            "unknownField": "ignored"
        ])
        let saved = store.save(merged, updatedAt: 123456)
        XCTAssertEqual(saved.updatedAt, 123456)

        let reloaded = store.load()
        XCTAssertEqual(reloaded.settings.format, "jpeg")
        XCTAssertEqual(reloaded.settings.jpegQuality, 0.85, accuracy: 0.001)
        XCTAssertEqual(reloaded.settings.theme, "dark")
        XCTAssertEqual(reloaded.settings.keepHistory, 25)
        XCTAssertFalse(reloaded.settings.pdfMetadata)
        XCTAssertEqual(reloaded.updatedAt, 123456)

        let clamped = PageStitchSettings(format: "invalid", jpegQuality: 0.1, captureDelay: 10, theme: "neon")
        XCTAssertEqual(clamped.format, "png")
        XCTAssertEqual(clamped.jpegQuality, 0.5)
        XCTAssertEqual(clamped.captureDelay, 100)
        XCTAssertEqual(clamped.theme, "system")
    }

    func testDiskBackedChunkedUploadSurvivesFreshRouterInstances() throws {
        let settingsStore = PageStitchSettingsStore(defaults: defaults)
        let captureStore = AppGroupCaptureStore(baseDirectoryURL: tempDir)

        let payload = Data("Hello PageStitch Safari Native Bridge!".utf8)
        let chunk0 = payload.subdata(in: 0..<18).base64EncodedString()
        let chunk1 = payload.subdata(in: 18..<payload.count).base64EncodedString()
        let thumb = Data([0xFF, 0xD8, 0xFF, 0xD9]).base64EncodedString()

        // Simulate Safari instantiating a brand new SafariWebExtensionHandler per message
        let startRouter = NativeMessageRouter(settingsStore: settingsStore, captureStore: captureStore, platform: "iOS", version: "0.4.1")
        let startResult = startRouter.handle([
            "command": "saveCaptureStart",
            "uploadId": "cap-001",
            "totalChunks": 2,
            "thumbnailBase64": thumb,
            "capture": [
                "id": "cap-001",
                "title": "Example Article",
                "url": "https://www.example.com/article",
                "filename": "../../evil/article.png",
                "mimeType": "image/png",
                "format": "png",
                "width": 1200,
                "height": 4800,
                "createdAt": "2026-12-15T12:00:00.000Z"
            ]
        ])
        XCTAssertEqual(startResult["ok"] as? Bool, true)

        let chunk0Router = NativeMessageRouter(settingsStore: settingsStore, captureStore: captureStore)
        XCTAssertEqual(
            chunk0Router.handle([
                "command": "saveCaptureChunk",
                "uploadId": "cap-001",
                "index": 0,
                "dataBase64": chunk0
            ])["ok"] as? Bool,
            true
        )

        let chunk1Router = NativeMessageRouter(settingsStore: settingsStore, captureStore: captureStore)
        XCTAssertEqual(
            chunk1Router.handle([
                "command": "saveCaptureChunk",
                "uploadId": "cap-001",
                "index": 1,
                "dataBase64": chunk1
            ])["ok"] as? Bool,
            true
        )

        let finishRouter = NativeMessageRouter(settingsStore: settingsStore, captureStore: captureStore)
        let finishResult = finishRouter.handle([
            "command": "saveCaptureFinish",
            "uploadId": "cap-001"
        ])
        XCTAssertEqual(finishResult["ok"] as? Bool, true)
        XCTAssertEqual(finishResult["captureId"] as? String, "cap-001")

        let captures = try captureStore.listCaptures()
        XCTAssertEqual(captures.count, 1)
        let saved = try XCTUnwrap(captures.first)
        XCTAssertEqual(saved.filename, "article.png")
        XCTAssertEqual(saved.hostDisplay, "example.com")
        XCTAssertEqual(saved.byteSize, payload.count)
        XCTAssertEqual(try Data(contentsOf: captureStore.fileURL(for: saved)), payload)
        XCTAssertNotNil(captureStore.thumbnailURL(for: saved))
    }

    func testCaptureStoreTrimsHistoryAndDeletesArtifacts() throws {
        let store = AppGroupCaptureStore(baseDirectoryURL: tempDir)
        for index in 1...4 {
            let id = "cap-\(index)"
            try store.startUpload(
                uploadId: id,
                id: id,
                title: "Shot \(index)",
                url: "https://example.com/\(index)",
                filename: "shot-\(index).png",
                mimeType: "image/png",
                format: "png",
                width: 800,
                height: 600,
                createdAt: "2026-12-15T12:0\(index):00.000Z",
                totalChunks: 1,
                thumbnailBase64: nil
            )
            try store.appendChunk(uploadId: id, index: 0, dataBase64: Data("data-\(index)".utf8).base64EncodedString())
            _ = try store.finishUpload(uploadId: id, historyLimit: 2)
        }

        let remaining = try store.listCaptures()
        XCTAssertEqual(remaining.map(\.id), ["cap-4", "cap-3"])

        try store.deleteCapture(id: "cap-4")
        XCTAssertEqual(try store.listCaptures().map(\.id), ["cap-3"])
    }

    func testRouterPingAndSettingsCommands() {
        let settingsStore = PageStitchSettingsStore(defaults: defaults)
        let captureStore = AppGroupCaptureStore(baseDirectoryURL: tempDir)
        let router = NativeMessageRouter(settingsStore: settingsStore, captureStore: captureStore, platform: "macOS", version: "0.4.1")

        let ping = router.handle(["command": "ping"])
        XCTAssertEqual(ping["ok"] as? Bool, true)
        XCTAssertEqual(ping["platform"] as? String, "macOS")
        XCTAssertEqual(ping["version"] as? String, "0.4.1")

        let setRes = router.handle([
            "command": "setSettings",
            "settings": ["format": "pdf", "theme": "light"],
            "updatedAt": 999
        ])
        XCTAssertEqual(setRes["ok"] as? Bool, true)

        let getRes = router.handle(["command": "getSettings"])
        let dict = getRes["settings"] as? [String: Any]
        XCTAssertEqual(dict?["format"] as? String, "pdf")
        XCTAssertEqual(dict?["theme"] as? String, "light")
        XCTAssertEqual(getRes["updatedAt"] as? Int64, 999)
    }
}
