import SwiftUI
import BackgroundTasks

@main
struct HourglassApp: App {
    @StateObject private var store = Store.shared
    @Environment(\.scenePhase) private var phase

    var body: some Scene {
        WindowGroup {
            Group { if store.signedIn { RootView() } else { LoginView() } }
                .environmentObject(store)
                .preferredColorScheme(.dark)
                .tint(H.accent).font(H.mono(14)).scrollIndicators(.hidden).modifier(MotionPolicy())
                .onAppear { ReminderActions.register(); Notifications.requestPermission(); AlarmKitScheduler.requestPermission(); Notifications.reschedule(store) }
                .task { while !Task.isCancelled { await store.syncSoon(); try? await Task.sleep(nanoseconds: 30_000_000_000) } }
                // While an alarm rings with the app open, hold GET /api/ring/watch for instant stop,
                // and sync every 5 seconds as a fallback.
                .task {
                    while !Task.isCancelled {
                        if AlarmKitScheduler.ringing {
                            async let watch: () = AlarmKitScheduler.watchAlerting(store)
                            async let syncFallback: () = {
                                while AlarmKitScheduler.ringing && !Task.isCancelled {
                                    await store.syncSoon()
                                    try? await Task.sleep(nanoseconds: 5_000_000_000)
                                }
                            }()
                            _ = await (watch, syncFallback)
                        }
                        try? await Task.sleep(nanoseconds: 1_000_000_000)
                    }
                }
        }
        .onChange(of: phase) { _, p in
            if p == .active { Task { await store.syncSoon() } }
            if p == .background { BackgroundSync.schedule() }
        }
        .backgroundTask(.appRefresh(BackgroundSync.id)) {
            BackgroundSync.schedule()
            await store.syncSoon() // the sync reschedules alarms and notifications
        }
    }
}

// iOS wakes Hourglass in the background now and then (it decides how often;
// at most every 15 minutes is asked for) to sync, so an alarm set on another
// device is scheduled on this iPhone without opening the app here.
enum BackgroundSync {
    static let id = "dev.marobotic.hourglass.sync"

    static func schedule() {
        let request = BGAppRefreshTaskRequest(identifier: id)
        request.earliestBeginDate = Date(timeIntervalSinceNow: 15 * 60)
        try? BGTaskScheduler.shared.submit(request)
    }
}

enum Route: Hashable { case note(String), course(String), assistant }

// Sheets any screen can open.
final class Sheets: ObservableObject {
    @Published var event: EventDraft?
    @Published var course: CourseDraft?
    @Published var session: Occ?
    @Published var alarm = false
    @Published var reminder: ReminderDraft?
    @Published var settings = false
    @Published var noteSearch = false
}

struct EventDraft: Identifiable { let id = UUID(); var event: Event?; var date: String?; var course: String?; var weekly = false }
struct CourseDraft: Identifiable { let id = UUID(); var course: Course? }

struct RootView: View {
    static let tabs = [("Now", "clock"), ("Schedule", "calendar"), ("Notes", "note.text"), ("Time", "alarm"), ("Ask", "sparkles")]
    @EnvironmentObject var store: Store
    @StateObject private var sheets = Sheets()
    @State private var path: [Route] = []
    @State private var tab = 0
    @State private var notesSub = 0
    @State private var timeSub = 0
    @State private var attendance = false
    @State private var newOpen = false
    @State private var customTimer = false
    @State private var timerMinutes = "25"
    @StateObject private var update = UpdateCheck()
    @Namespace private var tabIndicator

