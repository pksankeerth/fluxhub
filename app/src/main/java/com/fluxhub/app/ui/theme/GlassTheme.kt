package com.fluxhub.app.ui.theme

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

val FluxDeepVoid = Color(0xFF070A12)
val FluxGlassBase = Color(0xCC131A2B)
val FluxAccentCyan = Color(0xFF38BDF8)
val FluxAccentIndigo = Color(0xFF818CF8)
val FluxReadyEmerald = Color(0xFF10B981)
val FluxWarnAmber = Color(0xFFF59E0B)
val FluxLowCoral = Color(0xFFF87171)

val FluxDarkGlassColorScheme = darkColorScheme(
    primary = FluxAccentCyan,
    secondary = FluxAccentIndigo,
    background = FluxDeepVoid,
    surface = FluxGlassBase,
    onPrimary = Color(0xFF04101A),
    onBackground = Color(0xFFF8FAFC),
    onSurface = Color(0xFFE2E8F0)
)

@Composable
fun GlassSurface(
    modifier: Modifier = Modifier,
    cornerRadius: Dp = 20.dp,
    elevated: Boolean = false,
    content: @Composable BoxScope.() -> Unit
) {
    val shape = RoundedCornerShape(cornerRadius)
    val fillBrush = if (elevated) {
        Brush.verticalGradient(
            colors = listOf(
                Color(0x38FFFFFF),
                Color(0x18FFFFFF),
                Color(0x22101829)
            )
        )
    } else {
        Brush.verticalGradient(
            colors = listOf(
                Color(0x24FFFFFF),
                Color(0x10FFFFFF),
                Color(0x180B101D)
            )
        )
    }

    val specularBorder = Brush.linearGradient(
        colors = listOf(
            Color(0x66FFFFFF),
            Color(0x1AFFFFFF),
            Color(0x3338BDF8)
        )
    )

    Box(
        modifier = modifier
            .clip(shape)
            .background(Color(0xB80E1422))
            .background(fillBrush)
            .border(BorderStroke(1.dp, specularBorder), shape),
        content = content
    )
}

@Composable
fun FluxHubTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = FluxDarkGlassColorScheme,
        content = content
    )
}
