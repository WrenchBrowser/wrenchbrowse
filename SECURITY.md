# Security Policy

WrenchBrowse is a college project maintained by one person in their spare time. Security reports
are taken seriously and appreciated.

## Supported versions

| Version | Supported |
| --- | --- |
| 1.10.x | ✅ |
| 1.9.x and older | ❌ — please upgrade first |

## Reporting a vulnerability

**Please do not open a public issue for security problems.**

Use GitHub's private vulnerability reporting:
[Security → Report a vulnerability](https://github.com/WrenchBrowser/wrenchbrowse/security/advisories/new)
(repository **Security** tab → **Report a vulnerability**). This creates a private advisory visible
only to you and the maintainer.

If you cannot use GitHub advisories, open a minimal issue asking for a private contact channel
without disclosing any details of the vulnerability.

Please include:

- A description of the issue and its impact
- Steps to reproduce or a proof of concept
- Affected version (shown in the app's Settings/About panel), platform (Windows, Linux/Gentoo or
  Android) and OS or device version
- Any suggested fix or mitigation you have in mind

### What to expect

- Acknowledgement within about 7 days
- An assessment and, where possible, a fix and a new release
- Credit in the release notes if you would like it

Please give the project a reasonable opportunity to fix the issue before publicly disclosing it.

## Scope

In scope:

- The WrenchBrowse desktop application (`app/`, Windows and Linux) — IPC isolation between web
  content and the privileged toolbar, sandbox escapes via preload scripts, vault encryption or
  master-password handling, unsafe URL handling, Reader view extraction or rendering,
  saved-article storage, remote code execution
- The WrenchBrowse Linux packaging — the AppImage/tarball release artifacts and the Gentoo overlay
  (`packaging/gentoo/`, `www-client/wrenchbrowse-bin`) including launcher/desktop files and
  `chrome-sandbox` permissions
- The WrenchBrowse Android application (`android/`) — WebView isolation and settings, private-tab
  process/profile separation or wipe failures, URL and intent handling, exported components,
  blocklist interception, unsafe file handling, Reader view extraction or rendering, saved-article
  storage
- The donation page and its preload/IPC channel
- The project website (`site/`) — script injection or privacy violations (external requests)
- The build and release workflow (`.github/workflows/`)

Out of scope:

- Vulnerabilities in Chromium, Electron or Android System WebView itself — report those upstream
  to [Electron](https://github.com/electron/electron/blob/main/SECURITY.md) or
  [Chromium](https://www.chromium.org/Home/chromium-security/); we pick up fixes by updating
  Electron or relying on Android WebView updates
- Vulnerabilities in third-party dependencies that do not affect how WrenchBrowse uses them
- Physical access to an unlocked PC or device, a compromised OS, a rooted device or a malicious
  clipboard manager
- The lack of code signing on the Windows installer (known; documented in the README)
- Linux desktop sandbox availability caused by a kernel with unprivileged user namespaces disabled
  when running the AppImage/tarball without a root-owned setuid `chrome-sandbox` (documented in the
  README; the Gentoo package sets that helper up)
- Android sideload warnings such as Chrome Safe Browsing or Play Protect prompts (documented in
  the README and release notes)
- Social engineering or spam

## Security design notes

- On Windows and Linux, web pages run in sandboxed, context-isolated `WebContentsView`s with Node
  integration disabled. They never receive privileged APIs; the capture helper exposes only a
  narrow, validated bridge. Desktop data lives in `%APPDATA%\WrenchBrowse` on Windows and
  `$XDG_CONFIG_HOME/WrenchBrowse` on Linux; the Gentoo package keeps application binaries in
  root-owned `/opt/wrenchbrowse` and its `chrome-sandbox` helper root-owned setuid (`4755`), never
  running the browser as root.
- The password vault uses envelope encryption: a random 256-bit data key seals entries with
  AES-256-GCM (per-slot AAD), and that data key is wrapped in separate slots by keys derived with
  scrypt (N=32768, r=8, p=1, per-slot random salt) from the master password and from a
  high-entropy 32-character recovery key. Neither the master password nor the recovery key is
  stored. Recovering or regenerating rotates the recovery key; changing the master password
  re-wraps the data key. Legacy v1 vaults migrate on unlock using their old derived key as the
  data key. If OS-keychain quick unlock is enabled, only the random data key is stored, encrypted
  by Electron `safeStorage` (DPAPI or OS keyring) and bound to the vault's stable UUID; Linux
  `basic_text`/`unknown` fallbacks are refused. The vault auto-locks after 5 idle minutes and
  copied passwords are cleared from the clipboard after 30 seconds.
- Cookie and site-data controls are implemented in the main process: per-site clearing uses
  `session.clearStorageData` scoped to the site's registrable domain, and clear-on-close runs
  before quit only for the non-private session while preserving cookies for allowlisted domains
  and their subdomains. Third-party cookie blocking uses Chromium's
  `test-third-party-cookie-phaseout` switch applied at startup only when the setting is enabled.
  The settings UI sanitizes allowlist entries and rejects values with embedded whitespace.
- The first-run wizard and Switch to WrenchBrowse import read other browsers' local profile files
  only, on the user's own machine; browser password files are never opened. The scan IPC strips
  raw directory paths from the profile data returned to the toolbar and re-resolves profile ids
  on import. Imported bookmark URLs are restricted to `http`/`https`, history merges deduplicate
  and cap at 5000 entries, and search templates are validated before being stored. Tab-group
  names, colours and assignments passed over IPC are validated and bounded.
- New local-only pages (`why.html`, plus the existing Support and wizard pages) ship strict CSPs
  with no remote assets and no privileged bridge beyond narrow channels validated to the toolbar.
  The New Tab page's CSP allows images only from `file:` and `data:` so a user-chosen local
  background can display without enabling any network origin.
- Saved logins are only offered on the same host and port, and never on `http://` when saved for
  `https://`.
- The address bar only loads explicit `http://` and `https://` URLs; other schemes become searches.
- The Support page's IPC handler is restricted to that page's own `WebContents` and only copies
  addresses listed in `app/donations.json`.
- Find-in-page, reset-zoom, tab-switcher and open-project IPC handlers accept requests only from
  the browser's own toolbar `WebContents`. Find and zoom act only on the active tab's page view;
  zoom preferences are validated as plain `http`/`https` origins with bounded factors.
- Reader view extracts title, byline, site, excerpt and plain-text blocks locally (vendored Mozilla
  Readability 0.6.0 plus the shared extractor) and renders them through `textContent` on a local
  reader page. On Windows and Linux the reader page allows only its local script and style and no
  remote assets; the narrow `window.readerApi` bridge is exposed only to local `reader.html`. The
  reader IPC handlers accept requests only from the toolbar and reject private tabs; `reader:get`
  never reports a private tab's article as saved.
- Saved articles on Windows and Linux are text-only snapshots in `saved-articles.json` under
  `%APPDATA%\WrenchBrowse` or `$XDG_CONFIG_HOME/WrenchBrowse` (capped at 200 articles and
  8,000,000 characters) and are never uploaded or synced. On Android they are stored in the app's
  private `sites.db` (`saved_articles` table) with the same caps. Private tabs can use Reader view
  in memory but cannot save articles, and the Saved articles library is unavailable in private
  mode.
- On Android, web pages run in the system WebView with file access disabled, mixed content never
  allowed, Safe Browsing lookups disabled and JavaScript/domStorage enabled for site compatibility.
  The ad/tracker blocklist is applied in `shouldInterceptRequest` to subresources only and never
  blocks or replaces the main frame. Custom schemes (`file:`, `content:`, `javascript:`, `data:`,
  `blob:`, `wrenchbrowse-reader:`) are rejected for page navigation; the internal
  `wrenchbrowse-reader://` actions are handled only while a reader tab is showing.
- Android Reader view is static HTML with no scripts and a Content-Security-Policy of
  `default-src 'none'; style-src 'unsafe-inline'`, and every extracted field is HTML-escaped. The
  extractor only runs against the current tab after verifying that the tab, WebView and URL have not
  changed while extraction was in flight.
- Android private tabs run in a separate `:private` process with their own WebView data directory
  (`app_webview_private`), skip history, suggestions, saved zoom and reopen-closed-tab memory, and
  wipe cookies, site storage, HTTP auth/form data and the profile directory when the last private
  tab closes (with stale-profile cleanup after a crash or task swipe). Private-mode data for zoom
  and reader text size is kept in memory only.
- WrenchBrowse for Android requests only the `INTERNET` permission, disables Android backup, and
  exports only the launcher `SupportActivity`; all browsing, history, bookmark, saved-article and
  settings activities are unexported. The release APK is signed with APK Signature Scheme v2 using
  the release key held in GitHub Actions secrets.
- Linux release artifacts are built by the release workflow from the tagged source on
  `ubuntu-latest`, and `SHA256SUMS.txt` covers all four release files. The Gentoo overlay is a
  binary ebuild (`RESTRICT="bindist mirror strip"`, `QA_PREBUILT="*"`) pinned by `Manifest` to the
  official GitHub release tarball; it installs no setuid helper other than `chrome-sandbox` and
  does not register WrenchBrowse as the system default browser.
- The website ships a strict Content-Security-Policy and loads no third-party resources.
