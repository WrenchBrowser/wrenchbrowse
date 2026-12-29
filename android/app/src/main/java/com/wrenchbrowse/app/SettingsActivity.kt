package com.wrenchbrowse.app

import android.app.AlertDialog
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.WebStorage
import android.webkit.WebView
import android.webkit.WebViewDatabase
import android.widget.EditText
import android.widget.ImageButton
import android.widget.LinearLayout
import android.widget.Switch
import android.widget.TextView
import android.widget.Toast
import java.util.Locale

/** Local settings. Every toggle applies immediately and stays on the device. */
class SettingsActivity : ThemedActivity() {
    private lateinit var prefs: Prefs
    private lateinit var engineValue: TextView
    private lateinit var themeOptions: LinearLayout
    private lateinit var accentOptions: LinearLayout
    private lateinit var customAccentInput: EditText
    private lateinit var ntClockSwitch: Switch
    private lateinit var ntLinksSwitch: Switch
    private lateinit var reduceMotionSwitch: Switch

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        prefs = Prefs(this)
        setContentView(R.layout.activity_settings)
        findViewById<ImageButton>(R.id.backBtn).setOnClickListener { finish() }

        val adblock = findViewById<Switch>(R.id.adblockSwitch)
        adblock.isChecked = prefs.adblockEnabled
        adblock.setOnCheckedChangeListener { _, checked -> prefs.adblockEnabled = checked }

        engineValue = findViewById(R.id.engineValue)
        val customInput = findViewById<EditText>(R.id.customEngineInput)
        customInput.setText(prefs.customEngine)
        updateEngineLabel()
        findViewById<TextView>(R.id.engineValue).setOnClickListener { pickEngine() }
        findViewById<TextView>(R.id.customEngineSave).setOnClickListener {
            val raw = customInput.text?.toString().orEmpty().trim()
            if (!BrowserUtils.isValidCustomEngine(raw)) {
                Toast.makeText(this, "Custom engine needs http(s):// and a %s placeholder", Toast.LENGTH_LONG).show()
                return@setOnClickListener
            }
            prefs.setEngine("custom", raw)
            updateEngineLabel()
            Toast.makeText(this, "Using custom search engine", Toast.LENGTH_SHORT).show()
        }

        setupAppearance()

