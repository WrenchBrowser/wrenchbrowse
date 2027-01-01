package com.wrenchbrowse.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class BookmarkImportTest {
    @Test
    fun decodeEntitiesHandlesNamedDecimalAndHex() {
        assertEquals("Tom & Jerry <3 \"quoted\" 'single'", BookmarkImport.decodeEntities("Tom &amp; Jerry &lt;3 &quot;quoted&quot; &apos;single&apos;"))
        assertEquals("Café — ok…", BookmarkImport.decodeEntities("Caf&#233; &#x2014; ok&hellip;"))
        assertEquals("A B", BookmarkImport.decodeEntities("A&nbsp;B"))
        assertEquals("&unknown; &#xZZ;", BookmarkImport.decodeEntities("&unknown; &#xZZ;"))
        assertEquals("plain", BookmarkImport.decodeEntities("plain"))
    }

    @Test
    fun parsesNetscapeExportWithTitlesAndFiltersUnsafeLinks() {
        val html = """
            <!DOCTYPE NETSCAPE-Bookmark-file-1>
            <META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">
            <TITLE>Bookmarks</TITLE>
            <H1>Bookmarks</H1>
            <DL><p>
                <DT><A HREF="https://example.com/a?x=1&amp;y=2" ADD_DATE="1700000000" ICON="data:image/png;base64,AAA">Example &amp; Co</A>
                <DT><A HREF='https://single.test/'>Single <b>Quotes</b></A>
                <DT><A HREF="http://plain.test/path">  Spaced
                    title   here </A>
                <DD>A description that should not be part of the title
                <DT><A HREF="javascript:alert(1)">Bad JS</A>
                <DT><A HREF="file:///C:/secrets.txt">Local file</A>
                <DT><A HREF="data:text/html,hi">Data</A>
                <DT><A HREF="https://example.com/a?x=1&amp;y=2">Duplicate</A>
                <DT><A HREF="https://no-title.test/">   </A>
            </DL><p>
        """.trimIndent()
        val list = BookmarkImport.parse(html)
        assertEquals(listOf("https://example.com/a?x=1&y=2", "https://single.test/", "http://plain.test/path", "https://no-title.test/"), list.map { it.url })
        assertEquals("Example & Co", list[0].title)
        assertEquals("Single Quotes", list[1].title)
        assertEquals("Spaced title here", list[2].title)
        assertEquals("no-title.test", list[3].title)
    }

    @Test
    fun emptyInputAndNoAnchorsReturnEmpty() {
        assertTrue(BookmarkImport.parse("").isEmpty())
        assertTrue(BookmarkImport.parse("<html><body><p>hello</p></body></html>").isEmpty())
        assertTrue(BookmarkImport.parse("<a href=\"ftp://x\">x</a><a href=\"mailto:a@b.c\">mail</a>").isEmpty())
        // Nothing is parsed when the href attribute is missing.
        assertTrue(BookmarkImport.parse("<a name=\"top\">Top</a>").isEmpty())
    }

    @Test
    fun titlesAreCappedAndLongUrlsAreSkipped() {
        val longTitle = "T".repeat(500)
        val longUrl = "https://long.test/" + "a".repeat(5000)
        val list = BookmarkImport.parse("<a href=\"https://ok.test/\">$longTitle</a><a href=\"$longUrl\">Long</a>")
        assertEquals(1, list.size)
        assertEquals(300, list[0].title.length)
        assertFalse(list[0].title.contains("<"))
    }
}
