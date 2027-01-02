package com.wrenchbrowse.app

import java.util.Base64
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class NtBackgroundTest {
    @Test
    fun sampleSizeKeepsLongestSideWithinBudget() {
        assertEquals(1, NtBackground.sampleSizeFor(1000, 800))
        assertEquals(1, NtBackground.sampleSizeFor(1920, 1080))
        assertEquals(2, NtBackground.sampleSizeFor(3000, 2000))
        assertEquals(8, NtBackground.sampleSizeFor(8000, 1000))
        assertEquals(4, NtBackground.sampleSizeFor(4000, 3000, maxDim = 1000))
        assertEquals(1, NtBackground.sampleSizeFor(0, 0))
        assertEquals(1, NtBackground.sampleSizeFor(-5, 20))
    }

    @Test
    fun exifRotationDegreesAreMappedForTheFourCommonOrientations() {
        assertEquals(0, NtBackground.orientationDegrees(0))
        assertEquals(0, NtBackground.orientationDegrees(1))
        assertEquals(180, NtBackground.orientationDegrees(3))
        assertEquals(90, NtBackground.orientationDegrees(6))
        assertEquals(270, NtBackground.orientationDegrees(8))
        assertEquals(0, NtBackground.orientationDegrees(99))
    }

    @Test
    fun dataUrlOnlyAcceptsTheKnownPrivateFileAndReasonableBytes() {
        val bytes = byteArrayOf(1, 2, 3, 4)
        val expected = "data:image/jpeg;base64," + Base64.getEncoder().encodeToString(bytes)
        assertEquals(expected, NtBackground.dataUrlFor(NtBackground.FILE_NAME, bytes))
        assertNull(NtBackground.dataUrlFor("../secret.jpg", bytes))
        assertNull(NtBackground.dataUrlFor("other.jpg", bytes))
        assertNull(NtBackground.dataUrlFor(NtBackground.FILE_NAME, ByteArray(0)))
        assertNull(NtBackground.dataUrlFor(NtBackground.FILE_NAME, null))
        assertNull(NtBackground.dataUrlFor(NtBackground.FILE_NAME, ByteArray(NtBackground.MAX_EMBED_BYTES + 1)))
        assertTrue(NtBackground.validFileName(NtBackground.FILE_NAME))
        assertFalse(NtBackground.validFileName(""))
    }

    @Test
    fun appearanceValidatesBackgroundChoices() {
        val d = Appearance.DEFAULTS
        assertEquals("theme", d.ntBackground)
        assertTrue(Appearance.validNtBackground("image"))
        assertTrue(Appearance.validNtBackground("aurora"))
        assertFalse(Appearance.validNtBackground("url(http://x)"))
        assertFalse(Appearance.validNtBackground(null))
        assertEquals("sunset", Appearance.normalize(null, null, null, null, null, null, null, "sunset").ntBackground)
        assertEquals("theme", Appearance.normalize(null, null, null, null, null, null, null, "nope").ntBackground)
        assertEquals("Custom image", Appearance.ntBackgroundLabel("image"))
        assertEquals("Match theme", Appearance.ntBackgroundLabel("theme"))
        assertEquals("Forest", Appearance.ntBackgroundLabel("forest"))
    }

    @Test
    fun homePageRendersPresetBackgrounds() {
        val engine = BrowserUtils.engineFor(BrowserUtils.DEFAULT_ENGINE, "")
        for (id in listOf("aurora", "sunset", "ocean", "forest")) {
            val html = HomePage.build(engine, emptyList(), false, Appearance(ntBackground = id))
            assertTrue(id, html.contains("class=\"nt-$id\""))
            assertTrue(id, html.contains("body.nt-$id::before"))
            assertFalse(id, html.contains("<body class=\"nt-image"))
        }
        val theme = HomePage.build(engine, emptyList(), false, Appearance(ntBackground = "theme"))
        assertFalse(theme.contains("<body class="))
        assertTrue(theme.contains("body.nt-aurora::before"))
    }

    @Test
    fun homePageEmbedsOnlyValidatedDataUrlImages() {
        val engine = BrowserUtils.engineFor(BrowserUtils.DEFAULT_ENGINE, "")
        val url = "data:image/jpeg;base64,/9j/4AAQSkZJRg=="
        val img = HomePage.build(engine, emptyList(), false, Appearance(ntBackground = "image"), url)
        assertTrue(img.contains("class=\"nt-image\""))
        assertTrue(img.contains("background-image: url(\"$url\")"))
        assertTrue(img.contains("body.nt-image::after"))
        assertTrue(img.contains("img-src data:"))

        // Light themes switch the scrim to a light gradient.
        val light = HomePage.build(engine, emptyList(), false, Appearance(theme = "light", ntBackground = "image"), url)
        assertTrue(light.contains("class=\"nt-image light-bg\""))

        // Missing or malformed images fall back to the theme background instead of injecting CSS.
        val none = HomePage.build(engine, emptyList(), false, Appearance(ntBackground = "image"), null)
        assertFalse(none.contains("<body class=\"nt-image"))
        val bad = HomePage.build(
            engine, emptyList(), false, Appearance(ntBackground = "image"),
            "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=",
        )
        assertFalse(bad.contains("<body class=\"nt-image"))
        val css = HomePage.build(
            engine, emptyList(), false, Appearance(ntBackground = "image"),
            "data:image/jpeg;base64,AAAA\");}body{display:none}/*",
        )
        assertFalse(css.contains("display:none"))
        assertFalse(css.contains("<body class=\"nt-image"))
        assertFalse(css.contains("background-image: url"))
        assertNull(HomePage.safeBackgroundDataUrl("javascript:alert(1)"))
    }

    @Test
    fun homePageLinksToTheBundledArcadeWithoutRemoteAssets() {
        val engine = BrowserUtils.engineFor(BrowserUtils.DEFAULT_ENGINE, "")
        val html = HomePage.build(engine, emptyList(), false, Appearance.DEFAULTS)
        assertTrue(html.contains("href=\"wrenchbrowse://arcade\""))
        assertFalse(html.contains("<script src="))
        assertFalse(html.contains("<link "))
        assertFalse(html.contains("<img "))
        assertFalse(html.contains("url(http"))
        assertTrue(html.contains("slightlycrazyforyou on Discord (Owner)"))
    }
}
