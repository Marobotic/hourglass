package dev.marobotic.hourglass.ui

import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.animation.togetherWith
import androidx.compose.material.icons.outlined.MoreHoriz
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
import androidx.compose.material3.Text
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material.icons.outlined.PersonOutline
import androidx.compose.material.icons.outlined.NotificationsNone
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.material.icons.outlined.SkipNext
import androidx.compose.material.icons.outlined.Undo
import androidx.compose.foundation.layout.heightIn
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
        if (preview.isNotEmpty()) { Spacer(Modifier.height(4.dp)); T(preview, 13, HColors.muted, maxLines = 2) }
    }
}

// ------------------------------------------------------------------ Now

// Round 5 phone: the date over the clock, the hero card (live: the progress line, this class's notes, New note and
// Mark attended), the running timer and next alarm as two tiles, the rest of today as a timeline, then today's notes.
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
    // The hero lists this class's notes; today's other notes follow the timeline.
    val heroNotes = remember(version, current?.first?.courseId, current?.first?.session) {
        current?.first?.takeIf { it.courseId != null }?.let { b ->
            val s = dev.marobotic.hourglass.core.Now.sessionNotes(repo.notes(), b)
            (s.session.map { it to "Today" } + s.pinned.map { it to "Pinned" } + s.last.map { it to "Last class" }).take(3)
        } ?: emptyList()
    }
    val todayNotes = remember(version, today, heroNotes) {
        val shown = heroNotes.map { it.first.id }.toSet()
        repo.notes().filter { it.str("session_date") == today.toString() && it.id !in shown }
            .sortedWith(compareByDescending<JSONObject> { it.optInt("pinned") }.thenByDescending { it.optLong("updated_at") }).take(6)
    }
    val (cs, es) = remember(version) { repo.store.all("courses") to repo.events() }
    val alarm = remember(version, clock / 60_000) {
        repo.alarms().mapNotNull { a -> dev.marobotic.hourglass.core.Alarms.nextRing(a, cs, es, clock, zone, dev.marobotic.hourglass.alarm.RingSync.stoppedAt(repo, a.id))?.let { a to it } }.minByOrNull { it.second }
    }
    val timer = remember(version) { repo.timers().firstOrNull { it.optString("state") == "running" || it.optString("state") == "paused" } }
    LazyColumn(Modifier.fillMaxSize(), contentPadding = androidx.compose.foundation.layout.PaddingValues(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 96.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
        item { NowClock(today, clock, zone) }
        item { NowHero(nav, current, heroNotes, today, clock) }
        if (alarm != null || timer != null) item {
            Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                timer?.let { TimerTile(nav, it, clock, Modifier.weight(1f).fillMaxHeight()) }
                alarm?.let { (a, at) -> AlarmTile(nav, a, at, today, Modifier.weight(1f).fillMaxHeight()) }
            }
        }
        if (later.isNotEmpty()) item {
            Column {
                Section("Rest of today", if (later.size > 1) "${later.size} more" else null)
                Spacer(Modifier.height(8.dp))
                later.forEachIndexed { i, b -> RestRow(b, clock, first = i == 0, last = i == later.lastIndex) { nav.sheets.session = b.first } }
            }
        }
        if (todayNotes.isNotEmpty()) item {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Section("Notes for today", todayNotes.size.toString())
                for (n in todayNotes) NoteCard(nav, n, today, lines = 2) { nav.openNote(n) }
            }
        }
    }
}

// TUESDAY 6 OCTOBER, then the time big with its seconds small beside it.
@Composable
private fun NowClock(today: java.time.LocalDate, clock: Long, zone: java.time.ZoneId) {
    val t = Dates.local(clock, zone)
    val hm = if (Dates.h24) "%02d:%02d".format(t.hour, t.minute) else "${(t.hour + 11) % 12 + 1}:%02d".format(t.minute)
    Column {
        Caps("${today.dayOfWeek.name} ${today.dayOfMonth} ${today.month.name}", HColors.muted, size = 13)
        Row(verticalAlignment = Alignment.Bottom) {
            Text(hm, color = HColors.fg, fontFamily = UiFont, fontWeight = FontWeight.Bold, fontSize = 64.sp, lineHeight = 68.sp, letterSpacing = (-1).sp, style = androidx.compose.ui.text.TextStyle(fontFeatureSettings = "tnum"))
            Spacer(Modifier.width(8.dp))
            Column(Modifier.padding(bottom = 10.dp)) {
                if (!Dates.h24) T(if (t.hour < 12) "AM" else "PM", 13, HColors.muted, bold = true)
                T("%02d".format(t.second), 20, HColors.faint, bold = true, tnum = true)
            }
        }
    }
}

