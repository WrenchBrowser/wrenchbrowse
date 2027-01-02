package com.wrenchbrowse.app

import android.annotation.SuppressLint
import android.app.Activity
import android.app.AlertDialog
import android.app.DownloadManager
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.res.ColorStateList
import android.graphics.Bitmap
import android.graphics.Typeface
import android.graphics.drawable.ColorDrawable
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Bundle
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.os.Message
import android.os.SystemClock
import android.text.Editable
import android.text.TextUtils
import android.text.TextWatcher
import android.view.Gravity
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import android.webkit.CookieManager
import android.webkit.GeolocationPermissions
import android.webkit.JsPromptResult
import android.webkit.JsResult
import android.webkit.PermissionRequest
import android.webkit.URLUtil
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebStorage
import android.webkit.WebView
import android.webkit.WebViewClient
import android.webkit.WebViewDatabase
import android.widget.AbsListView
import android.widget.BaseAdapter
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.ImageButton
import android.widget.LinearLayout
import android.widget.ListView
import android.widget.PopupMenu
import android.widget.ProgressBar
import android.widget.TextView
import android.widget.Toast
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.util.ArrayDeque
import java.util.Locale

/**
 * Shared browser UI. [MainActivity] runs regular tabs in the main app process; [PrivateActivity]
 * runs private tabs in a separate `:private` process whose WebView data directory is isolated and
 * wiped when the session ends.
 */
open class BrowserActivity : ThemedActivity() {
    companion object {
        const val EXTRA_OPEN_URL = "com.wrenchbrowse.app.OPEN_URL"
        const val EXTRA_OPEN_SAVED = "com.wrenchbrowse.app.OPEN_SAVED"
        private const val MAX_CLOSED = 20
        private const val REQ_FILE_CHOOSER = 4201
        private const val MENU_NEW_TAB = 1
        private const val MENU_NEW_PRIVATE = 2
        private const val MENU_REOPEN = 3
        private const val MENU_BOOKMARK = 4
        private const val MENU_BOOKMARKS = 5
        private const val MENU_HISTORY = 6
        private const val MENU_FIND = 7
        private const val MENU_DESKTOP = 8
        private const val MENU_ZOOM = 9
        private const val MENU_DOWNLOADS = 10
        private const val MENU_SETTINGS = 11
        private const val MENU_SUPPORT = 12
        private const val MENU_ABOUT = 13
        private const val MENU_CLOSE_PRIVATE = 14
        private const val MENU_READER = 15
        private const val MENU_SAVE_READER = 16
        private const val MENU_SAVED = 17
        private const val MENU_PASSWORDS = 18
        private const val MENU_WHY = 19
        private const val MENU_ARCADE = 20
        private const val MEMORY_TICK_MS = 15_000L
    }

    /** True inside [PrivateActivity]. Overridden with a getter so it is safe during construction. */
    protected open val privateMode: Boolean get() = false

    private class Tab(val id: Long, var webView: WebView?) {
        var title: String = ""
        var url: String = BrowserUtils.NEW_TAB_URL
        var isHome: Boolean = true
        var desktop: Boolean = false
        var loading: Boolean = false
        var failed: Boolean = false
        // Offline Reader Mode state. Live readers can exit back to the page; saved readers cannot save.
        var isReader: Boolean = false
        var readerLive: Boolean = false
        var readerArticle: ReaderArticle? = null
        var pendingScrollY: Int = 0
        // Memory Saver + tab groups (in-memory session assignments).
        var groupId: Long? = null
        var lastActiveAt: Long = 0L
        var sleeping: Boolean = false
    }

    private data class ClosedTab(val url: String, val title: String)

    private lateinit var prefs: Prefs
    private lateinit var store: SiteStore
    private lateinit var rootView: FrameLayout
    private lateinit var addressBar: EditText
    private lateinit var reloadBtn: ImageButton
    private lateinit var progressBar: ProgressBar
    private lateinit var findBar: View
    private lateinit var findInput: EditText
    private lateinit var findCount: TextView
    private lateinit var contentFrame: FrameLayout
    private lateinit var suggestionsList: ListView
    private lateinit var backBtn: ImageButton
    private lateinit var forwardBtn: ImageButton
    private lateinit var tabCount: TextView
    private lateinit var tabSwitcher: View
    private lateinit var tabSwitcherTitle: TextView
    private lateinit var reopenTabBtn: TextView
    private lateinit var tabList: LinearLayout

    private val tabs = ArrayList<Tab>()
    private val closedTabs = ArrayDeque<ClosedTab>()
    private val privateZoom = HashMap<String, Int>()
    private val suggestions = ArrayList<Suggestion>()
    private lateinit var suggestionAdapter: SuggestionAdapter
    private var active: Tab? = null
    private var nextTabId = 1L
    private var addressFocused = false
    private var findOpen = false
    private var switcherOpen = false
    private var firstResume = true
    private var mobileUserAgent = ""
    private var desktopUserAgent = ""
    private var pendingFileCallback: ValueCallback<Array<Uri>>? = null
    private var fullscreenView: View? = null
    private var fullscreenCallback: WebChromeClient.CustomViewCallback? = null
    private var readerScriptCache: String? = null
    private var privateReaderFont: Int? = null
    private var appliedAppearance: Appearance? = null
    private val tabHandler = Handler(Looper.getMainLooper())
    private var groups: List<TabGroup> = emptyList()
    private val collapsedGroups = HashSet<Long>()
    private val memorySaverTick = object : Runnable {
        override fun run() {
            runMemorySaver()
            if (!isFinishing && !isDestroyed) tabHandler.postDelayed(this, MEMORY_TICK_MS)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        prefs = Prefs(this)
        store = SiteStore(this)
        setContentView(R.layout.activity_main)
        bindViews()
        suggestionAdapter = SuggestionAdapter(this, suggestions)
        suggestionsList.adapter = suggestionAdapter
        setupListeners()
        if (privateMode) applyPrivateStyling()
        if (!privateMode) groups = prefs.tabGroups()
        appliedAppearance = palette.appearance
        applyChrome(palette)
        val savedId = intent.getLongExtra(EXTRA_OPEN_SAVED, -1L)
        if (savedId > 0 && !privateMode) {
            openSavedArticleTab(savedId)
        } else {
            val open = intent.getStringExtra(EXTRA_OPEN_URL)?.takeIf { BrowserUtils.isWebUrl(it) }
            createTab(open, select = true)
        }
    }

    /** Distinct purple chrome + banner so a private tab can never be mistaken for a normal one. */
    private fun applyPrivateStyling() {
        findViewById<View>(R.id.privateBanner).visibility = View.VISIBLE
        findViewById<View>(R.id.privateTabBtn).visibility = View.GONE
    }

    /**
     * Restyles the browser chrome from the resolved palette. Tagged XML views are handled by
     * AppearanceStyler; the pieces built in code (progress bar, tab badge, list divider, WebView
     * backgrounds, private-mode overrides) are refreshed here so accent/theme changes apply live.
     */
    private fun applyChrome(p: Palette) {
        AppearanceStyler.apply(rootView, p)
        val accent = if (privateMode) p.privateAccentInt else p.accentInt
        val barBg = if (privateMode) p.privateSurfaceInt else p.surfaceInt
        findViewById<View>(R.id.addressBarRow).setBackgroundColor(barBg)
        findViewById<View>(R.id.bottomBar).setBackgroundColor(barBg)
        progressBar.progressTintList = ColorStateList.valueOf(accent)
        progressBar.progressBackgroundTintList = ColorStateList.valueOf(p.surface2Int)
        tabCount.background = when {
            privateMode -> ovalBg(p.privateAccentInt)
            else -> ovalBg(p.accentInt)
        }
        tabCount.setTextColor(if (privateMode) ColorMath.argb(ColorMath.contrastInk(p.privateAccent)) else p.accentInkInt)
        suggestionsList.divider = ColorDrawable(p.lineInt)
        suggestionsList.setBackgroundColor(p.surfaceInt)
        for (tab in tabs) tab.webView?.setBackgroundColor(p.bgInt)
        if (switcherOpen) rebuildTabSwitcher()
    }

    private fun bindViews() {
        rootView = findViewById(R.id.root)
        addressBar = findViewById(R.id.addressBar)
        reloadBtn = findViewById(R.id.reloadBtn)
        progressBar = findViewById(R.id.progressBar)
        findBar = findViewById(R.id.findBar)
        findInput = findViewById(R.id.findInput)
        findCount = findViewById(R.id.findCount)
        contentFrame = findViewById(R.id.contentFrame)
        suggestionsList = findViewById(R.id.suggestionsList)
        backBtn = findViewById(R.id.backBtn)
        forwardBtn = findViewById(R.id.forwardBtn)
        tabCount = findViewById(R.id.tabCount)
        tabSwitcher = findViewById(R.id.tabSwitcher)
        tabSwitcherTitle = findViewById(R.id.tabSwitcherTitle)
        reopenTabBtn = findViewById(R.id.reopenTabBtn)
        tabList = findViewById(R.id.tabList)
    }

    // ---------------- tabs ----------------

    @SuppressLint("SetJavaScriptEnabled")
    private fun configureWebView(tab: Tab, web: WebView) {
        val s = web.settings
        if (mobileUserAgent.isEmpty()) {
            val raw = s.userAgentString ?: ""
            val chrome = Regex("Chrome/([0-9.]+)").find(raw)?.groupValues?.getOrNull(1) ?: "120.0.0.0"
            val clean = raw.replace("; wv", "").replace(Regex(" Version/[0-9.]+"), "")
            mobileUserAgent = "$clean WrenchBrowse/${BuildConfig.VERSION_NAME}"
            desktopUserAgent = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/$chrome Safari/537.36 WrenchBrowse/${BuildConfig.VERSION_NAME}"
        }
        s.javaScriptEnabled = true
        s.domStorageEnabled = true
        s.databaseEnabled = true
        s.loadWithOverviewMode = true
        s.useWideViewPort = true
        s.builtInZoomControls = true
        s.displayZoomControls = false
        s.setSupportZoom(true)
        s.setSupportMultipleWindows(true)
        s.javaScriptCanOpenWindowsAutomatically = true
        s.mediaPlaybackRequiresUserGesture = true
        s.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
        s.allowFileAccess = false
        s.allowContentAccess = true
        s.setGeolocationEnabled(false)
        // Keep the "zero background traffic" promise: no Google Safe Browsing lookups.
        s.setSafeBrowsingEnabled(false)
        s.userAgentString = if (tab.desktop) desktopUserAgent else mobileUserAgent
        CookieManager.getInstance().setAcceptCookie(true)
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, !prefs.blockThirdPartyCookies)
        if (privateMode) {
            // Keep Android autofill from offering or storing logins typed into a private tab.
            web.importantForAutofill = View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS
        }
        web.setDownloadListener { url, userAgent, contentDisposition, mimetype, _ ->
            startDownload(url, userAgent, contentDisposition, mimetype)
        }
        web.setOnLongClickListener { handleLongPress(tab) }
    }

