# Privacy Policy

**Last updated: January 2, 2027**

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
snapshots first. The typography settings (text size, theme, font, reading width and line spacing)
are kept locally in the reader window's `Local Storage` on desktop; on Android the same typography
settings are kept in SharedPreferences for regular tabs and in memory only for private tabs.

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
| `settings.json` | Your selected search engine and custom search URL; appearance (theme, accent, bookmarks-bar toggle, new-tab clock/quick-links/reduced-motion toggles); Memory Saver on/off and idle minutes; vertical tabs and compact density; New Tab background, density and minimal-layout choices; cookie controls (block third-party cookies, clear on close, allowlist); whether the first-run wizard has been finished |
| `tab-groups.json` | Tab groups you created (name, colour, collapsed state) and which tab belongs to which group. Tabs themselves are never saved there. |
| `newtab-bg.<ext>` | A copy of the local image you chose as the New Tab background, if you picked one. WrenchBrowse never downloads background images. |
| `zoom.json` | Per-site zoom levels, keyed by website origin (for example `https://example.com: 1.25`). Nothing is stored for pages at 100%. |
| `vault.json` | Your password vault. A random 256-bit data key encrypts the entries with AES-256-GCM; that data key is wrapped separately by keys derived from your master password and from your recovery key with scrypt (N=32768, r=8, p=1). Passwords, usernames and the recovery key are never written in plaintext; without the master password or the recovery key the file cannot be decrypted. |
| `quick-unlock.bin` | Only if you enable OS-keychain quick unlock: the vault's random data key encrypted by the operating system (DPAPI on Windows, the OS keyring on Linux) and bound to the vault's id. It is deleted when quick unlock is turned off, the vault is reset, the master password changes, or the vault is recovered or gets a new recovery key. The master password is never stored. |
| `pw-never.json` | Sites you told the browser never to offer to save a login for |
| `adblock-engine.bin` | Cached copy of the downloaded filter lists |
| Chromium profile folders (`Cache`, `Local Storage`, `Network`, `Partitions`, …) | Standard browser storage for the sites you visit, including cookies and site data for sites where you sign in; your New Tab quick links, Reader typography preferences and new tab engine choice are kept in `Local Storage`. Cookie & site-data controls in Settings → Privacy clear this data by site, all at once, or when the browser closes if you enable clear-on-close (keeping your allowlisted domains and their subdomains). |

WrenchBrowse does not upload any of these files anywhere. Find in page and the tab switcher work
entirely inside the app and make no network requests. You can delete the files at any time by
closing the browser and removing `%APPDATA%\WrenchBrowse` on Windows or
`$XDG_CONFIG_HOME/WrenchBrowse` on Linux; uninstalling the app or package leaves your data in place
by default. The Gentoo package, AppImage and tarball all use the same XDG data folder, so your
profile carries over between them.

**Switching from another browser.** The first-run wizard and the Switch to WrenchBrowse panel read
the chosen browser's local profile files on your PC only — Chromium `Bookmarks`, `Preferences` and
`History` (the history SQLite database is opened from a temporary copy). That browser's encrypted
`Login Data` is never opened; the wizard only shows CSV export instructions for passwords. The
files are not modified and nothing is uploaded. Bookmarks, history, search-engine and appearance
choices you choose to import are merged into WrenchBrowse's own `bookmarks.json`, `history.json`,
`settings.json` and zoom map, with duplicates skipped. On Android, the system file picker gives
WrenchBrowse access only to the single bookmark HTML file or password CSV you choose; other apps'
data stays in the Android sandbox and is never read, and nothing is uploaded.

**Local-only pages.** The Support tab (opened every launch), the Why WrenchBrowse comparison page,
the Offline Arcade and the Switch to WrenchBrowse wizard are bundled local HTML pages. The password
CSV export tutorial is rendered in the main toolbar page, and file imports use native file pickers.
None of these screens load remote scripts, styles, fonts or images or make network requests. The
Support page's donation addresses come only from the bundled `app/donations.json`. The CSV tutorial
only displays instructions; it does not read the CSV or browser password files. On Android, the Why
WrenchBrowse page runs in its own activity with a `default-src 'none'` Content-Security-Policy, no
scripts and no links.