@Composable
private fun NowHero(nav: Nav, current: dev.marobotic.hourglass.core.Block?, notes: List<Pair<JSONObject, String>>, today: java.time.LocalDate, clock: Long) {
    val repo = nav.repo
    val block = current?.first
    if (block == null) {
        // Day off: one quiet card, never a big empty hero.
        val noCourses = repo.courses().isEmpty()
        HCard(Modifier.fillMaxWidth()) {
            Row { Chip("Day off", HColors.muted, outline = true) }
            Spacer(Modifier.height(12.dp))
            T(if (noCourses) "Add your classes to get started" else "Nothing on today", 24, bold = true)
            Spacer(Modifier.height(4.dp))
            T(if (noCourses) "Hourglass opens the right notes when a class starts." else "Nothing in the next 12 hours.", 14, HColors.muted)
            if (noCourses) { Spacer(Modifier.height(16.dp)); HButton("Add a course", primary = true, icon = Icons.Outlined.Add) { nav.sheets.course = true to null } }
        }
        return
    }
    val endMs = current.endMs
    val live = clock >= current.startMs && clock < endMs
    val color = hex(block.color)
    val reduce = reduceMotion()
    val pulse = if (live && !reduce) rememberInfiniteTransition(label = "live").animateFloat(1f, 0.55f, infiniteRepeatable(tween(1200, easing = HMotion.Ease), RepeatMode.Reverse), label = "pulse").value else 1f
    val frac = if (live) ((clock - current.startMs).toFloat() / maxOf(1L, endMs - current.startMs)).coerceIn(0f, 1f) else 0f
    val progress by androidx.compose.animation.core.animateFloatAsState(frac, HMotion.meter(), label = "progress")
    val shape = RectangleShape
    Row(
        Modifier.fillMaxWidth()
            .background(HColors.surface)
            .background(if (live) androidx.compose.ui.graphics.Brush.verticalGradient(listOf(HColors.accent.copy(alpha = 0.16f), HColors.accent.copy(alpha = 0.05f))) else androidx.compose.ui.graphics.SolidColor(Color.Transparent))
            .border(1.dp, if (live) HColors.accent.copy(alpha = 0.45f) else HColors.border, shape).raised()
            .clickable { nav.sheets.session = block }
            .height(IntrinsicSize.Min),
    ) {
        Box(Modifier.width(3.dp).fillMaxHeight().background(color))
        Column(Modifier.weight(1f).padding(start = 17.dp, end = 16.dp, top = 18.dp, bottom = 18.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                if (live) Chip("Live", HColors.accent.copy(alpha = 0.6f + 0.4f * pulse), solid = true, dot = true) else Chip(if (block.date == today) "Next" else "Next · " + Dates.short(block.date), HColors.muted, outline = true)
                Spacer(Modifier.width(6.dp))
                Chip(kindLabel(block.kind), HColors.muted, outline = true)
                Grow()
                if (live) {
                    val left = Dates.left((endMs - clock + 59_999) / 60_000)
                    val big = left.removeSuffix(" left").removeSuffix(" min")
                    Row(verticalAlignment = Alignment.Bottom) {
                        T(big, 24, bold = true, tnum = true)
                        Spacer(Modifier.width(4.dp))
                        T(if (left.endsWith(" min left")) "min left" else "left", 13, HColors.accentInk, modifier = Modifier.padding(bottom = 3.dp))
                    }
                } else T(Dates.relative((current.startMs - clock + 59_999) / 60_000), 13, HColors.muted, medium = true)
            }
            Spacer(Modifier.height(12.dp))
            T(block.title, 28, bold = true, maxLines = 2)
            Spacer(Modifier.height(4.dp))
            T(listOfNotNull(Dates.range(current.startTime, current.endTime), block.location, block.teacher?.substringBefore(",")).joinToString(" · "), 14, HColors.muted, maxLines = 2)
            if (live) {
                Spacer(Modifier.height(18.dp))
                LiveProgress(progress, Dates.t(current.startTime), Dates.t(current.endTime), Dates.clock(clock, repo.zone), pulse)
            }
            if (notes.isNotEmpty()) {
                Spacer(Modifier.height(14.dp))
                for ((n, when_) in notes) {
                    Box(Modifier.fillMaxWidth().height(1.dp).background(if (live) HColors.accent.copy(alpha = 0.18f) else HColors.border))
                    Row(Modifier.fillMaxWidth().clickable { nav.openNote(n) }.height(44.dp), verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Outlined.Description, null, tint = HColors.muted, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(10.dp))
                        T(n.optString("title").ifBlank { "Untitled" }, 14, medium = true, maxLines = 1, modifier = Modifier.weight(1f))
                        Spacer(Modifier.width(8.dp))
                        T(when_, 12, HColors.faint, maxLines = 1)
                    }
                }
            }
            if (block.courseId != null) {
                Spacer(Modifier.height(if (notes.isEmpty()) 18.dp else 8.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    val session = notes.filter { it.second == "Today" }.map { it.first }
                    // Opens this session's note when there is one, so a tap never makes a second.
                    HButton(if (session.isNotEmpty()) "Open note" else "New note", Modifier.weight(1f), primary = true, icon = Icons.Outlined.Edit) { nav.sessionNote(block, session) }
                    if (live || clock >= current.startMs) {
                        val marked = block.mark == "attended"
                        HButton(if (marked) "Attended" else "Mark attended", Modifier.weight(1f), icon = if (marked) Icons.Outlined.Check else Icons.Outlined.PersonOutline) {
                            repo.setMarks(listOf(block), if (marked) null else "attended")
                        }
                    } else HButton("", icon = Icons.Outlined.MoreHoriz) { nav.sheets.session = block }
                }
            }
        }
    }
}

