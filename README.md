<p align="center">
  <img src="site/assets/icon-512.png" alt="WrenchBrowse icon" width="96" height="96" />
</p>

<h1 align="center">WrenchBrowse</h1>

<p align="center">
  A free, open-source, tracker-free desktop browser for Windows.<br />
  No telemetry. No ads. No accounts. No trackers. Free forever.
</p>

---

WrenchBrowse is a small desktop browser for Windows 10 and 11 built on Electron and Chromium.
It was started as a college project with one simple idea: a browser should just show you the web
and stay out of your way. It ships with ad and tracker blocking on by default, a local encrypted
password vault, sleeping background tabs, address-bar suggestions that never leave your PC,
find-in-page, per-site zoom and a keyboard-first tab switcher.

You may also see it typed as **WrenchBrowser** — it's the same browser and the same repository.

WrenchBrowse is created and maintained by **slightlycrazyforyou on Discord (Owner)**.

It is and always will be free. Donations are optional and never unlock anything — they just help
keep the project going. See the [support section](#support-wrenchbrowse).

## Download

Grab the latest installer from the [Releases page](https://github.com/WrenchBrowser/wrenchbrowse/releases):

- **File:** `WrenchBrowse-Setup-1.7.0.exe`
- **System:** Windows 10 / 11, 64-bit
- **Install:** per-user, no administrator rights required, Desktop and Start Menu shortcuts
- **Upgrades:** install over an older version — your bookmarks, history, settings and vault are kept
- **License:** MIT

The installer is **not code-signed** with a paid certificate yet, so Windows SmartScreen may show
"Windows protected your PC". Click **More info → Run anyway**, and check the SHA-256 hash shown on
the [website](https://wrenchbrowser.github.io/wrenchbrowse/#download) against the
`SHA256SUMS.txt` attached to the release, or build it yourself from source (below).

## Features

- **Blockers on from the start.** Ads and trackers are filtered by default with the open-source
  Ghostery ad-blocking engine and community filter lists (EasyList, EasyPrivacy, Peter Lowe,
  uBlock Origin). Lists are cached locally and refreshed weekly in the background.
- **Password vault built in.** Save logins in an encrypted vault protected by a master password.
  Data is sealed with AES-256-GCM using a memory-hard scrypt key and never leaves your disk.
  The vault locks after 5 idle minutes, copied passwords clear from the clipboard after 30 seconds,
  and you can import credentials from Chrome, Edge or Firefox CSV exports. There is also a built-in
  offline password generator and an optional "save this login?" prompt when you sign in.
- **Sleeping tabs.** Background tabs idle for 5 minutes go to sleep and release their memory. Click
  a dimmed tab to wake it. Tabs playing audio or still loading are never put to sleep.
- **Local-only suggestions.** Address-bar suggestions and inline autocomplete are ranked from your
  own history and bookmarks, right on your machine. No keystroke is sent anywhere.
- **Find in page.** Press Ctrl+F for a find bar with a live match count. Enter and Shift+Enter
  (or F3 and Shift+F3) jump between matches; Esc closes it and leaves the page's selection in place.
  It uses Chromium's built-in search on the active tab only — nothing is sent anywhere.
- **Per-site zoom.** Ctrl+= and Ctrl+- (or Ctrl + mouse wheel) zoom the current site, Ctrl+0 resets
  it to 100%, and a small toolbar badge shows the level and resets it on click. Levels are saved
  per website in `%APPDATA%\WrenchBrowse\zoom.json`, so a site reopens at the size you chose.
- **Keyboard-first tabs.** Ctrl+Shift+A opens a searchable switcher for your open tabs, Ctrl+Tab and
  Ctrl+Shift+Tab cycle through them, Ctrl+1 to Ctrl+9 jump straight to a tab (9 is the last tab),
  and Ctrl+Shift+T reopens the last closed tab (the last 20 are remembered while the app is open).
- **Shortcuts & About panel.** Press F1 or choose **Shortcuts & About** in the side panel for a
  full keyboard reference, the app version, a link to the source and the project credits.
- **Minimal by design.** Tabs, an address bar, a bookmarks bar and a side panel with Bookmarks,
  History, Downloads, Passwords, Settings and Shortcuts & About. Nothing else until you open it.
- **Search your way.** Brave Search, DuckDuckGo, Mojeek, Ecosia, Google, Bing — or plug in your own
  search URL with `%s` as the query placeholder.
- **Bookmark import & export.** Back up your bookmarks to a plain JSON file and move them to any PC.
- **Support page.** A locally rendered "Support WrenchBrowse" tab opens on every launch with crypto
  donation addresses, copy buttons and QR codes. The page makes zero network requests.
- **No tracking of any kind.** No analytics, no telemetry, no crash reporting, no ads, no sponsored
  tiles, no accounts and no auto-update pings.

## Privacy

WrenchBrowse does not collect or transmit any usage data. There is no analytics and nothing to opt
out of. The only network traffic the browser itself makes is:

1. **Websites you open** — the normal requests a browser makes on your behalf.
2. **Your searches** — sent to the search engine you selected.
3. **Ad & tracker filter lists** — fetched on first run from
   `raw.githubusercontent.com/ghostery/adblocker` and refreshed weekly; a cached copy lives in
   `%APPDATA%\WrenchBrowse\adblock-engine.bin`. No identifiers are sent.
4. **Downloads you start** — saved to your Downloads folder.

History, bookmarks, quick links, settings, per-site zoom levels and the password vault are stored
only on your PC in `%APPDATA%\WrenchBrowse`. Find in page and the tab switcher are local UI features
and make no network requests. Read the full [Privacy Policy](PRIVACY.md) for every file the app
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
- Windows 10/11 x64 to build and run the installer

### Run from source

```powershell
cd app
npm install        # also downloads the Electron binary
npm start
```

### Test

```powershell
cd app
npm test           # unit tests (Node's built-in test runner, no Electron needed)
npm run smoke      # boots the real app with a temporary profile, checks the Support tab, copies an address
```

`npm run smoke` writes its temporary profile and `report.json` to `app/.smoke/` and never touches
your real `%APPDATA%\WrenchBrowse` data.

### Build the installer

```powershell
cd app
npm run dist       # -> ../release/WrenchBrowse-Setup-1.7.0.exe
```

The build is unsigned unless you configure a code-signing certificate for `electron-builder`.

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
│  ├─ preload.js             toolbar API bridge (contextIsolation, sandboxed)
│  ├─ page-preload.js        password-capture helper for web pages
│  ├─ renderer.js / index.html  browser chrome: tabs, toolbar, find bar, tab switcher, side panel
│  ├─ newtab.html            new tab page: clock, search, quick links
│  ├─ donate.html/.js/-preload.js  local Support WrenchBrowse page
│  ├─ vault.js               encrypted vault (scrypt + AES-256-GCM), CSV import, password generator
│  ├─ suggest.js / suggest-* address-bar suggestions & inline autocomplete (local only)
│  ├─ shortcuts.js           keyboard shortcut table (pure, unit tested)
│  ├─ zoom.js                per-site zoom levels (pure, unit tested)
│  ├─ donations.json         donation addresses shown in the app
│  ├─ vendor/qrcode.js       vendored qrcode-generator 2.0.4 (MIT)
│  ├─ build/                 app icon sources (svg, png, ico)
│  └─ tests/                 node:test unit tests + Electron smoke test
├─ site/                     static landing page, ready for GitHub Pages (zero trackers)
├─ scripts/                  sync-donations.mjs, vendor-qr.mjs
├─ release/                  built installer + SHA256SUMS.txt (not committed normally)
├─ .github/                  CI, release and Pages workflows, issue/PR templates
├─ README.md · LICENSE · CHANGELOG.md · CONTRIBUTING.md · SECURITY.md · PRIVACY.md
```

## Tech

- [Electron](https://www.electronjs.org/) 45 (Chromium) for rendering and sandboxed web content
- [`@ghostery/adblocker-electron`](https://github.com/ghostery/adblocker) for network-level ad and
  tracker blocking
- [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) (MIT) for offline QR codes
- [Inter](https://rsms.me/inter/) (SIL OFL 1.1, self-hosted) on the website
- Plain HTML, CSS and JavaScript for the app UI and the website — no framework, no build step
- Node's built-in `crypto` for the vault and password generator; `node:test` for tests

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
`app/vendor/qrcode.LICENSE.txt`), the Inter font (SIL OFL 1.1, `site/assets/fonts/OFL.txt`), and the
npm dependencies listed in `app/package.json`.
