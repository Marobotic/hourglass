package dev.marobotic.hourglass.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.ChevronLeft
import androidx.compose.material.icons.outlined.ChevronRight
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.unit.dp
import dev.marobotic.hourglass.core.Block
import dev.marobotic.hourglass.core.Dates
import dev.marobotic.hourglass.core.merge
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.offset
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.widthIn
import java.time.LocalDate

// Week (round 5 phone): the range big with its session count, the arrows, Week | Month and Today; then each day as
// a caps label with its count and its blocks; the live one is red with the now line across it. Month: a grid; tap a
// day for its list.
@Composable
fun ScheduleScreen(nav: Nav, version: Int, clock: Long) {
    val repo = nav.repo
    val today = remember(clock / 60_000) { LocalDate.now(repo.zone) }
    var month by rememberSaveable { mutableStateOf(false) }
    var anchor by rememberSaveable { mutableStateOf(today.toString()) }
    var picked by rememberSaveable { mutableStateOf(today.toString()) }
    val a = LocalDate.parse(anchor)
    val ws = Dates.displayWeekStart(a)
    val first = a.withDayOfMonth(1)
    val gridStart = Dates.displayWeekStart(first)
    val weeks = ((java.time.temporal.ChronoUnit.DAYS.between(gridStart, first.plusMonths(1).minusDays(1)) + 1 + 6) / 7).toInt()
    val from = if (month) gridStart else ws
    val to = if (month) gridStart.plusDays(weeks * 7L - 1) else ws.plusDays(6)
    val blocks = remember(version, from, to) { merge(repo.occurrences(from, to)) }
    val we = ws.plusDays(6)
    val range = if (ws.month == we.month) "${ws.dayOfMonth} – ${we.dayOfMonth} ${monthName(we)}" else "${ws.dayOfMonth} ${monthName(ws).take(3)} – ${we.dayOfMonth} ${monthName(we).take(3)}"
    val sessions = blocks.count { it.first.mark != "off" && it.first.date in ws..we }

    Box(Modifier.fillMaxSize()) {
        LazyColumn(Modifier.fillMaxSize(), contentPadding = androidx.compose.foundation.layout.PaddingValues(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 96.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            item {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        T(if (month) "${monthName(first)} ${first.year}" else range, 24, bold = true, maxLines = 1)
                        if (!month) Caps("$sessions session${if (sessions == 1) "" else "s"}" + if (ws <= today && today <= we) " · this week" else "", HColors.muted)
                    }
                    SquareIcon(Icons.Outlined.ChevronLeft, if (month) "Previous month" else "Previous week") { anchor = (if (month) first.minusMonths(1) else ws.minusWeeks(1)).toString() }
                    Spacer(Modifier.width(8.dp))
                    SquareIcon(Icons.Outlined.ChevronRight, if (month) "Next month" else "Next week") { anchor = (if (month) first.plusMonths(1) else ws.plusWeeks(1)).toString() }
                }
            }
            item {
                Row(Modifier.padding(top = 4.dp, bottom = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                    Seg(listOf("Week", "Month"), if (month) 1 else 0) { month = it == 1 }
                    Spacer(Modifier.weight(1f))
                    HButton("Today", icon = Icons.Outlined.Schedule, compact = true) { anchor = today.toString(); picked = today.toString() }
                }
            }
            if (!month) {
                for (i in 0..6) {
                    val d = ws.plusDays(i.toLong())
                    val list = blocks.filter { it.first.date == d }
                    item(key = "d$d") { DayLabel(d, today, list, clock) }
                    if (list.isEmpty()) item(key = "e$d") { T("Free", 13, HColors.faint, modifier = Modifier.padding(bottom = 4.dp)) }
                    items(list, key = { "b" + it.first.eventId + it.first.date }) { b -> BlockCard(b, clock, repo.zone) { nav.sheets.session = b.first } }
                }
            } else {
                item {
                    Column {
                        Row { for (i in 0..6) Caps(Dates.WEEKDAYS[Dates.iso(gridStart.plusDays(i.toLong())) - 1].take(2), HColors.muted, modifier = Modifier.weight(1f).padding(bottom = 6.dp)) }
                        for (w in 0 until weeks) Row {
                            for (i in 0..6) {
                                val d = gridStart.plusDays(w * 7L + i)
                                val list = blocks.filter { it.first.date == d }
                                val inMonth = d.month == first.month
                                val on = d.toString() == picked
                                Column(
                                    Modifier.weight(1f).aspectRatio(0.8f).border(0.5.dp, HColors.border)
                                        .background(if (on) HColors.surface3 else Color.Transparent)
                                        .clickable { picked = d.toString() }.padding(4.dp),
                                    verticalArrangement = Arrangement.spacedBy(3.dp),
                                ) {
                                    T("${d.dayOfMonth}", 14, if (d == today) HColors.accentInk else if (inMonth) HColors.fg else HColors.faint, bold = d == today || on, tnum = true)
                                    for (b in list.take(3)) Box(Modifier.fillMaxWidth().height(4.dp).background(hex(b.first.color)))
                                }
                            }
                        }
                    }
                }
                val pd = LocalDate.parse(picked)
                val list = blocks.filter { it.first.date == pd }
                item { DayLabel(pd, today, list, clock) }
                if (list.isEmpty()) item { T("Free", 13, HColors.faint) }
                items(list, key = { "m" + it.first.eventId + it.first.date }) { b -> BlockCard(b, clock, repo.zone) { nav.sheets.session = b.first } }
            }
        }
        // The one + on Schedule: a new event on the day in view.
        NewSquare(Modifier.align(Alignment.BottomEnd).padding(16.dp), "Add event") { nav.sheets.event = null to mapOf("date" to (if (month) picked else today.toString())) }
    }
}

