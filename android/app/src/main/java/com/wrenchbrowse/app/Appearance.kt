package com.wrenchbrowse.app

import java.util.Locale
import kotlin.math.pow
import kotlin.math.roundToInt

/** One selectable accent swatch. Data is generated from app/appearance.js into AppearanceData.kt. */
data class AccentPreset(val id: String, val name: String, val hex: String)

/** One theme: its identity plus the raw palette fields from app/appearance.js. */
data class ThemeDef(val id: String, val name: String, val dark: Boolean, val accent: String, val fields: Map<String, String>)

/**
 * Local-only appearance settings. Mirrors app/appearance.js on desktop (minus the bookmarks bar,
 * which Android does not have). Pure Kotlin so it runs in plain JVM unit tests.
 */
data class Appearance(
    val theme: String = "default",
    val accent: String = AppearanceCatalog.DEFAULT_ACCENT,
    val ntClock: Boolean = true,
    val ntLinks: Boolean = true,
    val reduceMotion: Boolean = false,
    val ntSearch: Boolean = true,
    val ntMinimal: Boolean = false,
    val ntBackground: String = "theme",
) {
    companion object {
        val DEFAULTS = Appearance()
        private val HEX = Regex("^#[0-9a-fA-F]{6}$")
        val NT_BACKGROUNDS = listOf("theme", "aurora", "sunset", "ocean", "forest", "image")
        val NT_PRESETS = listOf("theme", "aurora", "sunset", "ocean", "forest")

        fun validTheme(v: String?): Boolean = v != null && AppearanceCatalog.THEMES.containsKey(v)
        fun validAccent(v: String?): Boolean = v != null && HEX.matches(v)
        fun validNtBackground(v: String?): Boolean = v != null && NT_BACKGROUNDS.contains(v)

        fun ntBackgroundLabel(id: String?): String = when (id) {
            "aurora" -> "Aurora"
            "sunset" -> "Sunset"
            "ocean" -> "Ocean"
            "forest" -> "Forest"
            "image" -> "Custom image"
            else -> "Match theme"
        }

        fun normalize(
            theme: String?,
            accent: String?,
            ntClock: Boolean?,
            ntLinks: Boolean?,
            reduceMotion: Boolean?,
            ntSearch: Boolean? = null,
            ntMinimal: Boolean? = null,
            ntBackground: String? = null,
        ): Appearance = Appearance(
            theme = if (validTheme(theme)) theme!! else DEFAULTS.theme,
            accent = if (validAccent(accent)) accent!!.lowercase(Locale.ROOT) else DEFAULTS.accent,
            ntClock = ntClock ?: DEFAULTS.ntClock,
            ntLinks = ntLinks ?: DEFAULTS.ntLinks,
            reduceMotion = reduceMotion ?: DEFAULTS.reduceMotion,
            ntSearch = ntSearch ?: DEFAULTS.ntSearch,
            ntMinimal = ntMinimal ?: DEFAULTS.ntMinimal,
            ntBackground = if (validNtBackground(ntBackground)) ntBackground!! else DEFAULTS.ntBackground,
        )
    }
}

/** Pure colour math mirroring the helpers in app/appearance.js. */
object ColorMath {
    fun parseHex(hex: String): IntArray {
        val h = hex.trim().removePrefix("#")
        fun part(start: Int): Int =
            if (h.length >= start + 2) h.substring(start, start + 2).toIntOrNull(16) ?: 0 else 0
        return intArrayOf(part(0), part(2), part(4))
    }

    fun toHex(rgb: IntArray): String {
        val sb = StringBuilder(7)
        sb.append('#')
        for (n in rgb) {
            val v = n.coerceIn(0, 255).toString(16)
            if (v.length < 2) sb.append('0')
            sb.append(v)
        }
        return sb.toString()
    }

    fun mix(a: String, b: String, t: Double): String {
        val x = parseHex(a)
        val y = parseHex(b)
        val f = if (t.isNaN()) 0.0 else t.coerceIn(0.0, 1.0)
        return toHex(IntArray(3) { i -> (x[i] + (y[i] - x[i]) * f).roundToInt() })
    }

    fun rgba(hex: String, alpha: Double): String {
        val (r, g, b) = parseHex(hex)
        return "rgba($r, $g, $b, ${formatAlpha(alpha)})"
    }

    private fun formatAlpha(alpha: Double): String {
        val clamped = alpha.coerceIn(0.0, 1.0)
        val rounded = (clamped * 100.0).roundToInt() / 100.0
        return if (rounded == rounded.toInt().toDouble()) rounded.toInt().toString() else rounded.toString()
    }

