import SwiftUI

// Shared phone tokens: docs/REDESIGN.md §2.
enum H {
    static let bg = Color(hex: "#121212")
    static let surface = Color(hex: "#1C1C1C")
    static let surface2 = Color(hex: "#252525")
    static let surface3 = Color(hex: "#2D2D2D")
    static let border = Color(hex: "#323232")
    static let fg = Color(hex: "#F5F5F5")
    static let muted = Color(hex: "#969696")
    static let faint = Color(hex: "#646464")
    static let accent = Color(hex: "#B14242")
    static let accentInk = Color(hex: "#db8585")
    static let orange = Color(hex: "#D66E36")
    static let gold = Color(hex: "#F0BE66")
    static let teal = Color(hex: "#4A8B8B")

    static func mono(_ size: CGFloat, bold: Bool = false) -> Font {
        .custom(bold ? "JetBrainsMonoNF-Bold" : "JetBrainsMonoNF-Regular", size: size)
    }
    static func sans(_ size: CGFloat, bold: Bool = false) -> Font {
        .custom(bold ? "NotoSans-Bold" : "NotoSans-Regular", size: size)
    }
}

extension Color {
    init(hex: String) {
        var v: UInt64 = 0
        Scanner(string: hex.trimmingCharacters(in: CharacterSet(charactersIn: "#"))).scanHexInt64(&v)
        self.init(red: Double((v >> 16) & 0xFF) / 255, green: Double((v >> 8) & 0xFF) / 255, blue: Double(v & 0xFF) / 255)
    }
}

struct T: View {
    let text: String
    var size: CGFloat = 14
    var color: Color = H.fg
    var bold = false
    var lines: Int? = nil
    init(_ text: String, _ size: CGFloat = 14, _ color: Color = H.fg, bold: Bool = false, lines: Int? = nil) {
        self.text = text; self.size = size; self.color = color; self.bold = bold; self.lines = lines
    }
    var body: some View { Text(text).font(H.mono(size, bold: bold)).monospacedDigit().foregroundStyle(color).lineLimit(lines) }
}

struct Card<Content: View>: View {
    var stripe: Color? = nil
    var live: (String, String)? = nil // key and content signature: pops in, glows on outside changes
    @ViewBuilder var content: () -> Content
    var body: some View {
        HStack(spacing: 0) {
            if let stripe { Rectangle().fill(stripe).frame(width: 4) }
            VStack(alignment: .leading, spacing: 0, content: content)
                .padding(16)
                .frame(maxWidth: .infinity, alignment: .leading)
        }
        .background(H.surface)
        .clipShape(Rectangle())
        .overlay(Rectangle().stroke(H.border, lineWidth: 1))
        .lively(live?.0 ?? "", live?.1 ?? "")
    }
}

struct HButton: View {
    let title: String
    var icon: String? = nil
    var primary = false
    var danger = false
    var enabled = true
    let action: () -> Void
    init(_ title: String, icon: String? = nil, primary: Bool = false, danger: Bool = false, enabled: Bool = true, action: @escaping () -> Void) {
        self.title = title; self.icon = icon; self.primary = primary; self.danger = danger; self.enabled = enabled; self.action = action
    }
    var body: some View {
        let ink: Color = primary ? .white : danger ? H.accentInk : H.fg
        Button(action: action) {
            HStack(spacing: 8) {
                if let icon { Image(systemName: icon).font(.system(size: 15, weight: .medium)) }
                if !title.isEmpty { Text(title).font(H.mono(13, bold: primary)) }
            }
            .foregroundStyle(ink.opacity(enabled ? 1 : 0.4))
            .padding(.horizontal, 16).frame(minHeight: 44)
            .background(primary ? H.accent : danger ? H.accent.opacity(0.14) : .clear)
            .clipShape(Rectangle())
            .overlay(Rectangle().stroke(primary || danger ? .clear : H.border, lineWidth: 1))
        }
        .buttonStyle(PhonePressStyle())
        .disabled(!enabled)
    }
}

struct Chip: View {
    let text: String
    let tint: Color
    var body: some View {
        Text(text.uppercased()).font(H.mono(12, bold: true)).tracking(0.8).foregroundStyle(tint)
            .padding(.horizontal, 8).padding(.vertical, 4).background(tint.opacity(0.16)).clipShape(Rectangle())
    }
}

