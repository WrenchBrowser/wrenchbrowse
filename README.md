<p align="center">
  <img src="site/assets/icon-512.png" alt="WrenchBrowse icon" width="96" height="96" />
</p>

<h1 align="center">WrenchBrowse</h1>

<p align="center">
  A free, open-source, tracker-free browser for Windows, Linux and Android.<br />
  No telemetry. No ads. No accounts. No trackers. Free forever.
</p>

---

WrenchBrowse is a small desktop browser for Windows 10/11 and Linux (including Gentoo) built on
Electron and Chromium, plus a native Kotlin app for Android 10+ built on Android's WebView. It was
started as a college project with one simple idea: a browser should just show you the web and stay
out of your way. It ships with ad and tracker blocking on by default, private tabs on desktop and
Android, Offline Reader Mode with locally saved articles on every platform, a local encrypted
password vault with a recovery key on desktop and Android (plus OS-keychain quick unlock on
desktop), Memory Saver, vertical tabs on desktop, tab groups, New Tab customization (including
custom backgrounds on Android), an Offline Arcade with three no-internet games, Reader
typography, cookie and site-data controls, a first-run switcher on desktop that imports from Brave
and other browsers, address-bar suggestions that never leave your device, find-in-page, per-site
zoom and a keyboard-first tab switcher on desktop.

You may also see it typed as **WrenchBrowser** — it's the same browser and the same repository.

WrenchBrowse is created and maintained by **slightlycrazyforyou on Discord (Owner)**.

