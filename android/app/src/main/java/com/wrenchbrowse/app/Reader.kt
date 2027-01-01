package com.wrenchbrowse.app

import java.util.Locale

/** One plain-text block from an article. Type is one of p, h, q, li or pre. */
data class ReaderBlock(val type: String, val text: String)

/** A text-only article snapshot. HTML is never stored or rendered; only escaped text blocks are. */
data class ReaderArticle(
    val url: String,
    val title: String,
    val byline: String = "",
    val site: String = "",
    val excerpt: String = "",
    val blocks: List<ReaderBlock>,
)

/**
 * Pure helpers for Offline Reader Mode: the plain-text block model, size limits and the static
 * reader page. No Android dependencies, so everything here runs in plain JVM unit tests.
 */
object Reader {
    const val SCHEME_PREFIX = "wrenchbrowse-reader://"
    const val MIN_FONT = 15
    const val MAX_FONT = 28
    const val DEFAULT_FONT = 19
    const val MAX_SAVED = 200
    const val MAX_SAVED_CHARS = 8000000
    const val MAX_BLOCKS = 2000
    const val MAX_BLOCK_CHARS = 20000
    const val MAX_TOTAL_CHARS = 300000
    const val MAX_TITLE = 300
    const val MAX_BYLINE = 200
    const val MAX_SITE = 120
    const val MAX_EXCERPT = 500
    const val DEFAULT_THEME = "app"
    const val DEFAULT_FONT_FAMILY = "serif"
    const val DEFAULT_LINE_HEIGHT = 1.72f
    const val DEFAULT_WIDTH = 700
    const val MIN_LINE_HEIGHT = 1.35f
    const val MAX_LINE_HEIGHT = 2.2f
    const val MIN_WIDTH = 480
    const val MAX_WIDTH_PX = 960
    val THEMES = listOf("app", "dim", "sepia", "paper")
    val FONT_FAMILIES = listOf("serif", "sans", "mono")
    val WIDTHS = listOf(560, 700, 860)

    private val BLOCK_TYPES = setOf("p", "h", "q", "li", "pre")
    private val SPACES = Regex("[\\s\\u00A0]+")
    private val CONTROLS = Regex("[\\u0000-\\u0008\\u000B\\u000C\\u000E-\\u001F\\u007F]")
    private val LINE_TRAIL = Regex("[ \\t]+\\n")
    private val MANY_NEWLINES = Regex("\\n{3,}")

    fun clampFont(v: Int): Int = v.coerceIn(MIN_FONT, MAX_FONT)

    fun normalizeTheme(v: String?): String = if (v != null && v in THEMES) v else DEFAULT_THEME

    fun normalizeFont(v: String?): String = if (v != null && v in FONT_FAMILIES) v else DEFAULT_FONT_FAMILY

    fun normalizeLineHeight(v: Float): Float =
        if (v.isNaN()) DEFAULT_LINE_HEIGHT else v.coerceIn(MIN_LINE_HEIGHT, MAX_LINE_HEIGHT)

    fun normalizeWidth(v: Int): Int = v.coerceIn(MIN_WIDTH, MAX_WIDTH_PX)

    fun themeLabel(v: String): String = when (normalizeTheme(v)) {
        "dim" -> "Dim"
        "sepia" -> "Sepia"
        "paper" -> "Paper"
        else -> "Match app"
    }

    fun fontLabel(v: String): String = when (normalizeFont(v)) {
        "sans" -> "Sans serif"
        "mono" -> "Monospace"
        else -> "Serif"
    }

    fun lineHeightLabel(v: Float): String = when {
        v <= 1.55f -> "Tight"
        v >= 1.9f -> "Relaxed"
        else -> "Normal"
    }

    fun widthLabel(v: Int): String = when {
        v <= 620 -> "Narrow"
        v >= 800 -> "Wide"
        else -> "Normal"
    }

    fun clean(raw: String?, max: Int): String {
        if (raw.isNullOrEmpty() || max <= 0) return ""
        val s = SPACES.replace(CONTROLS.replace(raw.replace('\u00A0', ' '), ""), " ").trim()
        return if (s.length > max) s.substring(0, max).trimEnd() else s
    }

    fun cleanPre(raw: String?, max: Int): String {
        if (raw.isNullOrEmpty() || max <= 0) return ""
        var s = raw.replace("\r\n", "\n").replace('\r', '\n')
        s = CONTROLS.replace(s, "")
        s = MANY_NEWLINES.replace(LINE_TRAIL.replace(s, "\n"), "\n\n").trim()
        return if (s.length > max) s.substring(0, max).trimEnd() else s
    }

