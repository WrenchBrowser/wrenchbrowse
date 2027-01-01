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
 * Local-only "Why WrenchBrowse?" comparison. The page is generated as a static string, scripts
 * and network loads are disabled, and every request is refused, so opening it makes zero network
 * requests.
 */
class WhyActivity : ThemedActivity() {
    private var web: WebView? = null

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(palette.bgInt)
        }
        root.addView(topBar("Why WrenchBrowse?") { finish() })
        val view = WebView(this)
        view.setBackgroundColor(palette.bgInt)
        view.settings.javaScriptEnabled = false
        view.settings.domStorageEnabled = false
        view.settings.databaseEnabled = false
        view.settings.allowFileAccess = false
        view.settings.allowContentAccess = false
        view.settings.setGeolocationEnabled(false)
        try {
            view.settings.blockNetworkLoads = true
        } catch (_: Exception) {
        }
        view.settings.builtInZoomControls = true
        view.settings.displayZoomControls = false
        view.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(v: WebView, request: WebResourceRequest): Boolean = true
            override fun shouldOverrideUrlLoading(v: WebView, url: String): Boolean = true
            override fun shouldInterceptRequest(v: WebView, request: WebResourceRequest): WebResourceResponse? =
                WebResourceResponse("text/plain", "utf-8", 204, "Blocked", emptyMap(), ByteArrayInputStream(ByteArray(0)))
        }
        view.loadDataWithBaseURL(null, WhyPage.build(palette.appearance), "text/html", "utf-8", null)
        root.addView(view, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
        web = view
        setContentView(root)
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
