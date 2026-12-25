# Privacy Policy

**Last updated: December 25, 2026**

WrenchBrowse is a desktop browser for Windows. This policy explains, in plain language, what the
browser and its website do with your data. The short version: **nothing is collected, and nothing
is sent to us — because there is no "us" to send it to.** WrenchBrowse has no servers, no accounts
and no analytics.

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
| First run and roughly weekly after | `raw.githubusercontent.com` (GitHub's raw file host, path `/ghostery/adblocker/master/packages/adblocker/assets/…`) | A plain file download request. No identifiers, cookies or data about you are attached by the app. | Download the open-source ad & tracker filter lists (EasyList, EasyPrivacy, Peter Lowe, uBlock Origin and the engine's resource list). |
| When you search from the address bar or new tab | The search engine you picked: Brave Search, DuckDuckGo, Mojeek, Ecosia, Google, Bing, or a custom URL you enter yourself | Your search query, as any search engine request | Answer your search. The chosen engine's own privacy policy applies to that request. |
| When you browse to a site | That website and the services it loads | Standard HTTP requests and whatever your browser normally sends (e.g. page URL, your IP address) | Display the page. |
| When you start a download | The file's host | Standard HTTP request | Save the file to your Downloads folder. |

If the filter list download fails (for example, you are offline), the browser keeps using the last
cached copy in `%APPDATA%\WrenchBrowse\adblock-engine.bin` and continues working. When the browser
is offline, it makes no filter-list request.

**The Support WrenchBrowse page and the "♥ Support WrenchBrowse" side-panel button make zero
network requests.** QR codes are generated locally on your device. Copying an address uses your
system clipboard; no data leaves your PC. Donations are processed entirely by the blockchain networks
you choose to use, not by WrenchBrowse.

## Data stored on your computer

Everything WrenchBrowse remembers lives in your Windows user profile, under
`%APPDATA%\WrenchBrowse` (typically `C:\Users\<you>\AppData\Roaming\WrenchBrowse`):

| File or folder | Contents |
| --- | --- |
| `history.json` | Pages you visited (URL, title, time), so history and local suggestions work |
| `bookmarks.json` | Bookmarks you saved |
| `settings.json` | Your selected search engine and custom search URL |
| `zoom.json` | Per-site zoom levels, keyed by website origin (for example `https://example.com: 1.25`). Nothing is stored for pages at 100%. |
| `vault.json` | Your password vault. Entries are encrypted with AES-256-GCM using a key derived from your master password with scrypt. Passwords and usernames are never written in plaintext; without the master password the file cannot be decrypted. |
| `pw-never.json` | Sites you told the browser never to offer to save a login for |
| `adblock-engine.bin` | Cached copy of the downloaded filter lists |
| Chromium profile folders (`Cache`, `Local Storage`, `Network`, `Partitions`, …) | Standard browser storage for the sites you visit, including cookies for sites where you sign in; your new tab's quick links and new tab engine choice are kept in `Local Storage` |

WrenchBrowse does not upload any of these files anywhere. Find in page and the tab switcher work
entirely inside the app and make no network requests. You can delete the files at any time by
signing out and removing `%APPDATA%\WrenchBrowse`; uninstalling the app leaves your data in place
by default.

## Permissions

WrenchBrowse refuses web permission requests (camera, microphone, geolocation, notifications,
clipboard reading, etc.) except **fullscreen**, which pages may use for video. The local Support
page may copy a donation address to the clipboard when you click its Copy button.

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