// The class so far: a track with a tick every quarter of the class, the filled part in red ending in a hot head with
// a soft glow, and start · now · end under it.
@Composable
private fun LiveProgress(p: Float, start: String, end: String, now: String, pulse: Float) {
    Column(Modifier.fillMaxWidth()) {
        androidx.compose.foundation.Canvas(Modifier.fillMaxWidth().height(16.dp)) {
            val y = size.height / 2
            val h = 4.dp.toPx()
            drawRect(HColors.surface4, Offset(0f, y - h / 2), Size(size.width, h))
            drawRect(HColors.accent, Offset(0f, y - h / 2), Size(size.width * p, h))
            for (k in 1..3) drawRect(HColors.bg.copy(alpha = 0.6f), Offset(size.width * k / 4f - 1.dp.toPx() / 2, y - h / 2), Size(1.dp.toPx(), h))
            val x = (size.width * p).coerceIn(1.dp.toPx(), size.width - 1.dp.toPx())
            drawCircle(androidx.compose.ui.graphics.Brush.radialGradient(listOf(HColors.glowHot.copy(alpha = 0.55f * pulse), Color.Transparent), center = Offset(x, y), radius = 14.dp.toPx()), radius = 14.dp.toPx(), center = Offset(x, y))
            drawRect(HColors.glowHot, Offset(x - 1.dp.toPx(), 0f), Size(2.dp.toPx(), size.height))
        }
        Spacer(Modifier.height(6.dp))
        // start · "9:37 now" (following the head, kept clear of the two ends) · end. A plain Layout: the hero
        // measures its height from its content, which lazy and constraint layouts can't answer.
        val gap = with(androidx.compose.ui.platform.LocalDensity.current) { 8.dp.roundToPx() }
        androidx.compose.ui.layout.Layout(content = {
            T(start, 12, HColors.faint, tnum = true, maxLines = 1)
            T(end, 12, HColors.faint, tnum = true, maxLines = 1)
            T("$now now", 12, HColors.soft, bold = true, tnum = true, maxLines = 1)
        }, modifier = Modifier.fillMaxWidth()) { ms, c ->
            val ps = ms.map { it.measure(androidx.compose.ui.unit.Constraints()) }
            val w = c.maxWidth
            layout(w, ps.maxOf { it.height }) {
                ps[0].place(0, 0)
                ps[1].place(w - ps[1].width, 0)
                val lo = ps[0].width + gap
                val hi = w - ps[1].width - gap - ps[2].width
                if (hi >= lo) ps[2].place((w * p - ps[2].width / 2f).toInt().coerceIn(lo, hi), 0)
            }
        }
    }
}

