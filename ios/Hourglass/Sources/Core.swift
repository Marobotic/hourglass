import Foundation

// Swift port of core/*.js. Field names match the server's JSON exactly so
// rows round-trip through sync untouched. core/test is the spec.

struct Repeat: Codable, Hashable {
    var freq: String
    var days: [Int]?
    var interval: Int?
    var until: String?
}

struct Course: Codable, Identifiable, Hashable {
    var id: String = UUID().uuidString.lowercased()
    var name: String = ""
    var code: String?
    var color: String = "#B14242"
    var location: String?
    var teacher: String?
    var archived: Int = 0
    var updated_at: Int64 = 0
    var deleted: Int = 0
    var rev: Int64? = 0
    var dirty: Int? = 0
}

struct Event: Codable, Identifiable, Hashable {
    var id: String = UUID().uuidString.lowercased()
    var course_id: String?
    var title: String = ""
    var kind: String = "event"
    var location: String?
    var start_date: String = ""
    var start_time: String = "09:00"
    var end_time: String = "10:00"
    var `repeat`: Repeat?
    var exceptions: [String] = []
    // The zone start_time/end_time are in; nil = the app's zone (older rows).
    var tz: String?
    var updated_at: Int64 = 0
    var deleted: Int = 0
    var rev: Int64? = 0
    var dirty: Int? = 0
}

struct Note: Codable, Identifiable, Hashable {
    var id: String = UUID().uuidString.lowercased()
    var course_id: String?
    var event_id: String?
    var session_date: String?
    var title: String = ""
    var body: String = ""
    var pinned: Int = 0
    var updated_at: Int64 = 0
    var deleted: Int = 0
    var rev: Int64? = 0
    var dirty: Int? = 0
}

// A skipped date range, inclusive, YYYY-MM-DD in the app's home zone (alarms and reminders).
struct SkipRange: Codable, Hashable {
    var from: String
    var to: String
}

// Skip rules shared by alarms and reminders (patch 0.5): never on a skipped
// date, never after `until`. Missing fields (older rows) mean none.
enum SkipRules {
    static func skipped(_ day: String, _ skips: [SkipRange]?, _ until: String?) -> Bool {
        if let u = until, !u.isEmpty, day > u { return true }
        return (skips ?? []).contains { day >= $0.from && day <= ($0.to.isEmpty ? $0.from : $0.to) }
    }
    // "Skips today", "Skips 14–20 Dec", "Until 31 Jan": the short line under an alarm or reminder.
    static func line(_ skips: [SkipRange]?, _ until: String?, today: String) -> String? {
        var parts: [String] = []
        let live = (skips ?? []).filter { ($0.to.isEmpty ? $0.from : $0.to) >= today }.sorted { $0.from < $1.from }
        if !live.isEmpty { parts.append("Skips " + live.map { label($0, today) }.joined(separator: ", ")) }
        if let u = until, !u.isEmpty { parts.append("Until " + dayMonth(u)) }
        return parts.isEmpty ? nil : parts.joined(separator: " · ")
    }
    static func label(_ r: SkipRange, _ today: String) -> String {
        let to = r.to.isEmpty ? r.from : r.to
        if r.from == to { return r.from == today ? "today" : dayMonth(r.from) }
        let a = r.from.split(separator: "-"), b = to.split(separator: "-")
        if a.count == 3, b.count == 3, a[1] == b[1], a[0] == b[0] { return "\(Int(a[2]) ?? 0)–" + dayMonth(to) }
        return dayMonth(r.from) + " – " + dayMonth(to)
    }
    static func dayMonth(_ d: String) -> String {
        let p = d.split(separator: "-")
        guard p.count == 3, let m = Int(p[1]), (1...12).contains(m) else { return d }
        let names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
        return "\(Int(p[2]) ?? 0) \(names[m - 1])"
    }
}

struct Alarm: Codable, Identifiable, Hashable {
    var id: String = UUID().uuidString.lowercased()
    var label: String = ""
    var time: String?
    var days: [Int] = []
    var date: String?
    var lead_event_id: String?
    var lead_course_id: String?
    var lead_minutes: Int?
    var enabled: Int = 1
    var skips: [SkipRange]?
    var until: String?
    var updated_at: Int64 = 0
    var deleted: Int = 0
    var rev: Int64? = 0
    var dirty: Int? = 0
}