private fun monthName(d: LocalDate) = d.month.name.lowercase().replaceFirstChar { it.uppercase() }

// MON 5 OCT (TODAY in red), and on the right how many sessions or that the day is done.
@Composable
private fun DayLabel(d: LocalDate, today: LocalDate, list: List<Block>, clock: Long) {
    val isToday = d == today
    Row(Modifier.fillMaxWidth().padding(top = 12.dp, bottom = 2.dp), verticalAlignment = Alignment.CenterVertically) {
        if (isToday) { Caps("Today", HColors.fg); Caps(" · ${Dates.WEEKDAYS[Dates.iso(d) - 1]} ${d.dayOfMonth} ${Dates.MONTHS[d.monthValue - 1]}", HColors.accentInk) }
        else Caps("${Dates.WEEKDAYS[Dates.iso(d) - 1]} ${d.dayOfMonth} ${Dates.MONTHS[d.monthValue - 1]}", if (d.isBefore(today)) HColors.faint else HColors.muted)
        Spacer(Modifier.weight(1f))
        val on = list.count { it.first.mark != "off" }
        if (list.isNotEmpty()) T(if (list.all { it.endMs <= clock }) "done" else "$on session${if (on == 1) "" else "s"}", 12, HColors.faint)
    }
}

// A 44 dp square outlined icon button (the arrows).
@Composable
fun SquareIcon(icon: androidx.compose.ui.graphics.vector.ImageVector, label: String, onClick: () -> Unit) {
    Box(Modifier.size(44.dp).background(HColors.surface).border(1.dp, HColors.border2).clickable(onClick = onClick), contentAlignment = Alignment.Center) {
        Icon(icon, label, tint = HColors.fg, modifier = Modifier.size(20.dp))
    }
}

// A segmented control: square, the current part raised.
@Composable
fun Seg(items: List<String>, selected: Int, onSelect: (Int) -> Unit) {
    Row(Modifier.height(36.dp).background(HColors.bg).border(1.dp, HColors.border).padding(2.dp)) {
        for ((i, label) in items.withIndex()) {
            val on = i == selected
            val bg by androidx.compose.animation.animateColorAsState(if (on) HColors.surface3 else Color.Transparent, HMotion.quickColor(), label = "seg")
            Box(Modifier.fillMaxHeight().background(bg).let { if (on) it.border(1.dp, HColors.border2).raised() else it }.clickable { onSelect(i) }.padding(horizontal = 14.dp), contentAlignment = Alignment.Center) {
                T(label, 13, if (on) HColors.fg else HColors.muted, bold = on, maxLines = 1)
            }
        }
    }
}