**Offline Arcade.** 2048, Minesweeper and Sudoku are bundled with the browser and playable with no
connection. The Arcade page uses a strict Content-Security-Policy (`default-src 'none'`; inline
and bundled scripts only; `img-src data:`), contains no remote URLs and makes zero network
requests. On Android, the Arcade activity inlines the bundled scripts, blocks network loads, denies
navigation and refuses every subresource request. High scores and best times are kept only on your
device: in the browser's local storage for the Arcade page on desktop, and in the Arcade WebView's
local DOM storage on Android. Resetting local records in the Arcade hub clears them.

**Android New Tab background images.** If you choose a custom New Tab background on Android, the
system file picker gives WrenchBrowse access only to the one image you pick. The app decodes it,
rotates it upright using EXIF orientation, scales it down and re-encodes it as a JPEG inside its
private files directory as `nt-bg.jpg`; the original file is never modified or copied elsewhere.
The New Tab page embeds that local copy as a `data:` URL inside the locally generated page, so no
file or network access is needed to show it. The image is not uploaded, synced or shared, is not
shown in private tabs, and is deleted when you tap **Remove image** or **Reset appearance**.
Custom background images on desktop are copied into the WrenchBrowse data folder as
`newtab-bg.<ext>`, as listed above.

**On Android**, everything stays in the app's private storage (not readable by other apps on a
normal device):

| Storage | Contents |
| --- | --- |
| SQLite database `sites.db` | History (URL, title, time), bookmarks, and saved articles (text-only snapshots: URL, title, byline, site, excerpt, plain-text blocks, save time; at most 200 articles and 8,000,000 characters) |
| `vault.json` (in the app's private files directory) | Your optional password vault. A random 256-bit data key encrypts entries with AES-256-GCM; that data key is wrapped separately by keys derived from your master password and recovery key with PBKDF2-HMAC-SHA256 (210,000 iterations). Passwords, usernames and the recovery key are never written in plaintext. The file exists only after you create a vault, is hidden in private tabs, and resetting the vault deletes only this file. |
| `nt-bg.jpg` (in the app's private files directory) | Only if you pick a custom Android New Tab background: the resized, re-encoded local JPEG copy of the image you chose. Deleted by **Remove image**, **Reset appearance**, or when you uninstall the app. |
| SharedPreferences `wrenchbrowse` | Search engine choice, custom search URL, whether ad blocking is on, per-site zoom levels; appearance and theme/accent, New Tab clock, quick links, reduced motion, hide-search and minimal-layout toggles, New Tab background choice and whether a custom background image is stored; Reader view typography (text size, theme, font, line spacing, width); Memory Saver idle time; block-third-party-cookies and clear-on-close switches; and tab groups (id, name and color) as JSON |
| WebView storage (`app_webview`) | Standard WebView cookies, cache and site storage for the sites you visit, plus downloads you start. With clear-on-close enabled, regular cookies, site data and form data are cleared when WrenchBrowse finishes (the vault file, `nt-bg.jpg` and bookmarks/history are not touched). The bundled Offline Arcade's local high scores are stored in this WebView storage. |
| Private WebView storage (`app_webview_private`) | Only while a private session is open; wiped and deleted when the last private tab closes or private mode is exited. Private tabs never show the vault or tab groups. |

You can clear history, bookmarks, cookies or all browsing data from the app's menu and Settings,
or wipe everything by clearing the app's storage in Android Settings or uninstalling it. Copying a
password from the Android vault puts it on the system clipboard for 30 seconds and then clears it
(unless the clipboard has changed since). Nothing from the app is backed up to a WrenchBrowse
server, because there is none.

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