// The running timer: a ring that empties as it counts down (tap it to pause or go on), the time and its label.
@Composable
private fun TimerTile(nav: Nav, t: JSONObject, clock: Long, modifier: Modifier) {
    val running = t.optString("state") == "running"
    val remain = nav.repo.timerLeft(t, clock)
    val frac = (remain.toFloat() / maxOf(1, t.optInt("duration_s"))).coerceIn(0f, 1f)
    val shown by androidx.compose.animation.core.animateFloatAsState(frac, androidx.compose.animation.core.tween(900, easing = androidx.compose.animation.core.LinearEasing), label = "ring")
    Row(modifier.background(HColors.surface).border(1.dp, HColors.border).raised().clickable { nav.tab = TAB_TIME; nav.timeSub = 2 }.padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.size(40.dp).clickable { if (running) nav.repo.pauseTimer(t) else nav.repo.resumeTimer(t) }, contentAlignment = Alignment.Center) {
            androidx.compose.foundation.Canvas(Modifier.size(36.dp)) {
                val w = 3.dp.toPx()
                drawArc(HColors.border2, 0f, 360f, false, topLeft = Offset(w / 2, w / 2), size = Size(size.width - w, size.height - w), style = androidx.compose.ui.graphics.drawscope.Stroke(w))
                drawArc(if (running) HColors.accent else HColors.muted, -90f, 360f * shown, false, topLeft = Offset(w / 2, w / 2), size = Size(size.width - w, size.height - w), style = androidx.compose.ui.graphics.drawscope.Stroke(w))
            }
            Icon(if (running) Icons.Outlined.Pause else Icons.Outlined.PlayArrow, if (running) "Pause" else "Go on", tint = if (running) HColors.accentInk else HColors.fg, modifier = Modifier.size(16.dp))
        }
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            T(Dates.countdown(remain), 20, if (running) HColors.fg else HColors.muted, bold = true, tnum = true, maxLines = 1)
            T(t.optString("label").ifBlank { "Timer" } + if (!running) " · paused" else "", 13, HColors.muted, maxLines = 1)
        }
    }
}

// The next alarm: a bell, its time and what it is for.
@Composable
private fun AlarmTile(nav: Nav, a: JSONObject, at: Long, today: java.time.LocalDate, modifier: Modifier) {
    val repo = nav.repo
    val zone = repo.zone
    val d = Dates.local(at, zone).toLocalDate()
    val (cs, es) = remember(a) { repo.store.all("courses") to repo.events() }
    Row(modifier.background(HColors.surface).border(1.dp, HColors.border).raised().clickable { nav.tab = TAB_TIME; nav.timeSub = 0 }.padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.size(40.dp).background(HColors.surface3), contentAlignment = Alignment.Center) {
            Icon(Icons.Outlined.NotificationsNone, null, tint = HColors.gold, modifier = Modifier.size(20.dp))
        }
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            T(Dates.clock(at, zone), 20, bold = true, tnum = true, maxLines = 1)
            T(dev.marobotic.hourglass.core.Alarms.displayLabel(a, cs, es) + if (d != today) " · " + Dates.WEEKDAYS[Dates.iso(d) - 1] else "", 13, HColors.muted, maxLines = 1)
        }
    }
}