    fun luminance(hex: String): Double {
        val lin = parseHex(hex).map { n ->
            val s = n / 255.0
            if (s <= 0.03928) s / 12.92 else ((s + 0.055) / 1.055).pow(2.4)
        }
        return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]
    }

    /** Dark or white ink that stays readable on a solid fill, same threshold as the desktop. */
    fun contrastInk(hex: String): String = if (luminance(hex) > 0.21) "#12101a" else "#ffffff"

    /** Converts #RRGGBB, #AARRGGBB or rgb()/rgba() strings into a packed Android ARGB int. */
    fun argb(hex: String, alpha: Double = 1.0): Int {
        val rgb = parseHex(hex)
        return argbOf(rgb[0], rgb[1], rgb[2], (alpha.coerceIn(0.0, 1.0) * 255.0).roundToInt())
    }

    fun parseCssColor(css: String): Int {
        val s = css.trim()
        if (s.startsWith("#")) {
            val h = s.removePrefix("#")
            if (h.length == 8) {
                val a = h.substring(0, 2).toIntOrNull(16) ?: 255
                val r = h.substring(2, 4).toIntOrNull(16) ?: 0
                val g = h.substring(4, 6).toIntOrNull(16) ?: 0
                val b = h.substring(6, 8).toIntOrNull(16) ?: 0
                return argbOf(r, g, b, a)
            }
            return argb(s)
        }
        val m = Regex("^rgba?\\(([^)]+)\\)$", RegexOption.IGNORE_CASE).find(s) ?: return argbOf(0, 0, 0, 255)
        val parts = m.groupValues[1].split(',').mapNotNull { it.trim().toDoubleOrNull() }
        if (parts.size < 3) return argbOf(0, 0, 0, 255)
        val a = if (parts.size > 3) (parts[3].coerceIn(0.0, 1.0) * 255.0).roundToInt() else 255
        return argbOf(
            parts[0].coerceIn(0.0, 255.0).roundToInt(),
            parts[1].coerceIn(0.0, 255.0).roundToInt(),
            parts[2].coerceIn(0.0, 255.0).roundToInt(),
            a,
        )
    }

    fun argbOf(r: Int, g: Int, b: Int, a: Int = 255): Int =
        ((a and 0xFF) shl 24) or ((r and 0xFF) shl 16) or ((g and 0xFF) shl 8) or (b and 0xFF)

    fun alpha(color: Int, alpha: Float): Int =
        (color and 0x00FFFFFF) or (((alpha.coerceIn(0f, 1f) * 255f).roundToInt()) shl 24)
}

/**
 * Resolved colours for one appearance: the selected theme plus the chosen (or custom) accent,
 * with every derived value computed exactly like desktop's varsFor().
 */
class Palette(val appearance: Appearance) {
    val theme: ThemeDef = AppearanceCatalog.THEMES[appearance.theme] ?: AppearanceCatalog.THEMES.getValue("default")
    val dark: Boolean = theme.dark

    private fun f(key: String): String = theme.fields[key] ?: "#000000"

    val bg = f("bg")
    val panelBg = f("panelBg")
    val surface = f("surface")
    val surface2 = f("surface2")
    val hover = f("hover")
    val hoverSoft = f("hoverSoft")
    val line = f("line")
    val lineSoft = f("lineSoft")
    val text = f("text")
    val muted = f("muted")
    val startBg = f("startBg")
    val startSurface = f("startSurface")
    val startSurface2 = f("startSurface2")
    val startLine = f("startLine")
    val startMuted = f("startMuted")
    val privateSurface = f("privateSurface")
    val privateStrong = f("privateStrong")
    val privateBar = f("privateBar")
    val privateBm = f("privateBm")
    val privateBadge = f("privateBadge")
    val privateTextBase = f("privateText")
    val warnBg = f("warnBg")
    val warnBorder = f("warnBorder")
    val danger = f("danger")
    val matchBg = f("matchBg")
    val busyBg = f("busyBg")
    val gold = f("gold")
    val scrim = f("scrim")
    val shadow = f("shadow")

    val accent: String = appearance.accent
    val accentSoft: String = ColorMath.mix(accent, if (dark) "#ffffff" else "#000000", if (dark) 0.55 else 0.30)
    val accentInk: String = ColorMath.contrastInk(accent)
    val accentBg: String = ColorMath.mix(surface, accent, if (dark) 0.28 else 0.16)
    val accentBorder: String = ColorMath.mix(line, accent, if (dark) 0.35 else 0.45)
    val accentGradStart: String = ColorMath.mix(accent, "#ffffff", if (dark) 0.25 else 0.15)
    val accentGradEnd: String = accent
    val accentGlow: String = ColorMath.rgba(accent, if (dark) 0.38 else 0.26)
    val accentGlowMid: String = ColorMath.rgba(accent, if (dark) 0.14 else 0.10)
    val accentRing: String = ColorMath.rgba(accent, if (dark) 0.30 else 0.22)
    val accentPillBg: String = ColorMath.rgba(accent, if (dark) 0.13 else 0.10)
    val accentPillBorder: String = ColorMath.rgba(accent, if (dark) 0.38 else 0.42)