struct Clock: Codable, Identifiable, Hashable {
    var id: String = UUID().uuidString.lowercased()
    var zone: String = ""
    var label: String = ""
    var position: Int = 0
    var home: Int? = 0
    var updated_at: Int64 = 0
    var deleted: Int = 0
    var rev: Int64? = 0
    var dirty: Int? = 0
}

// Alarm sounds of the account: uploads and songs from Jukebox.
struct Ringtone: Codable, Identifiable, Hashable {
    var id: String = UUID().uuidString.lowercased()
    var name: String = ""
    var kind: String = "upload"
    var artist: String?
    var song_id: String?
    var duration_s: Int? = 0
    var updated_at: Int64 = 0
    var deleted: Int = 0
    var rev: Int64? = 0
    var dirty: Int? = 0
}

// Synced preferences, one row per key (id = key).
struct Pref: Codable, Identifiable, Hashable {
    var id: String
    var value: String?
    var updated_at: Int64 = 0
    var deleted: Int = 0
    var rev: Int64? = 0
    var dirty: Int? = 0
}

// Older text of a note, kept by the server (the phone only reads them).
struct NoteVersion: Codable, Identifiable, Hashable {
    var id: String
    var note_id: String?
    var title: String = ""
    var body: String = ""
    var saved_at: Int64? = 0
    var reason: String? = "edit"
    var updated_at: Int64 = 0
    var deleted: Int = 0
    var rev: Int64? = 0
    var dirty: Int? = 0
}

// One day of a course marked attended, absent or off. id = markId(...).
struct Mark: Codable, Identifiable, Hashable {
    var id: String
    var course_id: String?
    var event_id: String?
    var date: String = ""
    var status: String = "attended"
    var updated_at: Int64 = 0
    var deleted: Int = 0
    var rev: Int64? = 0
    var dirty: Int? = 0
}

func markId(_ course: String?, _ event: String, _ date: String) -> String { "\(course ?? event):\(date)" }

// Drive: folders nest by parent_id; a file's bytes live on the server
// (GET /api/files/<id>/raw) and only the row syncs. course_id puts a file in
// that course's folder; note_id attaches it to a note.
struct Folder: Codable, Identifiable, Hashable {
    var id: String = UUID().uuidString.lowercased()
    var name: String = ""
    var parent_id: String?
    var course_id: String?
    var updated_at: Int64 = 0
    var deleted: Int = 0
    var rev: Int64? = 0
    var dirty: Int? = 0
}

struct DriveFile: Codable, Identifiable, Hashable {
    var id: String = UUID().uuidString.lowercased()
    var name: String = ""
    var folder_id: String?
    var size: Int64 = 0
    var mime: String = "application/octet-stream"
    var note_id: String?
    var course_id: String?
    var updated_at: Int64 = 0
    var deleted: Int = 0
    var rev: Int64? = 0
    var dirty: Int? = 0
}

struct HTimer: Codable, Identifiable, Hashable {
    var id: String = UUID().uuidString.lowercased()
    var label: String = ""
    var duration_s: Int = 0
    var state: String = "running"
    var ends_at: Int64?
    var remaining_s: Int?
    var persistent: Int? = 0 // saved timer: back to idle when it rings
    var start_at: Int64?     // scheduled: counts down from here
    var updated_at: Int64 = 0
    var deleted: Int = 0
    var rev: Int64? = 0
    var dirty: Int? = 0
}

let PALETTE = ["#B14242", "#D66E36", "#F0BE66", "#4A8B8B", "#7E6BAF", "#5B8C4A", "#C2587E", "#8A8A8A"]
let KINDS = ["lecture", "lab", "tutorial", "exam", "event"]

func nowMs() -> Int64 { Int64(Date().timeIntervalSince1970 * 1000) }

