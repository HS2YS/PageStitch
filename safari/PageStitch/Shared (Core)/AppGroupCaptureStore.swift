import Foundation

public enum CaptureStoreError: Error, LocalizedError, Equatable {
    case invalidUploadID
    case missingUploadSession
    case invalidChunkIndex(expected: Int, actual: Int)
    case invalidBase64Payload
    case incompleteUpload(expected: Int, received: Int)

    public var errorDescription: String? {
        switch self {
        case .invalidUploadID:
            return "Invalid capture upload identifier."
        case .missingUploadSession:
            return "Upload staging session was not found."
        case let .invalidChunkIndex(expected, actual):
            return "Unexpected chunk index \(actual); expected \(expected)."
        case .invalidBase64Payload:
            return "Capture chunk contained invalid base64 data."
        case let .incompleteUpload(expected, received):
            return "Upload incomplete: received \(received) of \(expected) chunks."
        }
    }
}

private struct StagingMetadata: Codable {
    let uploadId: String
    let id: String
    let title: String
    let url: String
    let filename: String
    let mimeType: String
    let format: String
    let width: Int
    let height: Int
    let createdAt: String
    let totalChunks: Int
    var receivedChunks: Int
    var hasThumbnail: Bool
}

public final class AppGroupCaptureStore: @unchecked Sendable {
    private let baseDirectoryURL: URL
    private let fileManager: FileManager
    private let encoder: JSONEncoder
    private let decoder: JSONDecoder

    public init(
        baseDirectoryURL: URL = PageStitchConfig.sharedContainerDirectory(),
        fileManager: FileManager = .default
    ) {
        self.baseDirectoryURL = baseDirectoryURL
        self.fileManager = fileManager
        self.encoder = JSONEncoder()
        self.encoder.outputFormatting = [.prettyPrinted, .sortedKeys]
        self.decoder = JSONDecoder()
    }

    private var capturesRootURL: URL {
        baseDirectoryURL.appendingPathComponent("Captures", isDirectory: true)
    }

    private var filesDirectoryURL: URL {
        capturesRootURL.appendingPathComponent("files", isDirectory: true)
    }

    private var thumbsDirectoryURL: URL {
        capturesRootURL.appendingPathComponent("thumbs", isDirectory: true)
    }

    private var stagingDirectoryURL: URL {
        capturesRootURL.appendingPathComponent("staging", isDirectory: true)
    }

    private var indexURL: URL {
        capturesRootURL.appendingPathComponent("index.json", isDirectory: false)
    }

    public static func sanitizeIdentifier(_ raw: String) -> String {
        let allowed = CharacterSet.alphanumerics.union(CharacterSet(charactersIn: "-_"))
        let cleaned = raw.unicodeScalars
            .filter { allowed.contains($0) }
            .map { String($0) }
            .joined()
        return String(cleaned.prefix(96))
    }

    public static func sanitizeFileExtension(format: String, filename: String) -> String {
        let lower = format.lowercased()
        if lower == "jpeg" || lower == "jpg" { return "jpg" }
        if lower == "pdf" { return "pdf" }
        if lower == "png" { return "png" }
        let ext = URL(fileURLWithPath: filename).pathExtension.lowercased()
        if ["png", "jpg", "jpeg", "pdf"].contains(ext) {
            return ext == "jpeg" ? "jpg" : ext
        }
        return "png"
    }

    private func ensureDirectories() throws {
        for directory in [capturesRootURL, filesDirectoryURL, thumbsDirectoryURL, stagingDirectoryURL] {
            if !fileManager.fileExists(atPath: directory.path) {
                try fileManager.createDirectory(at: directory, withIntermediateDirectories: true)
            }
        }
    }

    private func readIndexDirect(from url: URL) throws -> [SavedCapture] {
        guard fileManager.fileExists(atPath: url.path) else {
            return []
        }
        let data = try Data(contentsOf: url)
        return try decoder.decode([SavedCapture].self, from: data)
    }

    private func mutateIndexDirect(at url: URL, _ mutate: ([SavedCapture]) throws -> [SavedCapture]) throws -> [SavedCapture] {
        var current: [SavedCapture] = []
        if fileManager.fileExists(atPath: url.path),
           let data = try? Data(contentsOf: url),
           let decoded = try? decoder.decode([SavedCapture].self, from: data) {
            current = decoded
        }
        let updated = try mutate(current)
        let encoded = try encoder.encode(updated)
        try encoded.write(to: url, options: .atomic)
        return updated
    }

