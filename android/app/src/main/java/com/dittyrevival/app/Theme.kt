package com.dittyrevival.app

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily

// Palette recovered from the original app's color resources.
object Palette {
    val coral = Color(0xFFF56C62) // calabasasColor01
    val red = Color(0xFFFE4664) // calabasasColor02 / FeaturedDitty
    val accent = Color(0xFFFB4567) // accent
    val pink = Color(0xFFE94A7B) // calabasasColor04
    val magenta = Color(0xFFE24C82) // calabasasColor05
    val accentDark = Color(0xFFC53751)
    val homeBar = Color(0xFFC9314F) // homeTabStatusbarColor
    val activityBar = Color(0xFFE7427A) // activityToolbarColor
    val profile = Color(0xFF20C2D7) // myProfileToolbarColor
    val green = Color(0xFF50E3C2) // progressBarGreen
    val success = Color(0xFF03E3AF)
    val text = Color(0xFF333333) // textColorPrimary
    val textSecondary = Color(0xFF696969)
    val compositionText = Color(0xDE575757)
    val cellBg = Color(0xFFFAFAFA)
    val divider = Color(0xFFE9E9E9)
    val brand = Brush.linearGradient(listOf(coral, red, accent, pink, magenta))
    val brandHorizontal = Brush.horizontalGradient(listOf(coral, red, accent, pink, magenta))
}

// Open-licence stand-ins for the original's display fonts.
object Fonts {
    val bebas = FontFamily(Font(R.font.bebas_neue))
    val archivo = FontFamily(Font(R.font.archivo_black))
    val anton = FontFamily(Font(R.font.anton))
    val script = FontFamily(Font(R.font.pacifico))
}

// Album-art colors by mood (the original's covers were licensed artwork).
fun moodColors(mood: String): List<Color> = when (mood) {
    "christmas" -> listOf(Color(0xFF0B6E2E), Color(0xFFE63946))
    "halloween" -> listOf(Color(0xFF1A1423), Color(0xFFF2762E))
    "sad" -> listOf(Color(0xFF1C2541), Color(0xFF5BC0BE))
    "angry" -> listOf(Color(0xFF14213D), Color(0xFFFC3D3D))
    "wacky" -> listOf(Color(0xFF00B4FF), Color(0xFFFF2E88))
    "stpatricksday" -> listOf(Color(0xFF152E00), Color(0xFF8AD500))
    else -> listOf(Palette.coral, Palette.magenta)
}

@Composable
fun DittyTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = lightColorScheme(
            primary = Palette.accent,
            secondary = Palette.profile,
            background = Color.White,
            surface = Color.White,
            onPrimary = Color.White,
        ),
        content = content,
    )
}
