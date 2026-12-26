package com.wrenchbrowse.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class BrowserUtilsTest {
    private val brave = "https://search.brave.com/search?q=%s"

    @Test
    fun explicitHttpUrlsStayAsTyped() {
        assertEquals("http://example.com/a?b=1", BrowserUtils.normalizeInput("  http://example.com/a?b=1 ", brave))
        assertEquals("HTTPS://example.com", BrowserUtils.normalizeInput("HTTPS://example.com", brave))
    }

    @Test
    fun bareHostsGetHttps() {
        assertEquals("https://example.com", BrowserUtils.normalizeInput("example.com", brave))
        assertEquals("https://example.com/path?q=1#x", BrowserUtils.normalizeInput("example.com/path?q=1#x", brave))
        assertEquals("https://sub.example.co.uk:8443/x", BrowserUtils.normalizeInput("sub.example.co.uk:8443/x", brave))
        assertEquals("https://1.2.3.4/x", BrowserUtils.normalizeInput("1.2.3.4/x", brave))
    }

    @Test
    fun localHostsGetHttp() {
        assertEquals("http://localhost:3000", BrowserUtils.normalizeInput("localhost:3000", brave))
        assertEquals("http://127.0.0.1:8080/x", BrowserUtils.normalizeInput("127.0.0.1:8080/x", brave))
        assertEquals("http://[::1]:5000", BrowserUtils.normalizeInput("[::1]:5000", brave))
    }

    @Test
    fun phrasesBecomeSearches() {
        assertEquals("https://search.brave.com/search?q=hello%20world", BrowserUtils.normalizeInput("hello world", brave))
        assertEquals("https://search.brave.com/search?q=cats", BrowserUtils.normalizeInput("cats", brave))
        assertEquals("https://search.brave.com/search?q=what%20is%201.5%3F", BrowserUtils.normalizeInput("what is 1.5?", brave))
    }

    @Test
    fun dangerousSchemesAreNeverLoaded() {
        assertEquals("https://search.brave.com/search?q=javascript%3Aalert%281%29", BrowserUtils.normalizeInput("javascript:alert(1)", brave))
        assertEquals("https://search.brave.com/search?q=file%3A%2F%2F%2Fetc%2Fpasswd", BrowserUtils.normalizeInput("file:///etc/passwd", brave))
        assertEquals("https://search.brave.com/search?q=data%3Atext%2Fhtml%2Cx", BrowserUtils.normalizeInput("data:text/html,x", brave))
        assertFalse(BrowserUtils.isLikelyUrl("javascript:alert(1)"))
        assertFalse(BrowserUtils.isLikelyUrl("file:///etc/passwd"))
        assertNull(BrowserUtils.normalizeInput("   ", brave))
    }

    @Test
    fun isWebUrlOnlyAllowsHttpAndHttps() {
        assertTrue(BrowserUtils.isWebUrl("https://example.com"))
        assertTrue(BrowserUtils.isWebUrl("http://example.com"))
        assertFalse(BrowserUtils.isWebUrl("wrenchbrowse://newtab/"))
        assertFalse(BrowserUtils.isWebUrl("javascript:alert(1)"))
        assertFalse(BrowserUtils.isWebUrl("file:///x"))
        assertFalse(BrowserUtils.isWebUrl("data:text/html,x"))
        assertFalse(BrowserUtils.isWebUrl("content://x"))
    }

    @Test
    fun enginesResolveAndFallBack() {
        assertEquals("brave", BrowserUtils.engineFor("nope", "").id)
        assertEquals("google", BrowserUtils.engineFor("google", "").id)
        val custom = BrowserUtils.engineFor("custom", "https://s.example/?q=%s")
        assertEquals("custom", custom.id)
        assertEquals("https://s.example/?q=hi%20there", BrowserUtils.searchUrl("hi there", custom.url))
        // Invalid custom templates fall back to the default engine.
        assertEquals("brave", BrowserUtils.engineFor("custom", "not a url").id)
        assertEquals("brave", BrowserUtils.engineFor("custom", "ftp://x/?q=%s").id)
    }

    @Test
    fun customEngineValidation() {
        assertTrue(BrowserUtils.isValidCustomEngine("https://s.example/?q=%s"))
        assertTrue(BrowserUtils.isValidCustomEngine("http://localhost:8080/s?q=%s"))
        assertFalse(BrowserUtils.isValidCustomEngine("https://s.example/?q="))
        assertFalse(BrowserUtils.isValidCustomEngine("https://s.example/?q=%s and more"))
        assertFalse(BrowserUtils.isValidCustomEngine("javascript:%s"))
    }

    @Test
    fun hostsAreExtractedSafely() {
        assertEquals("example.com", BrowserUtils.hostFromUrl("https://user:pass@example.com:8443/x?y#z"))
        assertEquals("sub.example.com", BrowserUtils.hostFromUrl("http://Sub.Example.COM/"))
        assertEquals("[::1]", BrowserUtils.hostFromUrl("http://[::1]:8080/"))
        assertEquals("", BrowserUtils.webHost("wrenchbrowse://newtab/"))
        assertEquals("", BrowserUtils.webHost("about:blank"))
        assertEquals("", BrowserUtils.webHost(""))
    }

    @Test
    fun displayUrlShortensHttpsAndHidesHome() {
        assertEquals("", BrowserUtils.displayUrl(BrowserUtils.NEW_TAB_URL))
        assertEquals("example.com/page", BrowserUtils.displayUrl("https://www.example.com/page"))
        assertEquals("example.com", BrowserUtils.displayUrl("https://example.com/"))
        assertEquals("http://example.com/", BrowserUtils.displayUrl("http://example.com/"))
    }

    @Test
    fun zoomStepsThroughPresets() {
        assertEquals(listOf(25, 33, 50, 67, 75, 80, 90, 100, 110, 125, 150, 175, 200, 250, 300, 400, 500), BrowserUtils.ZOOM_LEVELS)
        assertEquals(110, BrowserUtils.stepZoom(100, true))
        assertEquals(90, BrowserUtils.stepZoom(100, false))
        assertEquals(500, BrowserUtils.stepZoom(500, true))
        assertEquals(25, BrowserUtils.stepZoom(25, false))
        assertEquals(110, BrowserUtils.stepZoom(105, true))
        assertEquals(25, BrowserUtils.clampZoom(10))
        assertEquals(500, BrowserUtils.clampZoom(9999))
        assertEquals("125%", BrowserUtils.formatZoom(125))
    }

    @Test
    fun privateProcessAndProfileAreIsolatedFromMain() {
        assertTrue(BrowserUtils.isPrivateProcessName("com.wrenchbrowse.app:private", "com.wrenchbrowse.app"))
        assertFalse(BrowserUtils.isPrivateProcessName("com.wrenchbrowse.app", "com.wrenchbrowse.app"))
        assertFalse(BrowserUtils.isPrivateProcessName("com.wrenchbrowse.app:private", "com.wrenchbrowse.app.debug"))
        assertFalse(BrowserUtils.isPrivateProcessName(null, "com.wrenchbrowse.app"))
        assertFalse(BrowserUtils.isPrivateProcessName("com.wrenchbrowse.app:private", ""))
        assertEquals("app_webview_private", BrowserUtils.webViewDataDirName(true))
        assertEquals("app_webview", BrowserUtils.webViewDataDirName(false))
    }
}
