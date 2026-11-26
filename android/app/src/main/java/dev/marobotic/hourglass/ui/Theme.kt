package dev.marobotic.hourglass.ui

import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.animation.core.animateFloat
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.material.icons.automirrored.outlined.ArrowBack

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.text.selection.LocalTextSelectionColors
import androidx.compose.foundation.text.selection.TextSelectionColors
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.offset
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDefaults
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TimePicker
import androidx.compose.material3.TimePickerDefaults
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.material3.rememberTimePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.draw.shadow
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.marobotic.hourglass.R
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset

// Hourglass tokens: the desktop's css/tokens.css (round 5), mixed the same way. Surfaces stack bg < surface <
// surface2 < surface3 < surface4 (fg mixed into bg at 2.6, 5.3, 8.8 and 12.3 %); border 10.6 %, border2 16.7 %;
// faint 36 %, muted 58 %, soft 78 %. Red is the only accent; it glows only on what is live or ringing.
object HColors {
    val bg = Color(0xFF121212)
    val surface = Color(0xFF181818)
    val surface2 = Color(0xFF1E1E1E)
    val surface3 = Color(0xFF262626)
    val surface4 = Color(0xFF2E2E2E)
    val border = Color(0xFF2A2A2A)
    val border2 = Color(0xFF383838)
    val fg = Color(0xFFF5F5F5)
    val soft = Color(0xFFC3C3C3)
    val muted = Color(0xFF969696)
    val faint = Color(0xFF646464)
    val accent = Color(0xFFB14242)
    val accentHi = Color(0xFFBA5959)
    // Red text on a dark screen: lighter, so small text stays readable. Fills keep the identity red.
    val accentInk = Color(0xFFE48C8C)
    // The live progress head and the now line: hotter than the accent.
    val glowHot = Color(0xFFFF7878)
    val orange = Color(0xFFD66E36)
    val gold = Color(0xFFF0BE66)
    val teal = Color(0xFF4A8B8B)
    val tealInk = Color(0xFF74B6B6)
    val green = Color(0xFF5B8C4A)
    // The 1 px top highlight on raised surfaces (--hi).
    val hi = Color(0x0BFFFFFF)
}

// Text picked in a note (and every field like it): an accent wash behind it and
// accent handles, the same as the desktop editor, whatever theme default is in
// reach.
val HTextSelection = TextSelectionColors(
    handleColor = HColors.accent,
    backgroundColor = HColors.accent.copy(alpha = 0.45f),
)

@Composable
fun NoteTextSelection(content: @Composable () -> Unit) {
    CompositionLocalProvider(LocalTextSelectionColors provides HTextSelection, content = content)
}

// The UI font is Reddit Sans (the desktop's, bundled): never a monospace font for UI text.
val UiFont = FontFamily(
    Font(R.font.reddit_sans_regular, FontWeight.Normal), Font(R.font.reddit_sans_medium, FontWeight.Medium),
    Font(R.font.reddit_sans_semibold, FontWeight.SemiBold), Font(R.font.reddit_sans_bold, FontWeight.Bold),
)
// Code inside notes only (content, not UI): JetBrains Mono, one of the note fonts.
val Mono = FontFamily(Font(R.font.jetbrains_mono_regular, FontWeight.Normal), Font(R.font.jetbrains_mono_bold, FontWeight.Bold))

// The type scale (Reddit's sizes): 12 tiny meta, 13 secondary, 14 body and controls, 16 titles, 18 headings,
// 24+ page titles and numbers. Whole sp only; older calls with in-between sizes land on the scale.
fun scaleSp(size: Int, bold: Boolean): Int = when {
    size <= 12 -> 12
    size == 15 -> if (bold) 16 else 14
    size == 17 -> if (bold) 16 else 14
    else -> size
}

fun hex(s: String?): Color = runCatching { Color(android.graphics.Color.parseColor(s)) }.getOrDefault(HColors.teal)

