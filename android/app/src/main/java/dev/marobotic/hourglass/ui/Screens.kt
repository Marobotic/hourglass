package dev.marobotic.hourglass.ui

import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.graphics.RectangleShape

import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.Alarm
import androidx.compose.material.icons.outlined.ChevronLeft
import androidx.compose.material.icons.outlined.ChevronRight
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Delete
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.EditNote
import androidx.compose.material.icons.outlined.FolderOpen
import androidx.compose.material.icons.outlined.Pause
import androidx.compose.material.icons.outlined.PlayArrow
import androidx.compose.material.icons.outlined.Person
import androidx.compose.material.icons.outlined.Place
import androidx.compose.material.icons.outlined.PushPin
import androidx.compose.material.icons.outlined.StickyNote2
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import dev.marobotic.hourglass.core.Dates
import dev.marobotic.hourglass.core.Occ
import dev.marobotic.hourglass.core.id
import dev.marobotic.hourglass.core.ints
import dev.marobotic.hourglass.core.str
import org.json.JSONObject
import java.time.LocalDate

fun kindLabel(k: String) = k.replaceFirstChar { it.uppercase() }

@Composable
fun NoteRow(n: JSONObject, course: JSONObject? = null, onClick: () -> Unit) {
    HCard(Modifier.fillMaxWidth(), onClick = onClick, live = "note:${n.optString("id")}" to n.optLong("updated_at").toString()) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Icon(if (n.optInt("pinned") == 1) Icons.Outlined.PushPin else Icons.Outlined.StickyNote2, null,
                tint = if (n.optInt("pinned") == 1) HColors.gold else HColors.muted, modifier = Modifier.size(15.dp))
            Spacer(Modifier.width(8.dp))
            T(n.optString("title").ifBlank { "Untitled" }, 15, bold = true, maxLines = 1, modifier = Modifier.weight(1f))
            if (course != null) T(course.optString("name"), 12, hex(course.optString("color")), maxLines = 1)
        }
        val preview = dev.marobotic.hourglass.core.NoteFormat.preview(n.optString("body"), 400)
        if (preview.isNotEmpty()) { Spacer(Modifier.height(8.dp)); androidx.compose.material3.Text(preview, fontFamily = Prose, fontSize = androidx.compose.ui.unit.TextUnit(14f, androidx.compose.ui.unit.TextUnitType.Sp), color = HColors.muted, maxLines = 2, overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis) }
    }
}

// ------------------------------------------------------------------ Now

