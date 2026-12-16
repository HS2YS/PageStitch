import SwiftUI

enum PageStitchPalette {
    static let violet = Color(red: 0.427, green: 0.290, blue: 1.0)
    static let cyan = Color(red: 0.071, green: 0.722, blue: 0.784)
    static let brandGradient = LinearGradient(
        colors: [
            Color(red: 0.545, green: 0.361, blue: 0.965),
            Color(red: 0.357, green: 0.271, blue: 0.941),
            Color(red: 0.071, green: 0.722, blue: 0.784)
        ],
        startPoint: .topLeading,
        endPoint: .bottomTrailing
    )
}

struct PageStitchGlassCardModifier: ViewModifier {
    var cornerRadius: CGFloat = 20
    var interactive: Bool = false

    func body(content: Content) -> some View {
        #if os(iOS)
        if #available(iOS 26, *) {
            if interactive {
                content
                    .glassEffect(.regular.interactive(), in: .rect(cornerRadius: cornerRadius))
            } else {
                content
                    .glassEffect(.regular, in: .rect(cornerRadius: cornerRadius))
            }
        } else {
            fallback(content)
        }
        #elseif os(macOS)
        if #available(macOS 26, *) {
            if interactive {
                content
                    .glassEffect(.regular.interactive(), in: .rect(cornerRadius: cornerRadius))
            } else {
                content
                    .glassEffect(.regular, in: .rect(cornerRadius: cornerRadius))
            }
        } else {
            fallback(content)
        }
        #else
        fallback(content)
        #endif
    }

    private func fallback(_ content: Content) -> some View {
        content
            .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: cornerRadius, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
                    .strokeBorder(.primary.opacity(0.08), lineWidth: 1)
            )
    }
}

struct PageStitchProminentButtonModifier: ViewModifier {
    func body(content: Content) -> some View {
        #if os(iOS)
        if #available(iOS 26, *) {
            content.buttonStyle(.glassProminent)
        } else {
            content.buttonStyle(.borderedProminent)
        }
        #elseif os(macOS)
        if #available(macOS 26, *) {
            content.buttonStyle(.glassProminent)
        } else {
            content.buttonStyle(.borderedProminent)
        }
        #else
        content.buttonStyle(.borderedProminent)
        #endif
    }
}

struct PageStitchSecondaryButtonModifier: ViewModifier {
    func body(content: Content) -> some View {
        #if os(iOS)
        if #available(iOS 26, *) {
            content.buttonStyle(.glass)
        } else {
            content.buttonStyle(.bordered)
        }
        #elseif os(macOS)
        if #available(macOS 26, *) {
            content.buttonStyle(.glass)
        } else {
            content.buttonStyle(.bordered)
        }
        #else
        content.buttonStyle(.bordered)
        #endif
    }
}

extension View {
    func pageStitchGlassCard(cornerRadius: CGFloat = 20, interactive: Bool = false) -> some View {
        modifier(PageStitchGlassCardModifier(cornerRadius: cornerRadius, interactive: interactive))
    }

    func pageStitchProminentButton() -> some View {
        modifier(PageStitchProminentButtonModifier())
    }

    func pageStitchSecondaryButton() -> some View {
        modifier(PageStitchSecondaryButtonModifier())
    }
}

struct PageStitchGlassGroup<Content: View>: View {
    let spacing: CGFloat
    @ViewBuilder let content: () -> Content

    init(spacing: CGFloat = 16, @ViewBuilder content: @escaping () -> Content) {
        self.spacing = spacing
        self.content = content
    }

    var body: some View {
        #if os(iOS)
        if #available(iOS 26, *) {
            GlassEffectContainer(spacing: spacing) {
                content()
            }
        } else {
            content()
        }
        #elseif os(macOS)
        if #available(macOS 26, *) {
            GlassEffectContainer(spacing: spacing) {
                content()
            }
        } else {
            content()
        }
        #else
        content()
        #endif
    }
}