It is and always will be free. Donations are optional and never unlock anything — they just help
keep the project going. See the [support section](#support-wrenchbrowse).

## Download

Grab the latest installer or APK from the [Releases page](https://github.com/WrenchBrowser/wrenchbrowse/releases):

**Windows**

- **File:** `WrenchBrowse-Setup-1.14.0.exe`
- **System:** Windows 10 / 11, 64-bit
- **Install:** per-user, no administrator rights required, Desktop and Start Menu shortcuts
- **Upgrades:** install over an older version — your bookmarks, history, saved articles, settings and vault are kept
- **License:** MIT

The installer is **not code-signed** with a paid certificate yet, so Windows SmartScreen may show
"Windows protected your PC". Click **More info → Run anyway**, and check the SHA-256 hash shown on
the [website](https://wrenchbrowser.github.io/wrenchbrowse/#download) against the
`SHA256SUMS.txt` attached to the release, or build it yourself from source (below).

**Linux (x86-64, including Gentoo)**

- **Files:** `WrenchBrowse-1.14.0-linux-x64.tar.gz` (recommended — unpack and run
  `./wrenchbrowse`) and an optional `WrenchBrowse-1.14.0-linux-x64.AppImage` (single file, requires
  FUSE/`libfuse2`)
- **System:** Linux on x86-64 with glibc and a modern desktop (X11 or Wayland)
- **Data:** stored in `$XDG_CONFIG_HOME/WrenchBrowse` (usually `~/.config/WrenchBrowse`), the same
  folder the Gentoo package uses; every desktop feature works, including the vault, private tabs,
  Reader view and Saved articles
- **Gentoo package:** the [`packaging/gentoo/`](packaging/gentoo/README.md) directory is a ready-to-use
  Portage overlay with `www-client/wrenchbrowse-bin`:

  ```sh
  git clone https://github.com/WrenchBrowser/wrenchbrowse.git
  sudo mkdir -p /var/db/repos/wrenchbrowse /etc/portage/repos.conf /etc/portage/package.accept_keywords
  sudo cp -a wrenchbrowse/packaging/gentoo/. /var/db/repos/wrenchbrowse/
  printf '[wrenchbrowse]\nlocation = /var/db/repos/wrenchbrowse\npriority = 50\n' \
    | sudo tee /etc/portage/repos.conf/wrenchbrowse.conf
  echo 'www-client/wrenchbrowse-bin ~amd64' \
    | sudo tee /etc/portage/package.accept_keywords/wrenchbrowse
  sudo emerge --ask www-client/wrenchbrowse-bin
  ```

  The ebuild installs the official release tarball into `/opt/wrenchbrowse`, adds a launcher,
  desktop entry and icon, and sets up Chromium's root-owned setuid sandbox helper. Read
  [`packaging/gentoo/README.md`](packaging/gentoo/README.md) for details and updates.

- **Run the tarball (recommended):**

  ```sh
  tar -xzf WrenchBrowse-1.14.0-linux-x64.tar.gz
  cd WrenchBrowse-1.14.0-linux-x64
  ./wrenchbrowse
  ```
- **Run the optional AppImage:**

  ```sh
  chmod +x WrenchBrowse-1.14.0-linux-x64.AppImage
  ./WrenchBrowse-1.14.0-linux-x64.AppImage
  ```

  The AppImage needs FUSE (`libfuse2`). Without it, launching from a file manager can silently do
  nothing; run it from a terminal with `--appimage-extract-and-run` instead, or use the tarball.
  If Chromium's sandbox cannot start because unprivileged user namespaces are disabled, use the
  Gentoo package (which installs a root-owned setuid `chrome-sandbox`) or make the extracted
  tarball's `chrome-sandbox` root-owned with mode `4755`. Do not run the browser as root and do not
  pass `--no-sandbox`.

- **License:** MIT

**Android**

- **File:** `WrenchBrowse-Android-1.14.0.apk` (signed release build, about 3 MB)
- **System:** Android 10 or newer (minSdk 29); ARM64 or x86-64 devices
- **Install:** copy the APK to your phone or download it there, open it, and allow installs from
  that browser or file manager when Android asks (Settings → Apps → Special access → Install unknown
  apps). It is distributed on GitHub Releases for now; there is no Google Play listing.
- **Package:** `com.wrenchbrowse.app`
- **Upgrades:** install over an older version signed with the same key — history, bookmarks, saved
  articles and settings are kept, and private tabs are included.
- **No permissions requested** beyond `INTERNET`.

> **Chrome says "File might be harmful" when downloading the APK?** That's Chrome's standard Safe
> Browsing warning for any APK installed outside Google Play — it is not a virus detection on
> WrenchBrowse. Tap **Download anyway**, allow installs from your browser or file manager when
> Android asks, and if Play Protect says the app is unknown, tap **More details → Install anyway**.
> WrenchBrowse is not listed on Google Play, so sideloading is the only way to install it. Verify
> the APK's SHA-256 against the [website](https://wrenchbrowser.github.io/wrenchbrowse/#download)
> or `SHA256SUMS.txt` before installing.

## Features

- **Blockers on from the start.** Ads and trackers are filtered by default with the open-source
  Ghostery ad-blocking engine and community filter lists (EasyList, EasyPrivacy, Peter Lowe,
  uBlock Origin). Lists are cached locally and refreshed weekly in the background.
- **Password vault built in, with a recovery key.** Save logins in an encrypted vault protected by
  a master password. The random 256-bit data key behind AES-256-GCM is wrapped separately by your
  master password and by a 32-character recovery key, so forgetting your master password no longer
  has to mean losing every saved login: **Forgot master password?** opens the vault with the
  recovery key, lets you set a new master password and shows a fresh recovery key. Without either
  the master password or the recovery key the vault cannot be decrypted, and the UI says so
  clearly. Vaults from older versions upgrade automatically on the next unlock. Organize logins
  with tags, favorites, additional URLs, search, sorting and password history; undo deleted logins;
  lock the vault manually or after 5 idle minutes; copied secrets clear from the clipboard after
  30 seconds. On Windows and Linux you can enable **OS-keychain quick unlock** (DPAPI or the OS
  keyring through Electron `safeStorage`) to reopen a locked vault without typing the master
  password — the master password itself is never stored. Import credentials from Chrome, Edge or
  Firefox CSV exports, use the rebuilt offline Generator 2.0 for random passwords or passphrases
  with a live strength meter, and optionally save logins when you sign in. A built-in **How to export
  a CSV from your old browser** tutorial (also linked from Switch to WrenchBrowse and the first-run
  wizard) walks through exporting to CSV from Brave, Chrome, Edge, Firefox, Vivaldi and Opera, then
  importing the file and deleting the plain-text export. **Android** has the same vault features
  (envelope AES-256-GCM, PBKDF2-HMAC-SHA256 key wrapping, recovery key, tags, favorites, notes,
  password history, search, CSV import through the system file picker, Generator 2.0, 30-second
  clipboard clear, five-minute auto-lock); OS-keychain quick unlock is desktop-only.
- **Memory Saver.** Background tabs go to sleep after an idle period you choose in Settings —
  1, 5, 15, 30 or 60 minutes, or off — and release their memory. Click a dimmed tab to wake it.
  The active tab, tabs playing audio and tabs still loading are never put to sleep. Memory Saver
  also runs on Android, where sleeping tabs show a 💤 in the tab switcher.
- **Vertical tabs & compact density.** Settings → General can move the tab strip to a left-hand
  rail and tighten the toolbar, tabs, bookmarks bar and side panel. The page area follows the new
  chrome size, and both options work with every theme.
- **Tab groups.** Group tabs from the side panel with a name and color, collapse a group to a chip
  in the tab strip, expand it again, rename it or delete the group while keeping its tabs open.
  Groups are stored locally in `tab-groups.json`. On Android, tab groups live in the tab switcher —
  colored, collapsible sections with a per-tab group picker, long-press to delete a group, and no
  groups in private mode.
- **New Tab customization.** Pick the theme background or Aurora, Sunset, Ocean, Forest, or a local
  image; choose comfortable or compact density; use a minimal layout that hides the clock and
  search; and add, edit or remove your own quick-link tiles. Tiles and backgrounds stay on your
  device in `settings.json` (image backgrounds are copied into your WrenchBrowse data folder).
  Android adds **Hide the search box** and **Minimal layout** (hides the clock, search and privacy
  pill so your quick links sit at the top).
- **Cookie & site data controls.** Settings → Privacy lists cookies and site data by site so you
  can clear one site or everything, blocks third-party cookies on the next launch if you flip
  that switch, and can clear cookies and site data whenever WrenchBrowse closes while keeping an
  allowlist of domains (and their subdomains) such as your bank or email. Clearing site data
  never touches bookmarks, history or passwords. Android offers the same third-party cookie
  blocking and clear-on-close switches (WebView cannot selectively keep an allowlist there).
- **Switch to WrenchBrowse — first-run wizard and repeatable import.** A fresh profile opens with
  a short wizard that finds Chromium-based browsers on this PC (Brave first, plus Chrome, Edge,
  Chromium, Vivaldi and Opera) and can bring over bookmarks, history, search engine and
  appearance preferences from a chosen profile. The same panel stays available in Settings →
  Import & Switch, re-scans whenever you open it, merges without duplicates and never reads
  encrypted browser passwords (it points to each browser's own CSV export instead, which the
  Passwords section can import). Firefox gets manual export instructions.
- **Offline Arcade.** Three complete games bundled with the browser and playable with no internet:
  **2048** (swipe or arrow keys, one-step undo, keep going after 2048), **Minesweeper**
  (Beginner/Intermediate/Expert, first click always safe, flood fill, long-press or right-click
  flags, flag mode, timer and best times) and **Sudoku** (easy/medium/hard with a unique solution,
  pencil notes, conflict highlighting, undo, hints, mistake/time tracking and best times). Open it
  from the side panel's **Offline Arcade** button. High scores stay on your device; the page uses a
  strict no-network Content-Security-Policy (`default-src 'none'`) and follows your theme and
  accent.
- **Why WrenchBrowse.** A bundled, local-only comparison page opened from Settings or the side
  panel shows how WrenchBrowse differs from mainstream browsers on telemetry, accounts, ads,
  tracker blocking, offline reading, password vault, page size and cost. It follows your theme
  and accent and makes zero network requests.
- **Local-only suggestions.** Address-bar suggestions and inline autocomplete are ranked from your
  own history and bookmarks, right on your machine. No keystroke is sent anywhere.
- **Find in page.** Press Ctrl+F for a find bar with a live match count. Enter and Shift+Enter
  (or F3 and Shift+F3) jump between matches; Esc closes it and leaves the page's selection in place.
  It uses Chromium's built-in search on the active tab only — nothing is sent anywhere.
- **Per-site zoom.** Ctrl+= and Ctrl+- (or Ctrl + mouse wheel) zoom the current site, Ctrl+0 resets
  it to 100%, and a small toolbar badge shows the level and resets it on click. Levels are saved
  per website in `%APPDATA%\WrenchBrowse\zoom.json` on Windows and
  `$XDG_CONFIG_HOME/WrenchBrowse/zoom.json` on Linux, so a site reopens at the size you chose.
- **Keyboard-first tabs.** Ctrl+Shift+A opens a searchable switcher for your open tabs, Ctrl+Tab and
  Ctrl+Shift+Tab cycle through them, Ctrl+1 to Ctrl+9 jump straight to a tab (9 is the last tab),
  and Ctrl+Shift+T reopens the last closed tab (the last 20 are remembered while the app is open).
- **Offline Reader Mode & saved articles.** Press **F9** or click 📖 in the toolbar to strip a page
  down to its title and text — no scripts, ads or trackers. The reader page is local, allows no
  scripts or remote assets, and renders every block as escaped plain text. **Save offline** stores a
  text-only snapshot on your PC (at most 200 articles, 8,000,000 characters) under **Saved articles**
  in the side panel, where you can reopen or remove it without a connection. Reader typography
  controls offer Dim, Sepia and Paper themes, serif/sans/mono fonts, A− / A+ text size, three
  reading widths and three line spacings, all stored locally. Private tabs can use Reader view in memory, but never save articles and can't open the
  Saved articles library. On Android the same features live under ⋮ → **📖 Reader view**,
  **Save offline** and **Saved articles**, stored in the app's local `sites.db` database, and
  Settings offers the same reading theme, font, line spacing and width controls plus A− / A+.
- **Private tabs on desktop and Android.** On Windows and Linux, press Ctrl+Shift+N or click the 🕶
  button in the tab strip. On Android, tap ⋮ → **New private tab** or the **🕶 New private tab**
  button in the tab switcher. Private tabs don't write to history or suggestions, never offer to
  save passwords, aren't remembered for reopen and don't read or save per-site zoom. On desktop
  they share one separate in-memory session; on Android they run in their own process with a
  separate WebView profile, shown with a purple private banner. Cookies, cache, site data and HTTP
  auth are wiped when the last private tab closes (or when the browser quits on desktop). Downloads
  you start are still saved, and bookmarks you explicitly save are kept.
- **Shortcuts & About panel.** Press F1 or choose **Shortcuts & About** in the side panel for a
  full keyboard reference, the app version, a link to the source and the project credits.
- **Minimal by design.** Tabs, an address bar, a bookmarks bar and a side panel with Bookmarks,
  Saved articles, History, Downloads, Passwords, Tab groups, Settings, Switch to WrenchBrowse and
  Shortcuts & About. Nothing else until you open it (besides the Support tab on launch and the
  first-run wizard).
- **Search your way.** Brave Search, DuckDuckGo, Mojeek, Ecosia, Google, Bing — or plug in your own
  search URL with `%s` as the query placeholder.
- **Customize the look.** Settings → Appearance lets you pick a theme (Wrench Dark, Midnight Blue,
  Forest, Ember or Daylight), choose one of nine accent presets or any custom hex color, and
  toggle the new tab clock, quick links and reduced motion. On Windows and Linux you can also
  hide the bookmarks bar. Changes apply instantly to the toolbar, side panel, new tab page,
  Reader view and address-bar suggestions, and are stored only on your device (local `settings.json`
  on desktop, private SharedPreferences on Android). No accounts, no cloud sync, no theme
  downloads, no network requests.
- **Bookmark import & export.** Back up your bookmarks to a plain JSON file and move them to any PC.
- **Support page.** A locally rendered "Support WrenchBrowse" tab opens on every launch with crypto
  donation addresses, copy buttons and QR codes. The page makes zero network requests.
- **No tracking of any kind.** No analytics, no telemetry, no crash reporting, no ads, no sponsored
  tiles, no accounts and no auto-update pings.

## WrenchBrowse for Android

WrenchBrowse for Android 10+ is a plain, multi-tab WebView browser written in Kotlin with standard
Android views — no AndroidX, no Compose, no trackers, no accounts and no ads.

- **Real tabs.** Open tabs from the menu or the tab switcher, switch between them, close them, and
  reopen the most recently closed tab.
- **Private tabs.** Open one from ⋮ → New private tab or the 🕶 New private tab button in the tab
  switcher. Private tabs run in a separate process with their own WebView profile, carry a purple
  private banner, skip history, suggestions, saved zoom and reopen-closed-tab memory, and wipe their
  cookies, site data, cache and HTTP auth when the last private tab closes. Downloads you start are
  still saved to your Downloads folder; bookmarks you explicitly save are kept.
- **Appearance.** Settings → Appearance offers the same five themes (Wrench Dark, Midnight Blue,
  Forest, Ember and Daylight), nine accent presets plus a custom `#RRGGBB` color, toggles for
  the new tab clock, quick links, reduced motion, hiding the search box and a minimal new-tab
  layout, and New Tab background presets or a custom local image (kept in private app storage).
  Theme, accent, toggles and the background choice are stored only in the app's private
  SharedPreferences. The
  browser restyles immediately without losing open tabs, and dialogs, menus, the new tab page,
  Reader view, Why WrenchBrowse and the Support, History, Bookmarks, Vault and About screens follow
  the chosen palette.
- **Reader view & saved articles.** Open ⋮ → **📖 Reader view** on any article page to show a clean,
  text-only snapshot with adjustable text size (A− / A+). Settings → **Reader view** selects the
  reading theme (app, dim, sepia, paper), font (serif, sans, monospace), line spacing and reading
  width, stored only in SharedPreferences. **Save offline** keeps it on the device under
  ⋮ → **Saved articles**, where you can search, reopen or remove saved articles without a connection.
  The reader page is static HTML with a strict no-script, no-network Content-Security-Policy.
  Private tabs can use Reader view in memory, but never save articles and can't open Saved articles.
- **Local encrypted password vault.** A master password or a one-time 32-character recovery key
  unlocks a local vault encrypted with AES-256-GCM under a random data key; the data key is wrapped
  separately by the master password and recovery key using PBKDF2-HMAC-SHA256 (210,000 iterations).
  Organize logins with search, tags, favorites and notes, view password history, import CSV exports
  through Android's system file picker, and generate random passwords or passphrases with the
  offline Generator 2.0 and strength meter. **Forgot master password?** unlocks with the recovery key
  and issues a fresh recovery key; change the master password, regenerate the recovery key, or reset
  the forgotten vault by typing `RESET`. Copied passwords clear from the clipboard after 30 seconds
  and the vault locks after five minutes in the background. The vault is hidden in private mode;
  OS-keychain quick unlock is not available on Android.
- **Password CSV export tutorial.** Settings → Passwords → **How to export a CSV** explains how to
  export saved logins from Chrome Android and Brave Android, what to do on Edge, Firefox, Vivaldi and
  Opera (export on a desktop browser and transfer the file), and how to import the CSV and delete the
  unencrypted file from your phone.
- **Memory Saver.** Put inactive tabs to sleep after 1, 5, 15, 30 or 60 minutes (or never) to release
  their WebViews while keeping tab titles, URLs and history. Sleeping tabs show 💤 in the tab switcher
  and wake when selected; the active and loading tabs never sleep.
- **Tab groups.** Organize tabs into colored groups from the tab switcher. Group headers collapse and
  expand (▾ / ▸), long-press a header to delete a group without closing its tabs, and each regular tab
  has a button to pick or create a group. Groups are stored in SharedPreferences JSON; private mode has
  no groups.
- **New Tab customization & backgrounds.** Pick the clock, quick-links and reduced-motion toggles
  plus **Hide the search box** and **Minimal layout** (no clock, search or privacy pill). Settings
  → Appearance → **New Tab background** adds the desktop presets (match theme, Aurora, Sunset,
  Ocean, Forest) and **Choose image** for a local photo: images are rotated upright, resized,
  re-encoded as JPEG in private app storage and embedded in the local New Tab as a `data:` URL with
  a readable scrim. Images stay hidden in private tabs and **Remove image** deletes the copy.
  Everything stays in private SharedPreferences and app-private files; nothing is uploaded.
- **Offline Arcade.** The menu's **Offline Arcade** entry, the New Tab link or
  `wrenchbrowse://arcade` opens the same three bundled games as desktop (2048, Minesweeper,
  Sudoku) with touch and keyboard controls, local high scores and zero network requests. Scripts
  are inlined from bundled assets, network loads are blocked, every request is refused, and the
  page carries a strict `default-src 'none'` Content-Security-Policy.
- **Cookie & site data controls.** Settings → Privacy adds **Block third-party cookies** and **Clear
  cookies, site data and form data when WrenchBrowse closes** (applies to regular tabs; the vault and
  private mode are unaffected). Individual-site clearing remains in the menu's Clear browsing data.
- **Switch to WrenchBrowse.** Settings → **Switch to WrenchBrowse** imports bookmarks from an HTML
  export picked through the system file picker (duplicates skipped, 5,000-bookmark limit), opens the
  CSV export guide and the vault. Android sandboxes app data, so WrenchBrowse cannot read another
  browser's profile directly.
- **Why WrenchBrowse.** A bundled, local-only comparison page reachable from the menu or About,
  following your theme and accent with zero network requests and a strict no-script CSP.
- **Ad and tracker blocking on by default.** A bundled blocklist of 91,974 domains (StevenBlack
  unified hosts, MIT licensed) is loaded into memory at startup and blocks matching subresources
  with an empty `204` response. The main page you navigate to is never blocked. The blocklist ships
  inside the APK, so nothing is downloaded at runtime.
- **Support WrenchBrowse opens on every launch.** The screen reads donation addresses from the
  bundled `app/donations.json` (copied into assets at build time) and makes **zero network
  requests**. A wallet app is opened only when you tap an address.
- **History, bookmarks, saved articles and local suggestions.** Stored in a local SQLite database
  (`sites.db`); address-bar suggestions are ranked on-device. Nothing is sent anywhere while you type.
- **Everyday tools.** Find in page, per-site zoom (local only), desktop site toggle, downloads,
  file chooser, fullscreen video, cookies toggle, clear browsing data, six search engines plus a
  custom URL.
- **Privacy hardening.** Google Safe Browsing is disabled in the WebView, permission requests
  (camera, microphone, geolocation, …) are denied, and the user agent is stripped of the `wv` and
  `Version/4.0` WebView markers and appends `WrenchBrowse/<version>`.
- **Owner credit.** The About and Support screens show **slightlycrazyforyou on Discord (Owner)**.

## Privacy

WrenchBrowse does not collect or transmit any usage data. There is no analytics and nothing to opt
out of. The only network traffic the desktop browser itself makes is:

1. **Websites you open** — the normal requests a browser makes on your behalf.
2. **Your searches** — sent to the search engine you selected.
3. **Ad & tracker filter lists (desktop: Windows and Linux)** — fetched on first run from
   `raw.githubusercontent.com/ghostery/adblocker` and refreshed weekly; a cached copy lives in
   `%APPDATA%\WrenchBrowse\adblock-engine.bin` on Windows and
   `$XDG_CONFIG_HOME/WrenchBrowse/adblock-engine.bin` on Linux. No identifiers are sent. The
   Android blocklist is bundled in the APK instead.
4. **Downloads you start** — saved to your Downloads folder (or the device's Downloads folder on
   Android).

History, bookmarks, saved articles, quick links, settings, tab groups, per-site zoom levels, the
password vault and the wizard's imported data are stored only on your computer: in
`%APPDATA%\WrenchBrowse` on Windows and `$XDG_CONFIG_HOME/WrenchBrowse` (usually
`~/.config/WrenchBrowse`) on Linux. Custom New Tab background images are copied into that data
folder, and the Why WrenchBrowse, Offline Arcade, Switch to WrenchBrowse and Support pages load
no remote assets. Browser migration reads the chosen browser's local profile files on this PC only
and never uploads anything; encrypted browser passwords are never read. On Android, history,
bookmarks, saved articles and the encrypted password vault stay in the app's private storage, and
settings, reader typography, tab groups and privacy toggles in its private SharedPreferences -
there is no cloud sync and no account. Android New Tab custom images are decoded, resized and
re-encoded as a local JPEG in private app storage, embedded as a `data:` URL and never uploaded;
Offline Arcade high scores stay in the Arcade WebView's local storage. Reader pages and saved articles work from plain text stored locally - they
make no network requests, and saved articles are never uploaded. Desktop private tabs use a
separate in-memory session and Android private tabs use a separate WebView profile that is wiped
when the last private tab closes. Find in page and the tab switcher are local UI features and make
no network requests.
Read the full [Privacy Policy](PRIVACY.md) for every file the app
writes and every host it contacts.

The project website in [`site/`](site/) makes **zero** third-party requests: fonts are self-hosted,
there is no analytics, no CDN and no cookies, and a Content-Security-Policy blocks connections
outright.

## Support WrenchBrowse

Hi, I'm Wrench. I'm in college and built WrenchBrowse as a project so people can have a browser
they can truly trust. It is free now and always will be — donations are completely optional and
never unlock anything; they just help me keep building it. Thank you for being here. ♥

WrenchBrowse is created and maintained by **slightlycrazyforyou on Discord (Owner)**.

The addresses below are also shown inside the app (in the **♥ Support WrenchBrowse** tab and side
panel) and on the website. They are configured in [`app/donations.json`](app/donations.json).

| Coin | Network | Address |
| --- | --- | --- |
| Bitcoin (BTC) | Bitcoin network | `bc1qcrc6m4xc68v5cr80fszk9257e5xe9pxqhgmu6h` |
| Litecoin (LTC) | Litecoin network | `LXaCHC5iom97GtJoHgQA79SaAwNfsbc963` |
| Ethereum (ETH) | Ethereum mainnet | `0x40b04D0af57876c74660897AeC65a77474919866` |

> Please double-check the coin and network before sending — crypto transfers cannot be reversed.
> Only send BTC on the Bitcoin network, LTC on the Litecoin network and ETH on Ethereum.

Other ways to help that cost nothing: report bugs, suggest features, star the repo, or send a pull
request.

## Develop

### Requirements

- **Node.js 22.12 or newer** (Electron 45's install script requires it)
- Windows 10/11 x64 to build and run the Windows installer, or Linux x64 (glibc) to build and run
  the Linux AppImage/tarball; Gentoo users can use the Portage overlay in `packaging/gentoo/`

### Run from source

```sh
cd app
npm install        # also downloads the Electron binary
npm start
```

### Test

```sh
cd app
npm test           # unit tests (Node's built-in test runner, no Electron needed)
npm run smoke      # boots the real app with a temporary profile and exercises the wizard, appearance, layout, groups, vault recovery/quick unlock, privacy controls, Reader typography, Why page and migration scan
```

`npm run smoke` writes its temporary profile and `report.json` to `app/.smoke/` and never touches
your real WrenchBrowse data (`%APPDATA%\WrenchBrowse` on Windows,
`$XDG_CONFIG_HOME/WrenchBrowse` on Linux).

### Build the desktop packages

```sh
cd app
npm run dist        # Windows: -> ../release/WrenchBrowse-Setup-1.14.0.exe
npm run dist:linux  # Linux:   -> ../release/WrenchBrowse-1.14.0-linux-x64.AppImage
                    #          and ../release/WrenchBrowse-1.14.0-linux-x64.tar.gz
```

The Windows build is unsigned unless you configure a code-signing certificate for `electron-builder`.
Linux packages are built on x86-64 Linux (the release workflow uses `ubuntu-latest`); electron-builder
cannot cross-build the Linux targets from Windows.

### Update the Gentoo package

`packaging/gentoo/` is a local Portage overlay. Bump the ebuild filename and `SRC_URI` when the
version changes, build the release tarball, then generate its `Manifest` with `ebuild … manifest` (or
`pkgdev manifest`) on Gentoo and commit it with the real release hashes.

### Build the Android app

Requirements: JDK 17, Android SDK with platform 35 and build-tools 35.0.0, and Gradle 8.9 (the
wrapper in `android/` downloads it for you).

```powershell
cd android
./gradlew.bat testDebugUnitTest      # unit tests (blocklist, URL/search helpers, reader, vault, generator, import, tab groups, Why page)
./gradlew.bat assembleDebug          # debug APK with package id com.wrenchbrowse.app.debug
./gradlew.bat assembleRelease        # signed release APK, needs the signing env vars below
```

Release signing reads four environment variables so no secret is ever committed:

| Variable | Meaning |
| --- | --- |
| `WB_KEYSTORE_PATH` | Path to the release keystore (`.jks`) |
| `WB_KEYSTORE_PASSWORD` | Keystore password |
| `WB_KEY_PASSWORD` | Key password (same as the keystore password for the PKCS12 key) |
| `WB_KEY_ALIAS` | Key alias (for the project keystore: `wrenchbrowse`) |

GitHub Actions supplies these from repository secrets `ANDROID_KEYSTORE_BASE64`,
`ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_PASSWORD` and `ANDROID_KEY_ALIAS`; the release workflow
decodes the base64 keystore into the runner's temp directory, builds
`WrenchBrowse-Android-<version>.apk` and verifies it with `apksigner`.

The blocklist in `android/app/src/main/assets/blocklist.txt` is the StevenBlack unified hosts file
(`blocklist.LICENSE.txt` next to it holds the MIT license). Donation addresses are copied from
`app/donations.json` into the Android assets by the Gradle `syncDonationsAssets` task at build time,
so there is still a single source of truth. Reader view bundles Mozilla's Readability.js 0.6.0
(Apache-2.0, `readability.LICENSE.txt` next to it) plus the shared `reader-extract.js` extractor,
which is copied verbatim from `app/reader-extract.js` (a unit test keeps both copies identical).
Themes, accent presets and every generated Android colour attribute/style are derived from the
shared `app/appearance.js` by `node scripts/sync-appearance.mjs`; run it after editing themes
(a desktop unit test fails if the generated Android files drift out of sync).

### Update donations

Edit [`app/donations.json`](app/donations.json), then run:

```powershell
node scripts/sync-donations.mjs    # regenerates site/donations.js
```

The app validates the config at startup and the unit tests verify the address checksums, so a typo
is caught before release.

## Project layout

```
WrenchBrowse/
├─ app/                      Electron application
│  ├─ main.js                main process: windows, tabs, sessions, IPC, adblock init
│  ├─ appearance.js          shared theme/accent model + derived colours (pure, unit tested; source for Android)
│  ├─ preload.js             toolbar API bridge (contextIsolation, sandboxed)
│  ├─ page-preload.js        password-capture helper for web pages
│  ├─ renderer.js / index.html  browser chrome: tabs, toolbar, find bar, tab switcher, side panel
│  ├─ newtab.html            new tab page: clock, search, editable quick links, backgrounds and density
│  ├─ why.html / why.js      local-only Why WrenchBrowse comparison page (no network, theme-aware)
  arcade.html / arcade.js / arcade-core.js  Offline Arcade: 2048, Minesweeper, Sudoku (shared with Android)
│  ├─ donate.html/.js/-preload.js  local Support WrenchBrowse page
│  ├─ cookies.js             pure cookie/site-data matching helpers (unit tested)
│  ├─ importer.js            local browser profile discovery and bookmark/history/preferences import helpers
│  ├─ reader.js              Reader article normalization + saved-articles list helpers (pure, unit tested)
│  ├─ reader.html / reader-page.js  local script-free article reader with typography controls (textContent only)
│  ├─ reader-extract.js      shared DOM -> plain-text blocks extractor (also bundled in Android assets)
│  ├─ vault.js               encrypted vault (envelope: master + recovery key wraps, scrypt + AES-256-GCM), CSV import, password generator
│  ├─ suggest.js / suggest-* address-bar suggestions & inline autocomplete (local only)
│  ├─ shortcuts.js           keyboard shortcut table (pure, unit tested)
│  ├─ zoom.js                per-site zoom levels (pure, unit tested)
│  ├─ donations.json         donation addresses shown in the app
│  ├─ vendor/qrcode.js       vendored qrcode-generator 2.0.4 (MIT)
│  ├─ vendor/readability/    vendored Mozilla Readability.js 0.6.0 (Apache-2.0)
│  ├─ build/                 app icon sources (svg, png, ico)
│  └─ tests/                 node:test unit tests + Electron smoke test
├─ android/                  native Kotlin Android app (Gradle project)
│  ├─ app/src/main/java/com/wrenchbrowse/app/  BrowserActivity, MainActivity, PrivateActivity, Reader, SavedArticlesActivity, SupportActivity, Appearance/AppearanceUi, history/bookmarks/settings
│  ├─ app/src/main/assets/   bundled blocklist + license, readability.js + license, reader-extract.js; donations.json and the Arcade files are copied at build time
│  ├─ app/src/test/          JUnit tests for blocklist, URL/search helpers, encoding guard, appearance, backgrounds, Arcade page and reader rendering
│  └─ build.gradle.kts · settings.gradle.kts · gradle/  Android build configuration
├─ packaging/gentoo/         Portage overlay with www-client/wrenchbrowse-bin (Gentoo ebuild + desktop files)
├─ site/                     static landing page, ready for GitHub Pages (zero trackers)
├─ scripts/                  sync-donations.mjs, sync-appearance.mjs, vendor-qr.mjs
├─ release/                  built installer + Linux packages + APK + SHA256SUMS.txt (not committed normally)
├─ .github/                  CI, release and Pages workflows, issue/PR templates
├─ README.md · LICENSE · CHANGELOG.md · CONTRIBUTING.md · SECURITY.md · PRIVACY.md
```

## Tech

- [Electron](https://www.electronjs.org/) 45 (Chromium) for rendering and sandboxed web content on
  Windows and Linux; packaged with electron-builder (NSIS installer, AppImage and tarball)
- [`@ghostery/adblocker-electron`](https://github.com/ghostery/adblocker) for network-level ad and
  tracker blocking on Windows and Linux
- **Gentoo:** EAPI 8 binary ebuild `www-client/wrenchbrowse-bin` in `packaging/gentoo/` (Portage
  overlay, setuid `chrome-sandbox`, desktop entry and 512px icon)
- **Android:** Kotlin 2.0.21, Android Gradle Plugin 8.7.3, Android WebView, minSdk 29,
  compileSdk 35, targetSdk 34, standard Android views (no AndroidX, no Compose); JUnit tests
- [Mozilla Readability](https://github.com/mozilla/readability) 0.6.0 (Apache-2.0) for local article extraction
- [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) (MIT) for offline QR codes
- [Inter](https://rsms.me/inter/) (SIL OFL 1.1, self-hosted) on the website
- Plain HTML, CSS and JavaScript for the desktop UI and the website — no framework, no build step
- Node's built-in `crypto` for the vault and password generator; `node:test` for desktop tests
- StevenBlack unified hosts blocklist (MIT) bundled in the Android APK

## Contributing

Contributions of every size are welcome — bug reports, ideas, docs fixes and pull requests. Read
[CONTRIBUTING.md](CONTRIBUTING.md) first, and please follow the
[Code of Conduct](CODE_OF_CONDUCT.md).

- [Report a bug](https://github.com/WrenchBrowser/wrenchbrowse/issues/new/choose)
- [Request a feature](https://github.com/WrenchBrowser/wrenchbrowse/issues/new/choose)
- [Report a security issue privately](SECURITY.md)

## Credits

- **Owner and maintainer:** slightlycrazyforyou on Discord (Owner) — ideas, code, design and
  everything that keeps WrenchBrowse going.
- Third-party components are credited in [License](#license) below and keep their own licenses.

## License

[MIT](LICENSE) © 2026 Wrench — created and maintained by slightlycrazyforyou on Discord (Owner).

Bundled third-party components keep their own licenses: `qrcode-generator` (MIT,
`app/vendor/qrcode.LICENSE.txt`), `Readability.js` 0.6.0 (Apache-2.0,
`app/vendor/readability/LICENSE.md` and `android/app/src/main/assets/readability.LICENSE.txt`), the
Inter font (SIL OFL 1.1, `site/assets/fonts/OFL.txt`), and the npm dependencies listed in
`app/package.json`.
