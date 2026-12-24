# Changelog

All notable changes to WrenchBrowse are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/)
and this project uses [Semantic Versioning](https://semver.org/).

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

[1.6.0]: https://github.com/WrenchBrowser/wrenchbrowse/releases/tag/v1.6.0
[1.5.0]: https://github.com/WrenchBrowser/wrenchbrowse/releases/tag/v1.5.0
