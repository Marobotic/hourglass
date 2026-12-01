package dev.marobotic.hourglass.ui

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.KeyboardArrowDown
import androidx.compose.material.icons.outlined.KeyboardArrowRight
import androidx.compose.material.icons.outlined.KeyboardArrowUp
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin

// Small marks drawn as vectors, never as text: Reddit Sans has no dingbats, and a missing glyph falls back to
// whatever font has it, often the colour emoji one (U+2733 showed as the green emoji square on iOS).

// Each spark frame: spokes, spoke length (share of the radius), stroke width in dp; 0 spokes is the dot. The same
// seven frames as the desktop's · ✢ ✳ ✶ ✻ ✽ ✻ and iOS's Spark (commit 005363f).
private val SPARK = listOf(Triple(0, 0f, 0f), Triple(4, 0.75f, 2f), Triple(8, 1f, 1.5f), Triple(6, 1f, 2f), Triple(8, 1f, 2.25f), Triple(8, 0.9f, 3f), Triple(8, 1f, 2.25f))
private val SPARK_LIGHT = lerp(HColors.accent, Color.White, 0.55f)

// Metro's spark: spokes from the centre stepping through the frames every 1.2 s, the colour fading between the red
// ink and a light red; still (the full star, red ink) when animations are off or `still` is asked for.
@Composable
fun Spark(modifier: Modifier = Modifier, size: Dp = 14.dp, still: Boolean = false) {
    val moving = !still && !reduceMotion()
    val t = if (moving) rememberInfiniteTransition(label = "spark") else null
    val frame = t?.animateFloat(0f, SPARK.size.toFloat(), infiniteRepeatable(tween(1200, easing = LinearEasing)), label = "frame")?.value ?: 4f
    val fade = t?.animateFloat(0f, 1f, infiniteRepeatable(tween(1000), RepeatMode.Reverse), label = "fade")?.value ?: 0f
    val ink = lerp(HColors.accentInk, SPARK_LIGHT, fade)
    val f = SPARK[frame.toInt().coerceIn(0, SPARK.size - 1)]
    Canvas(modifier.size(size)) {
        val c = center
        if (f.first == 0) { drawCircle(ink, 1.5.dp.toPx(), c); return@Canvas }
        val r = this.size.minDimension / 2 - 1.5.dp.toPx() // round caps stay inside the box
        for (k in 0 until f.first) {
            val a = k.toFloat() / f.first * 2 * PI.toFloat() - PI.toFloat() / 2
            drawLine(ink, c, Offset(c.x + cos(a) * r * f.second, c.y + sin(a) * r * f.second), f.third.dp.toPx(), StrokeCap.Round)
        }
    }
}

// A small caret (open/closed sections, pickers): the line icon, never ▾ ▴ ▸ ⌄ as text.
@Composable
fun Caret(dir: Char, tint: Color = HColors.faint, size: Dp = 16.dp, modifier: Modifier = Modifier) =
    Icon(when (dir) { 'u' -> Icons.Outlined.KeyboardArrowUp; 'r' -> Icons.Outlined.KeyboardArrowRight; else -> Icons.Outlined.KeyboardArrowDown }, null, modifier.size(size), tint = tint)

// The square dot of a running step or a LIVE tag.
@Composable
fun SquareDot(color: Color, side: Dp = 6.dp, modifier: Modifier = Modifier) =
    Canvas(modifier.size(side)) { drawRect(color, Offset.Zero, Size(this.size.width, this.size.height)) }
