import SwiftUI
import OpenUI
import OpenUIIntelligentUI

@main
struct AppLessApp: App {
    var body: some Scene { WindowGroup { HomeView() } }
}

struct Screen: Identifiable {
    let id = UUID()
    let title: String
    var history: [Turn]
    var source = ""
    var state = OpenUIState([:])
    var status = ""
    var error: String?
    var loading = false
}

@MainActor
struct HomeView: View {
    @AppStorage("gatewayAddress") private var address = "http://127.0.0.1:8787"
    @Environment(\.openURL) private var openURL
    @State private var draft = ""
    @State private var path: [UUID] = []
    @State private var screens: [UUID: Screen] = [:]
    @State private var recent: [UUID] = []
    @State private var tasks: [UUID: Task<Void, Never>] = [:]
    @State private var settings = false
    @State private var editedAddress = ""
    @State private var addressError: String?

    private static let wallpaper = Bundle.main.url(forResource: "home-bg", withExtension: "jpg")
        .flatMap { UIImage(contentsOfFile: $0.path) }

    var body: some View {
        NavigationStack(path: $path) {
            List {
                Section {
                    ZStack(alignment: .bottomLeading) {
                        GeometryReader { bounds in
                            if let wallpaper = Self.wallpaper {
                                Image(uiImage: wallpaper).resizable().scaledToFill()
                                    .frame(width: bounds.size.width, height: bounds.size.height).clipped()
                            }
                        }.accessibilityHidden(true)
                        LinearGradient(colors: [.clear, .black.opacity(0.65)], startPoint: .top, endPoint: .bottom)
                        VStack(alignment: .leading, spacing: 4) {
                            Text(Date.now, format: .dateTime.weekday(.wide).month().day()).font(.headline)
                            Text("AppLess").font(.system(.largeTitle, design: .rounded).weight(.bold))
                        }.foregroundStyle(.white).padding(18)
                    }.frame(height: 180).listRowInsets(EdgeInsets())
                }
                Section {
                    HStack {
                        TextField("What do you need?", text: $draft, axis: .vertical)
                            .lineLimit(1...4).onSubmit(submit)
                        Button(action: submit) { Image(systemName: "arrow.up.circle.fill").font(.title) }
                            .buttonStyle(.borderless).disabled(draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                            .accessibilityLabel("Generate screen")
                    }
                }
                Section("Try a request") {
                    suggestion("World clock", "globe", "Show the current time in Tokyo, London and New York.")
                    suggestion("Kitchen converter", "scalemass", "Convert 350 grams into ounces and show a kitchen conversion card.")
                    Button { preview() } label: { Label("Try an offline counter", systemImage: "plus.forwardslash.minus") }
                }
                if !recent.isEmpty {
                    Section("Recent screens") {
                        ForEach(recent, id: \.self) { id in
                            if let screen = screens[id] {
                                NavigationLink(value: id) { Text(screen.title).lineLimit(2) }
                            }
                        }
                    }
                }
            }
            .navigationTitle("Home").navigationBarTitleDisplayMode(.inline)
            .toolbar {
                Button { editedAddress = address; addressError = nil; settings = true } label: {
                    Image(systemName: "slider.horizontal.3")
                }.accessibilityLabel("Gateway settings")
            }
            .navigationDestination(for: UUID.self) { id in
                if let screen = screens[id] { detail(screen) }
            }
        }
        .sheet(isPresented: $settings) {
            NavigationStack {
                Form {
                    Section("Gateway URL") {
                        TextField("https://", text: $editedAddress)
                            .textInputAutocapitalization(.never).autocorrectionDisabled().keyboardType(.URL)
                        if let addressError { Text(addressError).foregroundStyle(.red) }
                    }
                }
                .navigationTitle("Connection")
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) { Button("Cancel") { settings = false } }
                    ToolbarItem(placement: .confirmationAction) {
                        Button("Save") {
                            do {
                                _ = try Gateway.endpoint(editedAddress)
                                address = editedAddress.trimmingCharacters(in: .whitespacesAndNewlines)
                                settings = false
                            } catch { addressError = error.localizedDescription }
                        }
                    }
                }
            }.presentationDetents([.medium])
        }
    }

    private func suggestion(_ title: String, _ icon: String, _ request: String) -> some View {
        Button { start(request) } label: { Label(title, systemImage: icon) }
    }

    private func submit() {
        let request = draft.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !request.isEmpty else { return }
        draft = ""
        start(request)
    }

    private func show(_ screen: Screen) {
        screens[screen.id] = screen
        recent.insert(screen.id, at: 0)
        path.append(screen.id)
    }

    private func preview() {
        let source = """
        root = Col([Title("Counter", "xl"), Card([Text("Count: " + $n, "lg"), Row([Button("Add one", @Set($n, $n + 1)), Button("Reset", @Set($n, 0), "outline")])])], 3)
        $n = 0
        """
        show(Screen(title: "Offline counter", history: [], source: source))
    }

    private func start(_ request: String, context: String = "", parent: Screen? = nil) {
        var history = parent?.history ?? []
        if let parent { history.append(Turn(role: "assistant", content: parent.source)) }
        history.append(Turn(role: "user", content: request + context))
        let screen = Screen(title: request, history: history)
        show(screen)
        generate(screen.id)
    }

    private func generate(_ id: UUID) {
        guard var screen = screens[id], tasks[id] == nil else { return }
        screen.source = ""
        screen.error = nil
        screen.status = "Generating screen…"
        screen.loading = true
        screens[id] = screen
        let messages = screen.history
        tasks[id] = Task {
            defer { screens[id]?.loading = false; tasks[id] = nil }
            do {
                try await Gateway.stream(messages, address: address) { event in
                    if event.kind == "delta" { screens[id]?.source += event.text ?? ""; screens[id]?.status = "" }
                    if event.kind == "reset" { screens[id]?.source = "" }
                    if event.kind == "tool" { screens[id]?.status = "Using " + (event.text ?? "tool") + "…" }
                }
                if screens[id]?.source.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty != false {
                    throw AppLessError("The model returned an empty screen.")
                }
            } catch {
                screens[id]?.error = Task.isCancelled ? "Generation stopped." : error.localizedDescription
            }
        }
    }

    private func detail(_ screen: Screen) -> some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                if screen.loading && !screen.status.isEmpty { ProgressView(screen.status) }
                if !screen.source.isEmpty {
                    OpenUIView(screen.source, isStreaming: screen.loading, state: Binding(
                        get: { screens[screen.id]?.state ?? OpenUIState([:]) },
                        set: { screens[screen.id]?.state = $0 }
                    ))
                    .openUILibrary(IntelligentUI.library)
                    .onOpenUIAction { action in
                        switch action {
                        case .continueConversation(let message, _, _):
                            var context = "\nAction parameters: " + action.params.jsonString
                            if let state = action.formState { context += "\nForm: " + state.json }
                            start(message, context: context, parent: screen)
                        case .openURL(let url, _): openURL(url)
                        case .custom: break
                        }
                    }
                    .onOpenUIError { errors in
                        if !screen.loading, let first = errors.first {
                            screens[screen.id]?.error = first.message
                        }
                    }
                }
                if let error = screen.error {
                    Text(error).foregroundStyle(.secondary)
                    Button("Try again") { generate(screen.id) }
                }
            }.frame(maxWidth: .infinity, alignment: .leading).padding()
        }
        .navigationTitle(screen.title).navigationBarTitleDisplayMode(.inline)
        .toolbar {
            if screen.loading { Button("Stop") { tasks[screen.id]?.cancel() } }
            Button { path.removeAll() } label: { Image(systemName: "house") }.accessibilityLabel("Return to home")
        }
    }
}