// "YYYY-MM-DD" calendar dates (day maths in UTC, no DST drift) and local instants.
enum Dates {
    static let weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
    static let months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
    static let longMonths = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
    static let longDays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]

    static var utc: Calendar = {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = TimeZone(identifier: "UTC")!
        return c
    }()
    // The app's time zone: the synced home clock, else the phone's zone.
    static var zone: TimeZone = .current
    static var local: Calendar { var c = Calendar(identifier: .gregorian); c.timeZone = zone; return c }

    static func parts(_ s: String) -> (Int, Int, Int) {
        let p = s.split(separator: "-").compactMap { Int($0) }
        return p.count == 3 ? (p[0], p[1], p[2]) : (1970, 1, 1)
    }
    static func date(_ s: String) -> Date {
        let (y, m, d) = parts(s)
        return utc.date(from: DateComponents(year: y, month: m, day: d))!
    }
    static func format(_ d: Date) -> String {
        let c = utc.dateComponents([.year, .month, .day], from: d)
        return String(format: "%04ld-%02ld-%02ld", c.year!, c.month!, c.day!)
    }
    static func add(_ s: String, _ n: Int) -> String { format(utc.date(byAdding: .day, value: n, to: date(s))!) }
    static func daysIn(_ y: Int, _ m: Int) -> Int {
        utc.range(of: .day, in: .month, for: utc.date(from: DateComponents(year: y, month: m, day: 1))!)!.count
    }
    static func between(_ a: String, _ b: String) -> Int { utc.dateComponents([.day], from: date(a), to: date(b)).day! }
    static func iso(_ s: String) -> Int { (utc.component(.weekday, from: date(s)) + 5) % 7 + 1 }
    static func weekStart(_ s: String) -> String { add(s, 1 - iso(s)) }
    static func minutes(_ t: String) -> Int {
        let p = t.split(separator: ":").compactMap { Int($0) }
        return p.count == 2 ? p[0] * 60 + p[1] : 0
    }
    static func isTime(_ t: String) -> Bool {
        let p = t.split(separator: ":").compactMap { Int($0) }
        return p.count == 2 && (0..<24).contains(p[0]) && (0..<60).contains(p[1])
    }
    static func today() -> String {
        let c = local.dateComponents([.year, .month, .day], from: Date())
        return String(format: "%04ld-%02ld-%02ld", c.year!, c.month!, c.day!)
    }
    static func dayOf(_ ms: Int64) -> String {
        let c = local.dateComponents([.year, .month, .day], from: Date(timeIntervalSince1970: Double(ms) / 1000))
        return String(format: "%04ld-%02ld-%02ld", c.year!, c.month!, c.day!)
    }
    // Instant of a wall-clock date and time in the app's zone (or another).
    static func epoch(_ d: String, _ t: String, in tz: TimeZone? = nil) -> Int64 {
        let (y, m, day) = parts(d)
        let mins = minutes(t)
        var cal = local
        if let tz { cal.timeZone = tz }
        let date = cal.date(from: DateComponents(year: y, month: m, day: day, hour: mins / 60, minute: mins % 60))!
        return Int64(date.timeIntervalSince1970 * 1000)
    }
    // "HH:MM" of an instant in the app's zone.
    static func hhmm(_ ms: Int64) -> String {
        let c = local.dateComponents([.hour, .minute], from: Date(timeIntervalSince1970: Double(ms) / 1000))
        return String(format: "%02ld:%02ld", c.hour!, c.minute!)
    }
    static func clock(_ ms: Int64) -> String {
        let c = local.dateComponents([.hour, .minute], from: Date(timeIntervalSince1970: Double(ms) / 1000))
        return t(String(format: "%02ld:%02ld", c.hour!, c.minute!))
    }
    // Display format for stored "HH:MM" times (12-hour unless the user picks 24).
    static var h24: Bool { UserDefaults.standard.string(forKey: "time_format") == "24h" }
    static var firstDay: Int { let v = UserDefaults.standard.integer(forKey: "week_start"); return v == 0 ? 6 : v }
    static func t(_ hhmm: String) -> String {
        let m = minutes(hhmm), h = m / 60
        if h24 { return String(format: "%02ld:%02ld", h, m % 60) }
        return String(format: "%ld:%02ld %@", (h + 11) % 12 + 1, m % 60, h < 12 ? "AM" : "PM")
    }
    static func range(_ a: String, _ b: String) -> String {
        if h24 { return t(a) + " – " + t(b) }
        let same = (minutes(a) < 720) == (minutes(b) < 720)
        return (same ? String(t(a).dropLast(3)) : t(a)) + " – " + t(b)
    }
    static func displayWeekStart(_ s: String) -> String { add(s, -((iso(s) - firstDay + 7) % 7)) }
    static func short(_ s: String) -> String {
        let (_, m, d) = parts(s)
        return "\(weekdays[iso(s) - 1]) \(d) \(months[m - 1])"
    }
    static func long(_ s: String) -> String {
        let (_, m, d) = parts(s)
        return "\(longDays[iso(s) - 1]), \(d) \(longMonths[m - 1])"
    }
    static func relative(_ min: Int64) -> String {
        if min < 1 { return "now" }
        if min < 60 { return "in \(min) min" }
        if min < 1440 { return "in \(min / 60) h" + (min % 60 > 0 ? " \(min % 60) min" : "") }
        let d = Int((Double(min) / 1440).rounded())
        return "in \(d) " + (d == 1 ? "day" : "days")
    }
    static func left(_ min: Int64) -> String {
        min < 60 ? "\(min) min left" : "\(min / 60) h" + (min % 60 > 0 ? " \(min % 60) min" : "") + " left"
    }
    static func countdown(_ sec: Int64) -> String {
        let s = max(0, sec)
        let h = s / 3600, m = s % 3600 / 60, r = s % 60
        return h > 0 ? String(format: "%lld:%02lld:%02lld", h, m, r) : String(format: "%lld:%02lld", m, r)
    }
}

