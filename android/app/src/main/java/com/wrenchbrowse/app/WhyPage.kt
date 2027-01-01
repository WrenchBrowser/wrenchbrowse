package com.wrenchbrowse.app

/** One comparison row: the question and each browser's plain-language answer. */
data class WhyRow(
    val topic: String,
    val wrench: String,
    val wrenchGood: Boolean,
    val brave: String,
    val chrome: String,
    val edge: String,
    val firefox: String,
)

/**
 * Local-only "Why WrenchBrowse?" page for Android. Built from pure Kotlin strings so it can be
 * tested without Android; it contains no scripts, remote assets or links, and makes zero network
 * requests. The page follows the active theme and accent.
 */
object WhyPage {
    const val CSP = "default-src 'none'; style-src 'unsafe-inline'; img-src 'none'; base-uri 'none'; form-action 'none'"

    val CARDS: List<Pair<String, String>> = listOf(
        "No telemetry at all" to "No analytics, crash pings, usage pings, ads, sponsors or accounts. Not \"opted out\" — absent from the code.",
        "Local by design" to "Bookmarks, history, saved articles, settings and passwords stay on this phone. There is no Wrench cloud.",
        "Free and open source" to "MIT licensed. You can read, build and audit every line, including the ad/tracker blocking and vault code.",
        "Minimal, not stripped" to "Tabs, private tabs, Reader view, downloads, find, zoom, bookmarks, history and a password vault — without a store or crypto wallet.",
    )

    val ROWS: List<WhyRow> = listOf(
        WhyRow(
            "Telemetry / usage analytics",
            "None built in", true,
            "Optional privacy-preserving stats & daily usage ping (can be turned off)",
            "Usage and crash reporting tied to Google services",
            "Optional diagnostics and usage data",
            "Opt-out telemetry and studies",
        ),
        WhyRow(
            "Account required / pushed",
            "No accounts exist", true,
            "Browser works without one; Brave sync/rewards use accounts",
            "Sign-in pushed for sync, passwords and profile",
            "Microsoft account pushed for sync and rewards",
            "Works without one; Firefox Account offered for sync",
        ),
        WhyRow(
            "Built-in ad / tracker blocking",
            "Yes — on by default (bundled host list, no downloads)", true,
            "Yes — Shields on by default",
            "No (limited protections)",
            "Basic tracking prevention, not an ad blocker",
            "Enhanced Tracking Protection; ads not fully blocked",
        ),
        WhyRow(
            "Cloud sync",
            "None — your data stays on this phone", true,
            "Brave Sync (optional, encrypted)",
            "Google Sync on by default when signed in",
            "Microsoft Sync when signed in",
            "Firefox Sync (optional)",
        ),
        WhyRow(
            "Built-in crypto wallet / rewards",
            "No", true,
            "Brave Rewards and Wallet features included; can be hidden",
            "No",
            "No",
            "No",
        ),
        WhyRow(
            "Password manager",
            "Local encrypted vault (AES-256-GCM, PBKDF2-HMAC-SHA256), offline generator, one-time recovery key", true,
            "Browser password manager with sync; optional Google/Apple import",
            "Google Password Manager, synced to your Google account",
            "Microsoft Password Monitor, synced to Microsoft account",
            "Firefox password manager, syncs with Firefox Account",
        ),
        WhyRow(
            "Extension store",
            "No — fewer moving parts by design", true,
            "Chrome Web Store",
            "Chrome Web Store",
            "Chrome Web Store / Edge Add-ons",
            "addons.mozilla.org",
        ),
        WhyRow(
            "Open source",
            "Yes — MIT, whole app", true,
            "Yes — browser core is open source",
            "Mostly Chromium; Chrome-branded parts are not",
            "Mostly Chromium; Edge-branded parts are not",
            "Yes — MPL",
        ),
        WhyRow(
            "First-party ad business",
            "None", true,
            "No display-ad business, but Brave Rewards/BAT ties into an ad ecosystem",
            "Yes — Google advertising",
            "Yes — Microsoft advertising",
            "No display-ad business; search/partner deals exist",
        ),
    )

    val SWITCH_STEPS: List<String> = listOf(
        "Import bookmarks from a bookmarks HTML file in Settings → Switch to WrenchBrowse.",
        "Create a vault and save its recovery key somewhere offline.",
        "Export passwords as a CSV from your old browser (see the Passwords guide) and import the file in Passwords.",
        "Delete the plain-text CSV after importing, and keep both browsers for a few days before uninstalling the old one.",
    )

    private fun esc(s: String): String = s
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace("\"", "&quot;")
        .replace("'", "&#39;")

