package dev.marobotic.hourglass.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.foundation.layout.offset
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.Checklist
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.Inbox
import androidx.compose.material.icons.outlined.PushPin
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.marobotic.hourglass.core.Dates
import dev.marobotic.hourglass.core.NoteFormat
import dev.marobotic.hourglass.core.id
import dev.marobotic.hourglass.core.str
import org.json.JSONObject
import java.time.LocalDate

// Notes (round 5 phone): the title and its count, the folders as a row of tags (All, Inbox, Pinned, each course
// with its count, + Course), the red Take a note with a to-do list beside it, the list's own search, the class that
// is live now with today's notes for it, then every note as a card with its course edge.
@Composable
fun NotesScreen(nav: Nav, version: Int, initial: String = "all", onBack: (() -> Unit)? = null) {
    val repo = nav.repo
    var sel by rememberSaveable { mutableStateOf(initial) } // "all" | "inbox" | "pinned" | course id
    var query by rememberSaveable { mutableStateOf("") }
    var searching by rememberSaveable { mutableStateOf(false) }
    val courses = remember(version) { repo.courses() }
    val course = courses.firstOrNull { it.id == sel }
    val today = LocalDate.now(repo.zone)
    val all = remember(version) { repo.notes() }
    val words = query.lowercase().split(Regex("\\s+")).filter { it.isNotBlank() }
    val notes = remember(version, sel, query) {
        all.filter { when (sel) { "all" -> true; "inbox" -> it.str("course_id") == null; "pinned" -> it.optInt("pinned") == 1; else -> it.str("course_id") == sel } }
            .filter { n -> words.isEmpty() || (n.optString("title") + "\n" + NoteFormat.plainText(n.optString("body"))).lowercase().let { h -> words.all { it in h } } }
            .sortedWith(compareByDescending<JSONObject> { it.optInt("pinned") }.thenByDescending { it.optLong("updated_at") })
    }
    // The class on now: today's notes for it lead the list, in their own band.
    val now = System.currentTimeMillis()
    val live = remember(version, now / 60_000) {
        repo.occurrences(today, today).firstOrNull { it.courseId != null && it.mark != "off" && now >= it.startMs && now < it.endMs }
    }
    val band = if (sel == "all" && words.isEmpty() && live != null) notes.filter { it.str("course_id") == live.courseId && it.str("session_date") == today.toString() } else emptyList()
    val rest = notes.filter { it !in band }
    fun newNote(body: String? = null) {
        val cid = course?.id ?: live?.courseId?.takeIf { sel == "all" }
        val n = repo.addNote(cid, today, null)
        if (body != null) repo.updateNote(n.id, mapOf("body" to body))
        nav.openNote(n)
    }

    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 32.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        item(key = "title") {
            Row(verticalAlignment = Alignment.CenterVertically) {
                if (onBack != null) { IconButton(onBack, Modifier.offset(x = (-12).dp)) { Icon(Icons.AutoMirrored.Outlined.ArrowBack, "Back", tint = HColors.fg) } }
                Column(Modifier.weight(1f).let { if (onBack != null) it.offset(x = (-8).dp) else it }) {
                    T("Notes", 28, bold = true, maxLines = 1)
                    T(when (sel) {
                        "all" -> "${all.size} note${if (all.size == 1) "" else "s"} · ${courses.size} course${if (courses.size == 1) "" else "s"}"
                        "inbox" -> "Notes without a course"
                        "pinned" -> "Pinned notes show in every session of their course"
                        else -> listOfNotNull(course?.str("code"), course?.str("location"), course?.str("teacher")?.substringBefore(",")).joinToString(" · ")
                    }, 13, HColors.muted, maxLines = 1)
                }
                // The list's own search (there is no global search on this page).
                Box(Modifier.size(44.dp).border(1.dp, if (searching) HColors.faint else HColors.border2).clickable { searching = !searching; if (!searching) query = "" }, contentAlignment = Alignment.Center) {
                    Icon(if (searching) Icons.Outlined.Close else Icons.Outlined.Search, if (searching) "Close search" else "Search notes", tint = HColors.soft, modifier = Modifier.size(20.dp))
                }
            }
        }
        if (searching) item(key = "search") { Field(query, { query = it }, "Search notes", Modifier.fillMaxWidth()) }
        item(key = "folders") {
            LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                item { Folder("All", all.size, sel == "all", icon = Icons.Outlined.Description) { sel = "all" } }
                item { Folder("Inbox", all.count { it.str("course_id") == null }, sel == "inbox", icon = Icons.Outlined.Inbox) { sel = "inbox" } }
                item { Folder("Pinned", all.count { it.optInt("pinned") == 1 }, sel == "pinned", icon = Icons.Outlined.PushPin) { sel = "pinned" } }
                items(courses, key = { it.id }) { c -> Folder(c.optString("name"), all.count { it.str("course_id") == c.id }, sel == c.id, swatch = hex(c.optString("color"))) { sel = c.id } }
                item { Folder("Course", null, false, icon = Icons.Outlined.Add) { nav.sheets.course = true to null } }
            }
        }
        if (course != null) item(key = "course") {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                T(course.optString("name"), 16, bold = true, maxLines = 1, modifier = Modifier.weight(1f, fill = false))
                T("Edit course", 13, HColors.accentInk, medium = true, modifier = Modifier.clickable { nav.sheets.course = false to course }.padding(vertical = 8.dp))
                T("Files", 13, HColors.accentInk, medium = true, modifier = Modifier.clickable { nav.stack.clear(); nav.tab = TAB_DRIVE }.padding(vertical = 8.dp))
            }
        }
        item(key = "take") {
            // The one new-note button: red, like the desktop's Take a note; the square one starts a to-do list.
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                HButton("Take a note", Modifier.weight(1f), primary = true, icon = Icons.Outlined.Add) { newNote() }
                HButton("", icon = Icons.Outlined.Checklist) { newNote("- [ ] ") }
            }
        }
        if (band.isNotEmpty() && live != null) {
            item(key = "band") { Section("${live.title} · live now", "${band.size} from today") }
            items(band, key = { "b" + it.id }) { n -> NoteCard(nav, n, today, lines = 4, showCourse = false) { nav.openNote(n) } }
        }
        if (rest.isNotEmpty() && (band.isNotEmpty() || words.isNotEmpty())) item(key = "label") {
            Section(if (words.isNotEmpty()) "Found" else "Recent", rest.size.toString())
        }
        items(rest, key = { it.id }) { n -> NoteCard(nav, n, today, lines = 6, showCourse = sel != n.str("course_id")) { nav.openNote(n) } }
        if (notes.isEmpty()) item(key = "empty") {
            Column(Modifier.fillMaxWidth().padding(top = 32.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                T(if (query.isNotBlank()) "No notes match" else "Nothing here yet", 16, bold = true)
                Spacer(Modifier.height(4.dp))
                T(if (query.isNotBlank()) "Try other words." else "Notes you take will show up here.", 14, HColors.muted)
            }
        }
    }
}

