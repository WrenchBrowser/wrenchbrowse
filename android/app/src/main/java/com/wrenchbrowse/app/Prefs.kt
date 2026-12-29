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

    fun appearance(): Appearance = Appearance.normalize(
        sp.getString("appearanceTheme", null),
        sp.getString("appearanceAccent", null),
        if (sp.contains("ntClock")) sp.getBoolean("ntClock", true) else null,
        if (sp.contains("ntLinks")) sp.getBoolean("ntLinks", true) else null,
        if (sp.contains("reduceMotion")) sp.getBoolean("reduceMotion", false) else null,
    )

    fun setAppearance(a: Appearance) {
        val n = Appearance.normalize(a.theme, a.accent, a.ntClock, a.ntLinks, a.reduceMotion)
        sp.edit()
            .putString("appearanceTheme", n.theme)
            .putString("appearanceAccent", n.accent)
            .putBoolean("ntClock", n.ntClock)
            .putBoolean("ntLinks", n.ntLinks)
            .putBoolean("reduceMotion", n.reduceMotion)
            .apply()
    }

    fun resetAppearance() {
        sp.edit()
            .remove("appearanceTheme")
            .remove("appearanceAccent")
            .remove("ntClock")
            .remove("ntLinks")
            .remove("reduceMotion")
            .apply()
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