    fun build(appearance: Appearance = Appearance.DEFAULTS): String {
        val p = Palette(Appearance.normalize(appearance.theme, appearance.accent, null, null, null))
        val cards = CARDS.joinToString("") { (title, body) ->
            "<div class=\"card\"><h2>${esc(title)}</h2><p>${esc(body)}</p></div>"
        }
        val rows = ROWS.joinToString("") { r ->
            val us = if (r.wrenchGood) "<span class=\"yes\">${esc(r.wrench)}</span>" else esc(r.wrench)
            "<tr><th>${esc(r.topic)}</th><td class=\"us\">$us</td><td>${esc(r.brave)}</td><td>${esc(r.chrome)}</td><td>${esc(r.edge)}</td><td>${esc(r.firefox)}</td></tr>"
        }
        val steps = SWITCH_STEPS.joinToString("") { "<li>${esc(it)}</li>" }
        val year = 2026
        return """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="$CSP">
<title>Why WrenchBrowse?</title>
<style>
  :root { color-scheme: ${p.scheme}; --bg:${p.bg}; --surface:${p.surface}; --surface2:${p.surface2}; --line:${p.line}; --text:${p.text}; --muted:${p.muted}; --accent:${p.accent}; --soft:${p.accentSoft}; --accent-bg:${p.accentBg}; --accent-border:${p.accentBorder}; --good:${p.green}; --warn:${p.danger}; }
  * { box-sizing: border-box; }
  html, body { margin: 0; background: var(--bg); color: var(--text); }
  body { font: 15px/1.55 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; -webkit-text-size-adjust: 100%; }
  main { max-width: 980px; margin: 0 auto; padding: 22px 16px 56px; }
  h1 { margin: 0 0 6px; font-size: 27px; letter-spacing: .2px; }
  .lede { margin: 0 0 20px; color: var(--muted); font-size: 13.5px; }
  .cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 10px; margin: 0 0 22px; }
  .card { background: var(--surface); border: 1px solid var(--line); border-radius: 12px; padding: 13px 14px; }
  .card h2 { margin: 0 0 5px; font-size: 14px; color: var(--soft); }
  .card p { margin: 0; color: var(--muted); font-size: 12.5px; }
  .tablewrap { overflow-x: auto; -webkit-overflow-scrolling: touch; border: 1px solid var(--line); border-radius: 12px; background: var(--surface); }
  table { width: 100%; border-collapse: collapse; min-width: 720px; font-size: 12.5px; }
  th, td { text-align: left; vertical-align: top; padding: 9px 10px; border-bottom: 1px solid var(--line); }
  thead th { background: var(--surface2); font-size: 11px; letter-spacing: .04em; text-transform: uppercase; color: var(--muted); }
  thead th.us { color: var(--soft); }
  tbody th { font-weight: 600; color: var(--muted); width: 150px; }
  tr:last-child td, tr:last-child th { border-bottom: 0; }
  td.us { background: var(--accent-bg); color: var(--text); }
  .yes { color: var(--good); font-weight: 600; }
  .note { margin-top: 18px; padding: 13px 14px; border-radius: 10px; background: var(--surface); border: 1px solid var(--line); color: var(--muted); font-size: 12.5px; }
  .note strong { color: var(--text); }
  .steps { margin: 8px 0 0; padding-left: 20px; font-size: 12.5px; }
  .steps li { margin: 4px 0; }
  .foot { margin-top: 22px; color: var(--muted); font-size: 12px; }
  .foot strong { color: var(--text); }
</style>
</head>
<body>
<main>
  <h1>Why WrenchBrowse?</h1>
  <p class="lede">A local, plain-language comparison with the browsers people usually switch from on Android. It is built into the app and never makes a network request. Values describe each browser's typical default consumer build in early $year — vendors change things, so check their current documentation before relying on a specific detail.</p>
  <div class="cards">$cards</div>
  <div class="tablewrap">
    <table>
      <thead><tr><th>What people ask about</th><th class="us">WrenchBrowse</th><th>Brave</th><th>Chrome</th><th>Edge</th><th>Firefox</th></tr></thead>
      <tbody>$rows</tbody>
    </table>
  </div>
  <div class="note">
    <strong>Switching without losing your stuff.</strong> Android keeps each app's data private, so WrenchBrowse can't read another browser directly. In Settings → Switch to WrenchBrowse you can import bookmarks from a bookmarks HTML export; in Passwords, the CSV guide explains how to export saved logins from your old browser and import them.
    <ol class="steps">$steps</ol>
  </div>
  <p class="foot">WrenchBrowse is created and maintained by <strong>slightlycrazyforyou on Discord (Owner)</strong>. This page is bundled with the app and works offline.</p>
</main>
</body>
</html>
"""
    }
}
