package com.wrenchbrowse.app

import java.net.URLEncoder
import java.util.Locale

data class SearchEngine(val id: String, val name: String, val url: String)

/** Pure URL, search and zoom helpers. No Android dependencies, so they run in plain JVM unit tests. */
object BrowserUtils {
    const val NEW_TAB_URL = "wrenchbrowse://newtab/"
    const val DEFAULT_ENGINE = "brave"
    const val PRIVATE_PROCESS_SUFFIX = ":private"
    const val PRIVATE_WEBVIEW_DIR_SUFFIX = "private"

    val ENGINES = listOf(
        SearchEngine("brave", "Brave Search", "https://search.brave.com/search?q=%s"),
        SearchEngine("duckduckgo", "DuckDuckGo", "https://duckduckgo.com/?q=%s"),
        SearchEngine("mojeek", "Mojeek", "https://www.mojeek.com/search?q=%s"),
        SearchEngine("ecosia", "Ecosia", "https://www.ecosia.org/search?q=%s"),
        SearchEngine("google", "Google", "https://www.google.com/search?q=%s"),
        SearchEngine("bing", "Bing", "https://www.bing.com/search?q=%s"),
    )

    // Same presets as the desktop app's zoom.js, expressed as WebSettings.textZoom percentages.
    val ZOOM_LEVELS = listOf(25, 33, 50, 67, 75, 80, 90, 100, 110, 125, 150, 175, 200, 250, 300, 400, 500)

    private val NON_PORT_SCHEME = Regex("^[a-zA-Z][a-zA-Z0-9+.-]*:(?!\\d)")
    private val HOSTISH = Regex(
        "^(localhost|\\d{1,3}(\\.\\d{1,3}){3}|\\[[0-9a-fA-F:]+]|[^\\s/?#@]+\\.[a-zA-Z]{2,})(:\\d{1,5})?([/?#].*)?$"
    )

    fun isWebUrl(url: String): Boolean {
        val s = url.trim()
        return s.startsWith("http://", ignoreCase = true) || s.startsWith("https://", ignoreCase = true)
    }

    fun isHomeUrl(url: String): Boolean = url == NEW_TAB_URL || url.startsWith("wrenchbrowse://newtab")

    fun isValidCustomEngine(template: String): Boolean {
        val t = template.trim()
        return (t.startsWith("http://") || t.startsWith("https://")) && t.contains("%s") && t.none { it.isWhitespace() }
    }

    fun engineFor(id: String, custom: String): SearchEngine {
        if (id == "custom" && isValidCustomEngine(custom)) return SearchEngine("custom", "Custom", custom.trim())
        return ENGINES.firstOrNull { it.id == id } ?: ENGINES.first()
    }

    fun searchUrl(query: String, engineUrl: String): String {
        val encoded = URLEncoder.encode(query.trim(), "UTF-8").replace("+", "%20")
        return engineUrl.replace("%s", encoded)
    }

    /** True when the text looks like an address rather than a search phrase. */
    fun isLikelyUrl(input: String): Boolean {
        val s = input.trim()
        if (s.isEmpty() || s.any { it.isWhitespace() }) return false
        if (s.startsWith("http://", ignoreCase = true) || s.startsWith("https://", ignoreCase = true)) return true
        if (NON_PORT_SCHEME.containsMatchIn(s)) return false
        return HOSTISH.matches(s)
    }

    /**
     * Turn address-bar text into a URL to load: explicit http(s) addresses stay as typed,
     * host-like text gets https:// (http:// for localhost), everything else becomes a search.
     * Non-http schemes such as javascript: are always searched, never executed.
     */
    fun normalizeInput(input: String, engineUrl: String): String? {
        val s = input.trim()
        if (s.isEmpty()) return null
        if (s.startsWith("http://", ignoreCase = true) || s.startsWith("https://", ignoreCase = true)) return s
        if (isLikelyUrl(s)) {
            val lower = s.lowercase(Locale.ROOT)
            val local = lower.startsWith("localhost") || lower.startsWith("127.0.0.1") || lower.startsWith("[::1]")
            return if (local) "http://$s" else "https://$s"
        }
        return searchUrl(s, engineUrl)
    }

    /** Host part of any scheme://authority URL, lowercased, without userinfo or port. */
    fun hostFromUrl(url: String): String {
        val s = url.trim()
        val i = s.indexOf("://")
        if (i <= 0) return ""
        var authority = s.substring(i + 3).substringBefore('/').substringBefore('?').substringBefore('#')
        val at = authority.lastIndexOf('@')
        if (at >= 0) authority = authority.substring(at + 1)
        if (authority.startsWith("[")) {
            val end = authority.indexOf(']')
            return if (end > 0) authority.substring(0, end + 1).lowercase(Locale.ROOT) else ""
        }
        return authority.substringBefore(':').lowercase(Locale.ROOT)
    }

    /** Host for real websites only (used for per-site zoom). */
    fun webHost(url: String): String = if (isWebUrl(url)) hostFromUrl(url) else ""

    fun displayUrl(url: String): String {
        val s = url.trim()
        if (isHomeUrl(s)) return ""
        if (s.startsWith("https://")) {
            var t = s.removePrefix("https://")
            if (t.startsWith("www.")) t = t.removePrefix("www.")
            return t.removeSuffix("/")
        }
        return s
    }

    fun clampZoom(v: Int): Int = v.coerceIn(ZOOM_LEVELS.first(), ZOOM_LEVELS.last())

    fun stepZoom(current: Int, up: Boolean): Int {
        val c = clampZoom(current)
        return if (up) ZOOM_LEVELS.firstOrNull { it > c } ?: ZOOM_LEVELS.last()
        else ZOOM_LEVELS.lastOrNull { it < c } ?: ZOOM_LEVELS.first()
    }

    fun formatZoom(v: Int): String = "${clampZoom(v)}%"

    /** True only for the app's dedicated private-browsing process (`<package>:private`). */
    fun isPrivateProcessName(processName: String?, packageName: String): Boolean {
        if (processName.isNullOrBlank() || packageName.isBlank()) return false
        return processName == packageName + PRIVATE_PROCESS_SUFFIX
    }

    /** WebView data directory name; private mode gets its own profile so it never shares cookies. */
    fun webViewDataDirName(privateMode: Boolean): String =
        if (privateMode) "app_webview_$PRIVATE_WEBVIEW_DIR_SUFFIX" else "app_webview"
}