    private fun attachWebView(tab: Tab, web: WebView) {
        configureWebView(tab, web)
        web.webViewClient = TabClient(tab)
        web.webChromeClient = TabChrome(tab)
        web.setFindListener { total, activeMatch, _ ->
            if (tab === active && findOpen) {
                findCount.text = if (total <= 0) "0/0" else "${activeMatch + 1}/$total"
            }
        }
    }

    private fun newTab(): Tab {
        val web = WebView(this)
        web.layoutParams = FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
        web.setBackgroundColor(appColor(R.color.bg))
        val tab = Tab(nextTabId++, web)
        attachWebView(tab, web)
        tab.lastActiveAt = SystemClock.elapsedRealtime()
        return tab
    }

    private fun createTab(url: String? = null, select: Boolean = true): Tab {
        val tab = newTab()
        val web = tab.webView
        val webUrl = url?.takeIf { BrowserUtils.isWebUrl(it) }
        if (webUrl != null) {
            tab.isHome = false
            tab.url = webUrl
            tab.title = BrowserUtils.displayUrl(webUrl)
        }
        tabs.add(tab)
        if (webUrl != null) web?.loadUrl(webUrl) else loadHome(tab)
        if (select) selectTab(tab) else {
            web?.onPause()
            updateTabCount()
        }
        return tab
    }

    private fun loadHome(tab: Tab) {
        val web = tab.webView ?: return
        tab.isHome = true
        tab.isReader = false
        tab.readerLive = false
        tab.readerArticle = null
        tab.url = BrowserUtils.NEW_TAB_URL
        tab.title = getString(R.string.new_tab)
        web.settings.textZoom = 100
        val bgImage = if (!privateMode && palette.appearance.ntBackground == "image") {
            NtBackground.loadDataUrl(this, prefs)
        } else null
        val html = HomePage.build(
            prefs.engine(),
            if (privateMode) emptyList() else store.bookmarks(),
            privateMode,
            palette.appearance,
            bgImage,
        )
        web.loadDataWithBaseURL(BrowserUtils.NEW_TAB_URL, html, "text/html", "utf-8", null)
    }

    private fun selectTab(tab: Tab) {
        val now = SystemClock.elapsedRealtime()
        val previous = active
        if (previous === tab && tab.webView != null && tab.webView?.parent === contentFrame) {
            tab.lastActiveAt = now
            updateToolbar()
            return
        }
        if (previous != null && previous !== tab) {
            previous.lastActiveAt = now
            previous.webView?.let {
                contentFrame.removeView(it)
                it.onPause()
            }
        }
        active = tab
        if (tab.sleeping || tab.webView == null) wakeTab(tab)
        val web = tab.webView ?: return
        tab.lastActiveAt = now
        (web.parent as? ViewGroup)?.removeView(web)
        contentFrame.addView(web, 0)
        web.onResume()
        if (findOpen) closeFindBar()
        hideSuggestions()
        addressFocused = false
        addressBar.clearFocus()
        hideKeyboard(addressBar)
        applyZoom(tab)
        updateToolbar()
        if (switcherOpen) rebuildTabSwitcher()
    }

    /** Recreates a sleeping tab's WebView and restores its saved page, reader article or home page. */
    private fun wakeTab(tab: Tab) {
        if (!tab.sleeping && tab.webView != null) return
        val web = WebView(this)
        web.layoutParams = FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
        web.setBackgroundColor(palette.bgInt)
        tab.webView = web
        tab.sleeping = false
        attachWebView(tab, web)
        tab.lastActiveAt = SystemClock.elapsedRealtime()
        when {
            tab.isReader && tab.readerArticle != null -> renderReader(tab)
            tab.isHome -> loadHome(tab)
            BrowserUtils.isWebUrl(tab.url) -> {
                tab.failed = false
                tab.loading = true
                web.loadUrl(tab.url)
            }
            else -> loadHome(tab)
        }
    }

    /** Frees a background tab's WebView while keeping its metadata; selecting it wakes it again. */
    private fun sleepTab(tab: Tab) {
        val web = tab.webView ?: return
        if (tab === active || tab.loading || tab.sleeping) return
        if (findOpen && tab === active) closeFindBar()
        (web.parent as? ViewGroup)?.removeView(web)
        web.stopLoading()
        web.onPause()
        web.destroy()
        tab.webView = null
        tab.sleeping = true
        tab.loading = false
        tab.lastActiveAt = 0L
    }

    private fun runMemorySaver() {
        if (isFinishing || isDestroyed) return
        val minutes = prefs.memorySaverMinutes
        if (minutes <= 0) return
        val threshold = minutes * 60_000L
        val now = SystemClock.elapsedRealtime()
        var changed = false
        for (tab in tabs) {
            if (tab === active || tab.sleeping || tab.loading) continue
            if (tab.lastActiveAt <= 0L) {
                tab.lastActiveAt = now
                continue
            }
            if (now - tab.lastActiveAt >= threshold) {
                sleepTab(tab)
                changed = true
            }
        }
        if (changed && switcherOpen) rebuildTabSwitcher()
    }

    private fun closeTab(tab: Tab) {
        val index = tabs.indexOf(tab)
        if (index < 0) return
        if (findOpen && tab === active) closeFindBar()
        // Private tabs and saved-article reader tabs are never remembered for "reopen closed tab".
        val isSavedReader = tab.isReader && !tab.readerLive
        if (!privateMode && !isSavedReader && !tab.isHome && BrowserUtils.isWebUrl(tab.url)) {
            if (closedTabs.size >= MAX_CLOSED) closedTabs.removeFirst()
            closedTabs.addLast(ClosedTab(tab.url, tab.title))
        }
        tabs.removeAt(index)
        val web = tab.webView
        if (tab === active) {
            active = null
            web?.let {
                (it.parent as? ViewGroup)?.removeView(it)
                it.stopLoading()
                it.onPause()
                it.destroy()
            }
            tab.webView = null
            if (tabs.isNotEmpty()) {
                val next = tabs.getOrNull(index.coerceAtMost(tabs.lastIndex)) ?: tabs.last()
                selectTab(next)
            } else if (privateMode) {
                // Closing the last private tab ends the session and wipes everything.
                finish()
                return
            } else {
                createTab(null, select = true)
            }
        } else {
            web?.let {
                (it.parent as? ViewGroup)?.removeView(it)
                it.stopLoading()
                it.onPause()
                it.destroy()
            }
            tab.webView = null
            updateTabCount()
        }
        if (switcherOpen) rebuildTabSwitcher()
    }