// A folder tag: square, a swatch (course) or icon, the name and its count; the current one is raised.
@Composable
private fun Folder(label: String, count: Int?, on: Boolean, swatch: Color? = null, icon: ImageVector? = null, onClick: () -> Unit) {
    Row(
        Modifier.height(36.dp).background(if (on) HColors.surface3 else Color.Transparent).border(1.dp, if (on) HColors.border2 else HColors.border)
            .let { if (on) it.raised() else it }.clickable(onClick = onClick).padding(horizontal = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (swatch != null) Box(Modifier.size(8.dp).background(swatch))
        else if (icon != null) Icon(icon, null, tint = if (on) HColors.fg else HColors.muted, modifier = Modifier.size(16.dp))
        Spacer(Modifier.width(8.dp))
        T(label, 14, if (on) HColors.fg else HColors.soft, bold = on, maxLines = 1)
        if (count != null) { Spacer(Modifier.width(8.dp)); T(count.toString(), 12, HColors.faint, tnum = true) }
    }
}

// A note's to-dos, in order (the card previews them with the real boxes).
private data class Todo(val text: String, val done: Boolean, val indent: Int)
private fun todosOf(body: String): List<Todo> = NoteFormat.parse(body).filter { it.kind == "todo" }.map { Todo(it.text, it.checked, minOf(3, it.indent)) }

// The note card everywhere (desktop parts.js noteCard): the course edge, the title (pin in gold), a preview or its
// to-dos with the 0.3.4 boxes, then course · when · done count.
@Composable
fun NoteCard(nav: Nav, n: JSONObject, today: LocalDate, lines: Int = 2, todoMax: Int = 4, showCourse: Boolean = true, onClick: () -> Unit) {
    val c = nav.repo.course(n.str("course_id"))
    val tint = c?.let { hex(it.optString("color")) }
    val body = n.optString("body")
    val todos = remember(body) { todosOf(body) }
    val done = todos.count { it.done }
    val pinned = n.optInt("pinned") == 1
    val whenText = when {
        n.str("session_date") == today.toString() -> "Today"
        pinned -> "Pinned"
        n.str("session_date") != null -> Dates.short(n.optString("session_date"))
        else -> stampOf(n.optLong("updated_at"))
    }
    Row(
        Modifier.fillMaxWidth().lively("note:${n.optString("id")}", n.optLong("updated_at").toString())
            .background(HColors.surface).border(1.dp, HColors.border).raised().clickable(onClick = onClick).height(IntrinsicSize.Min),
    ) {
        Box(Modifier.width(3.dp).fillMaxHeight().background(tint ?: HColors.border2))
        Column(Modifier.weight(1f).padding(start = 17.dp, end = 16.dp, top = 14.dp, bottom = 14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                T(n.optString("title").ifBlank { "Untitled" }, 16, bold = true, maxLines = 2, modifier = Modifier.weight(1f))
                if (pinned) { Spacer(Modifier.width(8.dp)); Icon(Icons.Outlined.PushPin, "Pinned", tint = HColors.gold, modifier = Modifier.size(16.dp)) }
            }
            if (todos.isNotEmpty()) {
                Column {
                    for (t in todos.take(todoMax)) Row(Modifier.padding(start = (t.indent * 16).dp), verticalAlignment = Alignment.CenterVertically) {
                        TodoBox(t.done)
                        Spacer(Modifier.width(6.dp))
                        Text(NoteFormat.plainText(t.text).ifBlank { " " }, color = if (t.done) HColors.faint else HColors.soft, fontSize = 14.sp, lineHeight = 20.sp, fontFamily = FontFamily.Default,
                            textDecoration = if (t.done) TextDecoration.LineThrough else null, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                }
            } else {
                val text = remember(body) { NoteFormat.plainText(body).replace(Regex("\\s+"), " ").trim().take(600) }
                if (text.isNotEmpty()) Text(text, color = HColors.soft, fontSize = 14.sp, lineHeight = 20.sp, maxLines = lines, overflow = TextOverflow.Ellipsis, fontFamily = FontFamily.Default)
            }
            Row(verticalAlignment = Alignment.CenterVertically) {
                if (showCourse) {
                    Box(Modifier.size(8.dp).background(tint ?: HColors.faint))
                    Spacer(Modifier.width(8.dp))
                    T(c?.optString("name") ?: "Inbox", 12, tint?.let { androidx.compose.ui.graphics.lerp(it, HColors.fg, 0.35f) } ?: HColors.muted, medium = true, maxLines = 1, modifier = Modifier.weight(1f, fill = false))
                    T(" · ", 12, HColors.faint)
                }
                T(whenText, 12, HColors.muted, maxLines = 1)
                if (todos.isNotEmpty()) T(" · $done/${todos.size} done", 12, HColors.muted, maxLines = 1, tnum = true)
                if (todos.size > todoMax) T(" · ${todos.size - todoMax} more", 12, HColors.faint, maxLines = 1)
            }
        }
    }
}

private fun stampOf(ms: Long): String = if (ms <= 0) "" else Dates.short(java.time.Instant.ofEpochMilli(ms).atZone(java.time.ZoneId.systemDefault()).toLocalDate())