// The rest of today: the time, a node in the course colour on a thin line, the title and what it is; the next one
// says when it starts.
@Composable
private fun RestRow(b: dev.marobotic.hourglass.core.Block, clock: Long, first: Boolean, last: Boolean, onClick: () -> Unit) {
    val o = b.first
    val color = hex(o.color)
    Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min).clickable(onClick = onClick), verticalAlignment = Alignment.Top) {
        T(Dates.t(b.startTime), 14, bold = true, tnum = true, maxLines = 1, modifier = Modifier.width(72.dp).padding(top = 2.dp))
        Box(Modifier.width(24.dp).fillMaxHeight()) {
            if (!last) Box(Modifier.padding(top = 18.dp).width(1.dp).fillMaxHeight().background(HColors.border2).align(Alignment.TopCenter))
            Box(Modifier.padding(top = 5.dp).size(10.dp).background(color).align(Alignment.TopCenter))
        }
        Spacer(Modifier.width(8.dp))
        Column(Modifier.weight(1f).padding(bottom = 18.dp)) {
            T(o.title, 16, bold = true, maxLines = 1)
            T(listOfNotNull(kindLabel(o.kind), o.location?.substringBefore(" · "), o.teacher?.substringBefore(",")).joinToString(" · "), 13, HColors.muted, maxLines = 1)
            if (first) {
                Spacer(Modifier.height(2.dp))
                T("Next · starts " + Dates.relative((b.startMs - clock + 59_999) / 60_000), 13, HColors.tealInk, medium = true, maxLines = 1)
            }
        }
    }
}