    fun normalizeBlocks(raw: List<ReaderBlock>): List<ReaderBlock> {
        val out = ArrayList<ReaderBlock>()
        var total = 0
        for (b in raw) {
            if (out.size >= MAX_BLOCKS || total >= MAX_TOTAL_CHARS) break
            val type = b.type.trim().lowercase(Locale.ROOT)
            if (type !in BLOCK_TYPES) continue
            val room = minOf(MAX_BLOCK_CHARS, MAX_TOTAL_CHARS - total)
            val text = if (type == "pre") cleanPre(b.text, room) else clean(b.text, room)
            if (text.isEmpty()) continue
            out.add(ReaderBlock(type, text))
            total += text.length
        }
        return out
    }

    /** Returns a sanitized article, or null when there is no usable http(s) URL or text. */
    fun normalizeArticle(
        url: String?,
        title: String?,
        byline: String?,
        site: String?,
        excerpt: String?,
        blocks: List<ReaderBlock>,
        fallbackTitle: String? = null,
    ): ReaderArticle? {
        val u = url?.trim().orEmpty()
        if (!BrowserUtils.isWebUrl(u) || u.length > 4096) return null
        var cleanBlocks = normalizeBlocks(blocks)
        if (cleanBlocks.isEmpty()) return null
        val host = BrowserUtils.hostFromUrl(u).removePrefix("www.")
        val t = clean(title, MAX_TITLE)
            .ifBlank { clean(fallbackTitle, MAX_TITLE) }
            .ifBlank { host }
            .ifBlank { u }
        if (cleanBlocks[0].type == "h" && cleanBlocks[0].text == t) {
            cleanBlocks = cleanBlocks.drop(1)
            if (cleanBlocks.isEmpty()) return null
        }
        val by = clean(byline, MAX_BYLINE)
        val st = clean(site, MAX_SITE).ifBlank { host }
        val ex = clean(excerpt, MAX_EXCERPT).ifBlank { clean(cleanBlocks[0].text, MAX_EXCERPT) }
        return ReaderArticle(u, t, by, st, ex, cleanBlocks)
    }

    fun chars(article: ReaderArticle): Int {
        var n = 0
        for (b in article.blocks) n += b.text.length
        return n
    }

    fun escapeHtml(raw: String?): String {
        val s = raw ?: return ""
        val sb = StringBuilder(s.length + 16)
        for (ch in s) {
            when (ch) {
                '&' -> sb.append("&amp;")
                '<' -> sb.append("&lt;")
                '>' -> sb.append("&gt;")
                '"' -> sb.append("&quot;")
                '\'' -> sb.append("&#39;")
                else -> sb.append(ch)
            }
        }
        return sb.toString()
    }

    data class RenderOptions(
        val live: Boolean,
        val privateMode: Boolean,
        val saved: Boolean,
        val fontSize: Int = DEFAULT_FONT,
        val theme: String = Appearance.DEFAULTS.theme,
        val accent: String = Appearance.DEFAULTS.accent,
        val readerTheme: String = DEFAULT_THEME,
        val font: String = DEFAULT_FONT_FAMILY,
        val lineHeight: Float = DEFAULT_LINE_HEIGHT,
        val width: Int = DEFAULT_WIDTH,
    )

