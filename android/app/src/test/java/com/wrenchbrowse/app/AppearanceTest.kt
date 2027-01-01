package com.wrenchbrowse.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class AppearanceTest {
    @Test
    fun defaultsAreLocalAndValid() {
        val d = Appearance.DEFAULTS
        assertEquals("default", d.theme)
        assertEquals("#8b5cf6", d.accent)
        assertTrue(d.ntClock)
        assertTrue(d.ntLinks)
        assertFalse(d.reduceMotion)
        assertTrue(d.ntSearch)
        assertFalse(d.ntMinimal)
        assertTrue(Appearance.validTheme("default") && Appearance.validTheme("light"))
        assertFalse(Appearance.validTheme("neon"))
        assertFalse(Appearance.validTheme(null))
        assertTrue(Appearance.validAccent("#8b5cf6") && Appearance.validAccent("#ABCDEF"))
        for (bad in listOf("red", "#fff", "#12345g", "javascript:alert(1)", "")) {
            assertFalse(bad, Appearance.validAccent(bad))
        }
        assertEquals(AppearanceCatalog.ACCENTS.size, 9)
        assertEquals(listOf("default", "midnight", "forest", "ember", "light"), AppearanceCatalog.THEME_ORDER)
    }

    @Test
    fun normalizeFallsBackAndLowercasesAccent() {
        assertEquals(Appearance.DEFAULTS, Appearance.normalize(null, null, null, null, null))
        assertEquals(Appearance.DEFAULTS, Appearance.normalize("nope", "url(x)", null, null, null))
        val out = Appearance.normalize("light", "#ABCDEF", false, false, true)
        assertEquals(Appearance("light", "#abcdef", false, false, true), out)
        assertEquals(Appearance.DEFAULTS, Appearance.normalize("light", null, null, null, null, null, null).copy(theme = "default"))
        val custom = Appearance.normalize("light", "#ABCDEF", false, false, true, false, true)
        assertEquals(Appearance("light", "#abcdef", false, false, true, ntSearch = false, ntMinimal = true), custom)
        // Legacy callers that don't pass the new-tab flags keep the defaults.
        assertTrue(out.ntSearch)
        assertFalse(out.ntMinimal)
    }

    @Test
    fun colorMathMatchesDesktopHelpers() {
        assertEquals("#cbb6fb", ColorMath.mix("#8b5cf6", "#ffffff", 0.55))
        assertEquals("#6140ac", ColorMath.mix("#8b5cf6", "#000000", 0.3))
        assertEquals("rgba(139, 92, 246, 0.13)", ColorMath.rgba("#8b5cf6", 0.13))
        assertEquals("rgba(99, 102, 241, 0.1)", ColorMath.rgba("#6366f1", 0.10))
        assertEquals("#ffffff", ColorMath.contrastInk("#8b5cf6"))
        assertEquals("#12101a", ColorMath.contrastInk("#3b82f6"))
        assertEquals("#12101a", ColorMath.contrastInk("#22c55e"))
        assertEquals("#12101a", ColorMath.contrastInk("#f97316"))
        assertEquals(0xFF8B5CF6.toInt(), ColorMath.argb("#8b5cf6"))
        assertEquals(0x218B5CF6, ColorMath.parseCssColor("rgba(139, 92, 246, 0.13)"))
        assertEquals(0x14FF0000, ColorMath.parseCssColor("#14ff0000"))
    }

    @Test
    fun palettesResolvePerThemeAndAccent() {
        val def = Palette(Appearance.DEFAULTS)
        assertEquals("#16131c", def.bg)
        assertEquals("#cbb6fb", def.accentSoft)
        assertEquals("#a885f8", def.accentGradStart)
        assertEquals("#ffffff", def.accentInk)
        assertEquals(0xFF16131C.toInt(), def.bgInt)
        assertEquals(0x21_8B5CF6.toInt(), def.accentPillBgInt)

        val light = Palette(Appearance(theme = "light", accent = "#6366f1"))
        assertFalse(light.dark)
        assertEquals("#f5f3fa", light.bg)
        assertEquals("#4547a9", light.accentSoft)
        assertEquals("#7a7df3", light.accentGradStart)
        assertEquals("#ffffff", light.accentInk)
        assertEquals("#1f7a3d", light.green)
        assertEquals("light", light.scheme)

        val midnight = Palette(Appearance(theme = "midnight", accent = "#3b82f6"))
        assertEquals("#0d1220", midnight.bg)
        assertEquals("#a7c7fb", midnight.accentSoft)
        assertEquals("#12101a", midnight.accentInk)
        assertEquals("dark", midnight.scheme)

        // A custom accent changes derived colours without touching the theme background.
        val custom = Palette(Appearance(theme = "default", accent = "#ec4899"))
        assertEquals("#16131c", custom.bg)
        assertEquals("#ec4899", custom.accent)
        assertNotEquals(def.accentSoft, custom.accentSoft)
        assertEquals("rgba(236, 72, 153, 0.13)", custom.accentPillBg)

        // Every theme must resolve without falling back to black.
        for (id in AppearanceCatalog.THEME_ORDER) {
            val t = AppearanceCatalog.THEMES.getValue(id)
            val p = Palette(Appearance(theme = id, accent = t.accent))
            assertNotEquals("#000000", p.bg)
            assertTrue(p.accentSoft.startsWith("#") && p.accentSoft.length == 7)
            assertTrue(p.privateAccent.startsWith("#") && p.privateAccent.length == 7)
        }
    }

    @Test
    fun homePageHonoursAppearanceToggles() {
        val engine = BrowserUtils.engineFor(BrowserUtils.DEFAULT_ENGINE, "")
        val bookmarks = listOf(Bookmark("https://example.com/", "Example", 1L))
        val def = HomePage.build(engine, bookmarks, false, Appearance.DEFAULTS)
        assertTrue(def.contains("--bg:#13131a"))
        assertTrue(def.contains("--soft:#cbb6fb"))
        assertTrue(def.contains("class=\"tile\""))
        assertTrue(def.contains(".clock { display: none; }").not())

        val plain = HomePage.build(engine, bookmarks, false, Appearance(ntClock = false, ntLinks = false))
        assertTrue(plain.contains(".clock { display: none; }"))
        assertFalse(plain.contains("class=\"tile\""))
        assertFalse(plain.contains("class=\"hint\""))

        val calm = HomePage.build(engine, bookmarks, false, Appearance(reduceMotion = true, theme = "light", accent = "#6366f1"))
        assertTrue(calm.contains("<html lang=\"en\" class=\"reduce\">"))
        assertTrue(calm.contains("--bg:#f7f5fc"))
        assertTrue(calm.contains("color-scheme: light"))

        // Private new tabs never show bookmark tiles.
        val priv = HomePage.build(engine, bookmarks, true, Appearance.DEFAULTS)
        assertFalse(priv.contains("class=\"tile\""))
        assertFalse(priv.contains("https://example.com/"))
        assertTrue(priv.contains("Private tab"))

        // Hiding the search box leaves the clock and hero but hides search + engine label.
        val noSearch = HomePage.build(engine, bookmarks, false, Appearance(ntSearch = false))
        assertTrue(noSearch.contains(".search, .engine { display: none; }"))
        assertFalse(noSearch.contains(".hero, .privacy { display: none; }"))
        assertFalse(noSearch.contains(".clock { display: none; }"))

        // Minimal hides the clock, hero/search and privacy pill; quick links stay.
        val minimal = HomePage.build(engine, bookmarks, false, Appearance(ntMinimal = true))
        assertTrue(minimal.contains(".clock { display: none; }"))
        assertTrue(minimal.contains(".hero, .privacy { display: none; }"))
        assertTrue(minimal.contains(".search, .engine { display: none; }"))
        assertTrue(minimal.contains("class=\"tile\""))
        val minimalEmpty = HomePage.build(engine, emptyList(), false, Appearance(ntMinimal = true))
        assertFalse(minimalEmpty.contains("class=\"hint\""))
    }

    @Test
    fun readerPageHonoursAppearance() {
        val article = Reader.normalizeArticle(
            url = "https://example.com/story",
            title = "A Story",
            byline = "By Ada",
            site = "Example",
            excerpt = "",
            blocks = listOf(ReaderBlock("p", "Body text."), ReaderBlock("q", "Quote")),
            fallbackTitle = "Story",
        )!!
        val def = Reader.renderHtml(article, Reader.RenderOptions(live = true, privateMode = false, saved = false))
        assertTrue(def.contains("--bg:#13131a"))
        assertTrue(def.contains("color-scheme: dark"))
        assertTrue(def.contains("--accent:#8b5cf6"))

        val light = Reader.renderHtml(
            article,
            Reader.RenderOptions(live = true, privateMode = false, saved = false, theme = "light", accent = "#ec4899"),
        )
        assertTrue(light.contains("color-scheme: light"))
        assertTrue(light.contains("--bg:#f7f5fc"))
        assertTrue(light.contains("--accent:#ec4899"))
        assertTrue(light.contains("--accent-ink:#12101a"))
        assertTrue(light.contains("default-src 'none'"))
        assertFalse(light.contains("<script"))
    }
}
