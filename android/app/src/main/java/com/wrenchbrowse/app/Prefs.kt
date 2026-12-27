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
