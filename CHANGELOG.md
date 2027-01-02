# Changelog

All notable changes to WrenchBrowse are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/)
and this project uses [Semantic Versioning](https://semver.org/).

## [1.14.1] - 2027-01-02

A small Android bug-fix release for the new New Tab backgrounds.

### Fixed

- **Custom Android New Tab background images now import correctly.** The bounds pass that measures
  a picked photo treated `BitmapFactory.decodeStream` returning `null` as an error, but that call
  always returns `null` in `inJustDecodeBounds` mode because the dimensions are written into the
  options instead. As a result every photo failed and Settings showed "Could not use that image".
  The bounds are now read from the options after the stream closes, so photos from the gallery or
  camera app are decoded, resized, rotated upright from EXIF and saved as a local JPEG as intended.
  Existing backgrounds, settings and all other 1.14.0 features are unchanged. Still no telemetry,
  no analytics, no ads and no accounts; WrenchBrowse is created and maintained by
  **slightlycrazyforyou on Discord (Owner)**.

### Changed

- Version bumped to **1.14.1** (`app/package.json`, `app/package-lock.json`, Android `versionName`
  1.14.1 / `versionCode` 11401, artifacts `WrenchBrowse-Setup-1.14.1.exe`,
  `WrenchBrowse-1.14.1-linux-x64.AppImage`, `WrenchBrowse-1.14.1-linux-x64.tar.gz` and
  `WrenchBrowse-Android-1.14.1.apk`).

## [1.14.0] - 2027-01-02

A bigger, playable release: **Offline Arcade** arrives on Windows, Linux and Android, and the
Android New Tab catches up with desktop with gradient presets and a custom local background image.
Everything stays offline, local-only and free of accounts, telemetry and ads.

### Added

- **Offline Arcade on desktop and Android.** Three complete games bundled inside the browser, all
  playable with no connection: **2048** (swipe or arrow keys, one-step undo, keep going after 2048),
  **Minesweeper** (Beginner/Intermediate/Expert, first click and its neighbours are always safe,
  flood fill, long-press or right-click flags, flag mode, timer and best times) and **Sudoku**
  (easy, medium and hard puzzles with a guaranteed unique solution, pencil notes, conflict
  highlighting, undo, hints, mistake/time tracking and best times). High scores and best times are
  stored only on the device. The games share one pure JavaScript rule engine between desktop and
  Android, follow the active theme and accent, and never make a network request: the page uses a
  strict `default-src 'none'` Content-Security-Policy with inline/self scripts only, and Android
  inlines the scripts from bundled assets while blocking network loads and every request. Open
  Arcade from the desktop side panel (**Offline Arcade**) or the Android menu (**Offline Arcade**),
  the New Tab link on Android, or type `wrenchbrowse://arcade` in the Android address bar.
- **New Tab backgrounds on Android.** Settings → Appearance adds **New Tab background** with the
  same presets as desktop — match theme, Aurora, Sunset, Ocean and Forest — plus **Choose image**
  for a photo from the device. Picked images are decoded, rotated upright from EXIF, scaled down to
  a sensible size and re-encoded as JPEG inside the app's private files directory; the New Tab
  embeds that local copy as a `data:` URL with a readable scrim, so the page still needs no file or
  network access. Images stay hidden in private tabs, **Remove image** deletes the copy, and
  **Reset appearance** clears it too. Nothing is uploaded or synced.
- **Unit tests** for the shared Arcade rules (2048 merges and game-over detection, Minesweeper
  first-click safety and win/loss, Sudoku uniqueness and conflict checks), Arcade page wiring,
  Android background validation/embedding, Android image sizing/rotation/data-URL helpers and the
  Android Arcade document builder. The Electron smoke test opens Arcade, starts a 2048 game and
  checks for zero network requests.

### Changed

- Version bumped to **1.14.0** (`app/package.json`, `app/package-lock.json`, Android `versionName`
  1.14.0 / `versionCode` 11400, artifacts `WrenchBrowse-Setup-1.14.0.exe`,
  `WrenchBrowse-1.14.0-linux-x64.AppImage`, `WrenchBrowse-1.14.0-linux-x64.tar.gz` and
  `WrenchBrowse-Android-1.14.0.apk`). README, privacy policy, Android About text and the website
  were updated to describe the new features. Still no telemetry, no analytics, no ads and no
  accounts on any platform; WrenchBrowse is created and maintained by **slightlycrazyforyou on
  Discord (Owner)**.

## [1.13.0] - 2027-01-01

The 1.12 feature set reaches Android: the encrypted password vault, CSV export tutorial, Reader
typography, Memory Saver, tab groups, New Tab layout options, privacy switches and a switch/import
helper — all local-only, with zero telemetry, no accounts and no cloud sync.

### Added

- **Local encrypted password vault on Android.** New vaults use the same envelope design as
  desktop: a random 256-bit data key encrypts the logins with AES-256-GCM and is wrapped
  separately by the master password and a one-time 32-character recovery key (8 groups of 4, no
  ambiguous characters) using PBKDF2-HMAC-SHA256 with 210,000 iterations. **Forgot master
  password?** unlocks with the recovery key, sets a new master password and shows a fresh recovery
  key; changing the master keeps the recovery key, regenerating it stops the old one working, and
  a forgotten vault can be reset only after typing `RESET`. Entries support search, tags,
  favorites, notes and password history; CSV exports import through Android's system file picker;
  the offline Generator 2.0 supports random passwords and passphrases with a live strength meter
  and **Use in form**. Copied secrets clear from the clipboard after 30 seconds, the vault locks
  after 5 minutes in the background, and it is hidden in private mode. OS-keychain quick unlock
  and biometric unlock are not included on Android.
- **Password CSV export tutorial on Android.** A local-only guide covers exporting saved logins
  from Chrome Android and Brave Android, the desktop-export-and-transfer route for Edge, Firefox,
  Vivaldi and Opera (their Android apps cannot export a CSV), importing the file through
  WrenchBrowse's file picker and deleting the unencrypted CSV from Downloads/Files. It loads no
  remote assets and makes no network requests.
- **Why WrenchBrowse on Android.** A bundled, local-only comparison page reachable from the menu
  and About follows the active theme and accent, contains no scripts or links, uses a strict
  `default-src 'none'` Content-Security-Policy and makes zero network requests.
- **Reader typography on Android.** Settings → Reader view chooses the reading theme (app, dim,
  sepia, paper), font (serif, sans, monospace), line spacing and reading width alongside the
  existing A− / A+ text size. The choices are stored only in SharedPreferences and apply to
  regular tabs; the reader page keeps its no-script, no-network CSP.
- **Memory Saver on Android.** Settings → Performance puts inactive tabs to sleep after 1, 5, 15,
  30 or 60 minutes, or never. Sleep releases the tab's WebView while keeping its title, URL and
  history; sleeping tabs show 💤 in the tab switcher and wake when selected. The active tab and
  loading tabs are never put to sleep.
- **Tab groups in the Android tab switcher.** Create up to 12 colored groups and assign tabs from
  a per-tab picker. Group headers collapse/expand (▾ / ▸), long-pressing a header deletes the
  group without closing its tabs, and groups are stored locally in SharedPreferences JSON. Private
  mode has no groups.
- **New Tab customization on Android.** Settings → Appearance adds **Hide the search box** and
  **Minimal layout** (hides the clock, search and privacy pill so quick links sit at the top).
- **Cookie & site data switches on Android.** Settings → Privacy adds **Block third-party
  cookies** (applied live and on the next launch) and **Clear cookies, site data and form data when
  WrenchBrowse closes** for regular tabs. WebView has no selective allowlist, so clear-on-close
  clears all regular cookie/site data; bookmarks, history and the vault are never touched.
- **Switch to WrenchBrowse helpers on Android.** Settings adds **Import bookmarks HTML…**
  (Netscape bookmark export through the system file picker, duplicates skipped against existing
  bookmarks, 5,000-bookmark limit), the CSV export guide and **Open vault**. Android's sandbox
  prevents WrenchBrowse from reading another browser's app data directly, and the screen says so.
- **Unit tests** for the Android vault crypto and store round-trips, recovery and reset flows,
  MiniJson, password generator and strength meter, bookmark HTML import, CSV guide, Why page and
  tab groups, alongside updated Appearance and Reader typography tests.

### Changed

- Version bumped to **1.13.0** (`app/package.json`, `app/package-lock.json`, Android `versionName`
  1.13.0 / `versionCode` 11300, artifacts `WrenchBrowse-Setup-1.13.0.exe`,
  `WrenchBrowse-1.13.0-linux-x64.AppImage`, `WrenchBrowse-1.13.0-linux-x64.tar.gz` and
  `WrenchBrowse-Android-1.13.0.apk`). The desktop build is feature-identical to 1.12.1; the
  Android About text, README, privacy policy and website were updated to describe the new Android
  features. Still no telemetry, no analytics, no ads and no accounts on any platform.

## [1.12.1] - 2026-12-31

A small 1.12 patch: the tab-group picker no longer overlaps long tab URLs, and moving passwords in from another browser now has a built-in tutorial.

### Added

- **Password CSV export tutorial.** A **How to export a CSV from your old browser** button in Passwords — and matching **How to export a passwords CSV…** buttons in Switch to WrenchBrowse and the first-run wizard — opens a local-only, step-by-step guide. It covers exporting saved logins as a CSV from Brave, Google Chrome / Chromium, Microsoft Edge, Mozilla Firefox, Vivaldi and Opera, then creating or unlocking the WrenchBrowse vault, importing the CSV and deleting the plain-text export securely. The guide loads no remote assets, makes no network requests and warns clearly that an exported CSV is unencrypted.

### Fixed

- **Tab groups tab picker overlap.** In Tab groups → Assign tabs to a group, long tab titles and URLs (including local `file:///` New Tab URLs) now truncate with an ellipsis inside their own row instead of running underneath the group dropdown. The cookie/site-data list shares the same row layout and gets the same clean truncation.
- **CSV guide without a vault.** The tutorial button stays available in Passwords even before the vault is created or while it is locked, so you can read the export steps first.

### Changed

- Version bumped to **1.12.1** (`app/package.json`, `app/package-lock.json`, Android `versionName` 1.12.1 / `versionCode` 11201, artifacts `WrenchBrowse-Setup-1.12.1.exe`, `WrenchBrowse-1.12.1-linux-x64.AppImage`, `WrenchBrowse-1.12.1-linux-x64.tar.gz` and `WrenchBrowse-Android-1.12.1.apk`). The desktop features from 1.12.0 are unchanged; Android remains a maintenance build with the 1.11.0 feature set.

## [1.12.0] - 2026-12-31

The "everything in its place" release — tabs, the password vault and everyday privacy controls are rebuilt on Windows and Linux.

### Added

- **Rebuilt password vault with a recovery key.** New vaults use envelope encryption: a random
  256-bit data key seals your logins with AES-256-GCM, and that data key is wrapped separately by
  your master password and by a 32-character recovery key (8 groups of 4, no ambiguous characters).
  Creating a vault or changing the master password shows the recovery key once, with copy and
  confirmation controls; **Forgot master password?** unlocks with the recovery key, sets a new
  master password and immediately shows a fresh recovery key — the old one stops working. Vaults
  created by earlier versions upgrade automatically on their next unlock and keep working with the
  old master password until a recovery key is added. The vault UI is rebuilt around search, tags,
  favorites, per-login extra URLs, password history, undo for deleted logins, sorting and clear
  warnings that if you lose the master password **and** the recovery key, the vault cannot be
  decrypted. **Vault settings** adds guarded change-master-password and regenerate-recovery-key
  actions, and a forgotten vault can be reset only after typing `RESET`; reset deletes only
  `vault.json` and `quick-unlock.bin`, never bookmarks, history or settings.
- **OS-keychain quick unlock.** Optionally store the vault's random data key through Electron's
  `safeStorage` (DPAPI on Windows, the OS keyring on Linux) so a locked vault can be reopened with
  one click. The master password is never stored, the key file is bound to the vault's id, and
  Linux's plaintext `basic_text` fallback is refused. Turning quick unlock off, resetting the
  vault, changing the master password, recovering the vault or regenerating the recovery key
  removes the old key file.
- **Generator 2.0.** The offline password generator now supports random passwords and passphrase
  mode (word count, separator, capitalization), length and character-set controls, ambiguous
  character exclusion, a live strength/entropy meter, and **Use in form** to fill the add-login
  form. Everything runs locally with Node's built-in `crypto`.
- **Memory Saver.** Settings → General can put inactive tabs to sleep after 1, 5, 15, 30 or 60
  minutes, or be turned off entirely. The active tab, loading tabs and tabs playing audio are
  never put to sleep.
- **Vertical tabs and compact density.** Settings → General switches the tab strip to a left-hand
  rail and offers a tighter density for tabs, toolbar, bookmarks bar, side panel and find bar; the
  page area follows the new geometry. Both still work with the existing themes.
- **Tab groups.** Create colored groups in the side panel, assign any open tab to a group,
  collapse a group to a chip in the tab strip, expand it again, rename it or delete the group
  without closing its tabs. Groups persist in `tab-groups.json`.
- **New Tab customization.** Choose the theme background or Aurora, Sunset, Ocean, Forest, or a
  local image file; switch between comfortable and compact density; use a minimal layout that
  hides the clock and search; and add, edit or remove your own quick-link tiles. All choices stay
  in local `settings.json`, and the new tab page loads no remote assets.
- **Reader view typography.** Reader offers a theme (Dim, Sepia, Paper), font (serif, sans or
  mono), text size, reading width and line spacing. Preferences live only in the reader window's
  local storage, and the existing A− / A+ text-size preference migrates automatically.
- **Cookie & site data controls.** Settings → Privacy lists cookies and site data by site with
  per-site clearing, a one-click clear-all, a **block third-party cookies** switch (Chromium's
  third-party-cookie phase-out switch, applied on the next launch) and **clear cookies and site
  data when WrenchBrowse closes** with an allowlist that keeps the chosen domains and their
  subdomains. Clearing site data covers cookies, local storage, IndexedDB, service workers, cache
  storage and more; it never touches bookmarks, history or passwords.
- **First-run "Switch to WrenchBrowse" wizard.** A fresh profile opens with a short wizard that
  scans this PC for Chromium-based browsers (Brave, Chrome, Edge, Chromium, Vivaldi, Opera),
  lists profiles that have bookmarks, history or preferences, and offers a one-click import.
  Brave profiles are offered first. Firefox users get export instructions for bookmarks and
  passwords. The wizard can be reopened from Settings → Import & Switch, and Escape or Skip
  finishes onboarding without changing anything.
- **Repeatable import.** Settings → Import & Switch can be used at any time: re-scan profiles,
  choose which of bookmarks, history, search engine and appearance settings to merge, keep your
  existing data, and skip duplicates. Encrypted browser passwords are deliberately never read —
  the wizard points to each browser's own CSV export, which can then be imported from the
  Passwords section.
- **"Why WrenchBrowse" comparison.** A bundled, local-only page opened from Settings or the side
  panel compares WrenchBrowse with mainstream browsers across telemetry, accounts, ads, tracker
  blocking, offline reading, password vault, page size and cost, following the active theme and
  accent. It makes zero network requests.
- **Documentation and website** cover the new features on the landing page, in the README, in the
  in-app Shortcuts & About panel and in `site/llms.txt`.

### Changed

- Version bumped to **1.12.0** (`app/package.json`, `app/package-lock.json`, Android
  `versionName`/`versionCode` 11200, artifacts `WrenchBrowse-Setup-1.12.0.exe`,
  `WrenchBrowse-1.12.0-linux-x64.AppImage`, `WrenchBrowse-1.12.0-linux-x64.tar.gz` and
  `WrenchBrowse-Android-1.12.0.apk`). The Android build is a maintenance release keeping the
  1.11.0 feature set; the new features in this release are desktop-focused.
- New desktop modules `app/cookies.js`, `app/importer.js`, `app/why.html` and `app/why.js` are
  included in the packaged app file allowlist. The blocker still runs in subresource interception
  only and never blocks the page you navigate to.
- The first-run flow no longer drops you straight onto the Support page alone: the Support tab
  still opens on every launch with zero network requests, and the wizard appears on top for a
  fresh profile until it is finished or skipped.

### Fixed

- **Forgotten master password no longer means a lost vault.** A written-down recovery key can
  open the vault, set a new master password and rotate the recovery key in place, with explicit
  warnings about the consequences of resetting instead.
- Clearing cookies or site data from Settings no longer requires clearing all history, and the
  allowlist accepts pasted URLs or domains while rejecting entries that contain spaces.
- Toolbar-only IPC handlers, including the new vault, group, privacy, migration and overlay
  channels, verify the sender is the toolbar; page content still receives no Node APIs.

### Kept

- WrenchBrowse is created and maintained by **slightlycrazyforyou on Discord (Owner)**.
- No telemetry, analytics, trackers, ads, accounts or cloud sync. The Support screen still opens
  on every launch with zero network requests, Android still requests only `INTERNET`, and nothing
  in the new features contacts the network. Donations still come only from `app/donations.json`.
- Existing bookmarks, history, saved articles, settings, tabs and v1 password vaults are kept on
  upgrade.

## [1.11.0] - 2026-12-29

The "make it yours" release — appearance customization lands on Windows, Linux and Android.

### Added

- **Settings → Appearance on desktop (Windows and Linux):** five built-in themes (Wrench Dark,
  Midnight Blue, Forest, Ember and Daylight), nine accent color presets plus a custom color
  picker, a toggle for the bookmarks bar, and new tab options for the clock, quick links and
  reduced motion. Everything applies immediately across the toolbar, side panel, new tab page,
  Reader view, error page and address-bar suggestions, is stored only in the local `settings.json`,
  and makes no network requests. Powered by a shared pure module, `app/appearance.js`, with unit
  tests and end-to-end smoke coverage.
- **Settings → Appearance on Android:** the same five themes, nine accent presets and custom
  `#RRGGBB` color, plus toggles for the new tab clock, quick links and reduced motion. Values are
  stored only in the app's private SharedPreferences; there is no bookmarks bar on Android.
  Theme and accent changes restyle the browser live on return from Settings without closing tabs
  or losing pages, and also apply to dialogs, menus, the new tab page, offline Reader view and the
  Support, History, Bookmarks, Saved articles and About screens. A "Reset appearance" button
  restores the defaults.
- **One source of truth for themes:** `scripts/sync-appearance.mjs` generates Android's
  `attrs.xml`, per-theme styles in `themes.xml` and `AppearanceData.kt` from `app/appearance.js`.
  A desktop test fails if the generated files drift; a JVM unit test checks the Kotlin palette
  math matches the desktop values.
- Appearance section in the README, `CHANGELOG.md`, `site/llms.txt` and the website.

### Changed

- Version bumped to **1.11.0** (`app/package.json`, `app/package-lock.json`, Android
  `versionName`/`versionCode` 11100, artifacts `WrenchBrowse-Setup-1.11.0.exe`,
  `WrenchBrowse-1.11.0-linux-x64.AppImage`, `WrenchBrowse-1.11.0-linux-x64.tar.gz` and
  `WrenchBrowse-Android-1.11.0.apk`).
- Android layouts, drawables and programmatic views take their colors from the resolved palette
  instead of hard-coded purple values; the Support coin badges keep their brand colors with
  contrast-safe ink, and the green/offline text adapts to light themes.
- Android Reader view is fully themed (light and dark) and follows the selected accent.
- The website and README now present the Linux `.tar.gz` as the recommended download; the
  AppImage stays available as an optional download for systems with FUSE (`libfuse2`), since it
  can silently do nothing when FUSE is missing.

### Kept

- WrenchBrowse is created and maintained by **slightlycrazyforyou on Discord (Owner)**.
- No telemetry, analytics, trackers, ads, accounts or cloud sync; appearance settings never leave
  the device and need no network. The Support screen still opens on every launch with zero
  network requests, and Android still requests only `INTERNET`.
- Existing settings, bookmarks, history, saved articles, tabs and passwords are untouched.

## [1.10.0] - 2026-12-28

The "Gentoo Linux" release — WrenchBrowse now runs natively on Linux desktops, with official
AppImage and tarball downloads and a ready-to-use Gentoo Portage overlay.

### Added

- **Linux desktop support.** The Electron app now runs on x86-64 Linux (glibc) with every desktop
  feature: tabs, sleeping tabs, local-only suggestions, find in page, per-site zoom, private tabs
  in a separate in-memory session, the encrypted password vault, Offline Reader Mode and Saved
  articles, the Ghostery ad/tracker blocker, the zero-request Support page and the keyboard-first
  tab switcher. Data lives in `$XDG_CONFIG_HOME/WrenchBrowse` (usually `~/.config/WrenchBrowse`),
  with the same file names as on Windows.
- **Linux packaging.** `npm run dist:linux` builds `WrenchBrowse-1.10.0-linux-x64.AppImage` and
  `WrenchBrowse-1.10.0-linux-x64.tar.gz` with electron-builder, using the PNG app icon, a desktop
  entry with `StartupWMClass=wrenchbrowse` (`desktopName` + `syncDesktopName`), and no default
  Electron File/Edit/View menu.
- **Gentoo overlay.** [`packaging/gentoo/`](packaging/gentoo/README.md) is a local Portage overlay
  containing `www-client/wrenchbrowse-bin` (EAPI 8 binary ebuild). It installs the official release
  tarball to `/opt/wrenchbrowse`, adds `/usr/bin/wrenchbrowse`, an application menu entry and a
  512×512 icon, marks Chromium's `chrome-sandbox` helper root-owned setuid so the sandbox works even
  without unprivileged user namespaces, and documents install/update steps.
- **Release automation for Linux.** The release workflow now builds Windows, Linux and Android in
  separate jobs, verifies the Linux archive layout and Android signature, and publishes all four
  artifacts plus a combined `SHA256SUMS.txt`; CI builds the Linux packages on every push/PR.
- Linux build instructions, Gentoo overlay instructions and Linux data paths across the README,
  `PRIVACY.md`, `SECURITY.md`, `CONTRIBUTING.md`, website and `llms.txt`.

### Changed

- Version bumped to **1.10.0** (`app/package.json`, `app/package-lock.json`, Android
  `versionName`/`versionCode` 11000, artifacts `WrenchBrowse-Setup-1.10.0.exe`,
  `WrenchBrowse-1.10.0-linux-x64.AppImage`, `WrenchBrowse-1.10.0-linux-x64.tar.gz` and
  `WrenchBrowse-Android-1.10.0.apk`).
- The window icon uses `icon.ico` on Windows and `icon.png` on Linux; the in-app About text now says
  Windows and Linux.
- `PRIVACY.md` and `SECURITY.md` describe Linux storage paths and the Linux package/sandbox model.

### Kept

- WrenchBrowse is created and maintained by **slightlycrazyforyou on Discord (Owner)**.
- No telemetry, analytics, trackers, ads, accounts or cloud sync; the Support WrenchBrowse screen
  still makes zero network requests; Android still requests only `INTERNET`.
- Windows data in `%APPDATA%\WrenchBrowse` and Android data in `sites.db` are unchanged on upgrade.

## [1.9.0] - 2026-12-27

The "read it your way" release — Offline Reader Mode and a local Saved articles library on Windows
and Android.

### Added

- **Reader view on Windows.** Press **F9** or click 📖 in the toolbar to open a clean, text-only
  reading pane in the current tab. Title, byline, site, headings, paragraphs, quotes, lists and code
  blocks are extracted locally with Mozilla Readability 0.6.0 (Apache-2.0, vendored) and rendered
  as escaped plain text — no page HTML, scripts, images, ads or trackers. A− / A+ adjust text size
  (15–28 px, saved locally), and Back (or F9 / the ← Page button) returns to the original page live.
- **Save offline & Saved articles on Windows.** Save a text-only snapshot to `saved-articles.json`
  in the app's data folder and reopen or remove it any time from the new **Saved articles** side
  panel — no connection needed. Up to 200 articles / 8,000,000 characters; saving the same URL again
  updates its snapshot.
- **Reader view on Android.** ⋮ → **📖 Reader view** renders the same sanitized text blocks in a
  static, script-free reader page with a strict `default-src 'none'` Content-Security-Policy,
  adjustable text size (in-memory for private tabs), and Back or ← Page to return to the live page.
- **Save offline & Saved articles on Android.** ⋮ → **Save offline** writes a text-only snapshot to
  a new `saved_articles` table in the local `sites.db` (database upgraded from v1 to v2 without
  touching existing history or bookmarks). ⋮ → **Saved articles** opens a searchable local library
  where you can tap to read, long-press to copy the link or remove. Saved-article tabs never enter
  history or reopen-closed-tab memory.
- **Privacy guardrails.** Private tabs can use Reader view, but never save articles; the Saved
  articles library is hidden/unavailable in private mode. Windows IPC for reader save/list/open/
  delete is restricted to the toolbar and rejects private tabs; the desktop reader API is only
  exposed to local `reader.html`. Android's reader page allows no scripts, images or network
  requests, and reader schemes are blocked from regular pages.
- Unit tests for the desktop reader normalization/saved-list helpers and the F9 shortcut, a desktop
  smoke pass over Reader view, Save offline, Saved articles and private tabs, and Android JVM tests
  for reader block sanitization, article normalization, HTML escaping and reader actions.

### Changed

- Android's shared `reader-extract.js` is copied byte-for-byte from the desktop extractor; a unit
  test fails if the copies drift.
- Version bumped to **1.9.0** (`app/package.json`, `app/package-lock.json`, Android
  `versionName`/`versionCode` 10900, artifacts `WrenchBrowse-Setup-1.9.0.exe` and
  `WrenchBrowse-Android-1.9.0.apk`).
- README, `PRIVACY.md`, `llms.txt` and the website document Reader view, saved articles, the local
  storage they use and the vendored Readability license.

### Kept

- WrenchBrowse is created and maintained by **slightlycrazyforyou on Discord (Owner)**.
- No telemetry, analytics, trackers, ads, accounts or cloud sync; no new Android permissions beyond
  `INTERNET`; the Support WrenchBrowse screen still makes zero network requests.

## [1.8.2] - 2026-12-26

The "clean glyphs on Android" release — a small fix for garbled symbols in the 1.8.1 Android app.

### Fixed

- **Support screen currency symbols on Android.** The Bitcoin, Litecoin and Ethereum badges
  showed garbled double-encoded characters instead of **₿**, **Ł** and **Ξ**. The strings are
  restored to proper UTF-8, so the Support WrenchBrowse screen renders the real glyphs again.
- **Bookmark star and History separators on Android.** The bookmark row prefix now shows **★**
  and History entries use a proper middle dot (**·**) between the URL, time and visit count
  instead of garbled characters.
- Added an Android unit test (`EncodingTest`) that scans every Kotlin source and XML resource for
  common double-encoded UTF-8 sequences and checks the Support screen coin glyphs, so this class
  of corruption fails CI instead of reaching a build.

### Changed

- Version bumped to **1.8.2** (`app/package.json`, `app/package-lock.json`, Android
  `versionName`/`versionCode` 10802, artifacts `WrenchBrowse-Setup-1.8.2.exe` and
  `WrenchBrowse-Android-1.8.2.apk`).
- No behavioural changes: everything from 1.8.1 — Android private tabs in their own process and
  WebView profile, private tabs on Windows, the bundled Android blocklist, zero telemetry and the
  zero-request Support screen — is unchanged.

### Kept

- WrenchBrowse is created and maintained by **slightlycrazyforyou on Discord (Owner)**.

## [1.8.1] - 2026-12-26

The "private tabs on Android" release.

### Added

- **Private tabs on Android.** Open one from ⋮ → **New private tab** or the **🕶 New private tab**
  button in the tab switcher.
  - Private tabs run in a dedicated `:private` process with their own WebView data directory
    (`app_webview_private`), so cookies, localStorage, IndexedDB, cache and HTTP auth are fully
    isolated from regular tabs.
  - Closing the last private tab, **Close all private tabs**, or backing out of private mode clears
    cookies, site data, cache and HTTP auth, deletes the private profile directory and ends the
    private process. Stale private data left by a crash or task swipe is removed on the next app
    start.
  - Private tabs skip history, address-bar suggestions, saved per-site zoom and
    reopen-closed-tab memory; Android autofill is disabled for them. Downloads are still saved to
    the Downloads folder and bookmarks you explicitly save are kept.
  - Distinct private chrome: purple top and bottom bars, a "🕶 Private browsing · not saved to
    history · downloads kept" banner, a private new-tab page, a "🕶 Private tabs" switcher title and
    private-tagged tab rows.
  - The About screen now explains Android private tabs instead of saying they don't exist yet.
- Unit tests for private-process detection and the private WebView profile directory name.

### Changed

- Version bumped to **1.8.1** (`app/package.json`, `app/package-lock.json`, Android
  `versionName`/`versionCode` 10801, artifacts `WrenchBrowse-Setup-1.8.1.exe` and
  `WrenchBrowse-Android-1.8.1.apk`).
- README, `PRIVACY.md`, `llms.txt` and the website document Android private tabs and the separate
  private profile.
- The Android browser UI is shared by `BrowserActivity`, with `MainActivity` (regular tabs) and
  `PrivateActivity` (private tabs) as thin subclasses.

### Kept

- Zero telemetry, zero analytics, no accounts, no ads on both platforms.
- Windows 1.8.1 keeps everything from 1.8.0; your data in `%APPDATA%\WrenchBrowse` is kept on
  upgrade.
- WrenchBrowse is created and maintained by **slightlycrazyforyou on Discord (Owner)**.

## [1.8.0] - 2026-12-26

The "private tabs + Android" release.

### Added

- **WrenchBrowse for Android** (`android/`, package `com.wrenchbrowse.app`, version 1.8.0,
  versionCode 10800, minSdk 29 / Android 10+, targetSdk 34). A native Kotlin app built on Android
  WebView with standard Android views — no AndroidX, no Compose.
  - Real multi-tab browsing: multiple tabs, tab switcher, new tab, close and reopen closed tab.
  - History and bookmarks in a local SQLite database (`sites.db`), local address-bar suggestions,
    find in page, per-site zoom, desktop site, downloads, file chooser and fullscreen video.
  - Bundled ad/tracker blocklist (StevenBlack unified hosts, 91,974 domains, MIT) loaded into
    memory at startup; matching subresources get an empty `204`, and main frames are never blocked.
  - Support WrenchBrowse opens on every launch, reads addresses from the bundled
    `app/donations.json` (copied into assets at build time) and makes **zero network requests**;
    wallet intents are fired only on a user tap.
  - Hardening: Google Safe Browsing disabled, permission requests denied, user agent stripped of
    `wv`/`Version/4.0` and tagged `WrenchBrowse/<version>`, only the `INTERNET` permission.
  - JUnit tests for the blocklist and URL/search helpers; the APK is built and signed in CI and
    published on GitHub Releases as `WrenchBrowse-Android-1.8.0.apk` with no Google Play listing
    yet.
  - **Not included in 1.8.0:** private/incognito tabs on Android. WebView shares one cookie jar,
    so the About screen says so honestly.
- **Private tabs on Windows.** Press `Ctrl+Shift+N` or click the 🕶 button in the tab strip.
  - Private tabs share one separate in-memory session (`wb-private-…`, not `persist:`), with its
    own cookies and storage; regular and private tabs never mix.
  - Private tabs don't write to history or suggestions, never trigger the save-password prompt,
    are excluded from "reopen closed tab" and don't read or save per-site zoom.
  - Closing the last private tab — or quitting the app — clears that session's storage, cache,
    auth cache, host resolver cache and open connections.
  - The toolbar gets a private badge and colour, each private tab is marked with 🕶, and the quick
    tab switcher tags private tabs. The About panel and shortcut list document the feature.
- Android job in CI (`testDebugUnitTest` + `assembleDebug` on JDK 17) and signed release APK
  build + `apksigner` verification in the release workflow. `SHA256SUMS.txt` now lists both the
  Windows installer and the Android APK.

### Changed

- Version bumped to **1.8.0** (`app/package.json`, `app/package-lock.json`, Android
  `versionName`/`versionCode`, installer artifact `WrenchBrowse-Setup-1.8.0.exe`).
- Website, README, `PRIVACY.md` and `llms.txt` now cover both platforms, the Android APK download
  and its SHA-256, private tabs, and Android's on-device storage and permissions.
- `PRIVACY.md` now credits the owner and documents what private tabs do and do not wipe
  (downloads and explicitly saved bookmarks are kept), and that Android 1.8.0 has no private mode.
- Desktop smoke test now also exercises a private tab: opens one, navigates, verifies it never
  reaches history, closes it, and checks a regular tab still records history.

### Kept

- Zero telemetry, zero analytics, no accounts, no ads on both platforms.
- Windows data (`history.json`, `bookmarks.json`, settings, `zoom.json`, vault, filter cache)
  stays in `%APPDATA%\WrenchBrowse` and is picked up after an in-place upgrade.
- The Windows installer remains unsigned pending a paid certificate; the Android APK is signed
  with the project release key so future updates install over 1.8.0.
- WrenchBrowse is created and maintained by **slightlycrazyforyou on Discord (Owner)**.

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

[1.10.0]: https://github.com/WrenchBrowser/wrenchbrowse/releases/tag/v1.10.0
[1.9.0]: https://github.com/WrenchBrowser/wrenchbrowse/releases/tag/v1.9.0
[1.8.2]: https://github.com/WrenchBrowser/wrenchbrowse/releases/tag/v1.8.2
[1.8.1]: https://github.com/WrenchBrowser/wrenchbrowse/releases/tag/v1.8.1
[1.8.0]: https://github.com/WrenchBrowser/wrenchbrowse/releases/tag/v1.8.0
[1.7.0]: https://github.com/WrenchBrowser/wrenchbrowse/releases/tag/v1.7.0
[1.6.0]: https://github.com/WrenchBrowser/wrenchbrowse/releases/tag/v1.6.0
[1.5.0]: https://github.com/WrenchBrowser/wrenchbrowse/releases/tag/v1.5.0