@Composable
private fun Hero(nav: Nav, f: Occ, session: List<JSONObject>, clock: Long) {
    val state = f.state(clock)
    val live = state == "live"
    val color = hex(f.color)
    val pulse by rememberInfiniteTransition(label = "p").animateFloat(1f, 0.25f, infiniteRepeatable(tween(900), RepeatMode.Reverse), label = "a")
    HCard(Modifier.fillMaxWidth(), stripe = color) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            if (live) { Box(Modifier.size(8.dp).alpha(pulse).clip(RectangleShape).background(HColors.accent)); Spacer(Modifier.width(8.dp)) }
            T(when (state) { "live" -> "LIVE NOW"; "ended" -> "JUST ENDED"; else -> "UP NEXT" }, 11, if (live) HColors.accent else HColors.muted, bold = true, spacing = 1.6)
            Spacer(Modifier.width(8.dp))
            Chip(kindLabel(f.kind), color)
            Grow()
            T(Dates.range(f.startTime, f.endTime), 14, HColors.muted)
        }
        Spacer(Modifier.height(8.dp))
        T(f.title, 28, bold = true)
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
        Box(Modifier.fillMaxWidth().height(6.dp).clip(RectangleShape).background(HColors.surface2)) {
            Box(Modifier.fillMaxWidth(if (live) f.progress(clock) else 0f).fillMaxHeight().clip(RectangleShape).background(color))
        }
        Spacer(Modifier.height(6.dp))
        T(when (state) {
            "live" -> Dates.left((f.endMs - clock + 59_999) / 60_000)
            "ended" -> "Ended ${Dates.t(f.endTime)}. Good time to tidy your notes."
            else -> "Starts " + Dates.relative((f.startMs - clock + 59_999) / 60_000)
        }, 12, HColors.muted)
        Spacer(Modifier.height(12.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            HButton(if (session.isNotEmpty()) "Open today's note" else "Start today's note", Modifier.weight(1f), primary = true, icon = Icons.Outlined.EditNote) { nav.sessionNote(f, session) }
            HButton("", icon = Icons.Outlined.FolderOpen) { nav.sheets.session = f }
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
                T(Dates.countdown(remain), if (big) 34 else 22, if (running) HColors.fg else HColors.muted, bold = true)
                T(t.optString("label") + if (!running) "  ·  paused" else "", 12, HColors.muted, maxLines = 1)
            }
            // Starting it again: a little burst.
            IconButton({ if (running) nav.repo.pauseTimer(t) else { nav.repo.resumeTimer(t); Motion.burstAt(where) } }, Modifier.onGloballyPositioned { where = it }) {
                Icon(if (running) Icons.Outlined.Pause else Icons.Outlined.PlayArrow, null, tint = HColors.fg)
            }
            IconButton({ nav.repo.stopTimer(t.id) }) { Icon(Icons.Outlined.Close, null, tint = HColors.muted) }
        }
        if (big) {
            val frac = (remain.toFloat() / maxOf(1, t.optInt("duration_s"))).coerceIn(0f, 1f)
            Spacer(Modifier.height(8.dp))
            Box(Modifier.fillMaxWidth().height(4.dp).clip(RectangleShape).background(HColors.surface2)) {
                Box(Modifier.fillMaxWidth(frac).fillMaxHeight().background(HColors.accent))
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
    val zone = repo.zone
    val (courses, events) = remember(version) { repo.store.all("courses") to repo.events() }
    val alarms = remember(version, clock / 60_000) {
        repo.alarms().map { it to dev.marobotic.hourglass.core.Alarms.nextRing(it, courses, events, clock, zone, dev.marobotic.hourglass.alarm.RingSync.stoppedAt(repo, it.id)) }.sortedBy { it.second ?: Long.MAX_VALUE }
    }
    val ringing = alarms.mapNotNull { (a, n) -> if (a.optInt("enabled") == 1 && n != null) a to n else null }
    val today = Dates.local(clock, zone).toLocalDate()
    fun dayWord(at: Long): String = Dates.local(at, zone).toLocalDate().let { d -> if (d == today) "Today" else if (d == today.plusDays(1)) "Tomorrow" else Dates.short(d) }
    LazyColumn(Modifier.fillMaxSize(), contentPadding = androidx.compose.foundation.layout.PaddingValues(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 32.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        ringing.firstOrNull()?.let { (a, at) ->
            item(key = "next") {
                // The next ring first: big, with what it is and the one after it.
                val then = ringing.getOrNull(1)
                Column(
                    Modifier.fillMaxWidth().background(HColors.surface)
                        .background(androidx.compose.ui.graphics.Brush.linearGradient(listOf(HColors.gold.copy(alpha = 0.07f), Color.Transparent)))
                        .border(1.dp, HColors.border).raised().padding(20.dp),
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) { Caps("Next ring"); Grow(); T(Dates.relative((at - clock + 59_999) / 60_000), 13, HColors.muted) }
                    Spacer(Modifier.height(8.dp))
                    Text(Dates.clock(at, zone), color = HColors.fg, fontFamily = UiFont, fontWeight = FontWeight.Bold, fontSize = 56.sp, lineHeight = 60.sp, letterSpacing = (-1).sp, style = androidx.compose.ui.text.TextStyle(fontFeatureSettings = "tnum"))
                    Spacer(Modifier.height(8.dp))
                    T(dev.marobotic.hourglass.core.Alarms.displayLabel(a, courses, events), 16, bold = true, maxLines = 1)
                    T(dayWord(at) + (then?.let { (b, bt) -> " · then " + dev.marobotic.hourglass.core.Alarms.displayLabel(b, courses, events) + " " + Dates.clock(bt, zone) + (if (Dates.local(bt, zone).toLocalDate() != today) " " + Dates.WEEKDAYS[Dates.iso(Dates.local(bt, zone).toLocalDate()) - 1] else "") } ?: ""), 13, HColors.muted, maxLines = 1)
                }
            }
        }
        item(key = "head") {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.weight(1f)) { Section("Alarms", if (alarms.isEmpty()) null else "${alarms.size} · ${alarms.count { it.first.optInt("enabled") == 1 }} on") }
                Spacer(Modifier.width(12.dp))
                HButton("New", icon = Icons.Outlined.Add, compact = true) { nav.sheets.alarm = true }
            }
        }
        if (alarms.isEmpty()) item { T("No alarms yet. Add one at a time, or before a course.", 14, HColors.muted) }
        items(alarms, key = { it.first.id }) { (a, next) -> AlarmCard(nav, a, next, clock, courses, events) { dayWord(it) } }
    }
}

