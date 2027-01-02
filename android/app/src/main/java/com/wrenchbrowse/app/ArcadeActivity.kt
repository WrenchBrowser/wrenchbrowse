package com.wrenchbrowse.app

import android.annotation.SuppressLint
import android.os.Bundle
import android.view.ViewGroup
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.LinearLayout
import java.io.ByteArrayInputStream

/**
 * Offline Arcade: 2048, Minesweeper and Sudoku bundled locally. Scripts are inlined from app
 * assets, network loads are blocked, and every request is refused, so playing makes zero network
 * requests. High scores stay in local DOM storage on this device.
 */
class ArcadeActivity : ThemedActivity() {
    companion object {
        // A stable local origin so DOM storage (high scores) persists; no request can reach it
        // because network loads and every subresource request are blocked below.
        const val BASE_URL = "https://wrenchbrowse.invalid/arcade/"
    }

    private var web: WebView? = null

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(palette.bgInt)
        }
        root.addView(topBar("Offline Arcade") { finish() })
        val view = WebView(this)
        view.setBackgroundColor(palette.bgInt)
        view.settings.javaScriptEnabled = true
        view.settings.domStorageEnabled = true
        view.settings.databaseEnabled = false
        view.settings.allowFileAccess = false
        view.settings.allowContentAccess = false
        view.settings.setGeolocationEnabled(false)
        view.settings.javaScriptCanOpenWindowsAutomatically = false
        view.settings.setSupportMultipleWindows(false)
        view.settings.builtInZoomControls = false
        view.settings.setSupportZoom(false)
        view.settings.mediaPlaybackRequiresUserGesture = true
        try {
            view.settings.blockNetworkLoads = true
        } catch (_: Exception) {
        }
        try {
            view.settings.setSafeBrowsingEnabled(false)
        } catch (_: Exception) {
        }
        view.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(v: WebView, request: WebResourceRequest): Boolean = true
            override fun shouldOverrideUrlLoading(v: WebView, url: String): Boolean = true
            override fun shouldInterceptRequest(v: WebView, request: WebResourceRequest): WebResourceResponse? {
                val u = request.url?.toString().orEmpty()
                if (u.startsWith("data:")) return null
                return WebResourceResponse(
                    "text/plain", "utf-8", 204, "Blocked", emptyMap(), ByteArrayInputStream(ByteArray(0)),
                )
            }
        }
        val html = buildPage()
        if (html.isEmpty()) {
            view.loadDataWithBaseURL(
                BASE_URL,
                "<!doctype html><meta name=viewport content=\"width=device-width\"><body style=\"background:#13131a;color:#eee;font:15px system-ui;padding:24px\">Offline Arcade could not load.</body>",
                "text/html", "utf-8", null,
            )
        } else {
            view.loadDataWithBaseURL(BASE_URL, html, "text/html", "utf-8", null)
        }
        root.addView(view, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
        web = view
        setContentView(root)
    }

    private fun readAsset(name: String): String = try {
        assets.open(name).bufferedReader(Charsets.UTF_8).use { it.readText() }
    } catch (_: Exception) {
        ""
    }

    private fun buildPage(): String {
        val html = readAsset("arcade.html")
        if (html.isEmpty()) return ""
        val scripts = linkedMapOf(
            "appearance.js" to readAsset("appearance.js"),
            "arcade-core.js" to readAsset("arcade-core.js"),
            "arcade.js" to readAsset("arcade.js"),
        )
        return ArcadePage.build(html, scripts, palette.appearance)
    }

    override fun onPause() {
        web?.onPause()
        super.onPause()
    }

    override fun onResume() {
        super.onResume()
        web?.onResume()
    }

    override fun onDestroy() {
        try {
            web?.stopLoading()
            web?.destroy()
        } catch (_: Exception) {
        }
        web = null
        super.onDestroy()
    }
}