struct Occ: Identifiable, Hashable {
    var id: String { event_id + date }
    let event_id: String
    let course_id: String?
    let title: String
    let kind: String
    let location: String?
    let color: String
    let code: String?
    let teacher: String?
    let date: String
    let start_time: String
    let end_time: String
    let start_ms: Int64
    let end_ms: Int64
    // The event's own date (notes, marks and skips use it) and zone.
    var session: String = ""
    var event_tz: String? = nil
    var mark: String? = nil

    func state(_ now: Int64) -> String { now < start_ms ? "upcoming" : now < end_ms ? "live" : "ended" }
    func progress(_ now: Int64) -> Double { min(1, max(0, Double(now - start_ms) / Double(end_ms - start_ms))) }
}

// A course's back-to-back sessions on one day shown as one block.
struct Block: Identifiable {
    var parts: [Occ]
    var id: String { parts[0].id }
    var first: Occ { parts[0] }
    var start: String { parts[0].start_time }
    var end: String { parts[parts.count - 1].end_time }
    var startMs: Int64 { parts[0].start_ms }
    var endMs: Int64 { parts[parts.count - 1].end_ms }
}

func merge(_ list: [Occ]) -> [Block] {
    var out: [Block] = []
    for o in list.sorted(by: { $0.start_ms < $1.start_ms }) {
        if let last = out.last?.parts.last, last.course_id != nil, last.course_id == o.course_id, last.date == o.date,
           (0...10).contains((o.start_ms - last.end_ms) / 60_000) {
            out[out.count - 1].parts.append(o)
        } else {
            out.append(Block(parts: [o]))
        }
    }
    return out
}