    /**
     * Builds the reader document. Every article field is HTML-escaped and the page allows no
     * scripts, images or network requests; its only links are local wrenchbrowse-reader:// actions.
     */
    fun renderHtml(article: ReaderArticle, opts: RenderOptions): String {
        val size = clampFont(opts.fontSize)
        val p = Palette(Appearance.normalize(opts.theme, opts.accent, null, null, null))
        val rTheme = normalizeTheme(opts.readerTheme)
        val rFont = normalizeFont(opts.font)
        val lineHeight = normalizeLineHeight(opts.lineHeight)
        val maxWidth = normalizeWidth(opts.width)
        val style = readerStyle(rTheme, p)
        val family = when (rFont) {
            "sans" -> "system-ui, -apple-system, \"Segoe UI\", Roboto, sans-serif"
            "mono" -> "ui-monospace, \"SFMono-Regular\", Menlo, Consolas, monospace"
            else -> "Georgia, \"Noto Serif\", \"Droid Serif\", serif"
        }
        val lineStr = String.format(Locale.ROOT, "%.2f", lineHeight)
        val title = escapeHtml(article.title.ifBlank { "Reader" })

        val meta = StringBuilder()
        fun addMeta(text: String, cls: String = "") {
            if (text.isEmpty()) return
            if (meta.isNotEmpty()) meta.append("<span class=\"dot\">·</span>")
            if (cls.isEmpty()) meta.append(escapeHtml(text))
            else meta.append("<span class=\"").append(cls).append("\">").append(escapeHtml(text)).append("</span>")
        }
        addMeta(article.byline)
        addMeta(article.site)
        if (!opts.live || opts.saved) addMeta("Saved offline", "saved")

        val bar = StringBuilder()
        if (opts.live) bar.append("<a class=\"btn\" href=\"${SCHEME_PREFIX}exit\">← Page</a>")
        else bar.append("<a class=\"btn\" href=\"${SCHEME_PREFIX}exit\">← Close</a>")
        if (!opts.live) bar.append("<span class=\"pill\">Saved article</span>")
        if (opts.privateMode) {
            bar.append("<span class=\"note\">Private tab · not saved</span>")
        } else if (opts.saved) {
            bar.append("<span class=\"pill\">Saved ✓</span>")
        } else {
            bar.append("<a class=\"btn primary\" href=\"${SCHEME_PREFIX}save\">Save offline</a>")
        }
        bar.append("<span class=\"spacer\"></span>")
        bar.append("<a class=\"btn small\" href=\"${SCHEME_PREFIX}smaller\" aria-label=\"Smaller text\">A−</a>")
        bar.append("<a class=\"btn small\" href=\"${SCHEME_PREFIX}larger\" aria-label=\"Larger text\">A+</a>")

        val body = StringBuilder()
        var inList = false
        for (b in article.blocks) {
            if (b.type == "li") {
                if (!inList) {
                    body.append("<ul>")
                    inList = true
                }
                body.append("<li>").append(escapeHtml(b.text)).append("</li>")
                continue
            }
            if (inList) {
                body.append("</ul>")
                inList = false
            }
            when (b.type) {
                "h" -> body.append("<h2>").append(escapeHtml(b.text)).append("</h2>")
                "q" -> body.append("<blockquote>").append(escapeHtml(b.text)).append("</blockquote>")
                "pre" -> body.append("<pre>").append(escapeHtml(b.text)).append("</pre>")
                else -> body.append("<p>").append(escapeHtml(b.text)).append("</p>")
            }
        }
        if (inList) body.append("</ul>")

        return """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src 'none'; form-action 'none'; base-uri 'none'">
<title>$title — WrenchBrowse Reader</title>
<style>
  :root { color-scheme: ${style.scheme}; --bg:${style.bg}; --surface:${style.surface}; --surface2:${style.surface2}; --line:${style.line}; --text:${style.text}; --muted:${style.muted}; --accent:${style.accent}; --soft:${style.soft}; --accent-ink:${style.accentInk}; --accent-border:${style.accentBorder}; --bar-bg:${style.barBg}; --quote:${style.quote}; --pre:${style.pre}; }
  * { box-sizing: border-box; }
  html, body { margin: 0; background: var(--bg); color: var(--text); }
  body { font: 15px/1.4 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; -webkit-text-size-adjust: 100%; }
  .bar { position: sticky; top: 0; z-index: 2; display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: 7px 10px; background: var(--bar-bg); border-bottom: 1px solid var(--line); }
  .bar .spacer { flex: 1; }
  .btn { display: inline-block; padding: 5px 10px; border: 1px solid var(--line); border-radius: 8px; background: var(--surface2); color: var(--text); text-decoration: none; font-size: 13px; font-weight: 600; line-height: 1.4; }
  .btn:active { opacity: .75; }
  .btn.primary { background: var(--accent); border-color: var(--accent); color: var(--accent-ink); }
  .btn.small { padding: 5px 9px; }
  .pill { color: var(--soft); font-size: 12px; font-weight: 600; padding: 4px 8px; border: 1px solid var(--accent-border); border-radius: 999px; }
  .note { color: var(--soft); font-size: 12px; font-weight: 600; }
  .page { max-width: ${maxWidth}px; margin: 0 auto; padding: 22px 18px 64px; }
  h1 { margin: 0 0 10px; font: 700 27px/1.24 $family; letter-spacing: -.01em; overflow-wrap: break-word; }
  .meta { color: var(--muted); font-size: 12.5px; margin-bottom: 20px; overflow-wrap: break-word; }
  .meta .dot { padding: 0 5px; opacity: .6; }
  .meta .saved { color: var(--soft); }
  .article { font: ${size}px/$lineStr $family; overflow-wrap: break-word; }
  .article p { margin: 0 0 1.05em; white-space: pre-wrap; }
  .article h2 { margin: 1.6em 0 .55em; font-size: 1.28em; line-height: 1.3; font-family: $family; }
  .article blockquote { margin: 1.2em 0; padding: .1em 0 .1em 1.05em; border-left: 3px solid var(--accent); color: var(--quote); font-style: italic; white-space: pre-wrap; }
  .article ul { margin: 0 0 1.15em; padding-left: 1.35em; }
  .article li { margin: 0 0 .45em; white-space: pre-wrap; }
  .article pre { margin: 0 0 1.15em; padding: 10px 12px; overflow-x: auto; border: 1px solid var(--line); border-radius: 10px; background: var(--surface); font: .76em/1.55 ui-monospace, monospace; white-space: pre; color: var(--pre); }
  .foot { margin-top: 36px; padding-top: 12px; border-top: 1px solid var(--line); color: var(--muted); font-size: 12px; overflow-wrap: anywhere; }
  .foot .url { margin-top: 4px; }
</style>
</head>
<body>
<div class="bar">$bar</div>
<div class="page">
  <h1>$title</h1>
  <div class="meta">$meta</div>
  <div class="article">$body</div>
  <div class="foot">
    <div>WrenchBrowse Reader · text only · no scripts, ads or trackers</div>
    <div class="url">${escapeHtml(article.url)}</div>
  </div>
</div>
</body>
</html>
"""
    }

