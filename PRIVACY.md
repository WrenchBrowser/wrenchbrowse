# Privacy Policy

**Last updated: December 28, 2026**

WrenchBrowse is a browser for Windows, Linux and Android. This policy explains, in plain language,
what the browsers and the website do with your data. The short version: **nothing is collected, and
nothing is sent to us — because there is no "us" to send it to.** WrenchBrowse has no servers, no
accounts and no analytics. It is created and maintained by **slightlycrazyforyou on Discord (Owner)**.

## What WrenchBrowse never does

- No analytics, usage statistics, crash reports or error tracking
- No telemetry, device identifiers, install IDs or fingerprinting scripts
- No advertising, sponsored tiles, affiliate links or search kickbacks
- No accounts, sign-in or cloud sync
- No selling, sharing or transmitting of your data — there is none to share
- No background auto-update pings or "phone home" calls

## Network connections the browser itself makes

WrenchBrowse only makes the following connections on its own, besides the websites you choose to
open:

| When | Where | What is sent | Why |
| --- | --- | --- | --- |
| First run and roughly weekly after (desktop: Windows and Linux) | `raw.githubusercontent.com` (GitHub's raw file host, path `/ghostery/adblocker/master/packages/adblocker/assets/…`) | A plain file download request. No identifiers, cookies or data about you are attached by the app. | Download the open-source ad & tracker filter lists (EasyList, EasyPrivacy, Peter Lowe, uBlock Origin and the engine's resource list). |
| When you search from the address bar or new tab | The search engine you picked: Brave Search, DuckDuckGo, Mojeek, Ecosia, Google, Bing, or a custom URL you enter yourself | Your search query, as any search engine request | Answer your search. The chosen engine's own privacy policy applies to that request. |
| When you browse to a site | That website and the services it loads | Standard HTTP requests and whatever your browser normally sends (e.g. page URL, your IP address) | Display the page. |
| When you start a download | The file's host | Standard HTTP request | Save the file to your Downloads folder. |

If the filter list download fails (for example, you are offline), the browser keeps using the last
cached copy in `%APPDATA%\WrenchBrowse\adblock-engine.bin` on Windows or
`$XDG_CONFIG_HOME/WrenchBrowse/adblock-engine.bin` on Linux and continues working. When the browser
is offline, it makes no filter-list request.

**The Android app makes no filter-list or update requests at all.** Its 91,974-domain blocklist
(StevenBlack unified hosts) is bundled inside the APK, so ad and tracker blocking works offline.
Google Safe Browsing is disabled in the Android WebView, and the WebView is configured to deny
permission requests (camera, microphone, geolocation, etc.). The only network connections are the
websites you open, the search engine you pick, and files you download.

**The Support WrenchBrowse page and the "♥ Support WrenchBrowse" side-panel button make zero
network requests** on all platforms. QR codes are generated locally on your device. Copying an
address uses your system clipboard; no data leaves your device. On Android, opening a wallet app
happens only when you tap an address and opens that wallet's own `bitcoin:` / `litecoin:` /
`ethereum:` link. Donations are processed entirely by the blockchain networks you choose to use,
not by WrenchBrowse.

## Private tabs

**Desktop (Windows and Linux).** Private tabs (Ctrl+Shift+N or the 🕶 button) use a separate,
in-memory browser session that is not written to disk and is shared only with other private tabs.
Private tabs do not appear in history, are not used for suggestions, are not remembered for
closed-tab reopen, do not read or save per-site zoom, and never trigger the "save this login?"
prompt. Closing the last private tab (or quitting the app) clears that session's cookies, cache,
auth cache and site data.

**Android.** Open a private tab with ⋮ → **New private tab** or the **🕶 New private tab** button in
the tab switcher. Private tabs run in a separate process with their own WebView profile
(`app_webview_private`), isolated from regular tabs, and Android autofill is turned off for them.
They do not appear in history or suggestions, are not remembered for "reopen closed tab", and do
not read or save per-site zoom. Closing the last private tab, choosing **Close all private tabs**,
or backing out of private mode clears the private session's cookies, site data, cache and HTTP auth,
deletes the private profile directory, and ends the private process. Any leftover private profile
from a crash or task swipe is deleted the next time the app starts.

On desktop and Android alike, files you download from a private tab are still saved to your
Downloads folder like any other download, and bookmarks you explicitly save are kept.

Private tabs can use **Reader view** in memory, but articles are never saved from them, and the
**Saved articles** library and its delete action are unavailable in private mode.

## Reader view and saved articles

**Reader view** runs entirely on your device. When you open it, the browser reads the page already
loaded in the current tab and extracts the title, byline/site, excerpt and plain-text blocks. The
reader page is local, has no access to Node APIs on desktop, carries a Content-Security-Policy that
forbids scripts, images, frames and network requests (`default-src 'none'` on Android; local script
only on Windows and Linux), and displays every block as escaped plain text. No page HTML, scripts,
styles, images or cookies are kept.

