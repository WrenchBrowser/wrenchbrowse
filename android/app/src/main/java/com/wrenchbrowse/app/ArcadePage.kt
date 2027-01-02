package com.wrenchbrowse.app

/**
 * Builds the self-contained Offline Arcade document for Android. The shared desktop HTML is
 * bundled as an asset; its local <script src="..."> tags are inlined so the page works with
 * loadDataWithBaseURL and a strict default-src 'none' CSP. No remote URLs are ever produced.
 */
object ArcadePage {
    const val THEME_MARKER = "<!--WB_THEME-->"

    fun safeInlineScript(code: String): String =
        code.replace("</script", "<\\/script").replace("<!--", "<\\!--")

    /** Replaces each `<script src="name"></script>` with an inline script. Returns "" if one is missing. */
    fun inlineScripts(html: String, scripts: Map<String, String>): String {
        for ((name, code) in scripts) {
            if (code.isEmpty() || !html.contains("<script src=\"$name\"></script>")) return ""
        }
        var out = html
        for ((name, code) in scripts) {
            val tag = "<script src=\"$name\"></script>"
            out = out.replace(tag, "<script>\n${safeInlineScript(code)}\n</script>")
        }
        // Every script tag in the bundled page must have been inlined; otherwise fail closed.
        if (out.contains("<script src=")) return ""
        return out
    }

    /** JSON for the appearance bootstrap; ids/hex are validated by [Appearance.normalize]. */
    fun appearanceBootstrap(appearance: Appearance): String {
        val a = Appearance.normalize(
            appearance.theme, appearance.accent, null, null, null, null, null, null,
        )
        return "window.__wbArcadeAppearance={theme:'${a.theme}',accent:'${a.accent}'};"
    }

    fun build(html: String, scripts: Map<String, String>, appearance: Appearance): String {
        val inlined = inlineScripts(html, scripts)
        if (inlined.isEmpty()) return ""
        val boot = "<script>${appearanceBootstrap(appearance)}</script>"
        return if (inlined.contains(THEME_MARKER)) {
            inlined.replace(THEME_MARKER, boot)
        } else {
            inlined.replace("</head>", "$boot\n</head>")
        }
    }
}
