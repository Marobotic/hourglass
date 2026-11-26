package dev.marobotic.hourglass.ui

import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import dev.marobotic.hourglass.core.id
import dev.marobotic.hourglass.data.Repo
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.Check
import dev.marobotic.hourglass.core.Dates
import kotlin.math.roundToInt

private fun markTint(m: String?) = when (m) { "attended" -> HColors.teal; "absent" -> HColors.accent; "off" -> HColors.muted; else -> HColors.faint }
private fun markInk(m: String?) = when (m) { "attended" -> HColors.tealInk; "absent" -> HColors.accentInk; "off" -> HColors.muted; else -> HColors.faint }
private fun markBox(m: String?) = when (m) { "attended" -> "✓"; "absent" -> "✗"; "off" -> "–"; else -> "" }

// Every course with every session to the end of term, as the desktop's Attendance: one card per course with its
// rate, its counts and a box per session with the original marks (✓ attended in teal, ✗ absent in red, – off,
// empty = not marked). Tap a box to change it; upcoming sessions are faded. Nothing else on the page.
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun AttendanceScreen(nav: Nav, version: Int, clock: Long) {
    val repo = nav.repo
    // Re-read when anything syncs in, and as sessions pass.
    val list = remember(version, clock / 60_000) { repo.attendanceSessions() }
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 32.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        if (list.isEmpty()) item {
            Column(Modifier.fillMaxWidth().padding(top = 32.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                T("No courses yet", 16, bold = true)
                Spacer(Modifier.height(4.dp))
                T("Add a course with its weekly times and its sessions show up here to mark.", 14, HColors.muted, align = androidx.compose.ui.text.style.TextAlign.Center)
                Spacer(Modifier.height(16.dp))
                HButton("Add a course", primary = true, icon = androidx.compose.material.icons.Icons.Outlined.Add) { nav.sheets.course = true to null }
            }
        }
        items(list.filter { it.second.isNotEmpty() }, key = { it.first.id }) { (course, sessions) -> CourseAttendance(repo, course, sessions) }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun CourseAttendance(repo: Repo, course: org.json.JSONObject, sessions: List<Repo.Session>) {
    val past = sessions.count { !it.future }
    fun count(m: String?) = sessions.count { it.mark == m && (m != null || !it.future) }
    val yes = count("attended"); val no = count("absent"); val off = count("off"); val open = count(null)
    val pct = if (yes + no > 0) (100.0 * yes / (yes + no)).roundToInt() else null
    val firstOpen = sessions.firstOrNull { it.mark == null && !it.future }
    HCard(Modifier.fillMaxWidth(), stripe = hex(course.optString("color"))) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            T(course.optString("name"), 16, bold = true, maxLines = 1, modifier = Modifier.weight(1f))
            T(pct?.let { "$it%" } ?: "—", 26, if (pct != null) HColors.tealInk else HColors.faint, bold = true, tnum = true)
        }
        Spacer(Modifier.height(6.dp))
        FlowRow(horizontalArrangement = Arrangement.spacedBy(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            T("✓ $yes attended", 13, HColors.tealInk, medium = true, tnum = true)
            T("✗ $no absent", 13, if (no > 0) HColors.accentInk else HColors.muted, medium = true, tnum = true)
            T("– $off off", 13, HColors.muted, medium = true, tnum = true)
            T("of $past so far, ${sessions.size - past} to come", 13, HColors.faint, tnum = true)
        }
        Spacer(Modifier.height(12.dp))
        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            for (s in sessions) {
                Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.alpha(if (s.future && s.mark == null) 0.35f else 1f)) {
                    MarkCell(s.mark, s === firstOpen) { repo.cycleMark(s) }
                    Spacer(Modifier.height(4.dp))
                    T("${s.date.dayOfMonth} ${Dates.MONTHS[s.date.monthValue - 1]}", 12, HColors.faint, maxLines = 1)
                }
            }
        }
        if (open > 0) {
            Spacer(Modifier.height(12.dp))
            HButton("Mark the $open unmarked as attended", compact = true, icon = androidx.compose.material.icons.Icons.Outlined.Check) { repo.setMarks(sessions.filter { it.mark == null && !it.future }.map { it.occ }, "attended") }
        }
    }
}

// A session's box: 36 dp, the mark in its colour on a wash of it; the first one still to mark has a red outline. A
// tap pops it (the desktop's attendance toggle).
@Composable
private fun MarkCell(mark: String?, next: Boolean, onClick: () -> Unit) {
    val tint = markTint(mark)
    val scale = remember { androidx.compose.animation.core.Animatable(1f) }
    var tapped by remember { mutableStateOf(false) }
    LaunchedEffect(mark) {
        if (tapped) { scale.snapTo(0.86f); scale.animateTo(1f, androidx.compose.animation.core.tween(220, easing = HMotion.Ease)) }
        tapped = false
    }
    Box(
        Modifier.size(40.dp).graphicsLayer { scaleX = scale.value; scaleY = scale.value }
            .border(2.dp, if (next) HColors.accent else Color.Transparent).padding(3.dp)
            .background(if (mark != null) tint.copy(alpha = 0.22f) else HColors.fg.copy(alpha = 0.03f))
            .border(1.5.dp, if (mark != null) tint else HColors.faint.copy(alpha = 0.8f))
            .clickable { tapped = true; onClick() },
        contentAlignment = Alignment.Center,
    ) { T(markBox(mark), 16, markInk(mark), bold = true) }
}
