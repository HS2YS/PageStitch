import SwiftUI

struct PrivacyView: View {
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                headerCard

                VStack(spacing: 12) {
                    privacyRow(
                        icon: "cpu",
                        title: "privacy.localTitle",
                        body: "privacy.localBody"
                    )
                    privacyRow(
                        icon: "externaldrive.badge.checkmark",
                        title: "privacy.storageTitle",
                        body: "privacy.storageBody"
                    )
                    privacyRow(
                        icon: "eye.slash.fill",
                        title: "privacy.noTrackingTitle",
                        body: "privacy.noTrackingBody"
                    )
                }

                aboutCard
            }
            .padding(20)
            .frame(maxWidth: 760)
            .frame(maxWidth: .infinity)
        }
        .navigationTitle("tab.privacy")
    }

    private var headerCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            Image(systemName: "hand.raised.fill")
                .font(.system(size: 34, weight: .semibold))
                .foregroundStyle(.white)
                .frame(width: 60, height: 60)
                .background(PageStitchPalette.brandGradient, in: RoundedRectangle(cornerRadius: 16, style: .continuous))

            Text("privacy.headline")
                .font(.title2.bold())
            Text("privacy.intro")
                .font(.subheadline)
                .foregroundStyle(.secondary)
                .fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(20)
        .pageStitchGlassCard(cornerRadius: 22)
    }

    private func privacyRow(icon: String, title: LocalizedStringKey, body: LocalizedStringKey) -> some View {
        HStack(alignment: .top, spacing: 14) {
            Image(systemName: icon)
                .font(.title3.weight(.semibold))
                .foregroundStyle(PageStitchPalette.violet)
                .frame(width: 38, height: 38)
                .background(PageStitchPalette.violet.opacity(0.14), in: RoundedRectangle(cornerRadius: 11, style: .continuous))

            VStack(alignment: .leading, spacing: 4) {
                Text(title)
                    .font(.headline)
                Text(body)
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
            Spacer(minLength: 0)
        }
        .padding(16)
        .pageStitchGlassCard(cornerRadius: 18)
    }

    private var aboutCard: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Text("privacy.version")
                    .foregroundStyle(.secondary)
                Spacer()
                Text(PageStitchConfig.appVersion)
                    .fontWeight(.semibold)
            }
            Divider()
            HStack {
                Text("privacy.license")
                    .foregroundStyle(.secondary)
                Spacer()
                Text("MIT")
                    .fontWeight(.semibold)
            }
        }
        .font(.subheadline)
        .padding(16)
        .pageStitchGlassCard(cornerRadius: 18)
    }
}
