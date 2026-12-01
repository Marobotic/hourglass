import SwiftUI

// Which AI answers in the assistant (as on the desktop, AssistantSettings.qml):
// opencode's free models, Claude with the user's plan or API key, or another
// OpenAI-compatible API. A key goes to the server once, stored encrypted there.
struct AssistantSettingsSheet: View {
    @EnvironmentObject var store: Store
    @Environment(\.dismiss) private var dismiss
    @Environment(\.openURL) private var openURL
    var onSaved: () -> Void

    @State private var s: [String: Any]?
    @State private var engine = "free"
    @State private var model = ""
    @State private var baseUrl = ""
    @State private var apiModels: [[String: Any]] = []
    @State private var deepSeekPriceLine = ""
    @State private var key = ""
    @State private var code = ""
    @State private var signin = "" // "", starting, waiting, finishing
    @State private var signinMessage = "Paste the code from the sign-in page"
    @State private var deviceCode = ""
    @State private var signinEngine = ""
    @State private var error = ""
    @State private var note = ""
    @State private var saving = false

    private func list(_ k: String) -> [[String: Any]] { s?[k] as? [[String: Any]] ?? [] }
    // The selected engine's entry in settings.engines: its auth kind ("key", "signin", "none") drives this page.
    private var info: [String: Any] {
        list("engines").first { ($0["id"] as? String) == engine && (engine != "openai" || ($0["base_url"] as? String ?? "") == baseUrl) }
            ?? list("engines").first { ($0["id"] as? String) == engine } ?? [:]
    }
    private var auth: String {
        if let a = info["auth"] as? String { return a }
        return engine == "free" ? "none" : engine == "claude" || engine == "codex" || engine == "agy" ? "signin" : "key"
    }
    private var signedIn: Bool { (info["signed_in"] as? Bool) ?? hasStoredKey }
    private var hasStoredKey: Bool { ((s?["has_key"] as? [String: Any])?[engine == "openai" ? "openai:" + baseUrl : engine] as? Bool) ?? false }
    private var hasKey: Bool { auth == "signin" ? signedIn : hasStoredKey }
    private var keyUrl: URL? { (info["key_url"] as? String).flatMap { URL(string: $0) } }
    private var isDeepSeek: Bool { engine == "openai" && baseUrl.contains("api.deepseek.com") }
    private var claudeReady: Bool { s?["claude_ready"] as? Bool ?? false }
    private var options: [(String, String)] {
        switch engine {
        case "free": return list("free_models").map { ($0["name"] as? String ?? "", $0["id"] as? String ?? "") }
        case "anthropic", "claude": return list("claude_models").map { (modelLabel($0), $0["id"] as? String ?? "") }
        default: return apiModels.map { (modelLabel($0), $0["id"] as? String ?? "") }
        }
    }
    private func modelLabel(_ m: [String: Any]) -> String {
        var label = m["name"] as? String ?? m["id"] as? String ?? ""
        if let note = m["note"] as? String, !note.isEmpty { label += "  · " + note }
        if (m["supports_tools"] as? Bool) == false { label += "  · tools unsupported" }
        if let context = m["context_window"] as? Int, context > 0 { label += context >= 1_000_000 ? "  · \(context / 1_000_000)M" : "  · \(context / 1000)k" }
        if let pricing = m["pricing"] as? [String: Double], let input = pricing["input"], let output = pricing["output"] {
            label += String(format: "  · $%.3g/$%.3g per 1M", input * 1_000_000, output * 1_000_000)
        }
        return label
    }
    private var current: String { model.isEmpty ? (options.first?.1 ?? "") : model }