    private data class ReaderStyle(
        val scheme: String,
        val bg: String,
        val surface: String,
        val surface2: String,
        val line: String,
        val text: String,
        val muted: String,
        val accent: String,
        val soft: String,
        val accentInk: String,
        val accentBorder: String,
        val barBg: String,
        val quote: String,
        val pre: String,
    )

    private fun readerStyle(readerTheme: String, p: Palette): ReaderStyle {
        val accent = p.accent
        return when (readerTheme) {
            "dim" -> {
                val bg = "#17171b"
                val surface = "#222228"
                val surface2 = "#2c2c34"
                val line = "#3a3a45"
                ReaderStyle(
                    scheme = "dark", bg = bg, surface = surface, surface2 = surface2, line = line,
                    text = "#d6d6dc", muted = "#9c9ca8", accent = accent,
                    soft = ColorMath.mix(accent, "#ffffff", 0.45),
                    accentInk = ColorMath.contrastInk(accent),
                    accentBorder = ColorMath.mix(line, accent, 0.45),
                    barBg = ColorMath.rgba(surface, 0.97), quote = "#e4e0f0", pre = "#d6d6dc",
                )
            }
            "sepia" -> {
                val bg = "#f5ecd9"
                val surface = "#ede1c8"
                val surface2 = "#e5d7b8"
                val line = "#d5c49e"
                val ink = ColorMath.mix(accent, "#000000", 0.35)
                ReaderStyle(
                    scheme = "light", bg = bg, surface = surface, surface2 = surface2, line = line,
                    text = "#3a2e1e", muted = "#7a684c", accent = accent,
                    soft = ColorMath.mix(ink, "#000000", 0.15),
                    accentInk = ColorMath.contrastInk(accent),
                    accentBorder = ColorMath.mix(line, accent, 0.45),
                    barBg = ColorMath.rgba(surface, 0.97), quote = "#4a3a24", pre = "#3a2e1e",
                )
            }
            "paper" -> {
                val bg = "#ffffff"
                val surface = "#f7f7f5"
                val surface2 = "#efefec"
                val line = "#dcdcd6"
                val ink = ColorMath.mix(accent, "#000000", 0.3)
                ReaderStyle(
                    scheme = "light", bg = bg, surface = surface, surface2 = surface2, line = line,
                    text = "#1c1c1e", muted = "#64646a", accent = accent,
                    soft = ink,
                    accentInk = ColorMath.contrastInk(accent),
                    accentBorder = ColorMath.mix(line, accent, 0.45),
                    barBg = ColorMath.rgba(surface, 0.97), quote = "#2a2a2e", pre = "#1c1c1e",
                )
            }
            else -> ReaderStyle(
                scheme = p.scheme, bg = p.startBg, surface = p.startSurface, surface2 = p.startSurface2,
                line = p.startLine, text = p.text, muted = p.startMuted, accent = p.accent,
                soft = p.accentSoft, accentInk = p.accentInk, accentBorder = p.accentBorder,
                barBg = p.readerBarBg, quote = p.quoteColor, pre = p.preColor,
            )
        }
    }
}
