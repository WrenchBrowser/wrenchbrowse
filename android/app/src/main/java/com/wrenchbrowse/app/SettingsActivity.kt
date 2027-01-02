package com.wrenchbrowse.app

import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.graphics.drawable.GradientDrawable
import android.net.Uri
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
import android.widget.ScrollView
import android.widget.Switch
import android.widget.TextView
import android.widget.Toast
import java.util.Locale

/** Local settings. Every toggle applies immediately and stays on the device. */
class SettingsActivity : ThemedActivity() {
    companion object {
        private const val REQ_IMPORT_BOOKMARKS = 5301
        private const val REQ_PICK_NT_BG = 5302
        private const val MAX_IMPORT_CHARS = 10 * 1024 * 1024
        private val LINE_SPACINGS = listOf(1.45f, 1.72f, 1.95f)
    }

    private lateinit var prefs: Prefs
    private lateinit var engineValue: TextView
    private lateinit var themeOptions: LinearLayout
    private lateinit var accentOptions: LinearLayout
    private lateinit var customAccentInput: EditText
    private lateinit var ntClockSwitch: Switch
    private lateinit var ntLinksSwitch: Switch
    private lateinit var ntBgOptions: LinearLayout
    private lateinit var reduceMotionSwitch: Switch
    private lateinit var ntSearchSwitch: Switch
    private lateinit var ntMinimalSwitch: Switch
    private lateinit var readerThemeBtn: TextView
    private lateinit var readerFontBtn: TextView
    private lateinit var readerSpacingBtn: TextView
    private lateinit var readerWidthBtn: TextView
    private lateinit var memorySaverValue: TextView

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        prefs = Prefs(this)
        setContentView(R.layout.activity_settings)
        findViewById<ImageButton>(R.id.backBtn).setOnClickListener { finish() }

        val adblock = findViewById<Switch>(R.id.adblockSwitch)
        adblock.isChecked = prefs.adblockEnabled
        adblock.setOnCheckedChangeListener { _, checked -> prefs.adblockEnabled = checked }

        val thirdParty = findViewById<Switch>(R.id.thirdPartyCookiesSwitch)
        thirdParty.isSaveEnabled = false
        thirdParty.isChecked = prefs.blockThirdPartyCookies
        thirdParty.setOnCheckedChangeListener { _, checked -> prefs.blockThirdPartyCookies = checked }

        val clearOnClose = findViewById<Switch>(R.id.clearOnCloseSwitch)
        clearOnClose.isSaveEnabled = false
        clearOnClose.isChecked = prefs.clearOnClose
        clearOnClose.setOnCheckedChangeListener { _, checked -> prefs.clearOnClose = checked }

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
        setupReader()
        setupPerformanceAndMore()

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
        ntSearchSwitch = findViewById(R.id.ntSearchSwitch)
        ntMinimalSwitch = findViewById(R.id.ntMinimalSwitch)
        ntBgOptions = findViewById(R.id.ntBgOptions)

        // Values are always driven from prefs; never let stale view state win across a recreate().
        customAccentInput.isSaveEnabled = false
        ntClockSwitch.isSaveEnabled = false
        ntLinksSwitch.isSaveEnabled = false
        reduceMotionSwitch.isSaveEnabled = false
        ntSearchSwitch.isSaveEnabled = false
        ntMinimalSwitch.isSaveEnabled = false

        val cur = prefs.appearance()
        ntClockSwitch.isChecked = cur.ntClock
        ntLinksSwitch.isChecked = cur.ntLinks
        reduceMotionSwitch.isChecked = cur.reduceMotion
        ntSearchSwitch.isChecked = cur.ntSearch
        ntMinimalSwitch.isChecked = cur.ntMinimal
        customAccentInput.setText(cur.accent)