// An overview, not a dashboard: the one thing on or next, the few after it,
// and one line for the next alarm and any running timer.
@Composable
fun NowScreen(nav: Nav, version: Int, clock: Long) {
    val repo = nav.repo
    val zone = repo.zone
    val today = remember(clock / 60_000) { java.time.LocalDate.now(zone) }
    // Today only: what is on, and what starts in the next 12 hours. A session
    // marked off is not happening.
    val window = remember(version, today, clock / 60_000) {
        dev.marobotic.hourglass.core.merge(repo.occurrences(today, today.plusDays(1)).filter { it.mark != "off" })
            .filter { it.endMs > clock && (it.first.date == today || it.startMs - clock <= dev.marobotic.hourglass.core.Now.AHEAD) }
    }
    val current = window.firstOrNull()
    val later = window.drop(1)
    // Notes dated today, then the class's: this session's, else the last one's.
    val todayNotes = remember(version, today, current?.first?.courseId, current?.first?.session) {
        val all = repo.notes()
        val out = all.filter { it.str("session_date") == today.toString() }.toMutableList()
        current?.first?.courseId?.let { cid ->
            val mine = all.filter { it.str("course_id") == cid && (it.str("session_date") ?: "~") <= current.first.session.toString() }
            val last = mine.maxOfOrNull { it.optString("session_date") }
            mine.filter { it.optString("session_date") == last && it !in out }.forEach { out.add(it) }
        }
        out.sortedWith(compareByDescending<JSONObject> { it.optInt("pinned") }.thenByDescending { it.optLong("updated_at") }).take(6)
    }
    val (cs, es) = remember(version) { repo.store.all("courses") to repo.events() }
    val alarm = remember(version, clock / 60_000) {
        repo.alarms().mapNotNull { a -> dev.marobotic.hourglass.core.Alarms.next(a, cs, es, clock, zone)?.let { a to it } }.minByOrNull { it.second }
    }
    val timer = remember(version) { repo.timers().firstOrNull { it.optString("state") != "idle" } }
    LazyColumn(Modifier.fillMaxSize(), contentPadding = androidx.compose.foundation.layout.PaddingValues(start = 16.dp, end = 16.dp, top = 24.dp, bottom = 88.dp), verticalArrangement = Arrangement.spacedBy(24.dp)) {
        item {
            Column {
                T(Dates.long(today), 15, HColors.muted)
                RollingNumber(Dates.clock(clock, zone), 48)
            }
        }
        item {
            if (current != null) Hero(nav, current.first.copy(endTime = current.endTime, endMs = current.endMs), dev.marobotic.hourglass.core.Now.sessionNotes(repo.notes(), current.first).session, clock)
            else Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                T("Nothing else today", 15, HColors.muted)
                val tomorrow = repo.occurrences(today.plusDays(1), today.plusDays(1)).firstOrNull { it.mark != "off" }
                tomorrow?.let { T("Tomorrow · ${Dates.t(it.startTime)} · ${it.title}", 13, HColors.muted) }
                if (repo.courses().isEmpty()) HButton("Add a course", primary = true) { nav.sheets.course = true to null }
            }
        }
        if (later.isNotEmpty()) item {
            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                T("COMING UP", 12, HColors.muted, bold = true, spacing = 2.0)
                for (b in later) TimelineRow(b.first.copy(endTime = b.endTime, endMs = b.endMs), clock) { nav.sheets.session = b.first }
            }
        }
        if (todayNotes.isNotEmpty()) item {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                T("NOTES FOR TODAY", 12, HColors.muted, bold = true, spacing = 2.0)
                for (n in todayNotes) NoteRow(n, repo.course(n.str("course_id"))) { nav.openNote(n) }
                HButton("+ New note", Modifier.fillMaxWidth()) { nav.openNote(repo.addNote(current?.first?.courseId, today, current?.first?.eventId)) }
            }
        }
        if (alarm != null || timer != null) item {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                alarm?.let { (a, at) ->
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Outlined.Alarm, null, tint = HColors.muted, modifier = Modifier.size(16.dp)); Spacer(Modifier.width(8.dp))
                        T(Dates.clock(at, zone) + if (Dates.local(at, zone).toLocalDate() != today) " " + Dates.WEEKDAYS[Dates.iso(Dates.local(at, zone).toLocalDate()) - 1] else "", 14, bold = true)
                        Spacer(Modifier.width(8.dp)); T(dev.marobotic.hourglass.core.Alarms.displayLabel(a, cs, es), 13, HColors.muted, maxLines = 1)
                    }
                }
                timer?.let { t ->
                    val remain = repo.timerLeft(t, clock)
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Outlined.Pause, null, tint = HColors.accent, modifier = Modifier.size(16.dp)); Spacer(Modifier.width(8.dp))
                        T(Dates.countdown(remain) + "  " + t.optString("label"), 14)
                    }
                }
            }
        }
    }
}