    private fun reopenLastClosed(): Boolean {
        if (privateMode) return false
        val closed = closedTabs.pollLast() ?: return false
        createTab(closed.url, select = true)
        return true
    }

    /** Regular tabs read/write saved per-site zoom; private tabs keep it in memory for this session only. */
    private fun zoomFor(host: String): Int =
        if (privateMode) privateZoom[host] ?: 100 else prefs.zoomFor(host)

    private fun saveZoom(host: String, level: Int) {
        if (privateMode) privateZoom[host] = level else prefs.setZoom(host, level)
    }

    private fun applyZoom(tab: Tab) {
        // Reader pages have their own text-size control; site zoom only applies to live pages.
        val level = if (tab.isHome || tab.isReader) 100 else zoomFor(BrowserUtils.webHost(tab.url))
        tab.webView?.settings?.textZoom = level
    }

    // ---------------- Offline Reader Mode ----------------

    private fun readerFont(): Int =
        if (privateMode) privateReaderFont ?: Reader.DEFAULT_FONT else prefs.readerFontSize

    private fun setReaderFont(value: Int) {
        val v = Reader.clampFont(value)
        if (privateMode) privateReaderFont = v else prefs.readerFontSize = v
    }

    private fun readAsset(name: String): String = try {
        assets.open(name).bufferedReader(Charsets.UTF_8).use { it.readText() }
    } catch (_: Exception) {
        ""
    }

    /** Bundled Readability + the shared plain-text extractor, evaluated inside the page. */
    private fun readerExtractScript(): String {
        readerScriptCache?.let { return it }
        val readability = readAsset("readability.js")
        val extract = readAsset("reader-extract.js")
        if (readability.isEmpty() || extract.isEmpty()) return ""
        val script = "(function(){\nvar module;\n$readability;\nreturn (\n$extract\n);\n})()"
        readerScriptCache = script
        return script
    }

    private fun parseExtractedArticle(value: String?, fallbackUrl: String, fallbackTitle: String): ReaderArticle? {
        val raw = value?.trim().orEmpty()
        if (raw.isEmpty() || raw == "null") return null
        return try {
            val o = JSONObject(raw)
            val blocks = ArrayList<ReaderBlock>()
            val arr = o.optJSONArray("blocks")
            if (arr != null) {
                for (i in 0 until arr.length()) {
                    val b = arr.optJSONObject(i) ?: continue
                    blocks.add(ReaderBlock(b.optString("t"), b.optString("text")))
                }
            }
            val url = o.optString("url").takeIf { BrowserUtils.isWebUrl(it) } ?: fallbackUrl
            Reader.normalizeArticle(
                url = url,
                title = o.optString("title"),
                byline = o.optString("byline"),
                site = o.optString("site"),
                excerpt = o.optString("excerpt"),
                blocks = blocks,
                fallbackTitle = fallbackTitle,
            )
        } catch (_: Exception) {
            null
        }
    }

    private fun renderReader(tab: Tab, keepScroll: Boolean = false) {
        val article = tab.readerArticle ?: return
        val web = tab.webView ?: return
        if (keepScroll) tab.pendingScrollY = web.scrollY
        val saved = !tab.readerLive || (!privateMode && store.isArticleSaved(article.url))
        val html = Reader.renderHtml(
            article,
            Reader.RenderOptions(
                live = tab.readerLive,
                privateMode = privateMode,
                saved = saved,
                fontSize = readerFont(),
                theme = palette.appearance.theme,
                accent = palette.appearance.accent,
                readerTheme = prefs.readerTheme,
                font = prefs.readerFontFamily,
                lineHeight = prefs.readerLineHeight,
                width = prefs.readerWidth,
            ),
        )
        web.settings.textZoom = 100
        web.loadDataWithBaseURL(null, html, "text/html", "utf-8", null)
    }

    private fun enterReader(tab: Tab) {
        if (tab.isReader) return
        if (tab.isHome || !BrowserUtils.isWebUrl(tab.url)) {
            Toast.makeText(this, R.string.reader_unavailable, Toast.LENGTH_SHORT).show()
            return
        }
        val script = readerExtractScript()
        if (script.isEmpty()) {
            Toast.makeText(this, R.string.reader_unavailable, Toast.LENGTH_SHORT).show()
            return
        }
        val requestedUrl = tab.url
        val requestedTitle = tab.title
        val view = tab.webView ?: return
        view.evaluateJavascript(script) { value ->
            // The page may have navigated, closed, or entered reader view while extracting.
            if (tab.isReader || tab.isHome || tab.url != requestedUrl || tabs.indexOf(tab) < 0 || tab.webView !== view) {
                return@evaluateJavascript
            }
            val article = parseExtractedArticle(value, requestedUrl, requestedTitle)
            if (article == null) {
                Toast.makeText(this, R.string.reader_unavailable, Toast.LENGTH_SHORT).show()
                return@evaluateJavascript
            }
            tab.readerArticle = article
            tab.readerLive = true
            tab.isReader = true
            tab.isHome = false
            tab.failed = false
            tab.loading = false
            tab.url = article.url
            tab.title = article.title
            tab.pendingScrollY = 0
            closeFindBar()
            renderReader(tab)
            if (tab === active) updateToolbar()
            if (switcherOpen) rebuildTabSwitcher()
        }
    }

    private fun exitReader(tab: Tab) {
        if (!tab.isReader) return
        if (!tab.readerLive) {
            // A saved-article tab has no live page to go back to; closing it returns to the browser.
            closeTab(tab)
            return
        }
        val url = tab.readerArticle?.url ?: tab.url
        tab.isReader = false
        tab.readerLive = false
        tab.readerArticle = null
        tab.pendingScrollY = 0
        tab.loading = false
        tab.failed = false
        tab.url = url
        closeFindBar()
        if (tab === active) updateToolbar()
        if (switcherOpen) rebuildTabSwitcher()
        if (BrowserUtils.isWebUrl(url)) tab.webView?.loadUrl(url)
    }

    private fun saveReaderArticle(tab: Tab) {
        val article = tab.readerArticle ?: return
        if (privateMode) {
            Toast.makeText(this, R.string.reader_private_save, Toast.LENGTH_SHORT).show()
            return
        }
        if (!tab.readerLive) return
        if (!store.saveArticle(article)) {
            Toast.makeText(this, R.string.reader_save_failed, Toast.LENGTH_SHORT).show()
            return
        }
        Toast.makeText(this, R.string.reader_saved, Toast.LENGTH_SHORT).show()
        renderReader(tab, keepScroll = true)
        if (switcherOpen) rebuildTabSwitcher()
    }

    private fun handleReaderAction(tab: Tab, url: String) {
        if (!tab.isReader) return
        val action = url.removePrefix(Reader.SCHEME_PREFIX).substringBefore('/').substringBefore('?').lowercase(Locale.ROOT)
        when (action) {
            "exit" -> exitReader(tab)
            "save" -> saveReaderArticle(tab)
            "smaller" -> {
                setReaderFont(readerFont() - 1)
                renderReader(tab, keepScroll = true)
            }
            "larger" -> {
                setReaderFont(readerFont() + 1)
                renderReader(tab, keepScroll = true)
            }
        }
    }

    private fun openSavedArticleTab(id: Long) {
        val article = try {
            if (privateMode) null else store.savedArticle(id)
        } catch (_: Exception) {
            null
        }
        if (article == null) {
            Toast.makeText(this, R.string.reader_unavailable, Toast.LENGTH_SHORT).show()
            createTab(null, select = true)
            return
        }
        val tab = newTab()
        tab.isHome = false
        tab.isReader = true
        tab.readerLive = false
        tab.readerArticle = article
        tab.url = article.url
        tab.title = article.title
        tab.loading = false
        tab.failed = false
        tabs.add(tab)
        selectTab(tab)
        renderReader(tab)
        updateToolbar()
        if (switcherOpen) rebuildTabSwitcher()
    }

    private fun startPrivateMode() {
        // Start each private session with a fresh WebView profile directory.
        try {
            PrivateData.deleteProfileDir(applicationContext)
        } catch (_: Exception) {
        }
        startActivity(Intent(this, PrivateActivity::class.java))
    }

    private fun updateTabCount() {
        tabCount.text = tabs.size.toString()
    }

    private fun updateToolbar() {
        updateTabCount()
        val tab = active ?: return
        val web = tab.webView ?: return
        if (!addressFocused) addressBar.setText(if (tab.isHome) "" else BrowserUtils.displayUrl(tab.url))
        backBtn.isEnabled = tab.isReader || web.canGoBack()
        forwardBtn.isEnabled = !tab.isReader && web.canGoForward()
        reloadBtn.setImageResource(if (tab.loading) R.drawable.ic_close else R.drawable.ic_refresh)
        reloadBtn.contentDescription = getString(if (tab.loading) R.string.stop else R.string.reload)
        progressBar.visibility = if (tab.loading) View.VISIBLE else View.GONE
        if (!tab.loading) progressBar.progress = 0
    }

