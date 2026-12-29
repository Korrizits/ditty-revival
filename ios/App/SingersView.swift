import SwiftUI
import UniformTypeIdentifiers

// The app ships the editor and scorebook. Each voice is a one-time
// install from the creator or an archive already in Files.
@MainActor struct SingersView: View {
    let store: VoiceStore
    let done: (Bool) -> Void
    @State private var installed: Set<String>
    @State private var current: Task<Void, Never>?
    @State private var importing: VoicePack?
    @State private var picker = false
    @State private var progress: Double = 0
    @State private var status = ""
    @State private var problem = ""
    @State private var changed = false
    private let accent = Color(red: 0.76, green: 0.08, blue: 0.28)
    private let bodyColor = Color(uiColor: .darkGray)
    private var missing: [VoicePack] { store.packs.filter { !installed.contains($0.id) } }

    init(store: VoiceStore, done: @escaping (Bool) -> Void) {
        self.store = store
        self.done = done
        _installed = State(initialValue: Set(store.packs.filter(store.ready).map(\.id)))
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 22) {
                    VStack(alignment: .leading, spacing: 12) {
                        Image(systemName: "waveform")
                            .font(.largeTitle.bold())
                            .accessibilityHidden(true)
                        Text(missing.isEmpty ? "Ready to sing" : "Choose your singers")
                            .font(.title.bold())
                        Text("Ditty makes the music, vocals and video right on your iPhone. Your words and recordings stay here.")
                        if !missing.isEmpty {
                            Text("Install once, then sing offline. Allow 1.2 GB of free space during setup.")
                                .font(.subheadline.weight(.medium))
                        }
                    }
                    .foregroundStyle(.white)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(20)
                    .background(LinearGradient(colors: [accent, Color(red: 0.76, green: 0.11, blue: 0.42)],
                                               startPoint: .topLeading, endPoint: .bottomTrailing),
                                in: RoundedRectangle(cornerRadius: 18))
                    if current != nil {
                        VStack(alignment: .leading, spacing: 10) {
                            ProgressView(value: progress)
                            Text(status).font(.subheadline.monospacedDigit())
                            Button("Cancel", role: .cancel) { current?.cancel() }
                        }
                    } else if missing.count > 1 {
                        Button {
                            install(missing)
                        } label: {
                            Text("Install all voices  ·  \(megabytes(missing)) MB")
                                .font(.headline).frame(maxWidth: .infinity).padding(.vertical, 7)
                        }
                        .buttonStyle(.borderedProminent)
                    }
                    if !problem.isEmpty {
                        Text(problem).font(.callout).foregroundStyle(.red)
                    }
                    ForEach(store.packs) { pack in
                        details(pack)
                        Divider()
                    }
                    Text("Use these voices for personal, noncommercial projects. Keep the voice credits on shared work. Follow each creator’s terms.")
                        .font(.footnote).foregroundStyle(bodyColor)
                }
                .padding(.horizontal, 20).padding(.vertical, 14)
            }
            .navigationTitle("Manage Singers")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done") { done(changed) }.disabled(current != nil)
                }
            }
            .fileImporter(isPresented: $picker, allowedContentTypes: [.data], allowsMultipleSelection: true) { result in
                guard let pack = importing else { return }
                importing = nil
                switch result {
                case .success(let urls): install([pack], files: urls)
                case .failure(let error): problem = error.localizedDescription
                }
            }
            .interactiveDismissDisabled()
        }
        .tint(accent)
    }

    private func details(_ pack: VoicePack) -> some View {
        let lead = pack.id == "nishiren"
        return VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text(pack.name).font(.title3.bold())
                Spacer()
                if installed.contains(pack.id) {
                    Label("Ready", systemImage: "checkmark.circle.fill")
                        .font(.footnote.bold()).foregroundStyle(Color(red: 0, green: 0.43, blue: 0.27))
                }
            }
            Text(lead ? "Nishiren Gard by Gardanana" : "ArtSpace 02 /Aden 03 · OpenVPI vocoder")
                .font(.subheadline.weight(.medium))
            Text(lead
                 ? "Pop, R&B, Power, Falsetto, Whisper, Soprano, Español and Bright."
                 : "Tenor, Tenor ES, Baritone, Country, Opera, Rap, Spooky, Indie, Bass, Low Rap and Metallic.")
                .font(.subheadline).foregroundStyle(bodyColor)
            if lead {
                Link("Nishiren terms", destination: URL(string: "https://github.com/Gardanana/Nishiren-AI-Diffsinger/blob/main/terms-of-service.md")!)
            } else {
                Link("Aceloid 01 release", destination: URL(string: "https://utaudb.cc/vb.php?id=181")!)
                Link("OpenVPI · CC BY-NC-SA 4.0", destination: URL(string: "https://creativecommons.org/licenses/by-nc-sa/4.0/")!)
            }
            if !installed.contains(pack.id) {
                HStack(spacing: 18) {
                    Button("Install · \(megabytes([pack])) MB") { install([pack]) }
                        .buttonStyle(.bordered)
                        .accessibilityLabel("Install \(pack.name), \(megabytes([pack])) megabytes")
                    Button("From Files") { importing = pack; picker = true }
                        .accessibilityLabel("Install \(pack.name) from Files")
                }
                .disabled(current != nil)
                if !lead {
                    Text("From Files needs the original Act 4 v1.3 ZIP and the OpenVPI 2025.02 .oudep file together.")
                        .font(.caption).foregroundStyle(bodyColor)
                }
            }
        }
    }

    private func megabytes(_ packs: [VoicePack]) -> Int {
        (packs.reduce(0) { $0 + $1.bytes } + 999_999) / 1_000_000
    }

    private func install(_ packs: [VoicePack], files: [URL]? = nil) {
        guard current == nil else { return }
        problem = ""
        progress = 0
        status = files == nil ? "Contacting the creator…" : "Reading files…"
        let size = packs.reduce(0) { $0 + $1.bytes }
        current = Task {
            defer { current = nil }
            var offset = 0
            for pack in packs {
                let previous = offset
                do {
                    try await store.install(pack, files: files) { count, label in
                        Task { @MainActor in
                            progress = Double(previous + count) / Double(size)
                            status = "\(label) \(pack.name) · \(Int(progress * 100))%"
                        }
                    }
                    installed.insert(pack.id)
                    changed = true
                } catch {
                    if Task.isCancelled { return }
                    problem = "\(pack.name) · \(error.localizedDescription)"
                }
                offset += pack.bytes
            }
            if problem.isEmpty && !Task.isCancelled && missing.isEmpty { done(changed) }
        }
    }
}
