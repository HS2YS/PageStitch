import SwiftUI

struct SettingsView: View {
    @Environment(AppModel.self) private var appModel

    private var formatBinding: Binding<String> {
        Binding(
            get: { appModel.settings.format },
            set: { value in update { $0.format = value } }
        )
    }

    private var qualityBinding: Binding<Double> {
        Binding(
            get: { appModel.settings.jpegQuality },
            set: { value in update { $0.jpegQuality = value } }
        )
    }

    private var filenameBinding: Binding<String> {
        Binding(
            get: { appModel.settings.fileNameTemplate },
            set: { value in update { $0.fileNameTemplate = value } }
        )
    }

    private var pdfFormatBinding: Binding<String> {
        Binding(
            get: { appModel.settings.pdfFormat },
            set: { value in update { $0.pdfFormat = value } }
        )
    }

    private var pdfOrientationBinding: Binding<String> {
        Binding(
            get: { appModel.settings.pdfOrientation },
            set: { value in update { $0.pdfOrientation = value } }
        )
    }

    private var pdfMetadataBinding: Binding<Bool> {
        Binding(
            get: { appModel.settings.pdfMetadata },
            set: { value in update { $0.pdfMetadata = value } }
        )
    }

    private var captureDelayBinding: Binding<Int> {
        Binding(
            get: { appModel.settings.captureDelay },
            set: { value in update { $0.captureDelay = value } }
        )
    }

    private var keepHistoryBinding: Binding<Int> {
        Binding(
            get: { appModel.settings.keepHistory },
            set: { value in update { $0.keepHistory = value } }
        )
    }

    private var themeBinding: Binding<String> {
        Binding(
            get: { appModel.settings.theme },
            set: { value in update { $0.theme = value } }
        )
    }

    private var toolbarActionBinding: Binding<String> {
        Binding(
            get: { appModel.settings.toolbarAction },
            set: { value in update { $0.toolbarAction = value } }
        )
    }

    var body: some View {
        Form {
            Section {
                Picker("settings.defaultFormat", selection: formatBinding) {
                    Text("PNG").tag("png")
                    Text("JPEG").tag("jpeg")
                    Text("PDF").tag("pdf")
                }

                VStack(alignment: .leading, spacing: 6) {
                    HStack {
                        Text("settings.quality")
                        Spacer()
                        Text("\(Int(round(appModel.settings.jpegQuality * 100)))%")
                            .foregroundStyle(.secondary)
                    }
                    Slider(value: qualityBinding, in: 0.5...1.0, step: 0.02)
                }

                TextField("settings.filenameTemplate", text: filenameBinding)
                    .autocorrectionDisabled()
                Text("settings.filenameHint")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            } header: {
                Text("settings.exportSection")
            }

            Section {
                Picker("settings.pdfPaper", selection: pdfFormatBinding) {
                    Text("A4").tag("a4")
                    Text("Letter").tag("letter")
                }
                Picker("settings.pdfOrientation", selection: pdfOrientationBinding) {
                    Text("settings.portrait").tag("portrait")
                    Text("settings.landscape").tag("landscape")
                }
                Toggle("settings.pdfMetadata", isOn: pdfMetadataBinding)
            } header: {
                Text("settings.pdfSection")
            }

            Section {
                Picker("settings.captureDelay", selection: captureDelayBinding) {
                    Text("settings.delayFast").tag(300)
                    Text("settings.delayBalanced").tag(450)
                    Text("settings.delayLazy").tag(800)
                }

                Picker("settings.keepHistory", selection: keepHistoryBinding) {
                    Text("3").tag(3)
                    Text("10").tag(10)
                    Text("25").tag(25)
                    Text("50").tag(50)
                }

                #if os(macOS)
                Picker("settings.toolbarAction", selection: toolbarActionBinding) {
                    Text("settings.toolbarCapture").tag("capture")
                    Text("settings.toolbarMenu").tag("menu")
                }
                #endif

                Picker("settings.appearance", selection: themeBinding) {
                    Text("settings.themeSystem").tag("system")
                    Text("settings.themeLight").tag("light")
                    Text("settings.themeDark").tag("dark")
                }
            } header: {
                Text("settings.captureSection")
            } footer: {
                Text("settings.syncFooter")
            }
        }
        .formStyle(.grouped)
        .navigationTitle("tab.settings")
        .onAppear {
            appModel.reloadSettings()
        }
    }

    private func update(_ mutate: (inout PageStitchSettings) -> Void) {
        var next = appModel.settings
        mutate(&next)
        appModel.saveSettings(next)
    }
}