struct SectionLabel: View {
    let text: String
    var detail: String? = nil
    var body: some View {
        HStack(spacing: 8) {
            Text(text.uppercased()).font(H.mono(13, bold: true)).tracking(1.4).foregroundStyle(H.muted)
            if let detail { T(detail, 12, H.faint) }
            Rectangle().fill(H.border).frame(height: 1)
        }
        .padding(.top, 8).padding(.bottom, 2)
    }
}

struct PixelLogo: View {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.scenePhase) private var phase
    var cell: CGFloat = 3
    var alive = false // a grain of sand keeps falling through the neck, and a tap turns the glass over
    @State private var turns = 0
    static let rows = ["#########", ".#.....#.", ".#ooooo#.", "..#ooo#..", "...#o#...", "...#o#...", "..#.o.#..", ".#.ooo.#.", ".#ooooo#.", "#########"]
    var body: some View {
        TimelineView(.animation(paused: !alive || reduceMotion || phase != .active)) { tl in
            Canvas { ctx, _ in
                for (r, row) in PixelLogo.rows.enumerated() {
                    for (k, ch) in row.enumerated() where ch != "." {
                        ctx.fill(Path(CGRect(x: CGFloat(k) * cell, y: CGFloat(r) * cell, width: cell + 0.5, height: cell + 0.5)), with: .color(ch == "o" ? H.gold : H.accent))
                    }
                }
                // The falling grain: from the neck to the pile, then again.
                if alive && !reduceMotion && phase == .active {
                    let f = tl.date.timeIntervalSinceReferenceDate.truncatingRemainder(dividingBy: 1.4) / 1.4
                    ctx.fill(Path(CGRect(x: 4 * cell, y: CGFloat(Int(4.5 + f * 3)) * cell, width: cell + 0.5, height: cell + 0.5)), with: .color(H.gold))
                }
            }
        }
        .frame(width: cell * 9, height: cell * 10)
        .rotationEffect(.degrees(Double(turns) * 180))
        .animation(reduceMotion ? nil : .spring(response: 0.6, dampingFraction: 0.55), value: turns)
        .onTapGesture { if alive { turns += 1 } }
    }
}

struct DayToggles: View {
    @Binding var days: [Int]
    var body: some View {
        HStack(spacing: 4) {
            ForEach(1...7, id: \.self) { d in
                let on = days.contains(d)
                Button { if on { days.removeAll { $0 == d } } else { days = (days + [d]).sorted() } } label: {
                    Text(String(Array("MTWTFSS")[d - 1])).font(H.mono(13, bold: true))
                        .foregroundStyle(on ? .white : H.muted).frame(width: 28, height: 28)
                        .background(on ? H.accent : H.bg).clipShape(Rectangle())
                        .overlay(Rectangle().stroke(on ? H.accent : H.border, lineWidth: 1))
                }
                .buttonStyle(.plain)
            }
        }
    }
}

struct Segmented<V: Hashable>: View {
    let options: [(String, V)]
    @Binding var value: V
    var body: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 0) {
                ForEach(options.indices, id: \.self) { i in
                    let on = options[i].1 == value
                    Button { value = options[i].1 } label: {
                        T(options[i].0, 13, on ? H.fg : H.muted)
                            .padding(.horizontal, 12).frame(minHeight: 44)
                            .background(on ? H.accent.opacity(0.2) : .clear)
                            .overlay(alignment: .bottom) { Rectangle().fill(on ? H.accent : .clear).frame(height: 2) }
                    }
                    .buttonStyle(.plain)
                }
            }
            .overlay(Rectangle().stroke(H.border, lineWidth: 1))
        }
    }
}

struct Field: View {
    @FocusState private var focused: Bool
    let label: String
    @Binding var text: String
    var placeholder = ""
    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            T(label.uppercased(), 12, H.muted)
            TextField("", text: $text, prompt: Text(placeholder).foregroundStyle(H.faint))
                .font(H.mono(14)).foregroundStyle(H.fg).tint(H.accent).focused($focused)
                .padding(.horizontal, 12).frame(minHeight: 44)
                .background(H.bg).clipShape(Rectangle())
                .overlay(Rectangle().stroke(focused ? H.faint : H.border, lineWidth: 1))
        }
    }
}