@Composable
private fun Hero(nav: Nav, f: Occ, session: List<JSONObject>, clock: Long) {
    val state = f.state(clock)
    val live = state == "live"
    val color = hex(f.color)
    val pulse = if (live && LocalMotionEnabled.current) rememberInfiniteTransition(label = "live").animateFloat(0f, 0.09f, infiniteRepeatable(tween(1200, easing = HMotion.ease), RepeatMode.Reverse), label = "wash").value else 0f
    HCard(Modifier.fillMaxWidth(), stripe = color) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Chip((if (live) "LIVE · " else "NEXT · ") + kindLabel(f.kind), if (live) HColors.accent else color)
        }
        Spacer(Modifier.height(8.dp))
        T(f.title, 28, bold = true, modifier = Modifier.background(HColors.accent.copy(alpha = pulse)))
        T(Dates.range(f.startTime, f.endTime), 14, HColors.muted)
        if (f.location != null || f.courseCode != null) {
            Spacer(Modifier.height(4.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                if (f.location != null) { Icon(Icons.Outlined.Place, null, tint = HColors.muted, modifier = Modifier.size(14.dp)); Spacer(Modifier.width(4.dp)); T(f.location, 13, HColors.muted); Spacer(Modifier.width(14.dp)) }
                if (f.courseCode != null) T(f.courseCode, 13, HColors.faint)
            }
        }
        if (f.teacher != null) {
            Spacer(Modifier.height(4.dp))
            Row(verticalAlignment = Alignment.Top) {
                Icon(Icons.Outlined.Person, null, tint = HColors.muted, modifier = Modifier.size(14.dp).padding(top = 2.dp)); Spacer(Modifier.width(4.dp))
                T(f.teacher, 13, HColors.muted)
            }
        }
        Spacer(Modifier.height(12.dp))
        Box(Modifier.fillMaxWidth().height(3.dp).clip(RectangleShape).background(HColors.surface3)) {
            Box(Modifier.fillMaxWidth(if (live) f.progress(clock) else 0f).fillMaxHeight().clip(RectangleShape).background(color))
        }
        Spacer(Modifier.height(6.dp))
        T(when (state) {
            "live" -> Dates.left((f.endMs - clock + 59_999) / 60_000)
            "ended" -> "Ended ${Dates.t(f.endTime)}. Good time to tidy your notes."
            else -> "Starts " + Dates.relative((f.startMs - clock + 59_999) / 60_000)
        }, 14, if (live) HColors.accentInk else HColors.muted)
        Spacer(Modifier.height(12.dp))
        HButton("Notes for this class", Modifier.fillMaxWidth(), primary = true, icon = Icons.Outlined.EditNote) { nav.sessionNote(f, session) }
        Spacer(Modifier.height(8.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            HButton("Mark attendance", Modifier.weight(1f)) { nav.sheets.session = f }
            HButton("···") { nav.sheets.session = f }
        }
    }
}

@Composable
fun TimelineRow(o: Occ, clock: Long, onClick: () -> Unit) {
    val past = clock >= o.endMs
    val live = clock >= o.startMs && !past
    val color = hex(o.color)
    Row(
        Modifier.fillMaxWidth().clip(RectangleShape).background(if (live) color.copy(alpha = 0.14f) else Color.Transparent)
            .clickable(onClick = onClick).padding(horizontal = 10.dp, vertical = 10.dp).alpha(if (past) 0.5f else 1f),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.width(76.dp)) { T(Dates.t(o.startTime), 14, bold = true); T(Dates.t(o.endTime), 11, HColors.faint) }
        Box(Modifier.width(3.dp).height(34.dp).clip(RectangleShape).background(color))
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            T(o.title, 14, maxLines = 1)
            T(listOfNotNull(o.location?.substringBefore(" · "), kindLabel(o.kind), o.courseCode).joinToString(" · "), 12, HColors.muted, maxLines = 1)
        }
        if (live) Box(Modifier.size(8.dp).clip(RectangleShape).background(HColors.accent))
    }
}

@Composable
fun TimerCard(nav: Nav, t: JSONObject, clock: Long, big: Boolean = false) {
    val running = t.optString("state") == "running"
    val remain = nav.repo.timerLeft(t, clock)
    var where by remember { mutableStateOf<androidx.compose.ui.layout.LayoutCoordinates?>(null) }
    HCard(Modifier.fillMaxWidth(), stripe = if (big) (if (running) HColors.accent else HColors.faint) else null, live = "timer:${t.optString("id")}" to t.optLong("updated_at").toString()) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                RollingNumber(Dates.countdown(remain), if (big) 64 else 28, if (running) HColors.fg else HColors.muted)
                T(t.optString("label") + if (!running) "  ·  paused" else "", 12, HColors.muted, maxLines = 1)
            }
            // Starting it again: a little burst.
            IconButton({ if (running) nav.repo.pauseTimer(t) else { nav.repo.resumeTimer(t); Motion.burstAt(where) } }, Modifier.onGloballyPositioned { where = it }) {
                Icon(if (running) Icons.Outlined.Pause else Icons.Outlined.PlayArrow, null, tint = HColors.fg)
            }
            if (!big) IconButton({ nav.repo.stopTimer(t.id) }) { Icon(Icons.Outlined.Close, "Delete timer", tint = HColors.muted) }
        }
        if (big) {
            val frac = (remain.toFloat() / maxOf(1, t.optInt("duration_s"))).coerceIn(0f, 1f)
            Spacer(Modifier.height(8.dp))
            Box(Modifier.fillMaxWidth().height(8.dp).squareProgress(frac))
            Spacer(Modifier.height(16.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                HButton("+1 min", Modifier.weight(1f)) { nav.repo.addMinute(t) }
                HButton("Reset", Modifier.weight(1f)) { nav.repo.restartTimer(t) }
                IconButton({ nav.repo.stopTimer(t.id) }) { Icon(Icons.Outlined.Delete, "Delete timer", tint = HColors.muted) }
            }
        }
    }
}