    // New-tab page values.
    val tileGrad1: String = ColorMath.mix(startSurface, accent, if (dark) 0.22 else 0.14)
    val tileGrad2: String = ColorMath.mix(startBg, accent, if (dark) 0.10 else 0.06)
    val tileBorder: String = ColorMath.mix(startLine, accent, if (dark) 0.25 else 0.30)
    val addBorder: String = ColorMath.mix(line, accent, 0.25)
    val wrenchGlow: String = ColorMath.rgba(accent, 0.7)
    val homeGlow: String = ColorMath.rgba(accent, if (dark) 0.42 else 0.28)
    val homeGlowMid: String = ColorMath.rgba(accent, if (dark) 0.14 else 0.10)
    val homeRing: String = ColorMath.rgba(accent, if (dark) 0.25 else 0.20)
    val homePillBg: String = ColorMath.rgba(accent, if (dark) 0.12 else 0.10)
    val homePillBorder: String = ColorMath.rgba(accent, if (dark) 0.35 else 0.40)
    val titleTop: String = if (dark) "#ffffff" else text
    val titleEnd: String = accentSoft
    val iconShadow: String = ColorMath.rgba("#000000", if (dark) 0.45 else 0.18)
    val codeColor: String = ColorMath.mix(line, muted, 0.35)
    val footStrong: String = if (dark) "#c9c5de" else text
    val scheme: String = if (dark) "dark" else "light"

    // Reader page values.
    val readerBarBg: String = ColorMath.rgba(startSurface, 0.97)
    val quoteColor: String = if (dark) "#d9d2ee" else text
    val preColor: String = if (dark) "#dcd6ef" else text

    // Android-only derived colours.
    val green: String = if (dark) "#7fc08a" else "#1f7a3d"
    val privateAccent: String = if (dark) accentSoft else accent
    val privateText: String = if (dark) privateTextBase else text
    val privateLine: String = privateStrong

    // Packed ARGB values for views and drawables.
    val bgInt: Int = ColorMath.argb(bg)
    val surfaceInt: Int = ColorMath.argb(surface)
    val surface2Int: Int = ColorMath.argb(surface2)
    val lineInt: Int = ColorMath.argb(line)
    val lineSoftInt: Int = ColorMath.argb(lineSoft)
    val lineStrongInt: Int = ColorMath.argb(hover)
    val textInt: Int = ColorMath.argb(text)
    val mutedInt: Int = ColorMath.argb(muted)
    val startBgInt: Int = ColorMath.argb(startBg)
    val startSurfaceInt: Int = ColorMath.argb(startSurface)
    val startSurface2Int: Int = ColorMath.argb(startSurface2)
    val startLineInt: Int = ColorMath.argb(startLine)
    val startMutedInt: Int = ColorMath.argb(startMuted)
    val accentInt: Int = ColorMath.argb(accent)
    val accentSoftInt: Int = ColorMath.argb(accentSoft)
    val accentInkInt: Int = ColorMath.argb(accentInk)
    val accentBgInt: Int = ColorMath.argb(accentBg)
    val accentBorderInt: Int = ColorMath.argb(accentBorder)
    val accentGradStartInt: Int = ColorMath.argb(accentGradStart)
    val accentPillBgInt: Int = ColorMath.parseCssColor(accentPillBg)
    val accentPillBorderInt: Int = ColorMath.parseCssColor(accentPillBorder)
    val greenInt: Int = ColorMath.argb(green)
    val privateSurfaceInt: Int = ColorMath.argb(privateSurface)
    val privateBarInt: Int = ColorMath.argb(privateBar)
    val privateTextInt: Int = ColorMath.argb(privateText)
    val privateAccentInt: Int = ColorMath.argb(privateAccent)
    val privateLineInt: Int = ColorMath.argb(privateLine)
    val privateBadgeInt: Int = ColorMath.argb(privateBadge)
    val scrimInt: Int = ColorMath.parseCssColor(scrim)
    val goldInt: Int = ColorMath.argb(gold)
    val dangerInt: Int = ColorMath.argb(danger)
}
