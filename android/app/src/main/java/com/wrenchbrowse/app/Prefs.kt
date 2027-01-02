package com.wrenchbrowse.app

import android.content.Context

/** Local settings and per-site zoom levels (SharedPreferences only; nothing leaves the device). */
class Prefs(context: Context) {
    private val sp = context.getSharedPreferences("wrenchbrowse", Context.MODE_PRIVATE)

    var engineId: String
        get() = sp.getString("engine", BrowserUtils.DEFAULT_ENGINE) ?: BrowserUtils.DEFAULT_ENGINE
        set(value) { sp.edit().putString("engine", value).apply() }

    var customEngine: String
        get() = sp.getString("customEngine", "") ?: ""
        set(value) { sp.edit().putString("customEngine", value).apply() }

    var adblockEnabled: Boolean
        get() = sp.getBoolean("adblock", true)
        set(value) { sp.edit().putBoolean("adblock", value).apply() }

    /** Reader text size in CSS pixels; only used by regular tabs (private tabs keep it in memory). */
    var readerFontSize: Int
        get() = Reader.clampFont(sp.getInt("readerFont", Reader.DEFAULT_FONT))
        set(value) { sp.edit().putInt("readerFont", Reader.clampFont(value)).apply() }

    var readerTheme: String
        get() = Reader.normalizeTheme(sp.getString("readerTheme", Reader.DEFAULT_THEME))
        set(value) { sp.edit().putString("readerTheme", Reader.normalizeTheme(value)).apply() }

    var readerFontFamily: String
        get() = Reader.normalizeFont(sp.getString("readerFontFamily", Reader.DEFAULT_FONT_FAMILY))
        set(value) { sp.edit().putString("readerFontFamily", Reader.normalizeFont(value)).apply() }

    var readerLineHeight: Float
        get() = Reader.normalizeLineHeight(sp.getFloat("readerLineHeight", Reader.DEFAULT_LINE_HEIGHT))
        set(value) { sp.edit().putFloat("readerLineHeight", Reader.normalizeLineHeight(value)).apply() }

    var readerWidth: Int
        get() = Reader.normalizeWidth(sp.getInt("readerWidth", Reader.DEFAULT_WIDTH))
        set(value) { sp.edit().putInt("readerWidth", Reader.normalizeWidth(value)).apply() }

    // ---- Appearance (local only; mirrors desktop Settings -> Appearance) ----

    var ntClock: Boolean
        get() = sp.getBoolean("ntClock", true)
        set(value) { sp.edit().putBoolean("ntClock", value).apply() }

    var ntLinks: Boolean
        get() = sp.getBoolean("ntLinks", true)
        set(value) { sp.edit().putBoolean("ntLinks", value).apply() }

    var reduceMotion: Boolean
        get() = sp.getBoolean("reduceMotion", false)
        set(value) { sp.edit().putBoolean("reduceMotion", value).apply() }

    var ntSearch: Boolean
        get() = sp.getBoolean("ntSearch", true)
        set(value) { sp.edit().putBoolean("ntSearch", value).apply() }

    var ntMinimal: Boolean
        get() = sp.getBoolean("ntMinimal", false)
        set(value) { sp.edit().putBoolean("ntMinimal", value).apply() }

    /** File name (inside app-private filesDir) for the custom New Tab background, or "". */
    var ntBgFile: String
        get() = sp.getString("ntBgFile", "") ?: ""
        set(value) { sp.edit().putString("ntBgFile", value).apply() }

    fun appearance(): Appearance = Appearance.normalize(
        sp.getString("appearanceTheme", null),
        sp.getString("appearanceAccent", null),
        if (sp.contains("ntClock")) sp.getBoolean("ntClock", true) else null,
        if (sp.contains("ntLinks")) sp.getBoolean("ntLinks", true) else null,
        if (sp.contains("reduceMotion")) sp.getBoolean("reduceMotion", false) else null,
        if (sp.contains("ntSearch")) sp.getBoolean("ntSearch", true) else null,
        if (sp.contains("ntMinimal")) sp.getBoolean("ntMinimal", false) else null,
        if (sp.contains("ntBackground")) sp.getString("ntBackground", null) else null,
    )