    private func load() async {
        do {
            let d = try await store.assistant("GET", "/settings")
            s = d
            engine = d["engine"] as? String ?? "free"
            model = d["model"] as? String ?? ""
            baseUrl = (d["base_url"] as? String).flatMap { $0.isEmpty ? nil : $0 } ?? (list("presets").first?["base_url"] as? String ?? "")
            if usesModelList { await loadModels() }
        } catch { self.error = error.localizedDescription }
    }
    // Engines with their own model list from GET /models (the others keep the lists in settings).
    private var usesModelList: Bool { !["free", "claude", "anthropic"].contains(engine) }
    private func loadModels() async {
        apiModels = []
        let requestedUrl = baseUrl
        let enc = requestedUrl.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? ""
        let requestedEngine = engine
        let query = "?engine=" + engine + (engine == "openai" ? "&base_url=" + enc : "")
        if let d = try? await store.assistant("GET", "/models" + query) {
            guard engine == requestedEngine, engine != "openai" || baseUrl == requestedUrl else { return }
            apiModels = d["models"] as? [[String: Any]] ?? []
            if let e = d["error"] as? String, !e.isEmpty, hasKey || auth == "none" { note = e }
        }
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    T("Pick who answers. Keys are stored encrypted on your account.", 12, H.muted)
                    if (engine == "claude" || engine == "anthropic") && (s?["claude_model_source"] as? String) == "fallback" { T("Using the default Claude model list.", 12, H.muted) }
                    ForEach(Array(list("engines").enumerated()), id: \.offset) { _, e in
                        let id = e["id"] as? String ?? ""
                        let on = engine == id && (id != "openai" || baseUrl == (e["base_url"] as? String ?? ""))
                        Button {
                            guard !on else { return }
                            engine = id; if id == "openai" { baseUrl = e["base_url"] as? String ?? "" }; model = (s?["models"] as? [String: Any])?[id == "openai" ? "openai:" + baseUrl : id] as? String ?? ""; error = ""; note = ""; key = ""
                            apiModels = []
                            if !["free", "claude", "anthropic"].contains(id) { Task { await loadModels() } }
                        } label: {
                            HStack(spacing: 12) {
                                ZStack {
                                    Rectangle().strokeBorder(on ? H.accent : H.muted, lineWidth: 2).frame(width: 14, height: 14)
                                    if on { Rectangle().fill(H.accent).frame(width: 6, height: 6) }
                                }
                                VStack(alignment: .leading, spacing: 1) {
                                    T(e["name"] as? String ?? "", 14, bold: on)
                                    T(e["note"] as? String ?? "", 12, H.muted)
                                    if (e["auth"] as? String) == "signin", (e["signed_in"] as? Bool) == true { T("✓ Connected", 12, H.teal) }
                                }
                                Spacer(minLength: 0)
                            }
                            .padding(12)
                            .background(on ? H.surface2 : .clear)
                            .overlay(Rectangle().strokeBorder(on ? H.accent : H.border, lineWidth: 1))
                        }
                        .animation(.easeOut(duration: 0.15), value: engine)
                    }

                    if engine == "openai" {
                        label("API")
                        ScrollView(.horizontal, showsIndicators: false) {
                            HStack(spacing: 6) {
                                ForEach(Array(list("presets").enumerated()), id: \.offset) { _, p in
                                    let url = p["base_url"] as? String ?? ""
                                    Button { baseUrl = url; key = ""; model = (s?["models"] as? [String: Any])?["openai:" + url] as? String ?? ""; Task { await loadModels() } } label: {
                                        T(p["name"] as? String ?? "", 12, baseUrl == url ? H.fg : H.muted)
                                            .padding(.horizontal, 10).padding(.vertical, 6)
                                            .overlay(Rectangle().strokeBorder(baseUrl == url ? H.accent : H.border, lineWidth: 1))
                                    }
                                }
                            }
                        }
                        field("https://…/v1", text: $baseUrl).onSubmit { model = ""; Task { await loadModels() } }
                    }

                    if auth == "signin" {
                        HStack(spacing: 10) {
                            HButton(signin == "starting" ? "Opening the sign-in page…" : signedIn ? "Sign in again" : "Sign in", primary: !signedIn, enabled: signin.isEmpty && (engine != "claude" || claudeReady)) {
                                error = ""; note = ""; deviceCode = ""; signin = "starting"; signinEngine = engine
                                let id = engine
                                Task {
                                    do {
                                        let d = try await store.assistant("POST", "/\(id)/login")
                                        deviceCode = d["code"] as? String ?? ""
                                        signin = deviceCode.isEmpty ? "waiting" : "device"
                                        guard let u = URL(string: d["url"] as? String ?? "") else { throw URLError(.badURL) }
                                        openURL(u) { accepted in
                                            if !accepted { signin = ""; error = "Could not open the sign-in page. Try again." }
                                        }
                                    } catch { signin = ""; self.error = error.localizedDescription }
                                }
                            }
                            if signedIn && signin.isEmpty { T("✓ Connected", 12, H.teal) }
                        }
                        if signin == "device" || (signin == "connecting" && !deviceCode.isEmpty) || (signin == "checking" && !deviceCode.isEmpty) {
                            T("Enter this code on the page", 12, H.muted)
                            HStack(spacing: 12) {
                                Text(deviceCode).font(.custom("JetBrainsMono-Bold", fixedSize: 28)).foregroundStyle(H.fg).textSelection(.enabled)
                                Spacer(minLength: 0)
                                HButton("Copy", icon: "doc.on.doc", compact: true) { UIPasteboard.general.string = deviceCode }
                            }
                            .padding(12).overlay(Rectangle().strokeBorder(H.border, lineWidth: 1))
                            T(signin == "device" ? "Waiting for you to finish signing in…" : signin == "connecting" ? "Connecting…" : "Checking your plan…", 12, H.muted)
                        } else if signin == "waiting" || signin == "connecting" || signin == "checking" {
                            T(signin == "waiting" ? "Paste the code or URL the page gives you" : signin == "connecting" ? "Connecting…" : "Checking your plan…", 12, H.muted)
                            field("Code or callback URL", text: $code)
                            HButton(signin == "waiting" ? "Connect" : "Connecting…", primary: true, enabled: signin == "waiting" && !code.trimmingCharacters(in: .whitespaces).isEmpty) {
                                error = ""; signin = "connecting"
                                let id = signinEngine
                                Task {
                                    do {
                                        _ = try await store.assistant("POST", "/\(id)/login/code", ["code": code.trimmingCharacters(in: .whitespaces), "async": true])
                                        signin = "connecting"
                                    } catch { signin = ""; self.error = error.localizedDescription }
                                }
                            }
                        }
                        if engine == "claude" && !claudeReady { T("Claude Code isn't installed on the server yet: this choice will work once it is.", 12, H.gold) }
                    }

                    if auth == "key" {
                        label("API KEY")
                        SecureField("", text: $key, prompt: Text(hasStoredKey ? "•••••••• (saved; paste to replace)" : (info["key_placeholder"] as? String) ?? (engine == "anthropic" ? "sk-ant-api…" : "Your API key")).foregroundStyle(H.faint))
                            .font(H.ui(14)).foregroundStyle(H.fg).padding(10).background(H.surface).overlay(Rectangle().strokeBorder(H.border, lineWidth: 1))
                        if let url = keyUrl { Link("Get a key", destination: url).font(H.ui(12)).foregroundStyle(H.muted) }
                    }

                    label("MODEL")
                    Menu {
                        ForEach(options.indices, id: \.self) { i in Button(options[i].0) { model = options[i].1 } }
                    } label: {
                        HStack {
                            T(options.first { $0.1 == current }?.0 ?? (usesModelList ? (hasKey || auth == "none" ? "Loading models…" : auth == "signin" ? "Sign in first, then pick a model." : "Save your key first, then pick a model.") : "—"), 13, lines: 1)
                            Spacer()
                            Image(systemName: "chevron.up.chevron.down").font(.system(size: 11)).foregroundStyle(H.muted)
                        }
                        .padding(12).overlay(Rectangle().strokeBorder(H.border, lineWidth: 1))
                    }
                    .disabled(options.isEmpty)
                    if isDeepSeek && !deepSeekPriceLine.isEmpty { T(deepSeekPriceLine, 12, H.faint) }

                    if engine == "free", (s?["free_model_discovery"] as? [String: Any])?["status"] as? String == "discovery failed" {
                        T("Model discovery failed; showing the configured fallback models.", 12, H.faint)
                    }

                    if !note.isEmpty { T(note, 12, H.muted) }
                    if !error.isEmpty { T(error, 13, H.accent) }
                }
                .padding(18)
            }
            .background(H.bg)
            .navigationTitle("Assistant AI")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("← Back") { dismiss() }.keyboardShortcut(.cancelAction).foregroundStyle(H.muted) }
                ToolbarItem(placement: .confirmationAction) {
                    Button(saving ? "Checking…" : "Save") {
                        error = ""; saving = true
                        var body: [String: Any] = ["engine": engine]
                        if !model.isEmpty { body["model"] = model }
                        if engine == "openai" { body["base_url"] = baseUrl }
                        let k = key.trimmingCharacters(in: .whitespaces)
                        if !k.isEmpty { body["key"] = k }
                        Task {
                            do { _ = try await store.assistant("POST", "/settings", body); onSaved(); dismiss() }
                            catch { self.error = error.localizedDescription }
                            saving = false
                        }
                    }
                    .disabled(saving || s == nil || !(auth == "none" || hasKey || !key.trimmingCharacters(in: .whitespaces).isEmpty))
                    .foregroundStyle(H.accent)
                }
            }
        }
        .preferredColorScheme(.dark)
        .task { await load() }
        .task(id: baseUrl) {
            deepSeekPriceLine = ""
            while isDeepSeek && !Task.isCancelled {
                if let d = try? await store.assistant("GET", "/deepseek-pricing") { deepSeekPriceLine = d["line"] as? String ?? "" }
                try? await Task.sleep(nanoseconds: 60_000_000_000)
            }
        }
        .task(id: signin) {
            while ["waiting", "device", "connecting", "checking"].contains(signin) {
                try? await Task.sleep(for: .seconds(2))
                let id = signinEngine
                guard let d = try? await store.assistant("GET", "/\(id)/login/status") else { continue }
                let state = d["state"] as? String ?? ""
                if state == "connected" { signin = ""; code = ""; deviceCode = ""; note = d["message"] as? String ?? "Connected"; await load() }
                else if state == "error" { signin = ""; deviceCode = ""; error = d["message"] as? String ?? "Sign-in failed." }
                else if state == "waiting_code" { signin = "waiting" }
                else if state == "waiting_device" { signin = "device" }
                else if !state.isEmpty { signin = state }
            }
        }
        .onDisappear { if !signin.isEmpty { let id = signinEngine; Task { _ = try? await store.assistant("POST", "/\(id)/login/cancel") } } }
    }

    private func label(_ t: String) -> some View { Text(t).font(H.ui(12)).tracking(1).foregroundStyle(H.muted) }
    private func field(_ placeholder: String, text: Binding<String>) -> some View {
        TextField("", text: text, prompt: Text(placeholder).foregroundStyle(H.faint))
            .font(H.ui(14)).foregroundStyle(H.fg).textInputAutocapitalization(.never).autocorrectionDisabled()
            .padding(10).background(H.surface).overlay(Rectangle().strokeBorder(H.border, lineWidth: 1))
    }
}
