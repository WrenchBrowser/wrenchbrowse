# Contributing to WrenchBrowse

Thanks for wanting to help! WrenchBrowse is a college project and every contribution matters —
bug reports, feature ideas, documentation fixes, translations, design polish and code.

By participating you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Ways to contribute

- **Found a bug?** [Open a bug report](https://github.com/WrenchBrowser/wrenchbrowse/issues/new/choose).
  Include what you did, what you expected, what happened instead, your OS (Windows, Linux/Gentoo
  or Android), how you installed WrenchBrowse (installer, AppImage, tarball, Gentoo package or
  APK) and the app version shown in Settings/About.
- **Have an idea?** [Open a feature request](https://github.com/WrenchBrowser/wrenchbrowse/issues/new/choose).
  Explain the problem it solves before the solution you have in mind.
- **Found a security issue?** Do **not** open a public issue — follow [SECURITY.md](SECURITY.md).
- **Can you code or write?** Fork, branch, change, test, open a pull request.

## Development setup

Requirements: **Node.js 22.12 or newer**, and Windows 10/11 x64 (for the installer) or Linux x64
with glibc (for the AppImage/tarball). You can run the app from source on either desktop platform.

```sh
git clone https://github.com/WrenchBrowser/wrenchbrowse.git
cd wrenchbrowse/app
npm install
npm start
```

Useful commands (run inside `app/`):

| Command | What it does |
| --- | --- |
| `npm start` | Launch the app from source |
| `npm test` | Run the unit tests (`node --test`) — fast, no Electron needed |
| `npm run smoke` | Boot the real app with a throw-away profile and verify the Support tab, address copy and Start browsing button |
| `npm run dist` | Build `release/WrenchBrowse-Setup-<version>.exe` with electron-builder (Windows) |
| `npm run dist:linux` | Build `release/WrenchBrowse-<version>-linux-x64.AppImage` and `.tar.gz` with electron-builder (Linux) |
| `npm run vendor:qr` | Re-copy `app/vendor/qrcode.js` from the installed `qrcode-generator` package (same as `node scripts/vendor-qr.mjs` from the repo root) |
| `npm run sync:donations` | Regenerate `site/donations.js` from `app/donations.json` |

## Project conventions

- **Plain JavaScript, no build step.** The app and the website use plain HTML, CSS and JS. There is
  no bundler, no framework and no transpiler — keep it that way so anyone can read the source.
- **Match the surrounding style.** 2-space indentation, single quotes in JS, semicolons, small
  functions, clear names. `.editorconfig` handles the basics.
- **Security boundaries are not negotiable.** Web pages must never receive Node or privileged APIs.
  Any new IPC handler must validate its sender and its arguments, as the existing handlers do
  (`vaultGuard`, `donateViews`). New page-side bridges belong in a dedicated preload script.
- **No telemetry, no trackers, no external requests.** PRs that add analytics, remote fonts, CDNs,
  ads or background "phone home" requests will not be accepted. The website must stay free of
  third-party requests, and `app/tests/donations.test.js` enforces this.
- **Privacy claims must stay honest.** If your change causes the app or the site to contact a new
  host, update [PRIVACY.md](PRIVACY.md) and the website's privacy section in the same PR.
- **Donation addresses** live only in [`app/donations.json`](app/donations.json). After editing it,
  run `node scripts/sync-donations.mjs` and commit the regenerated `site/donations.js`.
- **Dependencies** are kept to a minimum. Adding a runtime dependency needs a good reason in the PR
  description; small utilities are vendored with their license file instead.

## Tests and checks before opening a PR

1. `cd app && npm test` — all unit tests pass.
2. `npm run smoke` — if you changed anything in `main.js`, the preload scripts, the toolbar, the
   new tab page or the donation page. It must report `"ok": true`.
3. If you changed the website, open `site/index.html` through a local web server
   (for example `python -m http.server --directory site`) and check desktop and mobile widths.
   The page must load **zero** external resources — the browser devtools Network tab should only
   show files from your local server.
4. If you changed UI files, attach a screenshot or short recording to the PR.

CI runs the unit tests, the Android build/tests and a Linux AppImage + tarball packaging build on
every pull request and push to `main`. Release builds and the website deploy are done by GitHub
Actions on tags and pushes to `main`.

The Gentoo overlay lives in `packaging/gentoo/`. If you change the ebuild, test it on Gentoo with
`pkgcheck scan`, `ebuild <file> manifest` and `emerge --ask www-client/wrenchbrowse-bin`.

## Commit messages and pull requests

- Keep commits focused; a clear one-line summary in the imperative mood ("Fix address bar…") is
  enough. Conventional Commits (`fix:`, `feat:`, `docs:`) are welcome but optional.
- Fill in the pull request template: what changed, why, and how you tested it.
- Link the issue your PR fixes (`Fixes #123`) when there is one.
- By contributing, you agree that your contributions are licensed under the
  [MIT License](LICENSE).

## Releasing (maintainer)

1. Update the version in `app/package.json`/`package-lock.json`, `android/app/build.gradle.kts`,
   `site/script.js`, the ebuild in `packaging/gentoo/`, and add a `CHANGELOG.md` entry.
2. Update `site/index.html` and `llms.txt` for the new version, then after the release build
   finishes update the package sizes and SHA-256 hashes (Windows installer, Linux AppImage, Linux
   tarball and Android APK).
3. Commit, then push a tag: `git tag v1.12.0 && git push origin v1.12.0`.
4. The **Release** workflow builds the Windows installer, Linux AppImage + tarball and signed
   Android APK, writes a combined `SHA256SUMS.txt` and attaches everything to the GitHub release.
5. Download the real artifacts, verify their hashes/signature, generate the Gentoo `Manifest` from
   the release tarball and commit the updated site hashes + Manifest to `main`.
6. The **Deploy website** workflow publishes `site/` to GitHub Pages on every push to `main`.

Thanks for helping make WrenchBrowse better! ♥
