package com.wrenchbrowse.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class WhyPageTest {
    @Test
    fun pageIsSelfContainedScriptFreeAndFollowsTheme() {
        val html = WhyPage.build()
        assertTrue(html.contains(WhyPage.CSP))
        assertTrue(html.contains("default-src 'none'"))
        assertFalse(html.contains("<script"))
        assertFalse(html.contains("href="))
        assertFalse(html.contains("src="))
        assertFalse(html.contains("http://"))
        assertFalse(html.contains("https://"))
        assertFalse(html.contains("<link"))
        assertFalse(html.contains("<iframe"))
        assertTrue(html.contains("Why WrenchBrowse?"))
        assertTrue(html.contains("slightlycrazyforyou on Discord (Owner)"))
        assertTrue(html.contains("AES-256-GCM"))
        assertTrue(html.contains("PBKDF2-HMAC-SHA256"))
        assertTrue(html.contains("Android keeps each app's data private"))
        assertEquals(WhyPage.ROWS.size + 1, html.windowed("<tr>".length).count { it == "<tr>" })
        assertTrue(html.contains("--bg:#16131c"))

        val light = WhyPage.build(Appearance(theme = "light", accent = "#ec4899"))
        assertTrue(light.contains("color-scheme: light"))
        assertTrue(light.contains("--bg:#f5f3fa"))
        assertTrue(light.contains("--accent:#ec4899"))
        assertFalse(light.contains("<script"))
        assertFalse(light.contains("href="))
    }

    @Test
    fun comparisonContentCoversThePrivacyQuestions() {
        assertEquals(4, WhyPage.CARDS.size)
        assertTrue(WhyPage.ROWS.size >= 8)
        val topics = WhyPage.ROWS.map { it.topic }
        assertTrue(topics.any { it.contains("Telemetry") })
        assertTrue(topics.any { it.contains("Cloud sync") })
        assertTrue(topics.any { it.contains("Password manager") })
        assertTrue(WhyPage.ROWS.all { it.wrenchGood })
        assertTrue(WhyPage.ROWS.all { it.wrench.isNotBlank() && it.brave.isNotBlank() && it.chrome.isNotBlank() && it.edge.isNotBlank() && it.firefox.isNotBlank() })
        assertTrue(WhyPage.SWITCH_STEPS.any { it.contains("bookmarks HTML") })
        assertTrue(WhyPage.SWITCH_STEPS.any { it.contains("CSV") })
    }
}