        ntClockSwitch.setOnCheckedChangeListener { _, checked -> prefs.ntClock = checked }
        ntLinksSwitch.setOnCheckedChangeListener { _, checked -> prefs.ntLinks = checked }
        reduceMotionSwitch.setOnCheckedChangeListener { _, checked -> prefs.reduceMotion = checked }
        ntSearchSwitch.setOnCheckedChangeListener { _, checked -> prefs.ntSearch = checked }
        ntMinimalSwitch.setOnCheckedChangeListener { _, checked -> prefs.ntMinimal = checked }

        customAccentInput.setOnEditorActionListener { _, _, _ ->
            applyCustomAccent()
            true
        }
        findViewById<TextView>(R.id.customAccentApply).setOnClickListener { applyCustomAccent() }
        findViewById<TextView>(R.id.ntBgPickBtn).setOnClickListener { pickBackgroundImage() }
        findViewById<TextView>(R.id.ntBgRemoveBtn).setOnClickListener {
            NtBackground.remove(this, prefs)
            toast("Background image removed")
            recreate()
        }
        findViewById<TextView>(R.id.resetAppearanceBtn).setOnClickListener {
            NtBackground.remove(this, prefs)
            prefs.resetAppearance()
            toast("Appearance reset")
            recreate()
        }
        rebuildAppearance()
    }

    private fun pickBackgroundImage() {
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = "image/*"
        }
        try {
            startActivityForResult(intent, REQ_PICK_NT_BG)
        } catch (_: Exception) {
            toast("No image picker found on this device")
        }
    }

    private fun rebuildBackgroundOptions(cur: Appearance) {
        val p = Palette(cur)
        val hasImage = NtBackground.hasImage(this, prefs)
        val selectedId = if (cur.ntBackground == "image" && !hasImage) "theme" else cur.ntBackground
        ntBgOptions.removeAllViews()
        for (rowIds in Appearance.NT_BACKGROUNDS.chunked(3)) {
            val row = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
                    bottomMargin = dp(8)
                }
            }
            for (id in rowIds) {
                val selected = selectedId == id
                val text = if (id == "image" && !hasImage) "Add image..." else Appearance.ntBackgroundLabel(id)
                val chip = label(text, 12.5f, if (selected) p.accentSoftInt else p.textInt, bold = selected).apply {
                    gravity = Gravity.CENTER
                    setPadding(dp(8), dp(10), dp(8), dp(10))
                    background = roundedBg(if (selected) p.accentBgInt else p.surfaceInt, 10, if (selected) p.accentInt else p.lineInt, 1)
                    isClickable = true
                    layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply {
                        if (id != rowIds.last()) marginEnd = dp(8)
                    }
                    setOnClickListener {
                        if (id == "image" && !hasImage) {
                            pickBackgroundImage()
                        } else {
                            prefs.setAppearance(prefs.appearance().copy(ntBackground = id))
                            recreate()
                        }
                    }
                }
                row.addView(chip)
            }
            // Keep the final row aligned with the rows above it.
            for (i in rowIds.size until 3) {
                row.addView(View(this).apply {
                    layoutParams = LinearLayout.LayoutParams(0, 1, 1f).apply { marginStart = dp(8) }
                })
            }
            ntBgOptions.addView(row)
        }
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
        rebuildBackgroundOptions(cur)
    }

    // ---------------- Reader typography ----------------

    private fun setupReader() {
        readerThemeBtn = findViewById(R.id.readerThemeBtn)
        readerFontBtn = findViewById(R.id.readerFontBtn)
        readerSpacingBtn = findViewById(R.id.readerSpacingBtn)
        readerWidthBtn = findViewById(R.id.readerWidthBtn)
        updateReaderLabels()

        readerThemeBtn.setOnClickListener {
            val idx = Reader.THEMES.indexOf(prefs.readerTheme).coerceAtLeast(0)
            prefs.readerTheme = Reader.THEMES[(idx + 1) % Reader.THEMES.size]
            updateReaderLabels()
        }
        readerFontBtn.setOnClickListener {
            val idx = Reader.FONT_FAMILIES.indexOf(prefs.readerFontFamily).coerceAtLeast(0)
            prefs.readerFontFamily = Reader.FONT_FAMILIES[(idx + 1) % Reader.FONT_FAMILIES.size]
            updateReaderLabels()
        }
        readerSpacingBtn.setOnClickListener {
            val cur = prefs.readerLineHeight
            val idx = LINE_SPACINGS.indices.minByOrNull { kotlin.math.abs(LINE_SPACINGS[it] - cur) } ?: 1
            prefs.readerLineHeight = LINE_SPACINGS[(idx + 1) % LINE_SPACINGS.size]
            updateReaderLabels()
        }
        readerWidthBtn.setOnClickListener {
            val idx = Reader.WIDTHS.indexOfFirst { it == prefs.readerWidth }.let { if (it < 0) 1 else it }
            prefs.readerWidth = Reader.WIDTHS[(idx + 1) % Reader.WIDTHS.size]
            updateReaderLabels()
        }
    }

    private fun updateReaderLabels() {
        readerThemeBtn.text = "Theme: ${Reader.themeLabel(prefs.readerTheme)}  ·  Tap to change"
        readerFontBtn.text = "Font: ${Reader.fontLabel(prefs.readerFontFamily)}  ·  Tap to change"
        readerSpacingBtn.text = "Line spacing: ${Reader.lineHeightLabel(prefs.readerLineHeight)}  ·  Tap to change"
        readerWidthBtn.text = "Reading width: ${Reader.widthLabel(prefs.readerWidth)}  ·  Tap to change"
    }

    // ---------------- Performance, privacy, switch, why ----------------

    private fun setupPerformanceAndMore() {
        memorySaverValue = findViewById(R.id.memorySaverValue)
        updateMemorySaverLabel()
        memorySaverValue.setOnClickListener { pickMemorySaver() }

        findViewById<TextView>(R.id.openVaultBtn).setOnClickListener {
            startActivity(Intent(this, VaultActivity::class.java))
        }
        findViewById<TextView>(R.id.openCsvGuideBtn).setOnClickListener { showCsvGuide() }
        findViewById<TextView>(R.id.importBookmarksBtn).setOnClickListener { pickBookmarksHtml() }
        findViewById<TextView>(R.id.openWhyBtn).setOnClickListener {
            startActivity(Intent(this, WhyActivity::class.java))
        }
    }

    private fun updateMemorySaverLabel() {
        memorySaverValue.text = "${Prefs.memorySaverLabel(prefs.memorySaverMinutes)}  ·  Tap to change"
    }

    private fun pickMemorySaver() {
        val options = Prefs.MEMORY_SAVER_OPTIONS
        val labels = options.map { Prefs.memorySaverLabel(it) }.toTypedArray()
        val current = options.indexOf(prefs.memorySaverMinutes).coerceAtLeast(0)
        AlertDialog.Builder(this)
            .setTitle("Memory Saver")
            .setSingleChoiceItems(labels, current) { dialog, which ->
                prefs.memorySaverMinutes = options[which]
                updateMemorySaverLabel()
                dialog.dismiss()
            }
            .setNegativeButton(android.R.string.cancel, null)
            .show()
    }

    private fun showCsvGuide() {
        val text = TextView(this).apply {
            this.text = CsvGuide.plainText()
            textSize = 13f
            setTextColor(appColor(R.color.text))
            setLineSpacing(dp(3).toFloat(), 1f)
            setPadding(dp(20), dp(8), dp(20), dp(8))
            setTextIsSelectable(true)
        }
        val scroll = ScrollView(this).apply { addView(text) }
        AlertDialog.Builder(this)
            .setTitle("Export passwords as CSV")
            .setView(scroll)
            .setPositiveButton("Got it", null)
            .show()
    }

    private fun pickBookmarksHtml() {
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = "*/*"
        }
        try {
            startActivityForResult(intent, REQ_IMPORT_BOOKMARKS)
        } catch (_: Exception) {
            toast("No file picker found on this device")
        }
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        if (requestCode == REQ_IMPORT_BOOKMARKS) {
            if (resultCode == Activity.RESULT_OK) data?.data?.let { uri -> importBookmarks(uri) }
            return
        }
        if (requestCode == REQ_PICK_NT_BG) {
            if (resultCode == Activity.RESULT_OK) {
                data?.data?.let { uri ->
                    toast("Saving background...")
                    val appContext = applicationContext
                    Thread {
                        val ok = NtBackground.importImage(appContext, prefs, uri)
                        runOnUiThread {
                            if (ok) {
                                val a = prefs.appearance()
                                prefs.setAppearance(a.copy(ntBackground = "image"))
                                toast("New Tab background updated")
                                recreate()
                            } else {
                                toast("Could not use that image")
                            }
                        }
                    }.start()
                }
            }
            return
        }
        super.onActivityResult(requestCode, resultCode, data)
    }

    private fun importBookmarks(uri: Uri) {
        toast("Reading bookmarks…")
        Thread {
            var text: String? = null
            var err: String? = null
            try {
                text = readTextFile(uri)
            } catch (e: Exception) {
                err = e.message ?: "Couldn't open that file."
            }
            runOnUiThread {
                if (isFinishing || isDestroyed) return@runOnUiThread
                val raw = text
                if (err != null || raw == null) {
                    AlertDialog.Builder(this)
                        .setTitle("Import failed")
                        .setMessage(err ?: "Couldn't open that file.")
                        .setPositiveButton(android.R.string.ok, null)
                        .show()
                    return@runOnUiThread
                }
                val imported = BookmarkImport.parse(raw)
                if (imported.isEmpty()) {
                    AlertDialog.Builder(this)
                        .setTitle("No bookmarks found")
                        .setMessage("That file didn't contain any usable bookmarks. Export bookmarks as an HTML file from your old browser (or a desktop browser) first.")
                        .setPositiveButton(android.R.string.ok, null)
                        .show()
                    return@runOnUiThread
                }
                var added = 0
                var duplicates = 0
                var full = 0
                val store = SiteStore(this)
                try {
                    val existing = HashSet<String>()
                    for (b in store.bookmarks()) existing.add(b.url)
                    for (b in imported) {
                        if (existing.size >= 5000) {
                            full++
                            continue
                        }
                        if (!existing.add(b.url)) {
                            duplicates++
                            continue
                        }
                        store.addBookmark(b.url, b.title)
                        added++
                    }
                } catch (_: Exception) {
                    // Best effort: show whatever was imported before the failure.
                } finally {
                    try {
                        store.close()
                    } catch (_: Exception) {
                    }
                }
                val msg = buildString {
                    append("Imported ").append(added).append(if (added == 1) " bookmark." else " bookmarks.")
                    val extra = ArrayList<String>()
                    if (duplicates > 0) extra.add("$duplicates already bookmarked or duplicate")
                    if (full > 0) extra.add("$full over the bookmark limit")
                    if (extra.isNotEmpty()) append(" ").append(extra.joinToString(", ")).append(".")
                }
                AlertDialog.Builder(this)
                    .setTitle("Bookmarks imported")
                    .setMessage(msg)
                    .setPositiveButton(android.R.string.ok, null)
                    .show()
            }
        }.start()
    }

    private fun readTextFile(uri: Uri): String {
        val input = contentResolver.openInputStream(uri) ?: throw IllegalStateException("Couldn't open that file.")
        input.use { stream ->
            val reader = stream.bufferedReader(Charsets.UTF_8)
            val sb = StringBuilder()
            val buf = CharArray(8192)
            while (true) {
                val n = reader.read(buf)
                if (n < 0) break
                sb.append(buf, 0, n)
                if (sb.length > MAX_IMPORT_CHARS) throw IllegalStateException("That file is too large to be a bookmarks export.")
            }
            return sb.toString()
        }
    }

    // ---------------- Search engine + data ----------------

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