    // ---------------- navigation ----------------

    private fun navigateFromInput(input: String) {
        if (input.trim().equals("wrenchbrowse://arcade", ignoreCase = true) || input.trim().equals("wrenchbrowse://arcade/", ignoreCase = true)) {
            hideSuggestions()
            addressFocused = false
            addressBar.clearFocus()
            hideKeyboard(addressBar)
            openArcade()
            return
        }
        val url = BrowserUtils.normalizeInput(input, prefs.engine().url) ?: return
        navigateTo(url)
    }

    private fun openArcade() {
        try {
            startActivity(Intent(this, ArcadeActivity::class.java))
        } catch (_: Exception) {
            Toast.makeText(this, "Offline Arcade could not open", Toast.LENGTH_SHORT).show()
        }
    }

    private fun navigateTo(url: String, tab: Tab? = active) {
        val t = tab ?: return
        if (!BrowserUtils.isWebUrl(url)) return
        hideSuggestions()
        addressFocused = false
        addressBar.clearFocus()
        hideKeyboard(addressBar)
        t.isHome = false
        t.isReader = false
        t.readerLive = false
        t.readerArticle = null
        t.url = url
        if (t.sleeping || t.webView == null) wakeTab(t)
        t.webView?.loadUrl(url)
        updateToolbar()
    }

    private fun handleUrl(uri: Uri?): Boolean {
        if (uri == null) return true
        val scheme = uri.scheme?.lowercase(Locale.ROOT) ?: return true
        if (scheme == "wrenchbrowse" && uri.host?.lowercase(Locale.ROOT) == "arcade") {
            openArcade()
            return true
        }
        return when (scheme) {
            "http", "https" -> false
            // Internal / local schemes are never loadable from page content.
            "about", "javascript", "data", "blob", "file", "content", "wrenchbrowse", "wrenchbrowse-reader" -> true
            "intent" -> {
                openIntentUri(uri.toString())
                true
            }
            else -> {
                openExternal(uri)
                true
            }
        }
    }

    private fun openIntentUri(url: String) {
        try {
            val intent = Intent.parseUri(url, Intent.URI_INTENT_SCHEME)
            intent.addCategory(Intent.CATEGORY_BROWSABLE)
            intent.component = null
            intent.selector = null
            startActivity(intent)
        } catch (_: Exception) {
            Toast.makeText(this, "No app can open this link", Toast.LENGTH_SHORT).show()
        }
    }

    private fun openExternal(uri: Uri) {
        try {
            startActivity(Intent(Intent.ACTION_VIEW, uri))
        } catch (_: Exception) {
            Toast.makeText(this, "No app can open this link", Toast.LENGTH_SHORT).show()
        }
    }

    // ---------------- address bar + suggestions ----------------

    private fun showSuggestionsFor(query: String) {
        suggestions.clear()
        // Private tabs never read history/bookmark suggestions.
        if (!privateMode) suggestions.addAll(store.suggestions(query, prefs.engine()))
        suggestionAdapter.notifyDataSetChanged()
        suggestionsList.visibility = if (suggestions.isEmpty()) View.GONE else View.VISIBLE
        if (suggestions.isNotEmpty()) suggestionsList.setSelection(0)
    }

    private fun hideSuggestions() {
        suggestionsList.visibility = View.GONE
    }

    private fun hideKeyboard(view: View) {
        try {
            (getSystemService(INPUT_METHOD_SERVICE) as InputMethodManager).hideSoftInputFromWindow(view.windowToken, 0)
        } catch (_: Exception) {
        }
    }

    private fun showKeyboard(view: View) {
        view.requestFocus()
        view.post {
            try {
                (getSystemService(INPUT_METHOD_SERVICE) as InputMethodManager).showSoftInput(view, InputMethodManager.SHOW_IMPLICIT)
            } catch (_: Exception) {
            }
        }
    }

    // ---------------- find in page ----------------

    private fun openFindBar() {
        if (findOpen) return
        findOpen = true
        findBar.visibility = View.VISIBLE
        findCount.text = "0/0"
        addressFocused = false
        addressBar.clearFocus()
        hideSuggestions()
        hideKeyboard(addressBar)
        findInput.setText("")
        showKeyboard(findInput)
    }

    private fun closeFindBar() {
        if (!findOpen) return
        findOpen = false
        active?.webView?.clearMatches()
        findBar.visibility = View.GONE
        findInput.setText("")
        findInput.clearFocus()
        hideKeyboard(findInput)
        findCount.text = ""
    }

    // ---------------- downloads + long press ----------------

