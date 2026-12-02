package com.savelater.android.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

val CanvasBg = Color(0xFFF4F2ED)
val SurfaceWhite = Color(0xFFFFFFFF)
val SubtleSurface = Color(0xFFEAE6DE)
val HairlineBorder = Color(0xFFD9D4CA)
val InkPrimary = Color(0xFF141416)
val InkSecondary = Color(0xFF52525A)
val SignalOrange = Color(0xFFC84B31) // Muted vermilion accent
val EmeraldOk = Color(0xFF166534)
val EmeraldSurface = Color(0xFFEDF7F1)
val AmberWarn = Color(0xFF854D0E)
val AmberSurface = Color(0xFFFEF7E6)
val VermilionSurface = Color(0xFFFAF0ED)

private val SaveLaterColors = lightColorScheme(
    primary = SignalOrange,
    onPrimary = Color.White,
    secondary = InkPrimary,
    onSecondary = Color.White,
    background = CanvasBg,
    onBackground = InkPrimary,
    surface = SurfaceWhite,
    onSurface = InkPrimary,
    surfaceVariant = SubtleSurface,
    onSurfaceVariant = InkSecondary,
    outline = HairlineBorder
)

@Composable
fun SaveLaterTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = SaveLaterColors,
        content = content
    )
}
