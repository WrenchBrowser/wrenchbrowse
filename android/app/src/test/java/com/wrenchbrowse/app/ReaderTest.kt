package com.wrenchbrowse.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ReaderTest {
    private val sample = ReaderArticle(
        url = "https://example.com/story",
        title = "A Story",
        byline = "By Ada",
        site = "Example News",
        excerpt = "Short summary",
        blocks = listOf(
            ReaderBlock("p", "First paragraph."),
            ReaderBlock("q", "A quoted line."),
            ReaderBlock("li", "First item"),
            ReaderBlock("li", "Second item"),
            ReaderBlock("pre", "code line 1\n  code line 2"),
        ),
    )

    @Test
    fun blocksAreSanitizedAndCapped() {
        val blocks = Reader.normalizeBlocks(
            listOf(
                ReaderBlock("p", "  Hello\u00A0  world \n again  "),
                ReaderBlock("script", "alert(1)"),
                ReaderBlock("p", "   "),
                ReaderBlock("pre", "a\r\n  b  \r\n\r\n\r\n\r\nc"),
                ReaderBlock("h", "Heading"),
            )
        )
        assertEquals(listOf("p", "pre", "h"), blocks.map { it.type })
        assertEquals("Hello world again", blocks[0].text)
        assertEquals("a\n  b\n\nc", blocks[1].text)
        assertEquals("Heading", blocks[2].text)

        val huge = "x".repeat(Reader.MAX_BLOCK_CHARS + 1000)
        val many = List(Reader.MAX_BLOCKS + 20) { ReaderBlock("p", huge) }
        val capped = Reader.normalizeBlocks(many)
        assertEquals(Reader.MAX_TOTAL_CHARS, capped.sumOf { it.text.length })
        assertEquals(Reader.MAX_TOTAL_CHARS / Reader.MAX_BLOCK_CHARS, capped.size)
        assertTrue(capped.size <= Reader.MAX_BLOCKS)
    }

    @Test
    fun articleNormalizationDropsDuplicateHeadingAndRejectsBadInput() {
        val a = Reader.normalizeArticle(
            url = "https://www.example.com/story",
            title = "  A   Story ",
            byline = " By  Ada ",
            site = "",
            excerpt = "",
            blocks = listOf(ReaderBlock("h", "A Story"), ReaderBlock("p", "Body text.")),
        )
        assertNotNull(a)
        assertEquals("A Story", a!!.title)
        assertEquals("By Ada", a.byline)
        assertEquals("example.com", a.site)
        assertEquals("Body text.", a.excerpt)
        assertEquals(listOf("p"), a.blocks.map { it.type })

        assertNull(Reader.normalizeArticle("javascript:alert(1)", "x", "", "", "", listOf(ReaderBlock("p", "x"))))
        assertNull(Reader.normalizeArticle("file:///C:/secret.txt", "x", "", "", "", listOf(ReaderBlock("p", "x"))))
        assertNull(Reader.normalizeArticle("https://example.com", "x", "", "", "", emptyList()))
        assertNull(Reader.normalizeArticle("https://example.com", "Only title", "", "", "", listOf(ReaderBlock("h", "Only title"))))

        val fallback = Reader.normalizeArticle(
            url = "https://example.com/path",
            title = "",
            byline = "",
            site = "",
            excerpt = "",
            blocks = listOf(ReaderBlock("p", "Body.")),
            fallbackTitle = "Fallback title",
        )
        assertEquals("Fallback title", fallback!!.title)
        assertEquals("example.com", fallback.site)
    }

    @Test
    fun htmlIsStrictlyEscapedAndScriptFree() {
        assertEquals("&lt;b&gt;&amp;&quot;&#39;&lt;/b&gt;", Reader.escapeHtml("<b>&\"'</b>"))
        val hostile = ReaderArticle(
            url = "https://evil.example/?a=1&b=2",
            title = "<script>alert('title')</script>",
            byline = "<img src=x onerror=alert(1)>",
            site = "Site & \"Co\"",
            excerpt = "",
            blocks = listOf(
                ReaderBlock("p", "<script>alert('body')</script>"),
                ReaderBlock("h", "Heading <b>bold</b>"),
                ReaderBlock("q", "Quote > here"),
                ReaderBlock("li", "Item <one>"),
                ReaderBlock("li", "Item two"),
                ReaderBlock("pre", "if (a < b) {\n  x = \"&\";\n}"),
            ),
        )
        val html = Reader.renderHtml(hostile, Reader.RenderOptions(live = true, privateMode = false, saved = false, fontSize = 19))
        assertFalse(html.contains("<script"))
        assertFalse(html.contains("<img"))
        assertFalse(html.contains("<b>bold</b>"))
        assertTrue(html.contains("&lt;script&gt;alert(&#39;body&#39;)&lt;/script&gt;"))
        assertTrue(html.contains("&lt;script&gt;alert(&#39;title&#39;)&lt;/script&gt;"))
        assertTrue(html.contains("&lt;img src=x onerror=alert(1)&gt;"))
        assertTrue(html.contains("&lt;h2&gt;") || html.contains("<h2>Heading &lt;b&gt;bold&lt;/b&gt;</h2>"))
        assertTrue(html.contains("<blockquote>Quote &gt; here</blockquote>"))
        assertTrue(html.contains("<ul><li>Item &lt;one&gt;</li><li>Item two</li></ul>"))
        assertTrue(html.contains("<pre>if (a &lt; b) {\n  x = &quot;&amp;&quot;;\n}</pre>"))
        assertTrue(html.contains("default-src 'none'"))
        assertFalse(html.contains("script-src"))
    }

    @Test
    fun readerActionsAndPrivateRestrictions() {
        val live = Reader.renderHtml(sample, Reader.RenderOptions(live = true, privateMode = false, saved = false))
        assertTrue(live.contains("wrenchbrowse-reader://save"))
        assertTrue(live.contains("wrenchbrowse-reader://exit"))
        assertTrue(live.contains("wrenchbrowse-reader://smaller"))
        assertTrue(live.contains("wrenchbrowse-reader://larger"))
        assertTrue(live.contains("← Page"))
        assertFalse(live.contains("Saved offline"))

        val saved = Reader.renderHtml(sample, Reader.RenderOptions(live = true, privateMode = false, saved = true))
        assertFalse(saved.contains("wrenchbrowse-reader://save"))
        assertTrue(saved.contains("Saved ✓"))
        assertTrue(saved.contains("Saved offline"))

        val priv = Reader.renderHtml(sample, Reader.RenderOptions(live = true, privateMode = true, saved = false))
        assertFalse(priv.contains("wrenchbrowse-reader://save"))
        assertTrue(priv.contains("Private tab · not saved"))

        val archived = Reader.renderHtml(sample, Reader.RenderOptions(live = false, privateMode = false, saved = true))
        assertTrue(archived.contains("← Close"))
        assertTrue(archived.contains("Saved article"))
        assertFalse(archived.contains("wrenchbrowse-reader://save"))

        // No live page or saved article may ever offer the save action from private mode.
        val privArchived = Reader.renderHtml(sample, Reader.RenderOptions(live = false, privateMode = true, saved = true))
        assertFalse(privArchived.contains("wrenchbrowse-reader://save"))
    }

    @Test
    fun fontSizeIsClampedAndChangesBodyStyle() {
        assertEquals(Reader.MIN_FONT, Reader.clampFont(1))
        assertEquals(Reader.MAX_FONT, Reader.clampFont(999))
        assertEquals(Reader.DEFAULT_FONT, Reader.clampFont(Reader.DEFAULT_FONT))
        val small = Reader.renderHtml(sample, Reader.RenderOptions(live = true, privateMode = false, saved = false, fontSize = 15))
        val large = Reader.renderHtml(sample, Reader.RenderOptions(live = true, privateMode = false, saved = false, fontSize = 28))
        assertTrue(small.contains(".article { font: 15px/1.72"))
        assertTrue(large.contains(".article { font: 28px/1.72"))
    }
}