fun ordinal(n: Int): String = n.toString() + when {
    n % 100 in 11..13 -> "th"
    n % 10 == 1 -> "st"
    n % 10 == 2 -> "nd"
    n % 10 == 3 -> "rd"
    else -> "th"
}

// "Every Tue, Thu", "Daily", "Monthly on the 15th", "Yearly on 2 Nov", "... until Fri 3 Jul 2027"
fun repeatText(e: JSONObject): String {
    val start = e.optString("start_date")
    val r = e.optJSONObject("repeat") ?: return "Once, " + Dates.short(start)
    val n = r.optInt("interval", 1)
    val d = Dates.date(start)
    val freq = r.optString("freq")
    var s = when (freq) {
        "daily" -> if (n > 1) "Every $n days" else "Daily"
        "monthly" -> (if (n > 1) "Every $n months" else "Monthly") + " on the " + ordinal(d.dayOfMonth)
        "yearly" -> (if (n > 1) "Every $n years" else "Yearly") + " on ${d.dayOfMonth} ${Dates.MONTHS[d.monthValue - 1]}"
        else -> (if (n > 1) "Every $n weeks on " else "Every ") + r.ints("days").ifEmpty { listOf(Dates.iso(d)) }.joinToString(", ") { Dates.WEEKDAYS[it - 1] }
    }
    r.str("until")?.let { s += " until " + Dates.short(it) + if (freq == "monthly" || freq == "yearly") " " + it.take(4) else "" }
    return s
}

// ------------------------------------------------------------------ Time

@Composable
fun TimeScreen(nav: Nav, version: Int, clock: Long) {
    val repo = nav.repo
    val (courses, events) = remember(version) { repo.store.all("courses") to repo.events() }
    val alarms = remember(version, clock / 60_000) {
        repo.alarms().map { it to dev.marobotic.hourglass.core.Alarms.next(it, courses, events, clock, repo.zone) }.sortedBy { it.second ?: Long.MAX_VALUE }
    }
    Box(Modifier.fillMaxSize()) {
        LazyColumn(Modifier.fillMaxSize(), contentPadding = ScreenPadding, verticalArrangement = Arrangement.spacedBy(10.dp)) {
            items(alarms, key = { it.first.id }) { (a, next) ->
                val on = a.optInt("enabled") == 1
                HCard(Modifier.fillMaxWidth().alpha(if (on) 1f else 0.55f), live = "alarm:${a.id}" to a.optLong("updated_at").toString()) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        T(a.str("time")?.let { Dates.t(it) } ?: next?.let { Dates.clock(it, repo.zone) } ?: "—", 28, bold = true, modifier = Modifier.weight(1f))
                        var where by remember { mutableStateOf<androidx.compose.ui.layout.LayoutCoordinates?>(null) }
                        // Switching one on: a little burst.
                        Box(Modifier.onGloballyPositioned { where = it }) { Toggle(on) { repo.setAlarmEnabled(a.id, it); if (it) Motion.burstAt(where) } }
                        IconButton({ repo.removeAlarm(a.id) }) { Icon(Icons.Outlined.Delete, "Delete", tint = HColors.muted) }
                    }
                    T(dev.marobotic.hourglass.core.Alarms.displayLabel(a, courses, events), 14, maxLines = 2)
                    val days = a.ints("days")
                    val sub = when {
                        a.str("lead_course_id") != null || a.str("lead_event_id") != null -> "Rings ${a.optInt("lead_minutes")} min before the lecture"
                        a.str("date") != null -> "Once, " + Dates.short(a.optString("date"))
                        days.isEmpty() -> "Every day"
                        days == listOf(1, 2, 3, 4, 5) -> "Weekdays"
                        else -> days.joinToString(", ") { Dates.WEEKDAYS[it - 1] }
                    }
                    T(sub + (next?.let { "  ·  next " + Dates.short(Dates.local(it, repo.zone).toLocalDate()) } ?: ""), 12, HColors.muted, maxLines = 1)
                    if (days.isNotEmpty()) { Spacer(Modifier.height(8.dp)); DayToggles(days) { repo.store.upsert("alarms", mapOf("days" to org.json.JSONArray(it)), a.id) } }
                }
            }
            item { Spacer(Modifier.height(72.dp)) }
        }
        FloatingActionButton({ nav.sheets.alarm = true }, Modifier.align(Alignment.BottomEnd).padding(18.dp), containerColor = HColors.accent, shape = RectangleShape) {
            Icon(Icons.Outlined.Alarm, "Add alarm", tint = Color.White)
        }
    }
}

