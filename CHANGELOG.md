# Changelog

All notable changes to WrenchBrowse are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/)
and this project uses [Semantic Versioning](https://semver.org/).

## [1.7.0] - 2026-12-25

The "faster everyday browsing" release.

### Added

- **Find in page** (`Ctrl+F`). A find bar with live, case-insensitive search and a match counter
  (`3/17`), next/previous with `Enter` / `Shift+Enter` or `F3` / `Shift+F3`, and `Esc` to close.
  It uses Chromium's native search on the active tab and makes no network requests.
- **Per-site zoom** (`Ctrl+=`, `Ctrl+-`, `Ctrl+0`, and `Ctrl` + mouse wheel). Zoom levels step
  through browser-style presets and are remembered per website (`origin`) in
  `%APPDATA%\WrenchBrowse\zoom.json`. A toolbar badge shows the current level when it is not 100%
  and resets to 100% when clicked.
- **Quick tab switcher** (`Ctrl+Shift+A`). Filter open tabs by title or address, move with the
  arrow keys, and press `Enter` to switch. `Ctrl+Tab` / `Ctrl+Shift+Tab` cycle tabs and `Ctrl+1`
  through `Ctrl+9` jump to a tab (9 is always the last tab).
- **Reopen closed tab** (`Ctrl+Shift+T`). The last 20 closed tabs are remembered for the session
  (including the Support WrenchBrowse tab).
- **Shortcuts & About panel** (`F1` or the side panel). Lists every keyboard shortcut, shows the
  app version, links to the GitHub source and credits the owner.
- New keyboard shortcuts: `Alt+Left` / `Alt+Right` (back / forward), `F5` (reload), `F3` /
  `Shift+F3` (find next / previous) and `F1` (Shortcuts & About).
- Pure helper modules `app/shortcuts.js` (shortcut table) and `app/zoom.js` (zoom presets and
  storage validation), covered by new unit tests.
- **Owner credit:** "slightlycrazyforyou on Discord (Owner)" in the README, website footer,
  Support WrenchBrowse page and in-app Shortcuts & About panel.
- Website discovery improvements: JSON-LD structured data (`SoftwareApplication` with
  `alternateName` including *WrenchBrowser*), canonical URL, Open Graph / Twitter cards with a
  self-hosted preview image, an FAQ entry for the *WrenchBrowser* spelling, `llms.txt`, and
  `lastmod` in the sitemap. All assets stay self-hosted with zero third-party requests.

### Changed

- Version bumped to **1.7.0** (`app/package.json`, installer artifact
  `WrenchBrowse-Setup-1.7.0.exe`).
- The active tab's zoom level and the app version are included in the toolbar state, and internal
  page versions no longer depend on Electron's `app.getVersion()` when running unpackaged.
- `PRIVACY.md`, `SECURITY.md` and the README document the new `zoom.json` file and features.

### Kept

- Zero telemetry, zero analytics, no accounts, no ads. The new features make **no** network
  requests; the only outbound hosts remain the search engine you choose, the sites you open,
  `raw.githubusercontent.com` for filter-list updates, and download hosts.
- All data from 1.6.0 stays in `%APPDATA%\WrenchBrowse` and is picked up by 1.7.0 after an
  in-place upgrade: history, bookmarks, quick links, settings, never-save list, cached filter
  lists and the password vault.

## [1.6.0] - 2026-12-24

The "open source + support" release.

### Added

- **Support WrenchBrowse page** inside the browser. It opens in a tab on every launch and can be
  reopened any time from **♥ Support WrenchBrowse** at the bottom of the side panel. It lists the
  project's Bitcoin, Litecoin and Ethereum donation addresses with one-click copy and QR codes.
  The page is rendered entirely locally — QR codes are generated on your machine — and makes
  **zero network requests**.
- Donation config in `app/donations.json`, validated in the main process before it reaches the page.
  `scripts/sync-donations.mjs` copies the same addresses to the website.
- `app/donate-preload.js` — the only script exposed to the support page, with a guarded IPC channel
  that only copies addresses that exist in the config.
- New application icon (purple wrench mark) used for the window, the installer and the website.
- Unit tests for the password vault, CSV import, password generator, local suggestion engine,
  donation addresses and website privacy checks (`npm test`).
- End-to-end smoke test that boots the app with a temporary profile and verifies the support tab,
  copy button and "Start browsing" button (`npm run smoke`).
- Full open-source repository: README, MIT license, contributing guide, code of conduct, security
  and privacy policies, changelog, issue/PR templates, CI, release and GitHub Pages workflows.
- Rebuilt website: zero third-party requests (self-hosted Inter font, no analytics, no CDNs),
  a content security policy, honest feature and privacy descriptions, and a donation section.

### Changed

- The app is now released under the **MIT license**.
- The address bar is stricter: only explicit `http://` and `https://` addresses are loaded directly.
  Anything else — including `file:`, `javascript:`, `data:` and custom schemes — is treated as a
  search query.
- Saving a login on `http://` and later signing in on the same site's `https://` address is now
  accepted by the vault's site matching (still never the other way round).
- Packaging metadata: `appId com.wrenchbrowse.app`, artifact `WrenchBrowse-Setup-1.6.0.exe`,
  copyright "Copyright (c) 2026 WrenchBrowse contributors".

### Kept

- All data from 1.5.0 stays in `%APPDATA%\WrenchBrowse` and is picked up by 1.6.0 after an in-place
  upgrade: history, bookmarks, quick links, settings, the password vault and the cached filter lists.

## [1.5.0] - 2026

First public installer.

### Added

- Minimal Chromium-based desktop browser for Windows 10/11 (64-bit): tabs, address bar with
  back/forward/reload, bookmarks bar, side panel (bookmarks, history, downloads, passwords, settings).
- Ad and tracker blocking on by default via the open-source Ghostery adblocker engine and community
  filter lists (EasyList, EasyPrivacy, Peter Lowe, uBlock Origin).
- Local encrypted password vault: scrypt key derivation, AES-256-GCM, 5-minute auto-lock, safe
  clipboard clearing, CSV import from Chrome/Edge/Firefox, built-in password generator.
- Sleeping background tabs after 5 minutes to free memory.
- Local-only address bar suggestions and inline autocomplete from history and bookmarks.
- 6 search engines (Brave, DuckDuckGo, Mojeek, Ecosia, Google, Bing) plus a custom engine.
- Bookmark import/export as JSON.
- No telemetry, no analytics, no accounts, no ads.

[1.7.0]: https://github.com/WrenchBrowser/wrenchbrowse/releases/tag/v1.7.0
[1.6.0]: https://github.com/WrenchBrowser/wrenchbrowse/releases/tag/v1.6.0
[1.5.0]: https://github.com/WrenchBrowser/wrenchbrowse/releases/tag/v1.5.0