@Composable
fun HourglassTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = darkColorScheme(
            primary = HColors.accent, onPrimary = Color.White, background = HColors.bg, onBackground = HColors.fg,
            surface = HColors.surface, onSurface = HColors.fg, surfaceVariant = HColors.surface2, onSurfaceVariant = HColors.muted,
            outline = HColors.border, secondary = HColors.gold, surfaceContainer = HColors.surface, surfaceContainerHigh = HColors.surface2,
            surfaceContainerHighest = HColors.surface2, surfaceContainerLow = HColors.surface,
        ),
        // Square everything (Marochy).
        shapes = androidx.compose.material3.Shapes(Square, Square, Square, Square, Square),
        typography = MaterialTheme.typography.let { t ->
            t.copy(
                displayLarge = t.displayLarge.copy(fontFamily = UiFont), displayMedium = t.displayMedium.copy(fontFamily = UiFont), displaySmall = t.displaySmall.copy(fontFamily = UiFont),
                headlineLarge = t.headlineLarge.copy(fontFamily = UiFont), headlineMedium = t.headlineMedium.copy(fontFamily = UiFont), headlineSmall = t.headlineSmall.copy(fontFamily = UiFont),
                titleLarge = t.titleLarge.copy(fontFamily = UiFont), titleMedium = t.titleMedium.copy(fontFamily = UiFont), titleSmall = t.titleSmall.copy(fontFamily = UiFont),
                bodyLarge = TextStyle(fontFamily = UiFont, fontSize = 14.sp), bodyMedium = TextStyle(fontFamily = UiFont, fontSize = 14.sp), bodySmall = TextStyle(fontFamily = UiFont, fontSize = 13.sp),
                labelLarge = TextStyle(fontFamily = UiFont, fontSize = 14.sp, fontWeight = FontWeight.Medium), labelMedium = TextStyle(fontFamily = UiFont, fontSize = 13.sp), labelSmall = TextStyle(fontFamily = UiFont, fontSize = 12.sp),
            )
        },
        content = content,
    )
}

private val Square = androidx.compose.foundation.shape.RoundedCornerShape(0.dp)

// --- building blocks ---

@Composable
fun T(text: String, size: Int = 14, color: Color = HColors.fg, bold: Boolean = false, modifier: Modifier = Modifier, maxLines: Int = Int.MAX_VALUE, spacing: Double = 0.0, align: androidx.compose.ui.text.style.TextAlign? = null, medium: Boolean = false, tnum: Boolean = false) =
    Text(text, modifier, color = color, fontFamily = UiFont, fontSize = scaleSp(size, bold).sp, fontWeight = if (bold) FontWeight.Bold else if (medium) FontWeight.Medium else FontWeight.Normal,
        maxLines = maxLines, letterSpacing = (if (spacing > 1.0) 1.0 else spacing).sp, overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis, textAlign = align,
        style = if (tnum) TNUM else androidx.compose.ui.text.TextStyle.Default)

private val TNUM = androidx.compose.ui.text.TextStyle(fontFeatureSettings = "tnum")

// An uppercase label: 12 bold, 1 sp tracking (the desktop's section and meta labels).
@Composable
fun Caps(text: String, color: Color = HColors.muted, modifier: Modifier = Modifier, size: Int = 12) = T(text.uppercase(), size, color, bold = true, spacing = 1.0, modifier = modifier, maxLines = 1)

// The 1 px top highlight of a raised surface.
fun Modifier.raised(): Modifier = this.drawWithContent { drawContent(); drawRect(HColors.hi, size = Size(size.width, 1.dp.toPx())) }

@Composable
fun HCard(modifier: Modifier = Modifier, stripe: Color? = null, onClick: (() -> Unit)? = null, live: Pair<String, String>? = null, content: @Composable ColumnScope.() -> Unit) {
    val shape = RectangleShape
    Row(
        modifier.let { if (live != null) it.lively(live.first, live.second) else it }.clip(shape).background(HColors.surface).border(1.dp, HColors.border, shape).raised()
            .let { if (onClick != null) it.clickable(onClick = onClick) else it }
            .height(IntrinsicSize.Min),
    ) {
        if (stripe != null) Box(Modifier.width(3.dp).fillMaxHeight().background(stripe))
        Column(Modifier.weight(1f).padding(start = if (stripe != null) 17.dp else 16.dp, end = 16.dp, top = 16.dp, bottom = 16.dp), content = content)
    }
}

