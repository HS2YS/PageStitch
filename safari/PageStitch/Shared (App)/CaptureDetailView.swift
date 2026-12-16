import PDFKit
import SwiftUI
#if os(iOS)
import UIKit
#elseif os(macOS)
import AppKit
#endif

struct CaptureDetailView: View {
    @Environment(AppModel.self) private var appModel
    @Environment(\.dismiss) private var dismiss
    @Environment(\.openURL) private var openURL

    let capture: SavedCapture
    @State private var confirmDelete = false
    @State private var scale: CGFloat = 1.0

    private var fileURL: URL {
        appModel.fileURL(for: capture)
    }

    var body: some View {
        VStack(spacing: 0) {
            if capture.isPDF {
                PDFDocumentPreview(url: fileURL)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                imagePreview
            }
            metadataFooter
        }
        .navigationTitle(capture.title)
        #if os(iOS)
        .navigationBarTitleDisplayMode(.inline)
        #endif
        .toolbar {
            ToolbarItemGroup(placement: .automatic) {
                if FileManager.default.fileExists(atPath: fileURL.path) {
                    ShareLink(item: fileURL) {
                        Label("captures.share", systemImage: "square.and.arrow.up")
                    }
                }
                if let sourceURL = URL(string: capture.url),
                   ["http", "https"].contains(sourceURL.scheme?.lowercased() ?? "") {
                    Button {
                        openURL(sourceURL)
                    } label: {
                        Label("captures.openSource", systemImage: "safari")
                    }
                }
                Button(role: .destructive) {
                    confirmDelete = true
                } label: {
                    Label("captures.delete", systemImage: "trash")
                }
            }
        }
        .confirmationDialog("captures.deleteConfirm", isPresented: $confirmDelete, titleVisibility: .visible) {
            Button("captures.delete", role: .destructive) {
                appModel.deleteCapture(capture)
                dismiss()
            }
            Button("common.cancel", role: .cancel) {}
        }
    }

    private var imagePreview: some View {
        ScrollView([.horizontal, .vertical]) {
            if let image = loadFullImage() {
                image
                    .resizable()
                    .aspectRatio(contentMode: .fit)
                    .scaleEffect(scale)
                    .padding(20)
                    .gesture(
                        MagnifyGesture()
                            .onChanged { value in
                                scale = min(4.0, max(0.5, value.magnification))
                            }
                    )
            } else {
                ContentUnavailableView("captures.unavailable", systemImage: "exclamationmark.triangle")
                    .padding(40)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }

    private var metadataFooter: some View {
        HStack(spacing: 16) {
            Label("\(capture.width) × \(capture.height)", systemImage: "aspectratio")
            Label(capture.format.uppercased(), systemImage: "doc")
            Label(
                ByteCountFormatter.string(fromByteCount: Int64(capture.byteSize), countStyle: .file),
                systemImage: "internaldrive"
            )
            Spacer()
            Text(capture.hostDisplay)
                .foregroundStyle(.secondary)
                .lineLimit(1)
        }
        .font(.caption)
        .padding(.horizontal, 18)
        .padding(.vertical, 12)
        .background(.ultraThinMaterial)
    }

    private func loadFullImage() -> Image? {
        #if os(iOS)
        guard let uiImage = UIImage(contentsOfFile: fileURL.path) else { return nil }
        return Image(uiImage: uiImage)
        #elseif os(macOS)
        guard let nsImage = NSImage(contentsOfFile: fileURL.path) else { return nil }
        return Image(nsImage: nsImage)
        #endif
    }
}

#if os(iOS)
private struct PDFDocumentPreview: UIViewRepresentable {
    let url: URL

    func makeUIView(context: Context) -> PDFView {
        let view = PDFView()
        view.autoScales = true
        view.document = PDFDocument(url: url)
        return view
    }

    func updateUIView(_ uiView: PDFView, context: Context) {
        if uiView.document?.documentURL != url {
            uiView.document = PDFDocument(url: url)
        }
    }
}
#elseif os(macOS)
private struct PDFDocumentPreview: NSViewRepresentable {
    let url: URL

    func makeNSView(context: Context) -> PDFView {
        let view = PDFView()
        view.autoScales = true
        view.document = PDFDocument(url: url)
        return view
    }

    func updateNSView(_ nsView: PDFView, context: Context) {
        if nsView.document?.documentURL != url {
            nsView.document = PDFDocument(url: url)
        }
    }
}
#endif