    private func coordinateIndexRead() throws -> [SavedCapture] {
        try ensureDirectories()
        var coordinationError: NSError?
        var result: [SavedCapture] = []
        var readError: Error?

        let coordinator = NSFileCoordinator()
        coordinator.coordinate(readingItemAt: indexURL, options: [], error: &coordinationError) { url in
            do {
                result = try readIndexDirect(from: url)
            } catch {
                readError = error
            }
        }
        if coordinationError != nil {
            result = try readIndexDirect(from: indexURL)
        } else if let readError {
            throw readError
        }
        return result.sorted { $0.createdDate > $1.createdDate }
    }

    private func coordinateIndexMutate(_ mutate: ([SavedCapture]) throws -> [SavedCapture]) throws -> [SavedCapture] {
        try ensureDirectories()
        var coordinationError: NSError?
        var mutationError: Error?
        var updated: [SavedCapture] = []

        let coordinator = NSFileCoordinator()
        coordinator.coordinate(writingItemAt: indexURL, options: .forReplacing, error: &coordinationError) { url in
            do {
                updated = try mutateIndexDirect(at: url, mutate)
            } catch {
                mutationError = error
            }
        }
        if coordinationError != nil {
            updated = try mutateIndexDirect(at: indexURL, mutate)
        } else if let mutationError {
            throw mutationError
        }
        return updated
    }

    private func stagingSessionDirectory(for uploadId: String) throws -> URL {
        let safeID = Self.sanitizeIdentifier(uploadId)
        guard !safeID.isEmpty else { throw CaptureStoreError.invalidUploadID }
        return stagingDirectoryURL.appendingPathComponent(safeID, isDirectory: true)
    }

    public func startUpload(
        uploadId: String,
        id: String,
        title: String,
        url: String,
        filename: String,
        mimeType: String,
        format: String,
        width: Int,
        height: Int,
        createdAt: String,
        totalChunks: Int,
        thumbnailBase64: String?
    ) throws {
        try ensureDirectories()
        let sessionDir = try stagingSessionDirectory(for: uploadId)
        if fileManager.fileExists(atPath: sessionDir.path) {
            try fileManager.removeItem(at: sessionDir)
        }
        try fileManager.createDirectory(at: sessionDir, withIntermediateDirectories: true)

        var hasThumbnail = false
        if let thumbnailBase64, !thumbnailBase64.isEmpty,
           let thumbData = Data(base64Encoded: thumbnailBase64) {
            let thumbURL = sessionDir.appendingPathComponent("thumb.jpg", isDirectory: false)
            try thumbData.write(to: thumbURL, options: .atomic)
            hasThumbnail = true
        }

        let payloadURL = sessionDir.appendingPathComponent("payload.part", isDirectory: false)
        fileManager.createFile(atPath: payloadURL.path, contents: Data())

        let safeCaptureID = Self.sanitizeIdentifier(id)
        let metadata = StagingMetadata(
            uploadId: Self.sanitizeIdentifier(uploadId),
            id: safeCaptureID.isEmpty ? UUID().uuidString : safeCaptureID,
            title: title.isEmpty ? "Capture" : title,
            url: url,
            filename: URL(fileURLWithPath: filename).lastPathComponent,
            mimeType: mimeType.isEmpty ? "image/png" : mimeType,
            format: format.isEmpty ? "png" : format.lowercased(),
            width: max(0, width),
            height: max(0, height),
            createdAt: createdAt.isEmpty ? ISO8601DateFormatter().string(from: Date()) : createdAt,
            totalChunks: max(1, totalChunks),
            receivedChunks: 0,
            hasThumbnail: hasThumbnail
        )
        let metaURL = sessionDir.appendingPathComponent("meta.json", isDirectory: false)
        try encoder.encode(metadata).write(to: metaURL, options: .atomic)
    }

    public func appendChunk(uploadId: String, index: Int, dataBase64: String) throws {
        let sessionDir = try stagingSessionDirectory(for: uploadId)
        let metaURL = sessionDir.appendingPathComponent("meta.json", isDirectory: false)
        let payloadURL = sessionDir.appendingPathComponent("payload.part", isDirectory: false)
        guard fileManager.fileExists(atPath: metaURL.path),
              fileManager.fileExists(atPath: payloadURL.path) else {
            throw CaptureStoreError.missingUploadSession
        }

        var metadata = try decoder.decode(StagingMetadata.self, from: Data(contentsOf: metaURL))
        guard index == metadata.receivedChunks else {
            throw CaptureStoreError.invalidChunkIndex(expected: metadata.receivedChunks, actual: index)
        }
        guard let chunkData = Data(base64Encoded: dataBase64) else {
            throw CaptureStoreError.invalidBase64Payload
        }

        let handle = try FileHandle(forWritingTo: payloadURL)
        defer { try? handle.close() }
        try handle.seekToEnd()
        try handle.write(contentsOf: chunkData)

        metadata.receivedChunks += 1
        try encoder.encode(metadata).write(to: metaURL, options: .atomic)
    }

