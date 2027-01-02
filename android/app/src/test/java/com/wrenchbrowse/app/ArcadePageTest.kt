package com.wrenchbrowse.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ArcadePageTest {
    private val html = "<!doctype html><html><head><!--WB_THEME--></head><body>" +
        "<script src=\"appearance.js\"></script><script src=\"arcade-core.js\"></script><script src=\"arcade.js\"></script>" +
        "</body></html>"

    private fun scripts() = linkedMapOf(
        "appearance.js" to "window.WBAppearance = {};",
        "arcade-core.js" to "window.ArcadeCore = {};",
        "arcade.js" to "var x = 1;",
    )

    @Test
    fun inlinesEveryScriptAndInjectsAppearance() {
        val out = ArcadePage.build(html, scripts(), Appearance(theme = "light", accent = "#EC4899"))
        assertFalse(out.contains("<script src="))
        assertFalse(out.contains("<!--WB_THEME-->"))
        assertTrue(out.contains("window.__wbArcadeAppearance={theme:'light',accent:'#ec4899'};"))
        assertTrue(out.contains("<script>\nwindow.WBAppearance = {};\n</script>"))
        assertTrue(out.contains("<script>\nwindow.ArcadeCore = {};\n</script>"))
        assertTrue(out.contains("<script>\nvar x = 1;\n</script>"))
        // The injected bootstrap appears before the inline game scripts.
        assertTrue(out.indexOf("__wbArcadeAppearance") < out.indexOf("window.ArcadeCore"))
    }

    @Test
    fun invalidAppearanceFallsBackToSafeDefaults() {
        val out = ArcadePage.build(html, scripts(), Appearance(theme = "neon", accent = "red');alert(1);//"))
        assertTrue(out.contains("window.__wbArcadeAppearance={theme:'default',accent:'#8b5cf6'};"))
        assertFalse(out.contains("alert"))
    }

    @Test
    fun missingScriptOrHtmlFailsClosed() {
        val partial = scripts().apply { remove("arcade.js") }
        assertEquals("", ArcadePage.build(html, partial, Appearance.DEFAULTS))
        assertEquals("", ArcadePage.build("", scripts(), Appearance.DEFAULTS))
        assertEquals("", ArcadePage.build(html, scripts().apply { put("arcade.js", "") }, Appearance.DEFAULTS))
    }

    @Test
    fun embeddedClosingTagsCannotBreakOutOfInlineScript() {
        val tricky = linkedMapOf(
            "appearance.js" to "var a = '</script><script>alert(1)</script>';",
            "arcade-core.js" to "var b = 1;",
            "arcade.js" to "var c = 2;",
        )
        val page = "<!doctype html><html><head></head><body>" +
            "<script src=\"appearance.js\"></script><script src=\"arcade-core.js\"></script><script src=\"arcade.js\"></script>" +
            "</body></html>"
        val out = ArcadePage.build(page, tricky, Appearance.DEFAULTS)
        assertFalse(out.contains("</script><script>alert(1)"))
        assertTrue(out.contains("<\\/script>"))
        assertTrue(out.contains("<script>window.__wbArcadeAppearance="))
    }
}