@Composable
fun HButton(text: String, modifier: Modifier = Modifier, primary: Boolean = false, icon: ImageVector? = null, danger: Boolean = false, enabled: Boolean = true, compact: Boolean = false, onClick: () -> Unit) {
    val shape = RectangleShape
    // Primary: the red with its top-lit gradient and a soft red glow under it (the desktop's .btn.primary); the
    // rest are surface3 fills (.btn), danger a red wash. All square.
    val ink = when { primary -> Color.White; danger -> HColors.accentInk; else -> HColors.fg }
    val press = remember { androidx.compose.foundation.interaction.MutableInteractionSource() }
    val down by press.collectIsPressedAsState()
    val scale by androidx.compose.animation.core.animateFloatAsState(if (down && enabled) 0.975f else 1f, HMotion.press(), label = "press")
    Row(
        modifier.heightIn(min = if (compact) 36.dp else 44.dp).graphicsLayer { scaleX = scale; scaleY = scale }
            .let { if (primary && enabled) it.shadow(12.dp, shape, ambientColor = HColors.accent, spotColor = HColors.accent) else it }
            .clip(shape)
            .let {
                when {
                    primary -> it.background(androidx.compose.ui.graphics.Brush.verticalGradient(listOf(HColors.accentHi, HColors.accent)))
                    danger -> it.background(HColors.accent.copy(alpha = 0.14f)).border(1.dp, HColors.accent.copy(alpha = 0.3f), shape)
                    else -> it.background(HColors.surface3)
                }
            }
            .raised()
            .clickable(interactionSource = press, indication = androidx.compose.material3.ripple(), enabled = enabled, onClick = onClick).padding(horizontal = if (compact) 12.dp else 16.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.Center,
    ) {
        if (icon != null) {
            Icon(icon, null, tint = ink.copy(alpha = if (enabled) 1f else 0.4f), modifier = Modifier.size(if (compact) 16.dp else 20.dp))
            if (text.isNotEmpty()) Spacer(Modifier.width(8.dp))
        }
        if (text.isNotEmpty()) T(text, if (compact) 13 else 14, ink.copy(alpha = if (enabled) 1f else 0.4f), bold = true, maxLines = 1)
    }
}

@Composable
fun Chip(text: String, tint: Color, solid: Boolean = false, outline: Boolean = false, dot: Boolean = false) {
    // Square tags with a crisp 1 dp edge (Marochy): solid (LIVE: white on red), outlined (LECTURE), or a tint wash.
    Box(
        Modifier.height(24.dp)
            .background(if (solid) tint else if (outline) Color.Transparent else tint.copy(alpha = 0.16f))
            .let { if (outline) it.border(1.dp, HColors.border2) else it }
            .padding(horizontal = 8.dp),
        contentAlignment = Alignment.Center,
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            if (dot) { SquareDot(if (solid) Color.White else tint, 6.dp); Spacer(Modifier.width(6.dp)) }
            T(text.uppercase(), 12, if (solid) Color.White else tint, bold = true, spacing = 1.0, maxLines = 1)
        }
    }
}