// "HH:MM" string <-> native wheel picker.
struct TimeField: View {
    let label: String
    @Binding var value: String
    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            T(label.uppercased(), 11, H.muted)
            DatePicker("", selection: Binding(
                get: { Calendar.current.date(bySettingHour: Dates.minutes(value) / 60, minute: Dates.minutes(value) % 60, second: 0, of: Date()) ?? Date() },
                set: { let c = Calendar.current.dateComponents([.hour, .minute], from: $0); value = String(format: "%02ld:%02ld", c.hour ?? 0, c.minute ?? 0) }
            ), displayedComponents: .hourAndMinute)
            .labelsHidden().environment(\.locale, Locale(identifier: Dates.h24 ? "en_GB" : "en_US")).tint(H.accent)
        }
    }
}

struct DateField: View {
    let label: String
    @Binding var value: String?
    var clearable = false
    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            T(label.uppercased(), 11, H.muted)
            HStack {
                if let v = value {
                    DatePicker("", selection: Binding(get: { Dates.date(v) }, set: { value = Dates.format($0) }), displayedComponents: .date)
                        .labelsHidden().environment(\.timeZone, TimeZone(identifier: "UTC")!).tint(H.accent)
                    if clearable { Button { value = nil } label: { Image(systemName: "xmark.circle.fill").foregroundStyle(H.faint) } }
                } else {
                    HButton("Set date") { value = Dates.today() }
                }
            }
        }
    }
}

func kindLabel(_ k: String) -> String { k.prefix(1).uppercased() + k.dropFirst() }

struct NoteRow: View {
    let note: Note
    var body: some View {
        Card {
            HStack(spacing: 8) {
                Image(systemName: note.pinned == 1 ? "pin.fill" : "note.text").font(.system(size: 13)).foregroundStyle(note.pinned == 1 ? H.gold : H.muted)
                T(note.title.isEmpty ? "Untitled" : note.title, 15, bold: true, lines: 1)
            }
            let preview = NoteFormat.preview(note.body, max: 400)
            if !preview.isEmpty { Text(preview).font(H.sans(14)).foregroundStyle(H.muted).lineLimit(2).padding(.top, 4) }
        }
    }
}

// Square on/off switch (the system Toggle is a pill).
struct SquareToggle: View {
    let on: Bool
    let change: (Bool) -> Void
    var body: some View {
        Button { change(!on) } label: {
            ZStack(alignment: on ? .trailing : .leading) {
                Rectangle().fill(on ? H.accent : H.surface2).frame(width: 46, height: 26).overlay(Rectangle().stroke(H.border, lineWidth: 1))
                Rectangle().fill(on ? Color.white : H.muted).frame(width: 18, height: 18).padding(4)
            }
        }
        .buttonStyle(.plain)
    }
}

// Merged session card: time range and room big, then course, parts, professor.
struct BlockCard: View {
    let b: Block
    let clock: Int64
    var body: some View {
        let o = b.first
        let live = clock >= b.startMs && clock < b.endMs
        HStack(spacing: 0) {
            Rectangle().fill(Color(hex: o.color)).frame(width: 4)
            VStack(alignment: .leading, spacing: 2) {
                HStack {
                    T(Dates.range(b.start, b.end), 16, bold: true)
                    Spacer()
                    if let l = o.location { T(l, 16, bold: true) }
                }
                T(o.title, 15, lines: 1)
                T(b.parts.map { "\(kindLabel($0.kind)) \(Dates.t($0.start_time))" }.joined(separator: " · "), 12, H.muted, lines: 1)
                if let t = o.teacher { T(String(t.split(separator: ",").first ?? ""), 13, H.muted, lines: 1) }
            }
            .padding(.horizontal, 12).padding(.vertical, 10)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(live ? Color(hex: o.color).opacity(0.18) : H.surface)
        .overlay(Rectangle().stroke(live ? Color(hex: o.color) : H.border, lineWidth: 1))
        .contentShape(Rectangle())
    }
}

struct PhonePressStyle: ButtonStyle {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.scaleEffect(configuration.isPressed && !reduceMotion ? 0.975 : 1)
            .animation(reduceMotion ? nil : .easeOut(duration: 0.08), value: configuration.isPressed)
    }
}