    var body: some View {
        NavigationStack(path: $path) {
            VStack(spacing: 0) {
                if tab != 4 {
                    PageHeader(title: tab == 0 ? "Hourglass" : RootView.tabs[tab].0, logo: tab == 0) {
                        if tab == 2 && notesSub == 0 { HeaderAction(icon: "magnifyingglass", label: "Search notes") { sheets.noteSearch.toggle() } }
                        if tab == 1 {
                            HeaderAction(icon: "checklist", label: "Attendance") { attendance = true }
                        }
                        HeaderAction(icon: "gearshape", label: "Settings") { sheets.settings = true }
                    }
                }
                if let v = update.version {
                    Button { update.open() } label: {
                        T("Hourglass \(v) is ready · Update in SideStore →", 12, H.teal)
                            .frame(maxWidth: .infinity, alignment: .leading).padding(12)
                            .background(H.teal.opacity(0.16))
                    }.buttonStyle(.plain)
                }
                ZStack(alignment: .bottomTrailing) {
                    page.frame(maxWidth: .infinity, maxHeight: .infinity)
                        .id(tab).transition(.asymmetric(insertion: .opacity.combined(with: .offset(y: 8)), removal: .identity))
                    if tab < 3 { Fab(icon: "plus") { newOpen = true }.accessibilityLabel("New") }
                }
                HStack(spacing: 0) {
                    ForEach(Array(Self.tabs.enumerated()), id: \.offset) { i, item in
                        Button { withAnimation(PhoneMotion.page) { tab = i } } label: {
                            VStack(spacing: 4) {
                                ZStack {
                                    Color.clear
                                    if tab == i { Rectangle().fill(H.accent).matchedGeometryEffect(id: "tab", in: tabIndicator) }
                                }.frame(width: 24, height: 2)
                                Image(systemName: item.1).font(.system(size: 18)).frame(height: 24)
                                T(item.0, 12, tab == i ? H.fg : H.muted, bold: tab == i)
                            }
                            .foregroundStyle(tab == i ? H.fg : H.muted)
                            .frame(maxWidth: .infinity).frame(height: 64).contentShape(Rectangle())
                        }.buttonStyle(PhonePressStyle()).accessibilityAddTraits(tab == i ? .isSelected : [])
                    }
                }
                .background(H.surface.ignoresSafeArea(edges: .bottom))
                .overlay(alignment: .top) { Rectangle().fill(H.border).frame(height: 1) }
            }
            .task { await update.check() }
            .toolbar(.hidden, for: .navigationBar)
            .navigationDestination(for: Route.self) { route in
                switch route {
                case .note(let id): NoteView(id: id)
                case .course(let id): NotesView(path: $path, sel: id)
                case .assistant: AssistantView()
                }
            }
            .background(H.bg)
        }
        .overlay(alignment: .bottom) { UploadPanel().padding(.bottom, path.isEmpty ? 68 : 4) }
        .overlay { BurstLayer() }
        .environmentObject(sheets)
        .sheet(item: $sheets.event) { EventSheet(draft: $0).environmentObject(store) }
        .sheet(item: $sheets.course) { CourseSheet(draft: $0, path: $path).environmentObject(store) }
        .sheet(item: $sheets.session) { SessionSheet(occ: $0, path: $path).environmentObject(store).environmentObject(sheets) }
        .sheet(isPresented: $sheets.alarm) { AlarmSheet().environmentObject(store) }
        .sheet(item: $sheets.reminder) { ReminderSheet(draft: $0).environmentObject(store) }
        .sheet(isPresented: $sheets.settings) { SettingsSheet().environmentObject(store) }
        .sheet(isPresented: $attendance) { SheetFrame(title: "Attendance") { AttendanceView() }.environmentObject(store) }
        .sheet(isPresented: $newOpen) {
            SheetFrame(title: "New") {
                HButton("Note", icon: "note.text") { newOpen = false; path.append(.note(store.addNote(course: nil, date: nil, event: nil).id)) }
                HButton("Event", icon: "calendar") { newOpen = false; DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { sheets.event = EventDraft(date: Dates.today()) } }
                HButton("Course", icon: "graduationcap") { newOpen = false; DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { sheets.course = CourseDraft() } }
                HButton("Alarm", icon: "alarm") { newOpen = false; DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { sheets.alarm = true } }
                HButton("Timer", icon: "timer") { newOpen = false; DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { customTimer = true } }
            }.presentationDetents([.medium])
        }
        .sheet(isPresented: $customTimer) {
            SheetFrame(title: "New timer") {
                Field(label: "Minutes", text: $timerMinutes).keyboardType(.numberPad)
                HButton("Start timer", primary: true, enabled: (Int(timerMinutes) ?? 0) > 0) {
                    store.startTimer(seconds: (Int(timerMinutes) ?? 25) * 60, label: ""); customTimer = false; tab = 3; timeSub = 1
                }
            }.presentationDetents([.medium])
        }
    }

    @ViewBuilder private var page: some View {
        switch tab {
        case 0: NowView(path: $path)
        case 1: ScheduleView()
        case 2:
            VStack(spacing: 0) {
                SubTabs(items: ["Notes", "Drive"], selected: $notesSub)
                if notesSub == 0 { NotesView(path: $path) } else { DriveView() }
            }
        case 3:
            VStack(spacing: 0) {
                SubTabs(items: ["Alarms", "Timers", "World clock", "Reminders"], selected: $timeSub)
                switch timeSub {
                case 0: TimeView()
                case 1: TimersView()
                case 2: ClockView()
                default: RemindersView()
                }
            }
        default: AssistantView()
        }
    }
}
// A ticking clock for live countdowns.
struct Ticking<Content: View>: View {
    @ViewBuilder var content: (Int64) -> Content
    var body: some View {
        TimelineView(.periodic(from: .now, by: 1)) { ctx in content(Int64(ctx.date.timeIntervalSince1970 * 1000)) }
    }
}

// The pages of a grouped tab, as an underlined row like the tab bar's.
struct SubTabs: View {
    let items: [String]
    @Binding var selected: Int
    var body: some View {
        HStack(spacing: 0) {
            ForEach(Array(items.enumerated()), id: \.offset) { i, label in
                let on = i == selected
                Button { selected = i } label: {
                    VStack(spacing: 8) {
                        T(label, 13, on ? H.fg : H.muted, bold: on, lines: 1)
                        Rectangle().fill(on ? H.accent : H.border).frame(height: 2)
                    }
                    .padding(.top, 12)
                    .frame(maxWidth: .infinity)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
        }
        .padding(.horizontal, 16)
    }
}