enum Recurrence {
    static func dates(_ ev: Event, _ from: String, _ to: String) -> [String] {
        let start = ev.start_date
        let skip = Set(ev.exceptions)
        guard let rep = ev.repeat else {
            return start >= from && start <= to && !skip.contains(start) ? [start] : []
        }
        let interval = max(1, rep.interval ?? 1)
        let until = rep.until.map { $0 < to ? $0 : to } ?? to
        var d = start > from ? start : from
        var out: [String] = []
        if rep.freq == "daily" {
            while d <= until {
                if Dates.between(start, d) % interval == 0 && !skip.contains(d) { out.append(d) }
                d = Dates.add(d, 1)
            }
        } else if rep.freq == "weekly" {
            let days = (rep.days?.isEmpty ?? true) ? [Dates.iso(start)] : rep.days!
            let anchor = Dates.weekStart(start)
            while d <= until {
                if days.contains(Dates.iso(d)) && !skip.contains(d) && (Dates.between(anchor, Dates.weekStart(d)) / 7) % interval == 0 { out.append(d) }
                d = Dates.add(d, 1)
            }
        } else if rep.freq == "monthly" || rep.freq == "yearly" {
            // The start date's day of the month, every step months; a month without that day (the
            // 31st, 29 Feb outside leap years) is skipped, as iCal does. Starts near `from`, so a
            // birthday entered with its real year costs nothing.
            let step = interval * (rep.freq == "yearly" ? 12 : 1)
            let (y, m, day) = Dates.parts(start)
            let (fy, fm, _) = Dates.parts(d)
            var n = max(0, ((fy - y) * 12 + fm - m) / step - 1)
            while true {
                let months = m - 1 + n * step
                let yy = y + months / 12, mm = months % 12 + 1
                let date = String(format: "%04ld-%02ld-%02ld", yy, mm, day)
                if date > until { break }
                if day <= Dates.daysIn(yy, mm) && date >= d && !skip.contains(date) { out.append(date) }
                n += 1
            }
        }
        return out
    }

    // An event with its own tz keeps its times in that zone (08:00 Cairo shows
    // as 01:00 in New York); without one it floats with the app's zone.
    static func expand(_ events: [Event], _ courses: [String: Course], _ from: String, _ to: String, marks: [String: String] = [:]) -> [Occ] {
        var out: [Occ] = []
        for ev in events where ev.deleted == 0 {
            let c = ev.course_id.flatMap { courses[$0] }
            if let c, c.deleted == 1 || c.archived == 1 { continue }
            guard Dates.isTime(ev.start_time), Dates.isTime(ev.end_time), ev.start_date.count == 10 else { continue }
            let ez = ev.tz.flatMap { TimeZone(identifier: $0) }
            let shifted = ez != nil && ez!.identifier != Dates.zone.identifier
            let sm = Dates.minutes(ev.start_time)
            var em = Dates.minutes(ev.end_time)
            if em <= sm { em = sm + 60 }
            for d in dates(ev, shifted ? Dates.add(from, -1) : from, shifted ? Dates.add(to, 1) : to) {
                let s = Dates.epoch(d, ev.start_time, in: shifted ? ez : nil)
                let e = s + Int64(em - sm) * 60_000
                let day = shifted ? Dates.dayOf(s) : d
                if day < from || day > to { continue }
                var o = Occ(event_id: ev.id, course_id: ev.course_id, title: ev.title.isEmpty ? (c?.name ?? "Untitled") : ev.title,
                            kind: ev.kind, location: (ev.location?.isEmpty == false ? ev.location : c?.location), color: c?.color ?? "#4A8B8B",
                            code: c?.code, teacher: c?.teacher, date: day, start_time: shifted ? Dates.hhmm(s) : ev.start_time,
                            end_time: shifted ? Dates.hhmm(e) : ev.end_time, start_ms: s, end_ms: e)
                o.session = d
                o.event_tz = ev.tz
                o.mark = marks[markId(ev.course_id, ev.id, d)]
                out.append(o)
            }
        }
        return out.sorted { ($0.start_ms, $0.title) < ($1.start_ms, $1.title) }
    }
}

struct SessionNotes { var session: [Note] = []; var pinned: [Note] = []; var last: [Note] = []; var lastDate: String? = nil }

struct NowState {
    let now: Int64
    let today: String
    let active: Occ?
    let next: Occ?
    let focus: Occ?
    let todayList: [Occ]
    let notes: SessionNotes
    var dayOff: Bool { active == nil && next == nil }
}

enum Now {
    static let early: Int64 = 10 * 60_000
    static let late: Int64 = 15 * 60_000
    // Now is about today: what is on, and what comes in the next 12 hours.
    static let ahead: Int64 = 12 * 3_600_000