// Timers: one big number with Start / Stop. Tap the number to change the
// length; + schedules one for later, listed under the buttons.
@Composable
fun TimersScreen(nav: Nav, version: Int, clock: Long) {
    val repo = nav.repo
    val all = remember(version) { repo.timers() }
    val current = all.filter { (it.optString("state") == "running" && it.optLong("start_at") <= clock) || it.optString("state") == "paused" }.minByOrNull { it.optLong("ends_at") }
    val upcoming = all.filter { it.optString("state") == "running" && it.optLong("start_at") > clock }.sortedBy { it.optLong("start_at") }
    var length by rememberSaveable { mutableStateOf(25) }
    var dialog by remember { mutableStateOf<Boolean?>(null) } // false: length, true: for later
    LazyColumn(Modifier.fillMaxSize(), contentPadding = ScreenPadding, horizontalAlignment = Alignment.CenterHorizontally) {
        item { Section("Quick timers") }
        item { Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            for (m in listOf(5, 10, 25, 50)) HButton("$m min") { repo.startTimer(m * 60, "") }
            HButton("Custom") { dialog = false }
        } }
        items(all.filter { it !in upcoming }, key = { it.id }) { t ->
            Spacer(Modifier.height(16.dp))
            TimerCard(nav, t, clock, big = true)
        }
        item {
            Spacer(Modifier.height(16.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                HButton("Start $length min", Modifier.weight(1f), primary = true, icon = Icons.Outlined.PlayArrow) {
                    repo.startTimer(length * 60, "")
                }
                HButton("Later", icon = Icons.Outlined.Add) { dialog = true }
            }
        }
        if (upcoming.isNotEmpty()) item { Spacer(Modifier.height(28.dp)); Section("Upcoming", modifier = Modifier.fillMaxWidth()) }
        items(upcoming, key = { it.id }) { t ->
            Row(Modifier.fillMaxWidth().padding(vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                T(Dates.clock(t.optLong("start_at"), repo.zone), 16, bold = true, modifier = Modifier.width(110.dp))
                T(t.optString("label"), 13, HColors.muted, maxLines = 1, modifier = Modifier.weight(1f))
                IconButton({ repo.stopTimer(t.id) }) { Icon(Icons.Outlined.Delete, "Delete", tint = HColors.muted) }
            }
        }
    }
    dialog?.let { later ->
        var mins by remember { mutableStateOf(length.toString()) }
        var at by remember { mutableStateOf("%02d:00".format((java.time.LocalTime.now(repo.zone).hour + 1) % 24)) }
        var label by remember { mutableStateOf("") }
        androidx.compose.material3.AlertDialog(
            onDismissRequest = { dialog = null },
            containerColor = HColors.surface,
            shape = RectangleShape,
            title = { T(if (later) "Timer for later" else "Timer length", 18, bold = true) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Field(mins, { mins = it.filter { c -> c.isDigit() }.take(4) }, "Minutes", Modifier.fillMaxWidth())
                    Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        for (m in listOf(5, 10, 15, 25, 30, 45, 60)) HButton("$m") { mins = m.toString() }
                    }
                    if (later) {
                        TimeField(at, { at = it }, "STARTS AT", Modifier.fillMaxWidth())
                        Field(label, { label = it }, "Label (optional)", Modifier.fillMaxWidth())
                    }
                }
            },
            confirmButton = {
                HButton(if (later) "Schedule" else "Set", primary = true, enabled = (mins.toIntOrNull() ?: 0) > 0) {
                    val m = mins.toInt()
                    if (later) {
                        val now = java.time.ZonedDateTime.now(repo.zone)
                        var d = now.toLocalDate().atTime(Dates.time(at)).atZone(repo.zone)
                        if (!d.isAfter(now)) d = d.plusDays(1)
                        repo.startTimer(m * 60, label, startAt = d.toInstant().toEpochMilli())
                    } else length = m
                    dialog = null
                }
            },
            dismissButton = { HButton("Cancel") { dialog = null } },
        )
    }
}

