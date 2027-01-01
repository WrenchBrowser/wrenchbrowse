package com.wrenchbrowse.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class CsvGuideTest {
    @Test
    fun listsAllSupportedBrowsersWithAccurateMobileExportFlags() {
        assertTrue(CsvGuide.coversAllSupportedBrowsers())
        assertEquals(6, CsvGuide.BROWSERS.size)
        assertEquals(listOf("chrome", "brave", "edge", "firefox", "vivaldi", "opera"), CsvGuide.BROWSERS.map { it.id })
        for (id in listOf("chrome", "brave")) {
            val b = CsvGuide.browser(id)
            assertNotNull(b)
            assertTrue("$id should export on Android", b!!.mobileExport)
            assertTrue(b.steps.isNotEmpty())
            assertTrue(b.summary.isNotBlank())
        }
        for (id in listOf("edge", "firefox", "vivaldi", "opera")) {
            val b = CsvGuide.browser(id)
            assertNotNull(b)
            assertFalse("$id has no Android export", b!!.mobileExport)
            assertTrue(b.steps.isNotEmpty())
        }
        assertNull(CsvGuide.browser("netscape"))
    }

    @Test
    fun plainTextExplainsWarningStepsAndCleanup() {
        val text = CsvGuide.plainText()
        assertTrue(text.contains("NOT encrypted"))
        assertTrue(text.contains("delete the CSV", ignoreCase = true))
        assertTrue(text.contains("Import CSV"))
        assertTrue(text.contains("Downloads"))
        for (b in CsvGuide.BROWSERS) {
            assertTrue("missing ${b.name}", text.contains(b.name))
            assertTrue(text.contains(b.summary))
            for (s in b.steps) assertTrue(text.contains(s.detail))
        }
        assertTrue(text.contains("Chrome (on this phone)"))
        assertTrue(text.contains("Brave (on this phone)"))
        assertTrue(text.contains("Microsoft Edge (desktop only)"))
        assertTrue(text.contains("Mozilla Firefox (desktop only)"))
        assertTrue(text.contains("Vivaldi (desktop only)"))
        assertTrue(text.contains("Opera (desktop only)"))
        assertEquals(5, CsvGuide.IMPORT_STEPS.size)
        assertEquals(3, CsvGuide.NOTES.size)
        assertTrue(text.endsWith("\n"))
    }
}