@Composable
fun Section(text: String, detail: String? = null, modifier: Modifier = Modifier) {
    Row(modifier.fillMaxWidth().padding(top = 8.dp, bottom = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        Caps(text)
        if (detail != null) { Spacer(Modifier.width(8.dp)); T(detail, 13, HColors.faint, maxLines = 1) }
        Spacer(Modifier.width(12.dp))
        Box(Modifier.weight(1f).height(1.dp).background(HColors.border))
    }
}

@Composable
fun RowScope.Grow() = Spacer(Modifier.weight(1f))

// The page header every screen draws (REDESIGN §3 Phones): 56 tall, the title (or the logo on Now), actions on the
// right, a hairline under it. Same component on Android and iOS.
@Composable
fun PageHeader(title: String, modifier: Modifier = Modifier, logo: Boolean = false, onBack: (() -> Unit)? = null, actions: @Composable RowScope.() -> Unit = {}) {
    Column(modifier.fillMaxWidth()) {
        Row(Modifier.fillMaxWidth().height(56.dp).padding(start = if (onBack != null) 4.dp else 16.dp, end = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            if (onBack != null) androidx.compose.material3.IconButton(onBack) { Icon(androidx.compose.material.icons.Icons.AutoMirrored.Outlined.ArrowBack, "Back", tint = HColors.fg) }
            if (logo) { PixelLogo(2.7.dp, alive = true); Spacer(Modifier.width(10.dp)) }
            T(title, 18, bold = true, maxLines = 1)
            Grow()
            actions()
        }
        Box(Modifier.fillMaxWidth().height(1.dp).background(HColors.border))
    }
}

private val LOGO = listOf("#########", ".#.....#.", ".#ooooo#.", "..#ooo#..", "...#o#...", "...#o#...", "..#.o.#..", ".#.ooo.#.", ".#ooooo#.", "#########")

@Composable
fun PixelLogo(cell: Dp = 3.dp, modifier: Modifier = Modifier, alive: Boolean = false) {
    // alive: a grain of sand keeps falling through the neck, and a tap turns the glass over.
    var turns by remember { mutableIntStateOf(0) }
    val turn by androidx.compose.animation.core.animateFloatAsState(turns * 180f, androidx.compose.animation.core.spring(dampingRatio = 0.55f, stiffness = 300f), label = "logo")
    // The falling grain loops, so it stands still under the system's Remove animations.
    val fall = if (alive && !reduceMotion()) androidx.compose.animation.core.rememberInfiniteTransition(label = "sand").animateFloat(
        0f, 1f, androidx.compose.animation.core.infiniteRepeatable(androidx.compose.animation.core.tween(1400, easing = androidx.compose.animation.core.LinearEasing)), label = "grain",
    ) else null
    Canvas(modifier.size(cell * 9, cell * 10).graphicsLayer { rotationZ = turn }.let { if (alive) it.clickable(interactionSource = remember { androidx.compose.foundation.interaction.MutableInteractionSource() }, indication = null) { turns++ } else it }) {
        val c = size.width / 9
        for ((r, row) in LOGO.withIndex()) for ((k, ch) in row.withIndex()) {
            if (ch == '.') continue
            drawRect(if (ch == 'o') HColors.gold else HColors.accent, Offset(k * c, r * c), Size(c + 0.5f, c + 0.5f))
        }
        // The falling grain: from the neck to the pile, then again.
        fall?.let { f -> drawRect(HColors.gold, Offset(4 * c, (4.5f + f.value * 3f).toInt() * c), Size(c + 0.5f, c + 0.5f)) }
    }
}

@Composable
fun Field(value: String, onChange: (String) -> Unit, label: String, modifier: Modifier = Modifier, singleLine: Boolean = true, placeholder: String? = null, isError: Boolean = false, password: Boolean = false) {
    OutlinedTextField(
        value, onChange, modifier, label = { T(label, 12, HColors.muted) }, singleLine = singleLine, isError = isError,
        visualTransformation = if (password) androidx.compose.ui.text.input.PasswordVisualTransformation() else androidx.compose.ui.text.input.VisualTransformation.None,
        keyboardOptions = if (password) androidx.compose.foundation.text.KeyboardOptions(keyboardType = androidx.compose.ui.text.input.KeyboardType.Password) else androidx.compose.foundation.text.KeyboardOptions.Default,
        placeholder = placeholder?.let { { T(it, 14, HColors.faint) } },
        textStyle = TextStyle(fontFamily = UiFont, fontSize = 14.sp, color = HColors.fg),
        shape = RectangleShape,
        colors = OutlinedTextFieldDefaults.colors(focusedBorderColor = HColors.fg, unfocusedBorderColor = HColors.border, cursorColor = HColors.accent,
            focusedContainerColor = HColors.bg, unfocusedContainerColor = HColors.bg),
    )
}

// A field that opens the Material time picker.
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun TimeField(value: String, onChange: (String) -> Unit, label: String, modifier: Modifier = Modifier) {
    var open by remember { mutableStateOf(false) }
    PickerBox(dev.marobotic.hourglass.core.Dates.t(value), label, modifier) { open = true }
    if (open) {
        val (h, m) = value.split(":").map { it.toIntOrNull() ?: 0 }.let { if (it.size == 2) it[0] to it[1] else 9 to 0 }
        val state = rememberTimePickerState(h, m, is24Hour = dev.marobotic.hourglass.core.Dates.h24)
        AlertDialog(
            onDismissRequest = { open = false },
            containerColor = HColors.surface,
            confirmButton = { TextButton({ onChange("%02d:%02d".format(state.hour, state.minute)); open = false }) { T("OK", 14, HColors.accentInk, bold = true) } },
            dismissButton = { TextButton({ open = false }) { T("Cancel", 14, HColors.muted) } },
            text = {
                TimePicker(state, colors = TimePickerDefaults.colors(
                    clockDialColor = HColors.surface2, selectorColor = HColors.accent, timeSelectorSelectedContainerColor = HColors.accent.copy(alpha = 0.3f),
                    timeSelectorUnselectedContainerColor = HColors.surface2, timeSelectorSelectedContentColor = HColors.fg, timeSelectorUnselectedContentColor = HColors.muted,
                ))
            },
        )
    }
}

@Composable
fun DateField(value: String?, onChange: (String?) -> Unit, label: String, modifier: Modifier = Modifier, clearable: Boolean = false) {
    var open by remember { mutableStateOf(false) }
    PickerBox(value?.let { runCatching { dev.marobotic.hourglass.core.Dates.short(it) }.getOrDefault(it) } ?: "Not set", label, modifier) { open = true }
    if (open) DatePick(value, clearable, { open = false }, onChange)
}

// The Material date picker in Hourglass colours, for any trigger (a field, a note's date line).
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DatePick(value: String?, clearable: Boolean = false, onDismiss: () -> Unit, onChange: (String?) -> Unit) {
    val init = value?.let { runCatching { LocalDate.parse(it).atStartOfDay().toInstant(ZoneOffset.UTC).toEpochMilli() }.getOrNull() }
    val state = rememberDatePickerState(initialSelectedDateMillis = init ?: System.currentTimeMillis())
    DatePickerDialog(
        onDismissRequest = onDismiss,
        confirmButton = {
            TextButton({ state.selectedDateMillis?.let { onChange(Instant.ofEpochMilli(it).atZone(ZoneOffset.UTC).toLocalDate().toString()) }; onDismiss() }) { T("OK", 14, HColors.accentInk, bold = true) }
        },
        dismissButton = {
            Row {
                if (clearable) TextButton({ onChange(null); onDismiss() }) { T("Clear", 14, HColors.muted) }
                TextButton(onDismiss) { T("Cancel", 14, HColors.muted) }
            }
        },
        shape = RectangleShape,
        colors = DatePickerDefaults.colors(containerColor = HColors.surface),
    ) {
        DatePicker(state, colors = DatePickerDefaults.colors(containerColor = HColors.surface, selectedDayContainerColor = HColors.accent, todayDateBorderColor = HColors.accent, todayContentColor = HColors.accentInk))
    }
}

@Composable
private fun PickerBox(text: String, label: String, modifier: Modifier, onClick: () -> Unit) {
    val shape = RectangleShape
    Column(modifier) {
        Caps(label)
        Spacer(Modifier.height(4.dp))
        Box(Modifier.fillMaxWidth().heightIn(min = 44.dp).clip(shape).background(HColors.bg).border(1.dp, HColors.border, shape).clickable(onClick = onClick).padding(horizontal = 12.dp),
            contentAlignment = Alignment.CenterStart) { T(text, 14) }
    }
}

@Composable
fun DayToggles(days: List<Int>, onChange: (List<Int>) -> Unit) {
    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        for (d in 1..7) {
            val on = d in days
            val shape = RectangleShape
            Box(Modifier.size(38.dp).clip(shape).background(if (on) HColors.accent else HColors.bg).border(BorderStroke(1.dp, if (on) HColors.accent else HColors.border), shape)
                .clickable { onChange(if (on) days - d else (days + d).sorted()) }, contentAlignment = Alignment.Center) {
                T("MTWTFSS"[d - 1].toString(), 13, if (on) Color.White else HColors.muted, bold = true)
            }
        }
    }
}

val ScreenPadding = PaddingValues(horizontal = 16.dp, vertical = 20.dp)

// Square on/off toggle (Material's Switch is a pill).
@Composable
fun Toggle(on: Boolean, onChange: (Boolean) -> Unit) {
    // The knob slides and the red fills in over 220 ms (the desktop's --t-sheet).
    val x by androidx.compose.animation.core.animateDpAsState(if (on) 20.dp else 0.dp, androidx.compose.animation.core.tween(220, easing = HMotion.Ease), label = "toggle")
    val fill by androidx.compose.animation.animateColorAsState(if (on) HColors.accent else HColors.surface3, androidx.compose.animation.core.tween(220, easing = HMotion.Ease), label = "toggle-fill")
    val knob by androidx.compose.animation.animateColorAsState(if (on) Color.White else HColors.muted, androidx.compose.animation.core.tween(220, easing = HMotion.Ease), label = "toggle-knob")
    Box(Modifier.size(width = 44.dp, height = 24.dp).background(fill).border(1.dp, if (on) HColors.accent else HColors.border2).clickable { onChange(!on) }) {
        Box(Modifier.padding(3.dp).offset(x = x).size(18.dp).background(knob))
    }
}