// World clock tab: cities, and which one is the app's time zone (synced).
@Composable
fun ClockScreen(nav: Nav, version: Int, clock: Long) {
    val repo = nav.repo
    val clocks = remember(version) { repo.clocks() }
    var query by rememberSaveable { mutableStateOf("") }
    val now = java.time.Instant.ofEpochMilli(clock)
    val home = repo.zone
    val homeDate = now.atZone(home).toLocalDate()
    val homeOff = home.rules.getOffset(now).totalSeconds / 60
    LazyColumn(Modifier.fillMaxSize(), contentPadding = androidx.compose.foundation.layout.PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        item {
            Column {
                T("Hourglass runs on ${home.id.substringAfterLast('/').replace('_', ' ')} time", 13, HColors.muted)
            }
        }
        item { Field(query, { query = it }, "Add a city, e.g. Tokyo", Modifier.fillMaxWidth()) }
        val q = query.trim().lowercase().replace(' ', '_')
        if (q.isNotEmpty()) {
            val hits = java.time.ZoneId.getAvailableZoneIds().filter { it.contains('/') && it.lowercase().contains(q) }.sorted().take(8)
            if (hits.isNotEmpty()) item {
                // Matches drop down under the field.
                Column(Modifier.fillMaxWidth().offset(y = (-10).dp).background(HColors.surface).border(1.dp, HColors.faint)) {
                    hits.forEachIndexed { i, z ->
                        val t = now.atZone(java.time.ZoneId.of(z))
                        if (i > 0) Box(Modifier.fillMaxWidth().height(1.dp).background(HColors.border))
                        Row(Modifier.fillMaxWidth().clickable { repo.addClock(z); query = "" }.padding(horizontal = 14.dp, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                            T(z.substringAfterLast('/').replace('_', ' '), 15)
                            Spacer(Modifier.width(8.dp))
                            T(z.substringBefore('/').replace('_', ' '), 12, HColors.faint, modifier = Modifier.weight(1f))
                            T(Dates.t("%02d:%02d".format(t.hour, t.minute)), 15, HColors.muted)
                        }
                    }
                }
            }
        }
        items(clocks, key = { it.optString("id") }) { c ->
            val z = runCatching { java.time.ZoneId.of(c.optString("zone")) }.getOrNull() ?: return@items
            val t = now.atZone(z)
            val isHome = z.id == home.id
            val diff = z.rules.getOffset(now).totalSeconds / 60 - homeOff
            val day = when { t.toLocalDate() == homeDate -> "Today"; t.toLocalDate().isAfter(homeDate) -> "Tomorrow"; else -> "Yesterday" }
            HCard(Modifier.fillMaxWidth(), stripe = if (isHome) HColors.accent else null) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    T(c.optString("label"), 16, bold = true, modifier = Modifier.weight(1f))
                    if (isHome) Chip("App time", HColors.accent) else IconButton({ repo.removeClock(c.optString("id")) }) { Icon(Icons.Outlined.Close, "Remove", tint = HColors.faint) }
                }
                RollingNumber(Dates.t("%02d:%02d".format(t.hour, t.minute)), 28)
                T(day + if (isHome) "" else "  ·  " + (if (diff == 0) "same time" else (if (diff > 0) "+" else "−") + "${kotlin.math.abs(diff) / 60}" + (if (kotlin.math.abs(diff) % 60 != 0) ":%02d".format(kotlin.math.abs(diff) % 60) else "") + " h"), 14, HColors.muted)
                if (!isHome) {
                    Spacer(Modifier.height(8.dp))
                    HButton("Use as app time") { repo.setHomeClock(c.optString("id")) }
                }
            }
        }
    }
}
