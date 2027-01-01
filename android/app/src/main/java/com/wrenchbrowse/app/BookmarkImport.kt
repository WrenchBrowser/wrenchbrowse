package com.wrenchbrowse.app

import java.util.Locale

data class ImportedBookmark(val url: String, val title: String)

/**
 * Reads bookmarks from a Netscape bookmark HTML export (the format Chrome, Edge, Brave, Firefox
 * and Vivaldi produce). Pure Kotlin so it runs in plain JVM unit tests; no network or file access.
 */
object BookmarkImport {
    const val MAX_BOOKMARKS = 10000
    private val ANCHOR = Regex(
        "<a\\s[^>]*?href\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)'|([^\\s>]+))[^>]*>(.*?)</a\\s*>",
        setOf(RegexOption.IGNORE_CASE, RegexOption.DOT_MATCHES_ALL),
    )
    private val TAGS = Regex("<[^>]*>")
    private val NUM_DEC = Regex("&#(\\d{1,7});")
    private val NUM_HEX = Regex("&#[xX]([0-9a-fA-F]{1,6});")
    private val NAMED = mapOf(
        "amp" to "&", "lt" to "<", "gt" to ">", "quot" to "\"", "apos" to "'", "nbsp" to " ",
        "ndash" to "\u2013", "mdash" to "\u2014", "hellip" to "\u2026",
    )

    fun decodeEntities(raw: String): String {
        var s = NUM_HEX.replace(raw) { m ->
            val cp = m.groupValues[1].toIntOrNull(16)
            if (cp != null && cp > 0 && cp <= 0x10FFFF) String(Character.toChars(cp)) else m.value
        }
        s = NUM_DEC.replace(s) { m ->
            val cp = m.groupValues[1].toIntOrNull()
            if (cp != null && cp > 0 && cp <= 0x10FFFF) String(Character.toChars(cp)) else m.value
        }
        s = Regex("&([a-zA-Z]{2,8});").replace(s) { m ->
            NAMED[m.groupValues[1].lowercase(Locale.ROOT)] ?: m.value
        }
        return s
    }

    fun parse(html: String): List<ImportedBookmark> {
        val out = ArrayList<ImportedBookmark>()
        val seen = HashSet<String>()
        for (m in ANCHOR.findAll(html)) {
            if (out.size >= MAX_BOOKMARKS) break
            val rawUrl = (m.groupValues[1].ifEmpty { m.groupValues[2] }).ifEmpty { m.groupValues[3] }
            val url = decodeEntities(rawUrl).trim()
            if (!VaultModel.isHttpUrl(url) || url.length > 4096) continue
            if (!seen.add(url)) continue
            val title = decodeEntities(TAGS.replace(m.groupValues[4], " ")).replace(Regex("\\s+"), " ").trim().take(300)
            out.add(ImportedBookmark(url, title.ifEmpty { BrowserUtils.displayUrl(url).ifBlank { url } }))
        }
        return out
    }
}