struct HeaderAction: View {
    let icon: String
    let label: String
    let action: () -> Void
    var body: some View {
        Button(action: action) {
            Image(systemName: icon).font(.system(size: 18, weight: .medium))
                .foregroundStyle(H.muted).frame(width: 44, height: 44)
        }.buttonStyle(PhonePressStyle()).accessibilityLabel(label)
    }
}

struct PageHeader<Actions: View>: View {
    let title: String
    var logo = false
    @ViewBuilder var actions: () -> Actions
    var body: some View {
        HStack(spacing: 8) {
            if logo { PixelLogo(cell: 2) }
            T(title, 17, bold: true, lines: 1).layoutPriority(1)
            Spacer(minLength: 0)
            actions()
        }
        .padding(.leading, 16).padding(.trailing, 8).frame(height: 56)
        .background(H.bg)
        .overlay(alignment: .bottom) { Rectangle().fill(H.border).frame(height: 1) }
    }
}

struct LiveWash: ViewModifier {
    let active: Bool
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.scenePhase) private var phase
    func body(content: Content) -> some View {
        content.overlay {
            if active {
                TimelineView(.animation(paused: reduceMotion || phase != .active)) { timeline in
                    let wave = (sin(timeline.date.timeIntervalSinceReferenceDate * .pi / 1.2) + 1) / 2
                    H.accent.opacity(reduceMotion ? 0.04 : wave * 0.08)
                }.allowsHitTesting(false)
            }
        }
    }
}

struct DayTimeline: View {
    @EnvironmentObject var sheets: Sheets
    let blocks: [Block]
    let date: String
    let clock: Int64
    private let hourHeight: CGFloat = 72
    private var firstHour: Int { min(8, blocks.map { Dates.minutes($0.start) / 60 }.min() ?? 8) }
    private var lastHour: Int { max(18, blocks.map { (Dates.minutes($0.end) + 59) / 60 }.max() ?? 18) }
    var body: some View {
        ZStack(alignment: .topLeading) {
            VStack(spacing: 0) {
                ForEach(firstHour..<lastHour, id: \.self) { hour in
                    HStack(alignment: .top, spacing: 8) {
                        T(Dates.t(String(format: "%02d:00", hour)), 12, H.faint).frame(width: 64, alignment: .leading)
                        Rectangle().fill(H.border).frame(height: 1)
                    }.frame(height: hourHeight, alignment: .top)
                }
            }
            ForEach(blocks) { block in
                let start = Dates.minutes(block.start) - firstHour * 60
                let duration = max(24, Dates.minutes(block.end) - Dates.minutes(block.start))
                HStack(spacing: 0) {
                    Rectangle().fill(Color(hex: block.first.color)).frame(width: 3)
                    VStack(alignment: .leading, spacing: 4) {
                        T(block.first.title, 13, bold: true, lines: 2)
                        T([Dates.range(block.start, block.end), block.first.location].compactMap { $0 }.joined(separator: " · "), 12, H.muted)
                    }.padding(8).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
                }
                .frame(height: CGFloat(duration) / 60 * hourHeight - 2)
                .background(Color(hex: block.first.color).opacity(0.2))
                .padding(.leading, 72).offset(y: CGFloat(start) / 60 * hourHeight)
                .onTapGesture { sheets.session = block.first }
            }
            if date == Dates.dayOf(clock) {
                let minutes = Dates.local.component(.hour, from: Date(timeIntervalSince1970: Double(clock) / 1000)) * 60 + Dates.local.component(.minute, from: Date(timeIntervalSince1970: Double(clock) / 1000))
                if minutes >= firstHour * 60 && minutes < lastHour * 60 {
                    Rectangle().fill(H.accent).frame(height: 1).padding(.leading, 64)
                        .offset(y: CGFloat(minutes - firstHour * 60) / 60 * hourHeight)
                }
            }
        }.frame(height: CGFloat(lastHour - firstHour) * hourHeight)
    }
}