// The floating + : a 56 dp red square with a soft red glow, that presses in.
@Composable
fun NewSquare(modifier: Modifier, label: String, onClick: () -> Unit) {
    val press = remember { androidx.compose.foundation.interaction.MutableInteractionSource() }
    val down by press.collectIsPressedAsState()
    val scale by androidx.compose.animation.core.animateFloatAsState(if (down) 0.94f else 1f, HMotion.press(), label = "new-press")
    Box(
        modifier.size(56.dp).graphicsLayer { scaleX = scale; scaleY = scale }
            .shadow(16.dp, RectangleShape, ambientColor = HColors.accent, spotColor = HColors.accent)
            .background(androidx.compose.ui.graphics.Brush.verticalGradient(listOf(HColors.accentHi, HColors.accent))).raised()
            .clickable(interactionSource = press, indication = null, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) { Icon(Icons.Outlined.Add, label, tint = Color.White, modifier = Modifier.size(24.dp)) }
}

// One block: start over end on the left, the title and what it is, the room on the right; live: red, with the time
// left and the now line across it.
@Composable
fun BlockCard(b: Block, clock: Long, zone: java.time.ZoneId = java.time.ZoneId.systemDefault(), onClick: () -> Unit) {
    val o = b.first
    val live = clock >= b.startMs && clock < b.endMs
    val past = clock >= b.endMs
    val off = o.mark == "off"
    val color = hex(o.color)
    Box(Modifier.fillMaxWidth().height(IntrinsicSize.Min)) {
        Row(
            Modifier.fillMaxWidth().alpha(if (off) 0.5f else if (past) 0.7f else 1f)
                .background(HColors.surface)
                .background(if (live) androidx.compose.ui.graphics.Brush.horizontalGradient(listOf(HColors.accent.copy(alpha = 0.2f), HColors.accent.copy(alpha = 0.06f))) else androidx.compose.ui.graphics.SolidColor(Color.Transparent))
                .border(1.dp, if (live) HColors.accent.copy(alpha = 0.55f) else HColors.border).raised()
                .clickable(onClick = onClick).height(IntrinsicSize.Min),
        ) {
            Box(Modifier.width(3.dp).fillMaxHeight().background(color))
            Column(Modifier.widthIn(min = 72.dp).padding(start = 13.dp, top = 14.dp, bottom = 14.dp, end = 12.dp)) {
                T(Dates.t(b.startTime), 16, bold = true, tnum = true, maxLines = 1)
                T(Dates.t(b.endTime), 13, HColors.faint, tnum = true, maxLines = 1)
            }
            Column(Modifier.weight(1f).padding(top = 14.dp, bottom = 14.dp, end = 8.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    T(o.title, 16, bold = true, maxLines = 1, modifier = Modifier.weight(1f, fill = false))
                    o.mark?.let { Spacer(Modifier.width(8.dp)); Chip(markLabel(it), markColor(it)) }
                }
                T(listOfNotNull(b.parts.joinToString(" + ") { kindLabel(it.kind) }, o.teacher?.substringBefore(",")).joinToString(" · "), 13, HColors.muted, maxLines = 1)
            }
            Column(Modifier.padding(top = 14.dp, end = 16.dp, bottom = 14.dp), horizontalAlignment = Alignment.End) {
                o.location?.let { T(it, 13, HColors.soft, maxLines = 1) }
                if (live) T(Dates.left((b.endMs - clock + 59_999) / 60_000), 13, HColors.accentInk, bold = true, maxLines = 1)
            }
        }
        if (live) {
            // How far through the class: a red line along the card's foot ending in a hot head with a soft glow.
            val p = ((clock - b.startMs).toFloat() / maxOf(1L, b.endMs - b.startMs)).coerceIn(0f, 1f)
            androidx.compose.foundation.Canvas(Modifier.matchParentSize()) {
                val h = 2.dp.toPx()
                val y = size.height - h
                val x = 3.dp.toPx() + (size.width - 3.dp.toPx()) * p
                drawRect(HColors.accent, androidx.compose.ui.geometry.Offset(3.dp.toPx(), y), androidx.compose.ui.geometry.Size(x - 3.dp.toPx(), h))
                drawCircle(androidx.compose.ui.graphics.Brush.radialGradient(listOf(HColors.glowHot.copy(alpha = 0.5f), Color.Transparent), center = androidx.compose.ui.geometry.Offset(x, y), radius = 10.dp.toPx()), radius = 10.dp.toPx(), center = androidx.compose.ui.geometry.Offset(x, y))
                drawRect(HColors.glowHot, androidx.compose.ui.geometry.Offset(x - 1.dp.toPx(), y - 4.dp.toPx()), androidx.compose.ui.geometry.Size(2.dp.toPx(), 6.dp.toPx()))
            }
        }
    }
}

fun markLabel(m: String) = when (m) { "attended" -> "Attended"; "absent" -> "Absent"; else -> "Off" }
fun markColor(m: String) = when (m) { "attended" -> HColors.teal; "absent" -> HColors.accent; else -> HColors.faint }