    fun setAppearance(a: Appearance) {
        val n = Appearance.normalize(
            a.theme, a.accent, a.ntClock, a.ntLinks, a.reduceMotion, a.ntSearch, a.ntMinimal, a.ntBackground,
        )
        sp.edit()
            .putString("appearanceTheme", n.theme)
            .putString("appearanceAccent", n.accent)
            .putBoolean("ntClock", n.ntClock)
            .putBoolean("ntLinks", n.ntLinks)
            .putBoolean("reduceMotion", n.reduceMotion)
            .putBoolean("ntSearch", n.ntSearch)
            .putBoolean("ntMinimal", n.ntMinimal)
            .putString("ntBackground", n.ntBackground)
            .apply()
    }

    fun resetAppearance() {
        sp.edit()
            .remove("appearanceTheme")
            .remove("appearanceAccent")
            .remove("ntClock")
            .remove("ntLinks")
            .remove("reduceMotion")
            .remove("ntSearch")
            .remove("ntMinimal")
            .remove("ntBackground")
            .remove("ntBgFile")
            .apply()
    }

    // ---- Memory Saver, privacy toggles and tab groups (local only) ----

    /** Minutes before an inactive tab is put to sleep; 0 means off. */
    var memorySaverMinutes: Int
        get() = normalizeMemorySaver(sp.getInt("memorySaverMinutes", 0))
        set(value) { sp.edit().putInt("memorySaverMinutes", normalizeMemorySaver(value)).apply() }

    var blockThirdPartyCookies: Boolean
        get() = sp.getBoolean("blockThirdPartyCookies", false)
        set(value) { sp.edit().putBoolean("blockThirdPartyCookies", value).apply() }

    var clearOnClose: Boolean
        get() = sp.getBoolean("clearOnClose", false)
        set(value) { sp.edit().putBoolean("clearOnClose", value).apply() }

    fun tabGroups(): List<TabGroup> = TabGroups.parse(sp.getString("tabGroups", null))

    fun setTabGroups(groups: List<TabGroup>) {
        sp.edit().putString("tabGroups", TabGroups.serialize(groups)).apply()
    }

    companion object {
        val MEMORY_SAVER_OPTIONS = listOf(0, 1, 5, 15, 30, 60)

        fun normalizeMemorySaver(minutes: Int): Int =
            if (minutes in MEMORY_SAVER_OPTIONS) minutes else 0

        fun memorySaverLabel(minutes: Int): String = when (normalizeMemorySaver(minutes)) {
            0 -> "Off"
            1 -> "After 1 minute"
            5 -> "After 5 minutes"
            15 -> "After 15 minutes"
            30 -> "After 30 minutes"
            else -> "After 60 minutes"
        }
    }

    fun engine(): SearchEngine = BrowserUtils.engineFor(engineId, customEngine)

    fun setEngine(id: String, custom: String = customEngine) {
        val e = sp.edit().putString("engine", id)
        if (custom.isNotEmpty()) e.putString("customEngine", custom)
        e.apply()
    }

    fun zoomFor(host: String): Int {
        if (host.isEmpty()) return 100
        return BrowserUtils.clampZoom(sp.getInt("zoom:$host", 100))
    }

    /** Levels are stored per website host; 100% removes the entry. */
    fun setZoom(host: String, percent: Int) {
        if (host.isEmpty()) return
        val v = BrowserUtils.clampZoom(percent)
        if (v == 100) sp.edit().remove("zoom:$host").apply() else sp.edit().putInt("zoom:$host", v).apply()
    }

    fun clearZoom() {
        val e = sp.edit()
        for (k in sp.all.keys) if (k.startsWith("zoom:")) e.remove(k)
        e.apply()
    }
}
