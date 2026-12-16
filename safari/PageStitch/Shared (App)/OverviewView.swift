import SwiftUI
#if os(iOS)
import UIKit
#endif

struct OverviewView: View {
    @Environment(AppModel.self) private var appModel
    @Environment(\.openURL) private var openURL

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                heroCard
                extensionSetupCard
                capabilitiesSection
                #if os(macOS)
                shortcutsCard
                #endif
            }
            .padding(.horizontal, 20)
            .padding(.vertical, 20)
            .frame(maxWidth: 820)
            .frame(maxWidth: .infinity)
        }
        .background(backgroundAura)
        .navigationTitle("PageStitch")
        .toolbar {
            ToolbarItem(placement: .automatic) {
                Button {
                    Task { await appModel.refreshAll() }
                } label: {
                    Image(systemName: "arrow.clockwise")
                }
                .accessibilityLabel("overview.refresh")
            }
        }
    }

    private var backgroundAura: some View {
        ZStack(alignment: .topTrailing) {
            Color.clear
            Circle()
                .fill(PageStitchPalette.violet.opacity(0.14))
                .frame(width: 340, height: 340)
                .blur(radius: 90)
                .offset(x: 90, y: -120)
            Circle()
                .fill(PageStitchPalette.cyan.opacity(0.1))
                .frame(width: 280, height: 280)
                .blur(radius: 90)
                .offset(x: -140, y: 240)
        }
        .ignoresSafeArea()
    }

    private var heroCard: some View {
        HStack(alignment: .center, spacing: 16) {
            Image("LargeIcon")
                .resizable()
                .aspectRatio(contentMode: .fit)
                .frame(width: 72, height: 72)
                .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
                .shadow(color: PageStitchPalette.violet.opacity(0.28), radius: 14, y: 6)

            VStack(alignment: .leading, spacing: 6) {
                Text("PageStitch")
                    .font(.title.bold())
                Text("overview.subtitle")
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                    .fixedSize(horizontal: false, vertical: true)

                Label("overview.localBadge", systemImage: "lock.shield.fill")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(PageStitchPalette.cyan)
                    .padding(.top, 2)
            }
            Spacer(minLength: 0)
        }
        .padding(20)
        .pageStitchGlassCard(cornerRadius: 24)
    }

    private var extensionSetupCard: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack {
                Label("overview.safariTitle", systemImage: "safari.fill")
                    .font(.headline)
                Spacer()
                if appModel.extensionState == .enabled || appModel.extensionState == .disabled {
                    statusBadge
                }
            }

            #if os(macOS)
            Text(macStatusDescription)
                .font(.subheadline)
                .foregroundStyle(.secondary)

            PageStitchGlassGroup(spacing: 12) {
                HStack(spacing: 12) {
                    Button {
                        appModel.openSafariExtensionPreferences()
                    } label: {
                        Label("overview.openSafariSettings", systemImage: "gearshape.fill")
                    }
                    .pageStitchProminentButton()
                    .controlSize(.large)

                    Button {
                        Task { await appModel.refreshExtensionStatus() }
                    } label: {
                        Text("overview.checkStatus")
                    }
                    .pageStitchSecondaryButton()
                    .controlSize(.large)
                }
            }
            #else
            VStack(alignment: .leading, spacing: 10) {
                setupStep(number: "1", text: "overview.iosStep1")
                setupStep(number: "2", text: "overview.iosStep2")
                setupStep(number: "3", text: "overview.iosStep3")
            }

            PageStitchGlassGroup(spacing: 10) {
                VStack(spacing: 10) {
                    Button {
                        appModel.openSafariExtensionPreferences()
                    } label: {
                        Label("overview.openSafariSettings", systemImage: "gearshape.fill")
                            .lineLimit(1)
                            .frame(maxWidth: .infinity)
                    }
                    .pageStitchProminentButton()
                    .controlSize(.large)

                    Button {
                        if let url = URL(string: "https://example.com") {
                            openURL(url)
                        }
                    } label: {
                        Label("overview.openSafari", systemImage: "safari")
                            .lineLimit(1)
                            .frame(maxWidth: .infinity)
                    }
                    .pageStitchSecondaryButton()
                    .controlSize(.large)
                }
            }
            #endif
        }
        .padding(20)
        .pageStitchGlassCard(cornerRadius: 22)
    }

    private var statusBadge: some View {
        let (title, color, icon): (LocalizedStringKey, Color, String) = switch appModel.extensionState {
        case .enabled:
            ("overview.statusEnabled", .green, "checkmark.circle.fill")
        case .disabled:
            ("overview.statusDisabled", .orange, "exclamationmark.circle.fill")
        case .unknown, .unavailable:
            ("overview.statusChecking", .secondary, "questionmark.circle")
        }

        return Label(title, systemImage: icon)
            .font(.caption.weight(.semibold))
            .foregroundStyle(color)
            .padding(.horizontal, 10)
            .padding(.vertical, 5)
            .background(color.opacity(0.14), in: Capsule())
    }

    #if os(macOS)
    private var macStatusDescription: LocalizedStringKey {
        switch appModel.extensionState {
        case .enabled:
            return "overview.macEnabledBody"
        case .disabled:
            return "overview.macDisabledBody"
        case .unknown, .unavailable:
            return "overview.macFallbackBody"
        }
    }

    private var shortcutsCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            Label("overview.shortcutsTitle", systemImage: "command")
                .font(.headline)

            HStack {
                Text("overview.shortcutFull")
                Spacer()
                Text("⌥ ⇧ P")
                    .font(.system(.callout, design: .monospaced).weight(.semibold))
                    .padding(.horizontal, 10)
                    .padding(.vertical, 4)
                    .background(.quaternary, in: RoundedRectangle(cornerRadius: 8, style: .continuous))
            }

            Divider()

            HStack {
                Text("overview.shortcutVisible")
                Spacer()
                Text("⌥ ⇧ V")
                    .font(.system(.callout, design: .monospaced).weight(.semibold))
                    .padding(.horizontal, 10)
                    .padding(.vertical, 4)
                    .background(.quaternary, in: RoundedRectangle(cornerRadius: 8, style: .continuous))
            }
        }
        .padding(20)
        .pageStitchGlassCard(cornerRadius: 20)
    }
    #endif

    private func setupStep(number: String, text: LocalizedStringKey) -> some View {
        HStack(alignment: .top, spacing: 12) {
            Text(number)
                .font(.caption.bold())
                .foregroundStyle(.white)
                .frame(width: 24, height: 24)
                .background(PageStitchPalette.brandGradient, in: Circle())
            Text(text)
                .font(.subheadline)
                .foregroundStyle(.secondary)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    private var capabilitiesSection: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("overview.featuresTitle")
                .font(.headline)
                .padding(.horizontal, 4)

            LazyVGrid(columns: [GridItem(.adaptive(minimum: 220), spacing: 12)], spacing: 12) {
                featureTile(
                    icon: "doc.plaintext.fill",
                    title: "overview.featureFullTitle",
                    body: "overview.featureFullBody"
                )
                featureTile(
                    icon: "pencil.and.outline",
                    title: "overview.featureEditorTitle",
                    body: "overview.featureEditorBody"
                )
                featureTile(
                    icon: "square.and.arrow.up.fill",
                    title: "overview.featureExportTitle",
                    body: "overview.featureExportBody"
                )
            }
        }
    }

    private func featureTile(icon: String, title: LocalizedStringKey, body: LocalizedStringKey) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Image(systemName: icon)
                .font(.title3.weight(.semibold))
                .foregroundStyle(PageStitchPalette.violet)
                .frame(width: 36, height: 36)
                .background(PageStitchPalette.violet.opacity(0.14), in: RoundedRectangle(cornerRadius: 10, style: .continuous))

            Text(title)
                .font(.subheadline.weight(.semibold))
            Text(body)
                .font(.caption)
                .foregroundStyle(.secondary)
                .fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(16)
        .pageStitchGlassCard(cornerRadius: 18)
    }
}