    static func resolve(_ courses: [Course], _ events: [Event], _ notes: [Note], _ now: Int64, marks: [String: String] = [:]) -> NowState {
        let today = Dates.dayOf(now)
        let cmap = Dictionary(uniqueKeysWithValues: courses.filter { $0.deleted == 0 }.map { ($0.id, $0) })
        let all = Recurrence.expand(events, cmap, Dates.add(today, -1), Dates.add(today, 1), marks: marks)
        let occ = all.filter { $0.mark != "off" } // a day off is not happening
        let active = occ.first(where: { now >= $0.start_ms && now < $0.end_ms }) ?? occ.first(where: { now >= $0.start_ms - early && now < $0.end_ms + late })
        let next = occ.first(where: { $0.start_ms > now && $0 != active && ($0.date == today || $0.start_ms - now <= ahead) })
        let focus = active ?? (next?.date == today ? next : nil)
        return NowState(now: now, today: today, active: active, next: next, focus: focus,
                        todayList: all.filter { $0.date == today }, notes: focus.map { sessionNotes(notes, $0) } ?? SessionNotes())
    }

    static func sessionNotes(_ notes: [Note], _ o: Occ) -> SessionNotes {
        let mine = notes.filter { $0.deleted == 0 && $0.course_id != nil && $0.course_id == o.course_id }
        let date = o.session.isEmpty ? o.date : o.session
        let session = mine.filter { $0.session_date == date && ($0.event_id == nil || $0.event_id == o.event_id) }.sorted { $0.updated_at > $1.updated_at }
        let pinned = mine.filter { $0.pinned == 1 && $0.session_date != date }.sorted { $0.updated_at > $1.updated_at }
        let earlier = mine.filter { ($0.session_date ?? "") != "" && $0.session_date! < date && $0.pinned == 0 }
        let lastDate = earlier.compactMap(\.session_date).max()
        let last = lastDate.map { d in earlier.filter { $0.session_date == d }.sorted { $0.updated_at > $1.updated_at } } ?? []
        return SessionNotes(session: session, pinned: pinned, last: last, lastDate: lastDate)
    }
}

// "Remind me to call mom at 6": not an alarm. Once (date) or on weekdays
// (days); done_at: when it was done (a repeating one: everything up to then
// is handled); snooze_at: shows again then. core/alarms.js reminderState.
struct Reminder: Codable, Identifiable, Hashable {
    var id: String = UUID().uuidString.lowercased()
    var label: String = ""
    var time: String = "09:00"
    var date: String?
    var days: [Int] = []
    var done_at: Int64?
    var snooze_at: Int64?
    var skips: [SkipRange]?
    var until: String?
    var updated_at: Int64 = 0
    var deleted: Int = 0
    var rev: Int64? = 0
    var dirty: Int? = 0
}

struct ReminderState { let dueAt: Int64?; let occurrence: Int64?; let overdue: Bool; let done: Bool; let repeats: Bool }

enum Reminders {
    static let tones = ["chime", "ding", "pop", "harp"]

    static func state(_ r: Reminder, _ now: Int64) -> ReminderState {
        let snooze = r.snooze_at ?? 0
        if r.days.isEmpty {
            let at = r.date.map { Dates.epoch($0, r.time) }
            let done = r.done_at != nil
            let off = at.map { SkipRules.skipped(Dates.dayOf($0), r.skips, r.until) } ?? false
            let due = done || at == nil || off ? nil : max(at!, snooze)
            return ReminderState(dueAt: due, occurrence: at, overdue: !done && !off && at != nil && at! <= now, done: done, repeats: false)
        }
        let today = Dates.dayOf(now)
        var last: Int64?
        var upcoming: Int64?
        for i in -8...8 {
            let d = Dates.add(today, i)
            if !r.days.contains(Dates.iso(d)) { continue }
            if SkipRules.skipped(d, r.skips, r.until) { continue }
            let t = Dates.epoch(d, r.time)
            if t <= now { last = t } else if upcoming == nil { upcoming = t }
        }
        let pending = last.flatMap { $0 > (r.done_at ?? 0) ? $0 : nil }
        let due = pending.map { max($0, snooze) } ?? upcoming
        return ReminderState(dueAt: due, occurrence: pending ?? upcoming, overdue: pending != nil, done: false, repeats: true)
    }