// One alarm: the time big with its switch, what it is for, when it rings next (or that its next ring is skipped,
// struck through in gold), the days it rings and Skip once / Undo skip.
@Composable
private fun AlarmCard(nav: Nav, a: JSONObject, next: Long?, clock: Long, courses: List<JSONObject>, events: List<JSONObject>, dayWord: (Long) -> String) {
    val repo = nav.repo
    val zone = repo.zone
    val on = a.optInt("enabled") == 1
    val skipped = if (on) repo.skippedRing(a.id, clock) else null
    val days = a.ints("days")
    val lead = a.str("lead_course_id") != null || a.str("lead_event_id") != null
    val sub = when {
        lead -> "Rings ${a.optInt("lead_minutes")} min before every session"
        a.str("date") != null -> "Once, " + Dates.short(a.optString("date"))
        days.isEmpty() -> "Every day"
        days == listOf(1, 2, 3, 4, 5) -> "Weekdays"
        else -> days.joinToString(", ") { Dates.WEEKDAYS[it - 1] }
    }
    Column(
        Modifier.fillMaxWidth().lively("alarm:${a.id}", a.optLong("updated_at").toString() + (skipped ?: 0L))
            .background(HColors.surface)
            .let { if (skipped != null) it.background(androidx.compose.ui.graphics.Brush.linearGradient(listOf(HColors.gold.copy(alpha = 0.06f), Color.Transparent))) else it }
            .border(1.dp, if (skipped != null) HColors.gold.copy(alpha = 0.4f) else HColors.border).raised()
            .padding(start = 20.dp, end = 12.dp, top = 16.dp, bottom = 16.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(a.str("time")?.let { Dates.t(it) } ?: next?.let { Dates.clock(it, zone) } ?: "—", Modifier.weight(1f).alpha(if (on) 1f else 0.45f),
                color = HColors.fg, fontFamily = UiFont, fontWeight = FontWeight.Bold, fontSize = 40.sp, lineHeight = 44.sp, style = androidx.compose.ui.text.TextStyle(fontFeatureSettings = "tnum"), maxLines = 1)
            var where by remember { mutableStateOf<androidx.compose.ui.layout.LayoutCoordinates?>(null) }
            // Switching one on: a little burst.
            Box(Modifier.onGloballyPositioned { where = it }) { Toggle(on) { repo.setAlarmEnabled(a.id, it); if (it) Motion.burstAt(where) } }
            IconButton({ nav.sheets.confirm = Triple("Delete alarm?", "\"${dev.marobotic.hourglass.core.Alarms.displayLabel(a, courses, events)}\" is removed from every device.") { repo.removeAlarm(a.id) } }) {
                Icon(Icons.Outlined.Delete, "Delete", tint = HColors.faint, modifier = Modifier.size(20.dp))
            }
        }
        Column(Modifier.alpha(if (on) 1f else 0.55f)) {
            Spacer(Modifier.height(4.dp))
            T(dev.marobotic.hourglass.core.Alarms.displayLabel(a, courses, events), 16, bold = true, maxLines = 2)
            T(sub, 13, HColors.muted, maxLines = 1)
            Spacer(Modifier.height(4.dp))
            if (skipped != null) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Outlined.SkipNext, null, tint = HColors.gold, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(6.dp))
                    T("Skipped once · ", 13, HColors.gold, medium = true)
                    Text(dayWord(skipped) + " " + Dates.clock(skipped, zone), color = HColors.gold, fontFamily = UiFont, fontSize = 13.sp, textDecoration = androidx.compose.ui.text.style.TextDecoration.LineThrough, maxLines = 1)
                }
                if (next != null) T("Rings again " + dayWord(next) + " " + Dates.clock(next, zone), 13, HColors.muted, maxLines = 1)
            } else if (on && next != null) {
                T("Next ring " + dayWord(next).let { if (it == "Today" || it == "Tomorrow") it.lowercase() else it } + " · " + Dates.relative((next - clock + 59_999) / 60_000), 13, HColors.tealInk, medium = true, maxLines = 1)
            }
            Spacer(Modifier.height(12.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                if (!lead && a.str("date") == null) {
                    // The days it rings: the letter, underlined in red when on.
                    for (d in 1..7) {
                        val dayOn = days.isEmpty() || d in days
                        Column(Modifier.width(24.dp).padding(end = 4.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                            Box(Modifier.size(20.dp).background(if (dayOn) HColors.surface3 else Color.Transparent), contentAlignment = Alignment.Center) {
                                T("MTWTFSS"[d - 1].toString(), 12, if (dayOn) HColors.fg else HColors.faint, bold = true)
                            }
                            Box(Modifier.width(20.dp).height(2.dp).background(if (dayOn) HColors.accent else Color.Transparent))
                        }
                    }
                }
                Grow()
                if (skipped != null) HButton("Undo skip", compact = true, icon = Icons.Outlined.Undo) { repo.unskipAlarm(a.id) }
                else if (on && next != null) HButton("Skip once", compact = true, icon = Icons.Outlined.SkipNext) { repo.skipAlarm(a.id, next) }
            }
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
        item { Spacer(Modifier.height(24.dp)) }
        item { T(current?.optString("label")?.ifBlank { null } ?: if (current != null) "Timer" else "Tap the time to change it", 14, HColors.muted) }
        item {
            // The countdown inside a ring that empties second by second (the desktop's timer ring).
            val left = current?.let { repo.timerLeft(it, clock) } ?: length * 60L
            val frac = current?.let { (left.toFloat() / maxOf(1, it.optInt("duration_s"))).coerceIn(0f, 1f) } ?: 1f
            val shown by androidx.compose.animation.core.animateFloatAsState(frac, androidx.compose.animation.core.tween(900, easing = androidx.compose.animation.core.LinearEasing), label = "timer-ring")
            val running = current?.optString("state") == "running"
            Box(Modifier.padding(vertical = 12.dp).size(280.dp).clickable(enabled = current == null) { dialog = false }, contentAlignment = Alignment.Center) {
                androidx.compose.foundation.Canvas(Modifier.fillMaxSize()) {
                    val w = 4.dp.toPx()
                    val tl = Offset(w / 2, w / 2)
                    val sz = Size(size.width - w, size.height - w)
                    drawArc(HColors.surface4, 0f, 360f, false, topLeft = tl, size = sz, style = androidx.compose.ui.graphics.drawscope.Stroke(w))
                    if (current != null) drawArc(if (running) HColors.accent else HColors.muted, -90f, 360f * shown, false, topLeft = tl, size = sz, style = androidx.compose.ui.graphics.drawscope.Stroke(w))
                }
                T(Dates.countdown(left), if (left >= 3600) 56 else 72, if (current != null) HColors.fg else HColors.muted, bold = true, tnum = true, maxLines = 1)
            }
        }
        item {
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                HButton(if (current != null) "Stop timer" else "Start timer", Modifier.width(200.dp), primary = true, icon = if (current != null) Icons.Outlined.Close else Icons.Outlined.PlayArrow) {
                    if (current != null) repo.stopTimer(current.id) else repo.startTimer(length * 60, "")
                }
                HButton("", icon = Icons.Outlined.Add) { dialog = true }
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
    val homeId = remember(version) { repo.homeClock()?.optString("id") }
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
            val isHome = c.optString("id") == homeId
            val diff = z.rules.getOffset(now).totalSeconds / 60 - homeOff
            val day = when { t.toLocalDate() == homeDate -> "Today"; t.toLocalDate().isAfter(homeDate) -> "Tomorrow"; else -> "Yesterday" }
            HCard(Modifier.fillMaxWidth(), stripe = if (isHome) HColors.accent else null) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    T(c.optString("label"), 16, bold = true, modifier = Modifier.weight(1f))
                    if (isHome) Chip("App time", HColors.accent) else IconButton({ repo.removeClock(c.optString("id")) }) { Icon(Icons.Outlined.Close, "Remove", tint = HColors.faint) }
                }
                T(Dates.t("%02d:%02d".format(t.hour, t.minute)), 34, bold = true)
                T(day + if (isHome) "" else "  ·  " + (if (diff == 0) "same time" else (if (diff > 0) "+" else "−") + "${kotlin.math.abs(diff) / 60}" + (if (kotlin.math.abs(diff) % 60 != 0) ":%02d".format(kotlin.math.abs(diff) % 60) else "") + " h"), 14, HColors.muted)
                if (!isHome) {
                    Spacer(Modifier.height(8.dp))
                    HButton("Use as app time") { repo.setHomeClock(c.optString("id")) }
                }
            }
        }
    }
}
