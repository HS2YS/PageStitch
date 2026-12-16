import Foundation

public struct SavedCapture: Codable, Identifiable, Hashable, Sendable {
    public let id: String
    public let title: String
    public let url: String
    public let filename: String
    public let mimeType: String
    public let format: String
    public let width: Int
    public let height: Int
    public let byteSize: Int
    public let createdAt: String
    public let fileNameOnDisk: String
    public let thumbnailNameOnDisk: String?

    public init(
        id: String,
        title: String,
        url: String,
        filename: String,
        mimeType: String,
        format: String,
        width: Int,
        height: Int,
        byteSize: Int,
        createdAt: String,
        fileNameOnDisk: String,
        thumbnailNameOnDisk: String?
    ) {
        self.id = id
        self.title = title
        self.url = url
        self.filename = filename
        self.mimeType = mimeType
        self.format = format
        self.width = width
        self.height = height
        self.byteSize = byteSize
        self.createdAt = createdAt
        self.fileNameOnDisk = fileNameOnDisk
        self.thumbnailNameOnDisk = thumbnailNameOnDisk
    }

    public var isPDF: Bool {
        format.lowercased() == "pdf" || mimeType.lowercased() == "application/pdf"
    }

    public var hostDisplay: String {
        guard let parsed = URL(string: url), let host = parsed.host, !host.isEmpty else {
            return "Local"
        }
        return host.replacingOccurrences(of: "^www\\.", with: "", options: .regularExpression)
    }

    public var createdDate: Date {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let date = formatter.date(from: createdAt) {
            return date
        }
        let fallback = ISO8601DateFormatter()
        return fallback.date(from: createdAt) ?? Date()
    }

    public func toDictionary() -> [String: Any] {
        var dict: [String: Any] = [
            "id": id,
            "title": title,
            "url": url,
            "filename": filename,
            "mimeType": mimeType,
            "format": format,
            "width": width,
            "height": height,
            "byteSize": byteSize,
            "createdAt": createdAt
        ]
        if let thumbnailNameOnDisk {
            dict["thumbnailNameOnDisk"] = thumbnailNameOnDisk
        }
        return dict
    }
}