**Save offline** stores a text-only snapshot on your device: URL, title, byline, site name, excerpt,
the plain-text blocks, the save time and a character count. It is never HTML, never includes scripts
or images, and is never uploaded, synced or shared. On Windows it is written to
`saved-articles.json` in `%APPDATA%\WrenchBrowse`; on Linux it is written to
`saved-articles.json` in `$XDG_CONFIG_HOME/WrenchBrowse` (usually `~/.config/WrenchBrowse`); on
Android it is stored in the `saved_articles` table of the app's private `sites.db` database. Each
platform keeps at most 200 saved articles and 8,000,000 characters in total, dropping the oldest
snapshots first. The text-size setting is kept locally (Windows/Linux: browser `Local Storage`;
Android: SharedPreferences for regular tabs, in-memory only for private tabs).

## Data stored on your computer

Everything WrenchBrowse remembers on desktop lives in your user profile: under
`%APPDATA%\WrenchBrowse` on Windows (typically `C:\Users\<you>\AppData\Roaming\WrenchBrowse`) and
under `$XDG_CONFIG_HOME/WrenchBrowse` on Linux (typically `~/.config/WrenchBrowse`). The same files
are used on both desktop platforms:

| File or folder | Contents |
| --- | --- |
| `history.json` | Pages you visited (URL, title, time), so history and local suggestions work |
| `bookmarks.json` | Bookmarks you saved |
| `saved-articles.json` | Text-only snapshots of articles you saved for offline reading (URL, title, byline, site, excerpt, plain-text blocks, time; at most 200 articles and 8,000,000 characters) |
| `settings.json` | Your selected search engine and custom search URL |
| `zoom.json` | Per-site zoom levels, keyed by website origin (for example `https://example.com: 1.25`). Nothing is stored for pages at 100%. |
| `vault.json` | Your password vault. Entries are encrypted with AES-256-GCM using a key derived from your master password with scrypt. Passwords and usernames are never written in plaintext; without the master password the file cannot be decrypted. |
| `pw-never.json` | Sites you told the browser never to offer to save a login for |
| `adblock-engine.bin` | Cached copy of the downloaded filter lists |
| Chromium profile folders (`Cache`, `Local Storage`, `Network`, `Partitions`, …) | Standard browser storage for the sites you visit, including cookies for sites where you sign in; your new tab's quick links and new tab engine choice are kept in `Local Storage` |

WrenchBrowse does not upload any of these files anywhere. Find in page and the tab switcher work
entirely inside the app and make no network requests. You can delete the files at any time by
closing the browser and removing `%APPDATA%\WrenchBrowse` on Windows or
`$XDG_CONFIG_HOME/WrenchBrowse` on Linux; uninstalling the app or package leaves your data in place
by default. The Gentoo package, AppImage and tarball all use the same XDG data folder, so your
profile carries over between them.

**On Android**, everything stays in the app's private storage (not readable by other apps on a
normal device):

| Storage | Contents |
| --- | --- |
| SQLite database `sites.db` | History (URL, title, time), bookmarks, and saved articles (text-only snapshots: URL, title, byline, site, excerpt, plain-text blocks, save time; at most 200 articles and 8,000,000 characters) |
| SharedPreferences `wrenchbrowse` | Search engine choice, custom search URL, whether ad blocking is on, per-site zoom levels, and the Reader view text size |
| WebView storage (`app_webview`) | Standard WebView cookies, cache and site storage for the sites you visit, plus downloads you start |
| Private WebView storage (`app_webview_private`) | Only while a private session is open; wiped and deleted when the last private tab closes or private mode is exited |

You can clear history, bookmarks, cookies or all browsing data from the app's menu and Settings,
or wipe everything by clearing the app's storage in Android Settings or uninstalling it. Nothing
from the app is backed up to a WrenchBrowse server, because there is none.

## Permissions

On Windows and Linux, WrenchBrowse refuses web permission requests (camera, microphone,
geolocation, notifications, clipboard reading, etc.) except **fullscreen**, which pages may use for
video. The local Support page may copy a donation address to the clipboard when you click its Copy
button.

On Android, the app requests only the `INTERNET` permission. WebView permission requests are denied
(camera, microphone, geolocation, etc.), except **fullscreen** for video, and WebView's own file and
content chooser lets you pick a file yourself when a page asks for one.

## The website

The project website (`site/`, hosted at `https://wrenchbrowser.github.io/wrenchbrowse/`) is a
static page with **zero third-party requests**:

- No analytics, no pixels, no cookies, no fingerprinting
- No external fonts, scripts, styles or images — Inter is self-hosted, icons are inline SVG
- A Content-Security-Policy (`connect-src 'none'`) prevents the page from making fetch/XHR/WebSocket
  connections at all
- The only outbound action is a link you click yourself (GitHub, issues, a download, or a
  `bitcoin:`/`litecoin:`/`ethereum:` link)

GitHub Pages, which hosts the site, may keep standard server access logs (such as IP address and
user agent) as described in [GitHub's privacy statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement).
That is outside the project's control and applies to any website.

## Children's privacy

WrenchBrowse does not collect personal information from anyone, including children.

## Changes to this policy

If the app's data practices ever change, this file will be updated and the change will be noted
in [CHANGELOG.md](CHANGELOG.md). Because the entire source code is public, you can always verify
what the app does yourself.

## Contact

Questions or concerns? Open an issue at
<https://github.com/WrenchBrowser/wrenchbrowse/issues> or see [SECURITY.md](SECURITY.md) for
private reports.
