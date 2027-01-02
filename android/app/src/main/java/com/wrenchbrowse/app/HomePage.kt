package com.wrenchbrowse.app

import org.json.JSONObject

/** Local new-tab page (rendered with loadDataWithBaseURL; loads no remote assets and makes no network calls). */
object HomePage {
    private fun esc(s: String): String = s
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace("\"", "&quot;")
        .replace("'", "&#39;")

    private val BG_DATA_URL = Regex("^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$")
    private const val MAX_BG_DATA_URL = 9 * 1024 * 1024

    /** Only local, well-formed image data URLs are ever embedded in the New Tab page. */
    fun safeBackgroundDataUrl(url: String?): String? {
        val s = url?.trim() ?: return null
        if (s.length > MAX_BG_DATA_URL || !BG_DATA_URL.matches(s)) return null
        return s
    }

    fun build(
        engine: SearchEngine,
        bookmarks: List<Bookmark>,
        privateMode: Boolean = false,
        appearance: Appearance = Appearance.DEFAULTS,
        bgImageDataUrl: String? = null,
    ): String {
        val p = Palette(appearance)
        val bgImage = if (appearance.ntBackground == "image") safeBackgroundDataUrl(bgImageDataUrl) else null
        val bgPreset = if (bgImage == null && appearance.ntBackground in Appearance.NT_PRESETS && appearance.ntBackground != "theme") {
            appearance.ntBackground
        } else ""
        val bodyClass = when {
            bgImage != null -> " class=\"nt-image${if (p.dark) "" else " light-bg"}\""
            bgPreset.isNotEmpty() -> " class=\"nt-$bgPreset\""
            else -> ""
        }
        val imageRule = if (bgImage != null) "\n  body.nt-image::before { background-image: url(\"$bgImage\"); }" else ""
        val engineName = JSONObject.quote(engine.name)
        val searchUrl = JSONObject.quote(engine.url)
        // A private new-tab page stays plain: no history, no bookmark tiles, clear private notice.
        val minimal = appearance.ntMinimal
        val showLinks = !privateMode && appearance.ntLinks
        val showClock = appearance.ntClock && !minimal
        val showSearch = appearance.ntSearch && !minimal
        val tiles = if (showLinks) bookmarks.filter { BrowserUtils.isWebUrl(it.url) }.take(6).joinToString("") { b ->
            val title = b.title.ifBlank { BrowserUtils.displayUrl(b.url) }
            val letter = title.trim().take(1).uppercase().ifBlank { "•" }
            """<a class="tile" href="${esc(b.url)}"><span class="ico">${esc(letter)}</span><span class="lbl">${esc(title)}</span></a>"""
        } else ""
        val tilesHtml = when {
            !showLinks -> ""
            tiles.isEmpty() -> if (minimal) "" else """<div class="hint">Bookmark pages and they'll show up here.</div>"""
            else -> """<div class="tiles">$tiles</div>"""
        }
        val pageTitle = if (privateMode) "Private Tab" else "New Tab"
        val privacyLabel = if (privateMode) "🕶 Private tab · not saved to history" else "No trackers on this page"
        val reduceClass = if (appearance.reduceMotion) " class=\"reduce\"" else ""
        val toggleCss = buildString {
            if (!showClock) append("\n  .clock { display: none; }")
            if (minimal) append("\n  .hero, .privacy { display: none; }")
            if (!showSearch) append("\n  .search, .engine { display: none; }")
        }
        return """<!doctype html>
<html lang="en"$reduceClass>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; base-uri 'none'">
<title>$pageTitle</title>
<style>
  :root { color-scheme: ${p.scheme}; --bg:${p.startBg}; --surface:${p.startSurface}; --line:${p.startLine}; --text:${p.text}; --muted:${p.startMuted}; --accent:${p.accent}; --soft:${p.accentSoft}; --accent-ink:${p.accentInk}; --glow:${p.homeGlow}; --glow-mid:${p.homeGlowMid}; --ring:${p.homeRing}; --wrench-glow:${p.wrenchGlow}; --tile-1:${p.tileGrad1}; --tile-2:${p.tileGrad2}; --tile-border:${p.tileBorder}; --title-top:${p.titleTop}; --title-end:${p.titleEnd}; --pill-bg:${p.homePillBg}; --pill-border:${p.homePillBorder}; --foot-strong:${p.footStrong}; --icon-shadow:${p.iconShadow}; }
  * { box-sizing: border-box; }
  html, body { min-height: 100%; margin: 0; }
  body { position: relative; background: var(--bg); color: var(--text); font: 15px/1.4 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
    min-height: 100vh; display: flex; flex-direction: column; align-items: center; justify-content: center;
    padding: 64px 18px 26px; }
  body::before { content: ""; position: fixed; inset: 0; z-index: 0; pointer-events: none; display: none; }
  body.nt-aurora::before { display: block; background:
    radial-gradient(900px 600px at 12% 8%, rgba(139, 92, 246, .38), transparent 62%),
    radial-gradient(820px 540px at 88% 14%, rgba(20, 184, 166, .30), transparent 62%),
    radial-gradient(760px 620px at 50% 104%, rgba(236, 72, 153, .24), transparent 64%); }
  body.nt-sunset::before { display: block; background:
    radial-gradient(900px 620px at 15% 12%, rgba(249, 115, 22, .40), transparent 62%),
    radial-gradient(860px 560px at 86% 18%, rgba(244, 63, 94, .34), transparent 62%),
    radial-gradient(760px 600px at 50% 100%, rgba(245, 158, 11, .26), transparent 64%); }
  body.nt-ocean::before { display: block; background:
    radial-gradient(900px 620px at 14% 10%, rgba(59, 130, 246, .40), transparent 62%),
    radial-gradient(860px 560px at 86% 18%, rgba(20, 184, 166, .32), transparent 62%),
    radial-gradient(760px 600px at 50% 100%, rgba(99, 102, 241, .26), transparent 64%); }
  body.nt-forest::before { display: block; background:
    radial-gradient(900px 620px at 14% 10%, rgba(34, 197, 94, .36), transparent 62%),
    radial-gradient(860px 560px at 86% 18%, rgba(132, 204, 22, .26), transparent 62%),
    radial-gradient(760px 600px at 50% 100%, rgba(16, 185, 129, .24), transparent 64%); }
  body.nt-image::before { display: block; background-position: center; background-size: cover; background-repeat: no-repeat; }$imageRule
  body.nt-image::after { content: ""; position: fixed; inset: 0; z-index: 0; pointer-events: none;
    background: linear-gradient(180deg, rgba(8, 6, 14, .34), rgba(8, 6, 14, .52)); }
  body.nt-image.light-bg::after { background: linear-gradient(180deg, rgba(255, 255, 255, .30), rgba(255, 255, 255, .46)); }
  .clock { position: absolute; top: 18px; left: 20px; z-index: 2; }$toggleCss
  .clock strong { display: block; font-size: 26px; font-weight: 600; font-variant-numeric: tabular-nums; letter-spacing: -.01em; }
  .clock span { font-size: 12px; color: var(--muted); }
  .hero { position: relative; display: flex; flex-direction: column; align-items: center; gap: 11px; isolation: isolate; width: 100%; }
  .glow { position: absolute; left: 50%; top: 38%; z-index: -1; pointer-events: none; width: min(430px, 95vw); height: min(430px, 95vw);
    transform: translate(-50%, -50%); background: radial-gradient(circle, var(--glow) 0%, var(--glow-mid) 40%, transparent 68%); filter: blur(8px); }
  .wrench { width: 66px; height: 66px; filter: drop-shadow(0 0 12px var(--wrench-glow)); }
  h1 { margin: 0; font-size: 31px; font-weight: 700; letter-spacing: .2px;
    background: linear-gradient(180deg, var(--title-top), var(--title-end)); -webkit-background-clip: text; background-clip: text; color: transparent; }
  .search { display: flex; align-items: center; gap: 4px; width: min(560px, 100%); height: 50px; padding: 0 5px 0 4px;
    background: var(--surface); border: 1px solid var(--line); border-radius: 25px; margin-top: 6px; }
  .search:focus-within { border-color: var(--accent); box-shadow: 0 0 0 3px var(--ring); }
  .search input { flex: 1; min-width: 0; height: 100%; padding: 0 12px 0 16px; background: transparent; border: 0; outline: 0; color: var(--text); font-size: 16px; }
  .search input::placeholder { color: var(--muted); }
  .search button { width: 40px; height: 40px; flex: none; border: 0; border-radius: 50%; background: var(--accent); color: var(--accent-ink); font-size: 20px; font-weight: 700; }
  .engine { width: min(560px, 100%); text-align: center; font-size: 11.5px; color: var(--muted); margin-top: 8px; }
  .tiles { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; max-width: 560px; margin-top: 26px; position: relative; z-index: 1; }
  .tile { width: 84px; display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 10px 4px 8px; border-radius: 14px;
    color: var(--muted); text-decoration: none; }
  .tile:active, .tile:hover { background: var(--surface); }
  .ico { width: 44px; height: 44px; display: grid; place-items: center; border-radius: 13px;
    background: linear-gradient(145deg, var(--tile-1), var(--tile-2)); border: 1px solid var(--tile-border); font-weight: 700; font-size: 18px; color: var(--soft); box-shadow: 0 4px 10px var(--icon-shadow); }
  .lbl { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 11.5px; }
  .hint { margin-top: 24px; font-size: 12.5px; color: var(--muted); text-align: center; position: relative; z-index: 1; }
  .privacy { display: inline-flex; align-items: center; gap: 7px; margin-top: 30px; padding: 7px 12px; position: relative; z-index: 1;
    background: var(--pill-bg); border: 1px solid var(--pill-border); border-radius: 999px; color: var(--soft); font-size: 12px; }
  .arcade { display: inline-flex; align-items: center; gap: 6px; margin-top: 10px; padding: 7px 12px; position: relative; z-index: 1;
    background: var(--pill-bg); border: 1px solid var(--pill-border); border-radius: 999px; color: var(--soft); font-size: 12px; text-decoration: none; }
  .arcade:active { background: var(--surface); }
  footer { margin-top: 20px; text-align: center; font-size: 11.5px; color: var(--muted); position: relative; z-index: 1; }
  footer strong { color: var(--foot-strong); font-weight: 600; }
  @media (prefers-reduced-motion: reduce) { * { animation: none !important; transition: none !important; } }
  html.reduce *, html.reduce *::before, html.reduce *::after { animation: none !important; transition: none !important; }
</style>
</head>
<body$bodyClass>
  <div class="clock"><strong id="time">--:--</strong><span id="date"></span></div>
  <div class="hero">
    <div class="glow"></div>
    <svg class="wrench" viewBox="0 0 24 24" fill="none" stroke="url(#wg)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <defs><linearGradient id="wg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${p.accentSoft}"/><stop offset="1" stop-color="${p.accent}"/></linearGradient></defs>
      <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>
    </svg>
    <h1>WrenchBrowse</h1>
    <form class="search" id="f" autocomplete="off">
      <input id="q" type="search" placeholder="Search or enter address" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="go">
      <button type="submit" aria-label="Go">→</button>
    </form>
    <div class="engine" id="engineLabel"></div>
  </div>
  $tilesHtml
  <div class="privacy">
    <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6l7-3z"/></svg>
    $privacyLabel
  </div>
  <a class="arcade" href="wrenchbrowse://arcade">Play Offline Arcade</a>
  <footer>Created and maintained by <strong>slightlycrazyforyou on Discord (Owner)</strong>.</footer>
<script>
(function () {
  var SEARCH = $searchUrl;
  var ENGINE_NAME = $engineName;
  document.getElementById('engineLabel').textContent = 'Searches go to ' + ENGINE_NAME + ' — the engine you choose in Settings.';
  function tick() {
    var now = new Date();
    document.getElementById('time').textContent = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    document.getElementById('date').textContent = now.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });
  }
  tick();
  setInterval(tick, 15000);
  function go(raw) {
    var q = raw.trim();
    if (!q) return;
    var url;
    if (/^https?:\/\//i.test(q)) {
      url = q;
    } else if (!/\s/.test(q) && /^(localhost|127\.0\.0\.1|\[::1\]|([^\s/?#@]+\.[a-zA-Z]{2,}))(:\d{1,5})?([/?#].*)?$/.test(q) && !/^[a-zA-Z][a-zA-Z0-9+.-]*:(?!\d)/.test(q)) {
      url = /^(localhost|127\.0\.0\.1|\[::1\])/.test(q) ? 'http://' + q : 'https://' + q;
    } else {
      url = SEARCH.replace('%s', encodeURIComponent(q));
    }
    window.location.href = url;
  }
  document.getElementById('f').addEventListener('submit', function (e) {
    e.preventDefault();
    go(document.getElementById('q').value);
  });
})();
</script>
</body>
</html>
"""
    }
}
