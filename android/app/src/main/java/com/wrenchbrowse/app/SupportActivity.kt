package com.wrenchbrowse.app

import android.app.Activity
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.net.Uri
import android.os.Bundle
import android.text.Spannable
import android.text.SpannableString
import android.text.style.ForegroundColorSpan
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import org.json.JSONObject
import java.util.Locale

/**
 * The Support WrenchBrowse screen. It is the launcher activity, so it opens on every launch and
 * renders entirely from bundled resources: zero network requests, no QR library, no analytics.
 */
class SupportActivity : ThemedActivity() {
    private data class Coin(val id: String, val name: String, val ticker: String, val network: String, val uri: String, val address: String)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_support)

        findViewById<TextView>(R.id.verText).text = getString(R.string.support_version, BuildConfig.VERSION_NAME)

        val title = getString(R.string.support_title)
        val styled = SpannableString(title)
        val accentStart = title.indexOf("and always")
        if (accentStart >= 0) {
            styled.setSpan(ForegroundColorSpan(appColor(R.color.accent_soft)), accentStart, title.length, Spannable.SPAN_EXCLUSIVE_EXCLUSIVE)
        }
        findViewById<TextView>(R.id.supportTitle).text = styled

        val container = findViewById<LinearLayout>(R.id.coinContainer)
        val coins = loadCoins()
        if (coins.isEmpty()) {
            findViewById<TextView>(R.id.emptyText).visibility = View.VISIBLE
        } else {
            for (c in coins) container.addView(coinCard(c))
        }

        findViewById<TextView>(R.id.startBtn).setOnClickListener { startBrowsing() }
    }

    private fun startBrowsing() {
        startActivity(
            Intent(this, MainActivity::class.java)
                .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        )
        finish()
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        startBrowsing()
    }

    private fun loadCoins(): List<Coin> {
        return try {
            val text = assets.open("donations.json").bufferedReader().use { it.readText() }
            val arr = JSONObject(text).optJSONArray("coins") ?: return emptyList()
            val out = ArrayList<Coin>()
            for (i in 0 until arr.length()) {
                val o = arr.optJSONObject(i) ?: continue
                fun clean(key: String, max: Int): String =
                    o.optString(key, "").replace(Regex("[\\u0000-\\u001f\\u007f]"), "").trim().take(max)
                val address = clean("address", 128)
                val ticker = clean("ticker", 10).uppercase(Locale.ROOT)
                val name = clean("name", 40)
                val network = clean("network", 60)
                var id = clean("id", 24).lowercase(Locale.ROOT).ifBlank { ticker.lowercase(Locale.ROOT) }
                id = id.replace(Regex("[^a-z0-9-]"), "")
                if (ticker.isEmpty() || name.isEmpty() || address.length < 20 || address.any { it.isWhitespace() }) continue
                var uri = clean("uri", 24).lowercase(Locale.ROOT)
                if (!Regex("[a-z][a-z0-9+.-]*:").matches(uri)) uri = (id.ifEmpty { ticker.lowercase(Locale.ROOT) }) + ":"
                out.add(Coin(id.ifEmpty { ticker.lowercase(Locale.ROOT) }, name, ticker, network, uri, address))
            }
            out
        } catch (_: Exception) {
            emptyList()
        }
    }

    private fun coinCard(c: Coin): View {
        val card = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = roundedBg(appColor(R.color.surface), 16, appColor(R.color.line), 1)
            setPadding(dp(16), dp(14), dp(16), dp(14))
            layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
                bottomMargin = dp(12)
            }
        }

        val head = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        val palette = AppearanceManager.palette()
        // Coin marks keep their well-known brand colours in every theme; the ink is contrast-safe.
        val symHex = when (c.id) {
            "btc" -> "#e8a33d"
            "ltc" -> "#c5cedd"
            "eth" -> "#b9aef5"
            else -> palette.accentSoft
        }
        val sym = when (c.id) {
            "btc" -> "₿"
            "ltc" -> "Ł"
            "eth" -> "Ξ"
            else -> c.ticker.take(1)
        }
        val symColor = ColorMath.argb(symHex)
        val symView = label(sym, 19f, ColorMath.argb(ColorMath.contrastInk(symHex)), bold = true).apply {
            gravity = Gravity.CENTER
            background = ovalBg(symColor)
            layoutParams = LinearLayout.LayoutParams(dp(38), dp(38))
        }
        val meta = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply { marginStart = dp(11) }
        }
        meta.addView(label(c.name, 15.5f, appColor(R.color.text), bold = true))
        meta.addView(label(c.network.ifBlank { "${c.name} network" }, 12f, appColor(R.color.muted)))
        val ticker = label(c.ticker, 11.5f, appColor(R.color.accent_soft), bold = true).apply {
            background = roundedBg(palette.accentPillBgInt, 999, palette.accentPillBorderInt, 1)
            setPadding(dp(9), dp(3), dp(9), dp(3))
        }
        head.addView(symView)
        head.addView(meta)
        head.addView(ticker)
        card.addView(head)

        val addrRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
                topMargin = dp(13)
            }
        }
        val addr = label(c.address, 12.5f, appColor(R.color.text)).apply {
            typeface = Typeface.MONOSPACE
            setTextIsSelectable(true)
            background = roundedBg(appColor(R.color.bg), 10, appColor(R.color.line), 1)
            setPadding(dp(10), dp(9), dp(10), dp(9))
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        }
        val copy = label(getString(R.string.support_copy), 12.5f, appColor(R.color.text), bold = true).apply {
            gravity = Gravity.CENTER
            background = roundedBg(appColor(R.color.surface2), 10, appColor(R.color.line_strong), 1)
            setPadding(dp(13), dp(10), dp(13), dp(10))
            isClickable = true
            layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
                marginStart = dp(8)
            }
        }
        copy.setOnClickListener { copyAddress(c, copy) }
        addrRow.addView(addr)
        addrRow.addView(copy)
        card.addView(addrRow)

        val hint = label(getString(R.string.support_hint, c.ticker, c.network.ifBlank { "${c.name} network" }), 12f, appColor(R.color.muted)).apply {
            setLineSpacing(dp(2).toFloat(), 1f)
            layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
                topMargin = dp(10)
            }
        }
        card.addView(hint)

        val wallet = label(getString(R.string.support_open_wallet), 13f, appColor(R.color.accent_soft), bold = true).apply {
            isClickable = true
            background = selectableBg()
            setPadding(dp(4), dp(8), dp(10), dp(4))
            layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
                topMargin = dp(2)
            }
        }
        wallet.setOnClickListener { openWallet(c) }
        card.addView(wallet)
        return card
    }

    private fun copyAddress(c: Coin, button: TextView) {
        try {
            val cm = getSystemService(CLIPBOARD_SERVICE) as ClipboardManager
            cm.setPrimaryClip(ClipData.newPlainText("${c.name} address", c.address))
            button.text = getString(R.string.support_copied)
            button.setTextColor(appColor(R.color.green))
            Toast.makeText(this, R.string.support_copied_toast, Toast.LENGTH_SHORT).show()
        } catch (_: Exception) {
            // Clipboard unavailable: the address is selectable so it can still be copied by hand.
        }
    }

    private fun openWallet(c: Coin) {
        try {
            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(c.uri + c.address)))
        } catch (_: Exception) {
            Toast.makeText(this, R.string.support_no_wallet, Toast.LENGTH_SHORT).show()
        }
    }
}