    private fun startDownload(url: String, userAgent: String?, contentDisposition: String?, mimetype: String?) {
        if (!BrowserUtils.isWebUrl(url)) {
            Toast.makeText(this, "This download link isn't supported", Toast.LENGTH_SHORT).show()
            return
        }
        try {
            var fileName = URLUtil.guessFileName(url, contentDisposition, mimetype)
            fileName = fileName.replace(Regex("[\\\\/:*?\"<>|]"), "_").ifBlank { "download.bin" }
            val request = DownloadManager.Request(Uri.parse(url))
                .setMimeType(mimetype)
                .setTitle(fileName)
                .setDescription("Downloading")
                .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                .setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, fileName)
            CookieManager.getInstance().getCookie(url)?.takeIf { it.isNotEmpty() }?.let { request.addRequestHeader("Cookie", it) }
            if (!userAgent.isNullOrEmpty()) request.addRequestHeader("User-Agent", userAgent)
            (getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager).enqueue(request)
            Toast.makeText(this, "Downloading $fileName", Toast.LENGTH_SHORT).show()
        } catch (_: Exception) {
            Toast.makeText(this, "Couldn't start the download", Toast.LENGTH_SHORT).show()
        }
    }

    private fun handleLongPress(tab: Tab): Boolean {
        val result = tab.webView?.hitTestResult ?: return false
        val extra = result.extra ?: return false
        val type = result.type
        if (type != WebView.HitTestResult.SRC_ANCHOR_TYPE && type != WebView.HitTestResult.SRC_IMAGE_ANCHOR_TYPE && type != WebView.HitTestResult.IMAGE_TYPE) return false
        if (!BrowserUtils.isWebUrl(extra)) return false
        val title = if (type == WebView.HitTestResult.SRC_ANCHOR_TYPE) "Link" else "Image"
        val items = arrayOf("Open in new tab", "Copy link", "Share link")
        AlertDialog.Builder(dialogContext())
            .setTitle(title)
            .setItems(items) { _, which ->
                when (which) {
                    0 -> createTab(extra, select = true)
                    1 -> copyText("link", extra)
                    2 -> shareText(extra)
                }
            }
            .setNegativeButton(android.R.string.cancel, null)
            .show()
        return true
    }

    private fun copyText(label: String, text: String) {
        try {
            (getSystemService(CLIPBOARD_SERVICE) as ClipboardManager).setPrimaryClip(ClipData.newPlainText(label, text))
            Toast.makeText(this, "Copied", Toast.LENGTH_SHORT).show()
        } catch (_: Exception) {
            Toast.makeText(this, "Couldn't copy", Toast.LENGTH_SHORT).show()
        }
    }

    private fun shareText(text: String) {
        val send = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_TEXT, text)
        }
        try {
            startActivity(Intent.createChooser(send, "Share link"))
        } catch (_: Exception) {
            Toast.makeText(this, "Couldn't share", Toast.LENGTH_SHORT).show()
        }
    }

    // ---------------- tab switcher ----------------

    private fun showTabSwitcher() {
        hideSuggestions()
        addressFocused = false
        addressBar.clearFocus()
        hideKeyboard(addressBar)
        switcherOpen = true
        tabSwitcher.visibility = View.VISIBLE
        rebuildTabSwitcher()
    }

    private fun hideTabSwitcher() {
        switcherOpen = false
        tabSwitcher.visibility = View.GONE
    }

    private fun rebuildTabSwitcher() {
        if (!switcherOpen) return
        tabSwitcherTitle.text = if (privateMode) "🕶 Private tabs (${tabs.size})" else "Tabs (${tabs.size})"
        if (privateMode) {
            reopenTabBtn.visibility = View.GONE
        } else {
            reopenTabBtn.visibility = View.VISIBLE
            reopenTabBtn.isEnabled = closedTabs.isNotEmpty()
            reopenTabBtn.alpha = if (closedTabs.isNotEmpty()) 1f else 0.4f
            // Drop assignments to groups that no longer exist.
            val known = groups.map { it.id }.toHashSet()
            for (tab in tabs) if (tab.groupId != null && tab.groupId !in known) tab.groupId = null
        }
        val activeColor = if (privateMode) appColor(R.color.private_accent) else appColor(R.color.accent)
        val activeFill = if (privateMode) appColor(R.color.private_surface) else appColor(R.color.surface2)
        val rowLine = if (privateMode) appColor(R.color.private_line) else appColor(R.color.line)
        tabList.removeAllViews()
        if (privateMode) {
            for (tab in tabs) tabList.addView(buildTabRow(tab, activeColor, activeFill, rowLine))
            return
        }
        for (g in groups) {
            val members = tabs.filter { it.groupId == g.id }
            tabList.addView(buildGroupHeader(g, members.size))
            if (g.id !in collapsedGroups) {
                for (tab in members) tabList.addView(buildTabRow(tab, activeColor, activeFill, rowLine))
            }
        }
        val ungrouped = tabs.filter { it.groupId == null }
        if (groups.isNotEmpty() && ungrouped.isNotEmpty()) {
            val other = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER_VERTICAL
                setPadding(dp(10), dp(10), dp(6), dp(2))
            }
            other.addView(label("Ungrouped", 12f, appColor(R.color.muted), bold = true))
            tabList.addView(other)
        }
        for (tab in ungrouped) tabList.addView(buildTabRow(tab, activeColor, activeFill, rowLine))
    }

    private fun buildGroupHeader(g: TabGroup, count: Int): View {
        val collapsed = g.id in collapsedGroups
        val header = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(8), dp(10), dp(8), dp(8))
            isClickable = true
            isFocusable = true
            contentDescription = "Group ${g.name}, ${if (collapsed) "collapsed" else "expanded"}. Long press to delete."
            setOnClickListener {
                if (!collapsedGroups.add(g.id)) collapsedGroups.remove(g.id)
                rebuildTabSwitcher()
            }
            setOnLongClickListener {
                confirmDeleteGroup(g)
                true
            }
        }
        header.addView(label(if (collapsed) "▸" else "▾", 14f, appColor(R.color.muted), bold = true).apply {
            gravity = Gravity.CENTER
            layoutParams = LinearLayout.LayoutParams(dp(20), ViewGroup.LayoutParams.WRAP_CONTENT)
        })
        header.addView(View(this).apply {
            background = GradientDrawable().apply {
                shape = GradientDrawable.OVAL
                setColor(ColorMath.argb(g.color))
            }
            layoutParams = LinearLayout.LayoutParams(dp(10), dp(10)).apply { marginEnd = dp(8) }
        })
        header.addView(label(g.name, 13.5f, appColor(R.color.text), bold = true).apply {
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
            maxLines = 1
            ellipsize = TextUtils.TruncateAt.END
        })
        header.addView(label(count.toString(), 12f, appColor(R.color.muted)).apply {
            setPadding(dp(8), 0, dp(8), 0)
        })
        return header
    }

    private fun buildTabRow(tab: Tab, activeColor: Int, activeFill: Int, rowLine: Int): View {
        val isActive = tab === active
        val row = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            background = roundedBg(
                if (isActive) activeFill else appColor(R.color.surface),
                14,
                if (isActive) activeColor else rowLine,
                1
            )
            setPadding(dp(14), dp(10), dp(4), dp(10))
            layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
                bottomMargin = dp(10)
            }
            isClickable = true
            setOnClickListener {
                selectTab(tab)
                hideTabSwitcher()
            }
        }
        val texts = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        }
        val title = tab.title.ifBlank { if (tab.isHome) getString(R.string.new_tab) else BrowserUtils.displayUrl(tab.url) }
        val prefix = when {
            privateMode -> (if (isActive) "● 🕶 " else "🕶 ")
            isActive -> "● "
            tab.sleeping -> "💤 "
            else -> ""
        }
        texts.addView(label(prefix + title, 15f, appColor(R.color.text), bold = true).apply {
            maxLines = 1
            ellipsize = TextUtils.TruncateAt.END
        })
        val sub = when {
            privateMode && tab.isReader -> "🕶 Private · Reader · " + BrowserUtils.displayUrl(tab.url)
            tab.isReader -> (if (tab.sleeping) "Asleep · " else "") + "Reader · " + BrowserUtils.displayUrl(tab.url)
            privateMode && tab.isHome -> "🕶 Private · not saved to history"
            privateMode -> "🕶 Private · " + BrowserUtils.displayUrl(tab.url)
            tab.sleeping && tab.isHome -> "Asleep · New tab"
            tab.sleeping -> "Asleep · " + BrowserUtils.displayUrl(tab.url)
            tab.isHome -> getString(R.string.address_hint)
            else -> BrowserUtils.displayUrl(tab.url)
        }
        texts.addView(label(sub, 12f, appColor(R.color.muted)).apply {
            maxLines = 1
            ellipsize = TextUtils.TruncateAt.END
        })
        row.addView(texts)
        if (!privateMode) {
            val group = TabGroups.find(groups, tab.groupId)
            val groupBtn = label(if (group != null) "▣" else "▢", 18f, if (group != null) ColorMath.argb(group.color) else appColor(R.color.muted)).apply {
                gravity = Gravity.CENTER
                layoutParams = LinearLayout.LayoutParams(dp(36), dp(40))
                contentDescription = if (group != null) "Group: ${group.name}" else "Move to group"
                isClickable = true
                isFocusable = true
                setOnClickListener { showGroupPicker(tab) }
            }
            row.addView(groupBtn)
        }
        val close = iconButton(R.drawable.ic_close, "Close tab", appColor(R.color.muted)) { closeTab(tab) }.apply {
            layoutParams = LinearLayout.LayoutParams(dp(40), dp(40))
        }
        row.addView(close)
        return row
    }

    private fun showGroupPicker(tab: Tab) {
        if (privateMode) return
        val options = ArrayList<String>()
        options.add("No group")
        for (g in groups) options.add(g.name)
        options.add("＋ New group…")
        AlertDialog.Builder(dialogContext())
            .setTitle("Move tab to group")
            .setItems(options.toTypedArray()) { _, which ->
                when {
                    which == 0 -> {
                        tab.groupId = null
                        rebuildTabSwitcher()
                    }
                    which == options.size - 1 -> createGroupFlow(tab)
                    else -> {
                        tab.groupId = groups[which - 1].id
                        rebuildTabSwitcher()
                    }
                }
            }
            .setNegativeButton(android.R.string.cancel, null)
            .show()
    }

    private fun createGroupFlow(tab: Tab) {
        if (groups.size >= TabGroups.MAX_GROUPS) {
            Toast.makeText(this, "You can have up to ${TabGroups.MAX_GROUPS} tab groups", Toast.LENGTH_SHORT).show()
            return
        }
        AlertDialog.Builder(dialogContext())
            .setTitle("Group colour")
            .setItems(TabGroups.COLOR_NAMES.toTypedArray()) { _, which ->
                pickGroupName(tab, TabGroups.COLORS.getOrElse(which) { TabGroups.COLORS[0] })
            }
            .setNegativeButton(android.R.string.cancel, null)
            .show()
    }

    private fun pickGroupName(tab: Tab, color: String) {
        val input = EditText(this).apply {
            hint = "Group name"
            setSingleLine(true)
            setTextColor(appColor(R.color.text))
            setHintTextColor(appColor(R.color.muted))
            importantForAutofill = View.IMPORTANT_FOR_AUTOFILL_NO
            isSaveEnabled = false
        }
        val wrap = FrameLayout(this).apply {
            setPadding(dp(22), dp(6), dp(22), 0)
            addView(input, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
        }
        val dlg = AlertDialog.Builder(dialogContext())
            .setTitle("New group")
            .setView(wrap)
            .setPositiveButton("Create", null)
            .setNegativeButton(android.R.string.cancel, null)
            .create()
        dlg.setOnShowListener {
            dlg.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
                val name = TabGroups.normalizeName(input.text?.toString())
                if (name.isEmpty()) {
                    input.error = "Enter a group name"
                    return@setOnClickListener
                }
                var id = System.currentTimeMillis()
                while (id <= 0L || groups.any { it.id == id }) id++
                val updated = TabGroups.add(groups, id, name, color)
                if (updated == null) {
                    input.error = "Can't add that group"
                    return@setOnClickListener
                }
                groups = updated
                prefs.setTabGroups(groups)
                tab.groupId = id
                dlg.dismiss()
                rebuildTabSwitcher()
            }
        }
        dlg.show()
    }

    private fun confirmDeleteGroup(g: TabGroup) {
        AlertDialog.Builder(dialogContext())
            .setTitle("Delete group \"${g.name}\"?")
            .setMessage("Tabs in this group stay open and move back to ungrouped.")
            .setPositiveButton("Delete") { _, _ ->
                groups = TabGroups.remove(groups, g.id)
                collapsedGroups.remove(g.id)
                prefs.setTabGroups(groups)
                for (tab in tabs) if (tab.groupId == g.id) tab.groupId = null
                rebuildTabSwitcher()
            }
            .setNegativeButton(android.R.string.cancel, null)
            .show()
    }

    // ---------------- menu, zoom, fullscreen ----------------

    private fun showMenu() {
        val tab = active ?: return
        hideSuggestions()
        addressFocused = false
        addressBar.clearFocus()
        hideKeyboard(addressBar)
        val popup = PopupMenu(dialogContext(), findViewById(R.id.menuBtn))
        val m = popup.menu
        var order = 0
        fun add(id: Int, title: String) {
            m.add(0, id, order++, title)
        }
        add(MENU_NEW_TAB, "New tab")
        if (privateMode) {
            add(MENU_CLOSE_PRIVATE, "Close all private tabs")
        } else {
            add(MENU_NEW_PRIVATE, "🕶 New private tab")
            if (closedTabs.isNotEmpty()) add(MENU_REOPEN, "Reopen closed tab")
        }
        val webUrl = if (tab.isHome) "" else tab.url.takeIf { BrowserUtils.isWebUrl(it) } ?: ""
        if (webUrl.isNotEmpty()) {
            val marked = if (privateMode) false else store.isBookmarked(webUrl)
            add(MENU_BOOKMARK, if (marked) "★ Remove bookmark" else "☆ Bookmark this page")
        }
        if (tab.isReader) {
            add(MENU_READER, "Exit reader view")
            if (tab.readerLive && !privateMode && !store.isArticleSaved(tab.url)) add(MENU_SAVE_READER, "Save offline")
        } else if (webUrl.isNotEmpty()) {
            add(MENU_READER, "📖 Reader view")
        }
        add(MENU_BOOKMARKS, "Bookmarks")
        if (!privateMode) add(MENU_HISTORY, "History")
        if (!privateMode) add(MENU_SAVED, "Saved articles")
        if (!privateMode) add(MENU_PASSWORDS, "🔑 Passwords")
        add(MENU_FIND, "Find in page")
        add(MENU_DESKTOP, if (tab.desktop) "Desktop site: On" else "Desktop site: Off")
        val zoom = if (tab.isHome) 100 else zoomFor(BrowserUtils.webHost(tab.url))
        add(MENU_ZOOM, "Zoom: ${BrowserUtils.formatZoom(zoom)}")
        add(MENU_DOWNLOADS, "Downloads")
        add(MENU_SETTINGS, "Settings")
        add(MENU_SUPPORT, "♥ Support WrenchBrowse")
        add(MENU_ABOUT, "About & help")
        add(MENU_WHY, "Why WrenchBrowse?")
        add(MENU_ARCADE, "Offline Arcade")
        popup.setOnMenuItemClickListener { item ->
            when (item.itemId) {
                MENU_NEW_TAB -> createTab(null, select = true)
                MENU_NEW_PRIVATE -> startPrivateMode()
                MENU_CLOSE_PRIVATE -> finish()
                MENU_REOPEN -> reopenLastClosed()
                MENU_BOOKMARK -> toggleBookmark(tab, webUrl)
                MENU_READER -> if (tab.isReader) exitReader(tab) else enterReader(tab)
                MENU_SAVE_READER -> saveReaderArticle(tab)
                MENU_SAVED -> startActivity(Intent(this, SavedArticlesActivity::class.java))
                MENU_BOOKMARKS -> startActivity(Intent(this, BookmarksActivity::class.java))
                MENU_HISTORY -> startActivity(Intent(this, HistoryActivity::class.java))
                MENU_FIND -> openFindBar()
                MENU_DESKTOP -> {
                    tab.desktop = !tab.desktop
                    tab.webView?.settings?.userAgentString = if (tab.desktop) desktopUserAgent else mobileUserAgent
                    tab.webView?.reload()
                    Toast.makeText(this, if (tab.desktop) "Desktop site on" else "Desktop site off", Toast.LENGTH_SHORT).show()
                }
                MENU_ZOOM -> showZoomDialog()
                MENU_DOWNLOADS -> openDownloads()
                MENU_SETTINGS -> startActivity(Intent(this, SettingsActivity::class.java))
                MENU_SUPPORT -> startActivity(Intent(this, SupportActivity::class.java))
                MENU_ABOUT -> startActivity(Intent(this, AboutActivity::class.java))
                MENU_PASSWORDS -> startActivity(Intent(this, VaultActivity::class.java))
                MENU_WHY -> startActivity(Intent(this, WhyActivity::class.java))
                MENU_ARCADE -> openArcade()
                else -> return@setOnMenuItemClickListener false
            }
            true
        }
        popup.show()
    }

    private fun toggleBookmark(tab: Tab, url: String) {
        if (url.isEmpty()) return
        if (store.isBookmarked(url)) {
            store.removeBookmark(url)
            Toast.makeText(this, "Bookmark removed", Toast.LENGTH_SHORT).show()
        } else {
            store.addBookmark(url, tab.title)
            Toast.makeText(this, "Bookmark added", Toast.LENGTH_SHORT).show()
        }
    }

    private fun openDownloads() {
        try {
            startActivity(Intent(DownloadManager.ACTION_VIEW_DOWNLOADS))
        } catch (_: Exception) {
            Toast.makeText(this, "Open your Downloads app to see saved files", Toast.LENGTH_SHORT).show()
        }
    }

    private fun showZoomDialog() {
        val tab = active ?: return
        val host = if (tab.isHome) "" else BrowserUtils.webHost(tab.url)
        if (host.isEmpty()) {
            Toast.makeText(this, "Zoom works on websites", Toast.LENGTH_SHORT).show()
            return
        }
        var level = zoomFor(host)
        val container = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(22), dp(6), dp(22), 0)
        }
        val info = label("", 14f, appColor(R.color.muted)).apply {
            gravity = Gravity.CENTER_HORIZONTAL
            setPadding(0, dp(4), 0, dp(14))
        }
        val row = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
        }
        fun zoomButton(text: String, onClick: () -> Unit): TextView = label(text, 16f, appColor(R.color.text), bold = true).apply {
            gravity = Gravity.CENTER
            background = roundedBg(appColor(R.color.surface2), 12, appColor(R.color.line_strong), 1)
            isClickable = true
            layoutParams = LinearLayout.LayoutParams(0, dp(46), 1f).apply {
                marginStart = dp(4)
                marginEnd = dp(4)
            }
            setOnClickListener { onClick() }
        }
        lateinit var minus: TextView
        lateinit var plus: TextView
        fun update() {
            info.text = if (privateMode) {
                "Text size for $host: ${BrowserUtils.formatZoom(level)} (private, not saved)"
            } else {
                "Text size for $host: ${BrowserUtils.formatZoom(level)}"
            }
            tab.webView?.settings?.textZoom = level
            saveZoom(host, level)
            minus.alpha = if (level <= BrowserUtils.ZOOM_LEVELS.first()) 0.4f else 1f
            plus.alpha = if (level >= BrowserUtils.ZOOM_LEVELS.last()) 0.4f else 1f
        }
        minus = zoomButton("−") { level = BrowserUtils.stepZoom(level, false); update() }
        val reset = zoomButton("100%") { level = 100; update() }
        plus = zoomButton("+") { level = BrowserUtils.stepZoom(level, true); update() }
        row.addView(minus)
        row.addView(reset)
        row.addView(plus)
        container.addView(info)
        container.addView(row)
        update()
        AlertDialog.Builder(dialogContext())
            .setTitle("Per-site zoom")
            .setView(container)
            .setNegativeButton("Done", null)
            .show()
    }

    private fun enterFullscreen(view: View, callback: WebChromeClient.CustomViewCallback) {
        if (fullscreenView != null) {
            callback.onCustomViewHidden()
            return
        }
        fullscreenView = view
        fullscreenCallback = callback
        rootView.addView(view, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        window.addFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN)
        @Suppress("DEPRECATION")
        window.decorView.systemUiVisibility = (
            View.SYSTEM_UI_FLAG_FULLSCREEN or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION or
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY or View.SYSTEM_UI_FLAG_LAYOUT_STABLE or
                View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
            )
    }

    private fun exitFullscreen() {
        val view = fullscreenView ?: return
        val callback = fullscreenCallback
        fullscreenView = null
        fullscreenCallback = null
        (view.parent as? ViewGroup)?.removeView(view)
        window.clearFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN)
        @Suppress("DEPRECATION")
        window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_VISIBLE
        AppearanceManager.applySystemBars(this, palette)
        try {
            callback?.onCustomViewHidden()
        } catch (_: Exception) {
        }
    }

    // ---------------- WebView clients ----------------

    private inner class TabClient(private val tab: Tab) : WebViewClient() {
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            val url = request.url?.toString() ?: return true
            if (url.startsWith(Reader.SCHEME_PREFIX)) {
                handleReaderAction(tab, url)
                return true
            }
            // The reader page is self-contained; it never navigates to external sites.
            if (tab.isReader) return true
            return handleUrl(request.url)
        }

        override fun onPageStarted(view: WebView, url: String, favicon: Bitmap?) {
            if (tab.isReader) {
                // loadDataWithBaseURL (reader.html / saved articles): keep the article's URL and title.
                tab.loading = false
                if (tab === active) {
                    progressBar.visibility = View.GONE
                    updateToolbar()
                }
                return
            }
            if (BrowserUtils.isHomeUrl(url)) {
                tab.isHome = true
                tab.url = BrowserUtils.NEW_TAB_URL
            } else if (BrowserUtils.isWebUrl(url)) {
                tab.isHome = false
                tab.url = url
            }
            tab.loading = true
            tab.failed = false
            view.settings.textZoom = zoomFor(if (tab.isHome) "" else BrowserUtils.webHost(url))
            if (tab === active) {
                updateToolbar()
                progressBar.visibility = View.VISIBLE
                progressBar.progress = 0
            }
        }

        override fun onPageFinished(view: WebView, url: String) {
            if (tab.isReader) {
                tab.loading = false
                // Reader pages replace the current entry; Back should exit reader mode, not walk data URLs.
                try { view.clearHistory() } catch (_: Exception) {}
                val y = tab.pendingScrollY
                tab.pendingScrollY = 0
                if (y > 0) view.post { view.scrollTo(0, y) }
                if (tab === active) updateToolbar()
                if (switcherOpen) rebuildTabSwitcher()
                return
            }
            tab.loading = false
            if (BrowserUtils.isHomeUrl(url)) {
                tab.isHome = true
                tab.url = BrowserUtils.NEW_TAB_URL
                tab.title = getString(R.string.new_tab)
            } else {
                if (BrowserUtils.isWebUrl(url)) {
                    tab.isHome = false
                    tab.url = url
                }
                val title = view.title?.trim().orEmpty()
                tab.title = title.ifBlank { BrowserUtils.displayUrl(url).ifBlank { url } }
                if (!privateMode && !tab.isHome && !tab.failed && BrowserUtils.isWebUrl(tab.url)) {
                    store.recordVisit(tab.url, tab.title)
                }
            }
            if (tab === active) updateToolbar()
            if (switcherOpen) rebuildTabSwitcher()
        }

        override fun doUpdateVisitedHistory(view: WebView, url: String, isReload: Boolean) {
            if (tab.isReader) return
            if (BrowserUtils.isHomeUrl(url)) {
                tab.isHome = true
                tab.url = BrowserUtils.NEW_TAB_URL
            } else if (BrowserUtils.isWebUrl(url)) {
                tab.isHome = false
                tab.url = url
            }
            if (tab === active) updateToolbar()
        }

        override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
            if (tab.isReader) return
            if (request.isForMainFrame) {
                tab.loading = false
                tab.failed = true
                if (tab === active) updateToolbar()
                Toast.makeText(this@BrowserActivity, R.string.page_load_failed, Toast.LENGTH_SHORT).show()
            }
        }

        override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
            if (prefs.adblockEnabled && !request.isForMainFrame) {
                val u = request.url?.toString() ?: return null
                if (BrowserUtils.isWebUrl(u) && Blocklist.isBlockedUrl(u)) {
                    return WebResourceResponse(
                        "text/plain", "utf-8", 204, "Blocked",
                        mapOf("Access-Control-Allow-Origin" to "*"),
                        ByteArrayInputStream(ByteArray(0))
                    )
                }
            }
            return null
        }
    }

    private inner class TabChrome(private val tab: Tab) : WebChromeClient() {
        override fun onProgressChanged(view: WebView, newProgress: Int) {
            if (tab === active && tab.loading) {
                if (newProgress >= 100) {
                    progressBar.visibility = View.GONE
                } else {
                    progressBar.visibility = View.VISIBLE
                    progressBar.progress = newProgress
                }
            }
        }

        override fun onReceivedTitle(view: WebView, title: String?) {
            if (!title.isNullOrBlank() && !tab.isHome && !tab.isReader) {
                tab.title = title
                if (switcherOpen) rebuildTabSwitcher()
            }
        }

        override fun onShowFileChooser(
            webView: WebView,
            filePathCallback: ValueCallback<Array<Uri>>,
            fileChooserParams: FileChooserParams
        ): Boolean {
            pendingFileCallback?.onReceiveValue(null)
            pendingFileCallback = filePathCallback
            return try {
                startActivityForResult(Intent.createChooser(fileChooserParams.createIntent(), getString(R.string.choose_file)), REQ_FILE_CHOOSER)
                true
            } catch (_: Exception) {
                pendingFileCallback = null
                filePathCallback.onReceiveValue(null)
                false
            }
        }

        override fun onPermissionRequest(request: PermissionRequest) {
            // Camera, microphone, etc. are always refused.
            request.deny()
        }

        override fun onGeolocationPermissionsShowPrompt(origin: String?, callback: GeolocationPermissions.Callback) {
            callback.invoke(origin, false, false)
        }

        override fun onCreateWindow(view: WebView, isDialog: Boolean, isUserGesture: Boolean, resultMsg: Message): Boolean {
            val popup = WebView(this@BrowserActivity)
            popup.webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(v: WebView, request: WebResourceRequest): Boolean {
                    val url = request.url?.toString()
                    v.stopLoading()
                    v.destroy()
                    if (url != null && BrowserUtils.isWebUrl(url)) createTab(url, select = true)
                    return true
                }
            }
            val transport = resultMsg.obj as? WebView.WebViewTransport ?: return false
            transport.webView = popup
            resultMsg.sendToTarget()
            return true
        }

        override fun onJsAlert(view: WebView, url: String, message: String, result: JsResult): Boolean {
            if (isFinishing || isDestroyed) {
                result.cancel()
                return true
            }
            AlertDialog.Builder(dialogContext())
                .setTitle(R.string.dialog_page_says)
                .setMessage(message)
                .setPositiveButton(android.R.string.ok) { _, _ -> result.confirm() }
                .setOnCancelListener { result.cancel() }
                .show()
            return true
        }

        override fun onJsConfirm(view: WebView, url: String, message: String, result: JsResult): Boolean {
            if (isFinishing || isDestroyed) {
                result.cancel()
                return true
            }
            AlertDialog.Builder(dialogContext())
                .setTitle(R.string.dialog_page_says)
                .setMessage(message)
                .setPositiveButton(android.R.string.ok) { _, _ -> result.confirm() }
                .setNegativeButton(android.R.string.cancel) { _, _ -> result.cancel() }
                .setOnCancelListener { result.cancel() }
                .show()
            return true
        }

        override fun onJsPrompt(view: WebView, url: String, message: String, defaultValue: String?, result: JsPromptResult): Boolean {
            if (isFinishing || isDestroyed) {
                result.cancel()
                return true
            }
            val input = EditText(this@BrowserActivity).apply {
                setText(defaultValue ?: "")
                setSingleLine(true)
                setTextColor(appColor(R.color.text))
                setHintTextColor(appColor(R.color.muted))
            }
            val wrap = FrameLayout(this@BrowserActivity).apply {
                setPadding(dp(22), dp(6), dp(22), 0)
                addView(input, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
            }
            AlertDialog.Builder(dialogContext())
                .setTitle(R.string.dialog_page_says)
                .setMessage(message)
                .setView(wrap)
                .setPositiveButton(android.R.string.ok) { _, _ -> result.confirm(input.text?.toString() ?: "") }
                .setNegativeButton(android.R.string.cancel) { _, _ -> result.cancel() }
                .setOnCancelListener { result.cancel() }
                .show()
            return true
        }

        override fun onShowCustomView(view: View, callback: WebChromeClient.CustomViewCallback) {
            enterFullscreen(view, callback)
        }

        override fun onHideCustomView() {
            exitFullscreen()
        }
    }

    // ---------------- lifecycle + activity results ----------------

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        val savedId = intent.getLongExtra(EXTRA_OPEN_SAVED, -1L)
        if (savedId > 0 && !privateMode) {
            openSavedArticleTab(savedId)
            hideTabSwitcher()
            return
        }
        val url = intent.getStringExtra(EXTRA_OPEN_URL)?.takeIf { BrowserUtils.isWebUrl(it) }
        if (url != null) {
            val tab = active
            if (tab != null && tab.isHome && tabs.size == 1) navigateTo(url, tab) else createTab(url, select = true)
            hideTabSwitcher()
        }
    }

    override fun onResume() {
        super.onResume()
        // Pick up appearance changes made in Settings while this activity stayed alive (tabs are
        // kept; chrome, home pages and reader pages are restyled in place instead of recreating).
        AppearanceManager.refresh(this)
        val fresh = AppearanceManager.palette()
        val previous = appliedAppearance
        val appearanceChanged = previous != null && previous != fresh.appearance
        if (previous == null || appearanceChanged) {
            setPalette(fresh)
            appliedAppearance = fresh.appearance
            AppearanceManager.applySystemBars(this, fresh)
            applyChrome(fresh)
            if (appearanceChanged) {
                for (tab in tabs) {
                    if (tab.sleeping) continue
                    if (tab.isReader) renderReader(tab, keepScroll = true)
                    else if (tab.isHome) loadHome(tab)
                }
            }
        }
        // Privacy and Memory Saver settings may have changed in Settings.
        val blockThird = prefs.blockThirdPartyCookies
        for (tab in tabs) {
            tab.webView?.let { web ->
                try {
                    CookieManager.getInstance().setAcceptThirdPartyCookies(web, !blockThird)
                } catch (_: Exception) {
                }
            }
        }
        active?.let { tab ->
            if (tab.sleeping) wakeTab(tab)
            tab.lastActiveAt = SystemClock.elapsedRealtime()
            tab.webView?.onResume()
        }
        if (!firstResume) {
            val tab = active
            if (tab != null && tab.webView != null) {
                if (tab.isHome && !appearanceChanged) loadHome(tab) else applyZoom(tab)
                updateToolbar()
            }
        }
        firstResume = false
        tabHandler.removeCallbacks(memorySaverTick)
        if (prefs.memorySaverMinutes > 0) {
            runMemorySaver()
            tabHandler.postDelayed(memorySaverTick, MEMORY_TICK_MS)
        }
    }

    override fun onPause() {
        tabHandler.removeCallbacks(memorySaverTick)
        active?.webView?.onPause()
        // Private cookies stay in memory; they are never flushed to disk.
        if (!privateMode) CookieManager.getInstance().flush()
        super.onPause()
    }

    private fun clearOnCloseData() {
        try {
            val cm = CookieManager.getInstance()
            cm.removeAllCookies {
                try {
                    cm.flush()
                } catch (_: Exception) {
                }
            }
            cm.flush()
            WebStorage.getInstance().deleteAllData()
            WebViewDatabase.getInstance(this).clearFormData()
        } catch (_: Exception) {
            // Best effort; closing the app must never crash.
        }
    }

    override fun onDestroy() {
        tabHandler.removeCallbacks(memorySaverTick)
        if (fullscreenView != null) {
            val view = fullscreenView
            fullscreenView = null
            fullscreenCallback = null
            (view?.parent as? ViewGroup)?.removeView(view)
        }
        for (tab in tabs) {
            tab.webView?.let { web ->
                (web.parent as? ViewGroup)?.removeView(web)
                web.stopLoading()
                web.onPause()
                web.destroy()
            }
            tab.webView = null
        }
        tabs.clear()
        active = null
        if (!privateMode && prefs.clearOnClose && isFinishing) clearOnCloseData()
        try {
            store.close()
        } catch (_: Exception) {
        }
        super.onDestroy()
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        if (requestCode == REQ_FILE_CHOOSER) {
            val cb = pendingFileCallback
            pendingFileCallback = null
            if (cb != null) {
                val uris: Array<Uri>? = if (resultCode == RESULT_OK && data != null) {
                    val clip = data.clipData
                    if (clip != null) Array(clip.itemCount) { clip.getItemAt(it).uri } else data.data?.let { arrayOf(it) }
                } else null
                cb.onReceiveValue(uris)
            }
            return
        }
        super.onActivityResult(requestCode, resultCode, data)
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        if (fullscreenView != null) {
            exitFullscreen()
            return
        }
        if (switcherOpen) {
            hideTabSwitcher()
            return
        }
        if (addressFocused) {
            addressFocused = false
            addressBar.clearFocus()
            hideKeyboard(addressBar)
            hideSuggestions()
            return
        }
        if (findOpen) {
            closeFindBar()
            return
        }
        val tab = active
        if (tab != null && tab.isReader) {
            exitReader(tab)
            return
        }
        val web = tab?.webView
        if (web != null && web.canGoBack()) {
            web.goBack()
            return
        }
        super.onBackPressed()
    }

    // ---------------- listeners ----------------

    private fun setupListeners() {
        reloadBtn.setOnClickListener {
            val tab = active ?: return@setOnClickListener
            val web = tab.webView ?: return@setOnClickListener
            if (tab.isReader) {
                renderReader(tab, keepScroll = true)
            } else if (tab.loading) {
                web.stopLoading()
                tab.loading = false
                updateToolbar()
            } else {
                web.reload()
            }
        }
        backBtn.setOnClickListener {
            val tab = active ?: return@setOnClickListener
            val web = tab.webView ?: return@setOnClickListener
            if (tab.isReader) {
                exitReader(tab)
            } else if (web.canGoBack()) {
                web.goBack()
            }
        }
        forwardBtn.setOnClickListener {
            val web = active?.webView ?: return@setOnClickListener
            if (web.canGoForward()) web.goForward()
        }
        findViewById<ImageButton>(R.id.homeBtn).setOnClickListener { createTab(null, select = true) }
        findViewById<View>(R.id.tabBtn).setOnClickListener { showTabSwitcher() }
        findViewById<ImageButton>(R.id.menuBtn).setOnClickListener { showMenu() }

        // Tabs overlay
        findViewById<TextView>(R.id.tabSwitcherDone).setOnClickListener { hideTabSwitcher() }
        findViewById<TextView>(R.id.newTabBtn).setOnClickListener {
            hideTabSwitcher()
            createTab(null, select = true)
        }
        reopenTabBtn.setOnClickListener {
            if (reopenLastClosed()) hideTabSwitcher()
        }
        findViewById<TextView>(R.id.privateTabBtn).setOnClickListener {
            hideTabSwitcher()
            startPrivateMode()
        }

        // Address bar
        addressBar.setOnFocusChangeListener { _, hasFocus ->
            addressFocused = hasFocus
            if (hasFocus) {
                addressBar.post {
                    if (addressFocused) {
                        addressBar.selectAll()
                        showSuggestionsFor(addressBar.text?.toString() ?: "")
                    }
                }
            } else {
                hideSuggestions()
            }
        }
        addressBar.addTextChangedListener(object : TextWatcher {
            override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {}
            override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) {}
            override fun afterTextChanged(s: Editable?) {
                if (addressFocused) showSuggestionsFor(s?.toString() ?: "")
            }
        })
        addressBar.setOnEditorActionListener { _, actionId, event ->
            val isGo = actionId == EditorInfo.IME_ACTION_GO || actionId == EditorInfo.IME_ACTION_DONE ||
                actionId == EditorInfo.IME_ACTION_SEARCH ||
                (event != null && event.keyCode == KeyEvent.KEYCODE_ENTER && event.action == KeyEvent.ACTION_DOWN)
            if (isGo) {
                navigateFromInput(addressBar.text?.toString() ?: "")
                true
            } else false
        }
        suggestionsList.setOnItemClickListener { _, _, position, _ ->
            val item = suggestions.getOrNull(position) ?: return@setOnItemClickListener
            navigateTo(item.url)
        }

        // Find bar
        findViewById<ImageButton>(R.id.findPrev).setOnClickListener { active?.webView?.findNext(false) }
        findViewById<ImageButton>(R.id.findNext).setOnClickListener { active?.webView?.findNext(true) }
        findViewById<ImageButton>(R.id.findClose).setOnClickListener { closeFindBar() }
        findInput.addTextChangedListener(object : TextWatcher {
            override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {}
            override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) {}
            override fun afterTextChanged(s: Editable?) {
                val web = active?.webView ?: return
                val q = s?.toString().orEmpty()
                if (q.isEmpty()) {
                    web.clearMatches()
                    findCount.text = if (findOpen) "0/0" else ""
                } else {
                    web.findAllAsync(q)
                }
            }
        })
        findInput.setOnEditorActionListener { _, actionId, _ ->
            if (actionId == EditorInfo.IME_ACTION_SEARCH) {
                active?.webView?.findNext(true)
                true
            } else false
        }
    }
}

private class SuggestionAdapter(private val context: Context, private val items: List<Suggestion>) : BaseAdapter() {
    override fun getCount(): Int = items.size
    override fun getItem(position: Int): Any = items[position]
    override fun getItemId(position: Int): Long = position.toLong()
    override fun getView(position: Int, convertView: View?, parent: ViewGroup?): View {
        val s = items[position]
        val row = LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(context.dp(18), context.dp(10), context.dp(18), context.dp(10))
            layoutParams = AbsListView.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
        }
        row.addView(context.label(s.title, 15f, context.appColor(R.color.text)).apply {
            maxLines = 1
            ellipsize = TextUtils.TruncateAt.END
        })
        row.addView(context.label(s.subtitle, 12f, context.appColor(R.color.muted)).apply {
            maxLines = 1
            ellipsize = TextUtils.TruncateAt.END
        })
        return row
    }
}
