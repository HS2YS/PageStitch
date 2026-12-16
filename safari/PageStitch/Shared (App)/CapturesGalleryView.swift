import ImageIO
import SwiftUI
#if os(iOS)
import UIKit
#elseif os(macOS)
import AppKit
#endif

struct CapturesGalleryView: View {
    @Environment(AppModel.self) private var appModel
    @State private var selectedCapture: SavedCapture?

    private let columns = [GridItem(.adaptive(minimum: 220, maximum: 340), spacing: 14)]

    var body: some View {
        Group {
            if appModel.captures.isEmpty {
                emptyState
            } else {
                ScrollView {
                    VStack(alignment: .leading, spacing: 14) {
                        storageHeader
                        LazyVGrid(columns: columns, spacing: 14) {
                            ForEach(appModel.captures) { capture in
                                NavigationLink(value: capture) {
                                    CaptureCardView(
                                        capture: capture,
                                        thumbnailURL: appModel.thumbnailURL(for: capture),
                                        fileURL: appModel.fileURL(for: capture)
                                    )
                                }
                                .buttonStyle(.plain)
                                .contextMenu {
                                    ShareLink(item: appModel.fileURL(for: capture)) {
                                        Label("captures.share", systemImage: "square.and.arrow.up")
                                    }
                                    Button(role: .destructive) {
                                        appModel.deleteCapture(capture)
                                    } label: {
                                        Label("captures.delete", systemImage: "trash")
                                    }
                                }
                            }
                        }
                    }
                    .padding(20)
                }
            }
        }
        .navigationTitle("tab.captures")
        .navigationDestination(for: SavedCapture.self) { capture in
            CaptureDetailView(capture: capture)
        }
        .toolbar {
            ToolbarItem(placement: .automatic) {
                Button {
                    appModel.reloadCaptures()
                } label: {
                    Image(systemName: "arrow.clockwise")
                }
                .accessibilityLabel("overview.refresh")
            }
        }
        .onAppear {
            appModel.reloadCaptures()
        }
    }

    private var storageHeader: some View {
        HStack {
            Text("\(appModel.captures.count) · \(appModel.formattedStorageSize)")
                .font(.caption.weight(.medium))
                .foregroundStyle(.secondary)
            Spacer()
        }
    }

    private var emptyState: some View {
        ContentUnavailableView {
            Label("captures.emptyTitle", systemImage: "photo.on.rectangle.angled")
        } description: {
            Text("captures.emptyBody")
        }
        .padding(24)
    }
}

private struct CaptureCardView: View {
    let capture: SavedCapture
    let thumbnailURL: URL?
    let fileURL: URL

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            ZStack(alignment: .bottomTrailing) {
                CaptureThumbnailImage(thumbnailURL: thumbnailURL, fileURL: fileURL, isPDF: capture.isPDF)
                    .frame(height: 150)
                    .frame(maxWidth: .infinity)
                    .clipped()

                Text(capture.format.uppercased())
                    .font(.caption2.bold())
                    .foregroundStyle(.white)
                    .padding(.horizontal, 8)
                    .padding(.vertical, 3)
                    .background(.black.opacity(0.65), in: Capsule())
                    .padding(10)
            }

            VStack(alignment: .leading, spacing: 4) {
                Text(capture.title)
                    .font(.subheadline.weight(.semibold))
                    .lineLimit(1)
                Text(capture.hostDisplay)
                    .font(.caption)
                    .foregroundStyle(.secondary)
                    .lineLimit(1)
                Text("\(capture.width) × \(capture.height) · \(ByteCountFormatter.string(fromByteCount: Int64(capture.byteSize), countStyle: .file))")
                    .font(.caption2)
                    .foregroundStyle(.tertiary)
                    .lineLimit(1)
            }
            .padding(12)
        }
        .pageStitchGlassCard(cornerRadius: 18, interactive: true)
    }
}

private struct CaptureThumbnailImage: View {
    let thumbnailURL: URL?
    let fileURL: URL
    let isPDF: Bool

    @State private var loadedImage: Image?

    var body: some View {
        ZStack {
            Color.secondary.opacity(0.1)
            if let loadedImage {
                loadedImage
                    .resizable()
                    .aspectRatio(contentMode: .fill)
            } else {
                Image(systemName: isPDF ? "doc.richtext" : "photo")
                    .font(.largeTitle)
                    .foregroundStyle(.secondary)
            }
        }
        .task(id: thumbnailURL?.path ?? fileURL.path) {
            loadedImage = loadPreviewImage()
        }
    }

    private func loadPreviewImage() -> Image? {
        let candidateURL = thumbnailURL ?? (isPDF ? nil : fileURL)
        guard let url = candidateURL,
              let source = CGImageSourceCreateWithURL(url as CFURL, nil) else {
            return nil
        }
        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceThumbnailMaxPixelSize: 640,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceShouldCacheImmediately: false
        ]
        guard let cgImage = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary) else {
            return nil
        }
        #if os(iOS)
        return Image(uiImage: UIImage(cgImage: cgImage))
        #elseif os(macOS)
        return Image(nsImage: NSImage(cgImage: cgImage, size: NSSize(width: cgImage.width, height: cgImage.height)))
        #endif
    }
}