    // The next times it shows, for notifications scheduled ahead.
    static func upcoming(_ r: Reminder, _ now: Int64, limit: Int = 8) -> [Int64] {
        let s = state(r, now)
        var out: [Int64] = []
        if let d = s.dueAt, d > now { out.append(d) }
        guard s.repeats else { return out }
        let today = Dates.dayOf(now)
        for i in 0...9 where out.count < limit {
            let d = Dates.add(today, i)
            if !r.days.contains(Dates.iso(d)) { continue }
            if SkipRules.skipped(d, r.skips, r.until) { continue }
            let t = Dates.epoch(d, r.time)
            if t > now && !out.contains(t) && t > (s.dueAt ?? 0) { out.append(t) }
        }
        return out
    }
}

enum Alarms {
    // Lead alarms with no custom label show "<course name> in <lead_minutes> min".
    static func displayLabel(_ a: Alarm, _ courses: [Course], _ events: [Event]) -> String {
        let label = a.label.trimmingCharacters(in: .whitespacesAndNewlines)
        if (label.isEmpty || label == "Alarm") && (a.lead_event_id != nil || a.lead_course_id != nil) {
            let lead = a.lead_minutes ?? 10
            let c: Course? = {
                if let cid = a.lead_course_id {
                    return courses.first(where: { $0.deleted == 0 && $0.id == cid })
                } else if let eid = a.lead_event_id {
                    guard let ev = events.first(where: { $0.deleted == 0 && $0.id == eid }) else { return nil }
                    if let cid = ev.course_id {
                        return courses.first(where: { $0.deleted == 0 && $0.id == cid })
                    }
                    return nil
                }
                return nil
            }()
            let courseName = c?.name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty == false ? c?.name : nil
            let eventTitle = a.lead_event_id.flatMap { eid in
                events.first(where: { $0.deleted == 0 && $0.id == eid })?.title.trimmingCharacters(in: .whitespacesAndNewlines)
            }
            let validEventTitle = (eventTitle?.isEmpty == false) ? eventTitle : nil
            let name = courseName ?? validEventTitle ?? "Class"
            return "\(name) in \(lead) min"
        }
        return label.isEmpty ? "Alarm" : a.label
    }

    // The next ring not skipped or dismissed for the account (core/alarms.js
    // nextAlarm). stoppedAt: the one ring stopped for the account, from the
    // synced "ring_stop:<alarm id>" pref (RingSync.stoppedAt), or nil.
    static func nextRing(_ a: Alarm, _ courses: [Course], _ events: [Event], _ from: Int64, stoppedAt: Int64?) -> Int64? {
        guard let t = next(a, courses, events, from) else { return nil }
        if let s = stoppedAt, s == t { return next(a, courses, events, t) }
        return t
    }

    static func next(_ a: Alarm, _ courses: [Course], _ events: [Event], _ from: Int64) -> Int64? {
        if a.deleted == 1 || a.enabled == 0 { return nil }
        let today = Dates.dayOf(from)
        if a.lead_event_id != nil || a.lead_course_id != nil {
            let evs = events.filter { $0.deleted == 0 && (a.lead_event_id != nil ? $0.id == a.lead_event_id : $0.course_id == a.lead_course_id) }
            if evs.isEmpty { return nil }
            let lead = Int64(a.lead_minutes ?? 10) * 60_000
            let cmap = Dictionary(uniqueKeysWithValues: courses.filter { $0.deleted == 0 }.map { ($0.id, $0) })
            return Recurrence.expand(evs, cmap, today, Dates.add(today, 60)).map { $0.start_ms - lead }.sorted()
                .first(where: { $0 > from && !SkipRules.skipped(Dates.dayOf($0), a.skips, a.until) })
        }
        guard let t = a.time else { return nil }
        if let d = a.date { let at = Dates.epoch(d, t); return at > from && !SkipRules.skipped(Dates.dayOf(at), a.skips, a.until) ? at : nil }
        for i in 0...90 {
            let d = Dates.add(today, i)
            if !a.days.isEmpty && !a.days.contains(Dates.iso(d)) { continue }
            if SkipRules.skipped(d, a.skips, a.until) { continue }
            let at = Dates.epoch(d, t)
            if at > from { return at }
        }
        return nil
    }
}
