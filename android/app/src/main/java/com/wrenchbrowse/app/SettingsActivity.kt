package com.wrenchbrowse.app

import android.app.Activity
import android.app.AlertDialog
import android.os.Bundle
import android.view.WindowManager
import android.webkit.CookieManager
import android.webkit.WebStorage
import android.webkit.WebView
import android.webkit.WebViewDatabase
import android.widget.EditText
import android.widget.ImageButton
import android.widget.Switch
import android.widget.TextView
import android.widget.Toast

/** Local settings. Every toggle applies immediately and stays on the device. */
class SettingsActivity : Activity() {
    private lateinit var prefs: Prefs
    private lateinit var engineValue: TextView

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
            confirm("Clear everything", "Remove history, cookies, site data, cache, zoom levels and your custom search engine? Bookmarks stay.") {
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