        findViewById<TextView>(R.id.clearHistoryBtn).setOnClickListener {
            confirm("Clear history", "Remove all browsing history from this device?") {
                val store = SiteStore(this)
                store.clearHistory()
                store.close()
                toast("History cleared")
            }
        }
        findViewById<TextView>(R.id.clearCookiesBtn).setOnClickListener {
            confirm("Clear cookies & site data", "Sign out of websites and remove cookies, storage and cached files? History and bookmarks stay.") {
                clearCookiesAndSiteData()
                toast("Cookies and site data cleared")
            }
        }
        findViewById<TextView>(R.id.clearAllBtn).setOnClickListener {
            confirm("Clear everything", "Remove history, cookies, site data, cache, zoom levels and your custom search engine? Bookmarks and appearance stay.") {
                val store = SiteStore(this)
                store.clearHistory()
                store.close()
                clearCookiesAndSiteData()
                prefs.clearZoom()
                if (prefs.engineId == "custom") prefs.engineId = BrowserUtils.DEFAULT_ENGINE
                prefs.customEngine = ""
                customInput.setText("")
                updateEngineLabel()
                toast("Browsing data cleared")
            }
        }
        findViewById<TextView>(R.id.resetZoomBtn).setOnClickListener {
            prefs.clearZoom()
            toast("Zoom reset to 100%")
        }
    }

    // ---------------- Appearance ----------------

    private fun setupAppearance() {
        themeOptions = findViewById(R.id.themeOptions)
        accentOptions = findViewById(R.id.accentOptions)
        customAccentInput = findViewById(R.id.customAccentInput)
        ntClockSwitch = findViewById(R.id.ntClockSwitch)
        ntLinksSwitch = findViewById(R.id.ntLinksSwitch)
        reduceMotionSwitch = findViewById(R.id.reduceMotionSwitch)

        // Values are always driven from prefs; never let stale view state win across a recreate().
        customAccentInput.isSaveEnabled = false
        ntClockSwitch.isSaveEnabled = false
        ntLinksSwitch.isSaveEnabled = false
        reduceMotionSwitch.isSaveEnabled = false

        val cur = prefs.appearance()
        ntClockSwitch.isChecked = cur.ntClock
        ntLinksSwitch.isChecked = cur.ntLinks
        reduceMotionSwitch.isChecked = cur.reduceMotion
        customAccentInput.setText(cur.accent)

        ntClockSwitch.setOnCheckedChangeListener { _, checked -> prefs.ntClock = checked }
        ntLinksSwitch.setOnCheckedChangeListener { _, checked -> prefs.ntLinks = checked }
        reduceMotionSwitch.setOnCheckedChangeListener { _, checked -> prefs.reduceMotion = checked }

        customAccentInput.setOnEditorActionListener { _, _, _ ->
            applyCustomAccent()
            true
        }
        findViewById<TextView>(R.id.customAccentApply).setOnClickListener { applyCustomAccent() }
        findViewById<TextView>(R.id.resetAppearanceBtn).setOnClickListener {
            prefs.resetAppearance()
            toast("Appearance reset")
            recreate()
        }
        rebuildAppearance()
    }

    private fun applyCustomAccent() {
        val raw = customAccentInput.text?.toString().orEmpty().trim()
        val hex = if (raw.startsWith("#")) raw else "#$raw"
        if (!Appearance.validAccent(hex)) {
            Toast.makeText(this, "Enter a 6-digit hex colour like #8b5cf6", Toast.LENGTH_LONG).show()
            return
        }
        val accent = hex.lowercase(Locale.ROOT)
        prefs.setAppearance(prefs.appearance().copy(accent = accent))
        toast("Accent updated")
        recreate()
    }

    private fun rebuildAppearance() {
        val cur = prefs.appearance()
        val p = Palette(cur)

        themeOptions.removeAllViews()
        for (id in AppearanceCatalog.THEME_ORDER) {
            val t = AppearanceCatalog.THEMES.getValue(id)
            val selected = cur.theme == id
            val row = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER_VERTICAL
                background = roundedBg(if (selected) p.accentBgInt else p.surfaceInt, 10, if (selected) p.accentInt else p.lineInt, 1)
                setPadding(dp(10), dp(9), dp(10), dp(9))
                isClickable = true
                setOnClickListener {
                    // Choosing a theme adopts its default accent, like desktop Settings.
                    prefs.setAppearance(cur.copy(theme = id, accent = t.accent))
                    recreate()
                }
            }
            val dot = View(this).apply {
                background = GradientDrawable().apply {
                    shape = GradientDrawable.OVAL
                    setColor(ColorMath.argb(t.fields["bg"] ?: "#000000"))
                    setStroke(dp(2), ColorMath.argb(t.accent))
                }
                layoutParams = LinearLayout.LayoutParams(dp(20), dp(20))
            }
            val name = label(t.name, 14f, p.textInt, bold = selected).apply {
                layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply { marginStart = dp(10) }
            }
            val mode = label(if (t.dark) "Dark" else "Light", 11.5f, p.mutedInt)
            val check = label(if (selected) "✓" else "", 14f, p.accentSoftInt, bold = true).apply {
                layoutParams = LinearLayout.LayoutParams(dp(20), ViewGroup.LayoutParams.WRAP_CONTENT).apply { marginStart = dp(6) }
                gravity = Gravity.CENTER
            }
            row.addView(dot)
            row.addView(name)
            row.addView(mode)
            row.addView(check)
            row.layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
                bottomMargin = dp(8)
            }
            themeOptions.addView(row)
        }

        accentOptions.removeAllViews()
        accentOptions.orientation = LinearLayout.VERTICAL
        for (chunk in AppearanceCatalog.ACCENTS.chunked(5)) {
            val line = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
                    bottomMargin = dp(8)
                }
            }
            for (c in chunk) {
                val selected = cur.accent.equals(c.hex, ignoreCase = true)
                val sw = View(this).apply {
                    background = GradientDrawable().apply {
                        shape = GradientDrawable.OVAL
                        setColor(ColorMath.argb(c.hex))
                        if (selected) setStroke(dp(3), p.textInt)
                    }
                    contentDescription = "${c.name} accent"
                    layoutParams = LinearLayout.LayoutParams(dp(36), dp(36)).apply {
                        marginEnd = dp(10)
                        marginStart = dp(2)
                        topMargin = dp(2)
                        bottomMargin = dp(2)
                    }
                    isClickable = true
                    setOnClickListener {
                        prefs.setAppearance(cur.copy(accent = c.hex))
                        recreate()
                    }
                }
                line.addView(sw)
            }
            accentOptions.addView(line)
        }
    }

    private fun updateEngineLabel() {
        val e = prefs.engine()
        engineValue.text = "Currently: ${e.name}  ·  Tap to change"
    }

    private fun pickEngine() {
        val engines = BrowserUtils.ENGINES
        val labels = engines.map { it.name }.toTypedArray()
        val current = engines.indexOfFirst { it.id == prefs.engineId }
        AlertDialog.Builder(this)
            .setTitle("Search engine")
            .setSingleChoiceItems(labels, current) { dialog, which ->
                prefs.setEngine(engines[which].id)
                updateEngineLabel()
                dialog.dismiss()
            }
            .setNegativeButton(android.R.string.cancel, null)
            .show()
    }

    private fun clearCookiesAndSiteData() {
        try {
            val cm = CookieManager.getInstance()
            cm.removeAllCookies(null)
            cm.flush()
            WebStorage.getInstance().deleteAllData()
            WebViewDatabase.getInstance(this).clearFormData()
            WebView(this).clearCache(true)
        } catch (_: Exception) {
            // Best effort; nothing here should crash settings.
        }
    }

    private fun confirm(title: String, message: String, action: () -> Unit) {
        AlertDialog.Builder(this)
            .setTitle(title)
            .setMessage(message)
            .setPositiveButton("Clear") { _, _ -> action() }
            .setNegativeButton(android.R.string.cancel, null)
            .show()
    }

    private fun toast(text: String) {
        Toast.makeText(this, text, Toast.LENGTH_SHORT).show()
    }
}