    public func finishUpload(uploadId: String, historyLimit: Int = 25) throws -> SavedCapture {
        let sessionDir = try stagingSessionDirectory(for: uploadId)
        let metaURL = sessionDir.appendingPathComponent("meta.json", isDirectory: false)
        let payloadURL = sessionDir.appendingPathComponent("payload.part", isDirectory: false)
        guard fileManager.fileExists(atPath: metaURL.path),
              fileManager.fileExists(atPath: payloadURL.path) else {
            throw CaptureStoreError.missingUploadSession
        }

        let metadata = try decoder.decode(StagingMetadata.self, from: Data(contentsOf: metaURL))
        guard metadata.receivedChunks == metadata.totalChunks else {
            throw CaptureStoreError.incompleteUpload(expected: metadata.totalChunks, received: metadata.receivedChunks)
        }

        let ext = Self.sanitizeFileExtension(format: metadata.format, filename: metadata.filename)
        let diskFileName = "\(metadata.id).\(ext)"
        let destinationFileURL = filesDirectoryURL.appendingPathComponent(diskFileName, isDirectory: false)
        if fileManager.fileExists(atPath: destinationFileURL.path) {
            try fileManager.removeItem(at: destinationFileURL)
        }
        try fileManager.moveItem(at: payloadURL, to: destinationFileURL)

        var diskThumbName: String?
        if metadata.hasThumbnail {
            let stagedThumb = sessionDir.appendingPathComponent("thumb.jpg", isDirectory: false)
            if fileManager.fileExists(atPath: stagedThumb.path) {
                let thumbName = "\(metadata.id)-thumb.jpg"
                let destinationThumbURL = thumbsDirectoryURL.appendingPathComponent(thumbName, isDirectory: false)
                if fileManager.fileExists(atPath: destinationThumbURL.path) {
                    try fileManager.removeItem(at: destinationThumbURL)
                }
                try fileManager.moveItem(at: stagedThumb, to: destinationThumbURL)
                diskThumbName = thumbName
            }
        }

        let fileAttrs = try fileManager.attributesOfItem(atPath: destinationFileURL.path)
        let byteSize = (fileAttrs[.size] as? NSNumber)?.intValue ?? 0

        let saved = SavedCapture(
            id: metadata.id,
            title: metadata.title,
            url: metadata.url,
            filename: metadata.filename.isEmpty ? diskFileName : metadata.filename,
            mimeType: metadata.mimeType,
            format: metadata.format,
            width: metadata.width,
            height: metadata.height,
            byteSize: byteSize,
            createdAt: metadata.createdAt,
            fileNameOnDisk: diskFileName,
            thumbnailNameOnDisk: diskThumbName
        )

        var removedCaptures: [SavedCapture] = []
        _ = try coordinateIndexMutate { existing in
            var filtered = existing.filter { $0.id != saved.id }
            filtered.insert(saved, at: 0)
            filtered.sort { $0.createdDate > $1.createdDate }
            let limit = max(1, historyLimit)
            if filtered.count > limit {
                removedCaptures = Array(filtered.dropFirst(limit))
                filtered = Array(filtered.prefix(limit))
            }
            return filtered
        }

        for stale in removedCaptures {
            removeDiskArtifacts(for: stale)
        }
        try? fileManager.removeItem(at: sessionDir)
        return saved
    }

    public func abortUpload(uploadId: String) {
        guard let sessionDir = try? stagingSessionDirectory(for: uploadId) else { return }
        try? fileManager.removeItem(at: sessionDir)
    }

    public func listCaptures() throws -> [SavedCapture] {
        try coordinateIndexRead()
    }

    public func deleteCapture(id: String) throws {
        var removed: SavedCapture?
        _ = try coordinateIndexMutate { existing in
            removed = existing.first { $0.id == id }
            return existing.filter { $0.id != id }
        }
        if let removed {
            removeDiskArtifacts(for: removed)
        }
    }

    public func fileURL(for capture: SavedCapture) -> URL {
        filesDirectoryURL.appendingPathComponent(capture.fileNameOnDisk, isDirectory: false)
    }

    public func thumbnailURL(for capture: SavedCapture) -> URL? {
        guard let thumb = capture.thumbnailNameOnDisk else { return nil }
        let url = thumbsDirectoryURL.appendingPathComponent(thumb, isDirectory: false)
        return fileManager.fileExists(atPath: url.path) ? url : nil
    }

    private func removeDiskArtifacts(for capture: SavedCapture) {
        let file = filesDirectoryURL.appendingPathComponent(capture.fileNameOnDisk, isDirectory: false)
        try? fileManager.removeItem(at: file)
        if let thumb = capture.thumbnailNameOnDisk {
            let thumbFile = thumbsDirectoryURL.appendingPathComponent(thumb, isDirectory: false)
            try? fileManager.removeItem(at: thumbFile)
        }
    }
}
