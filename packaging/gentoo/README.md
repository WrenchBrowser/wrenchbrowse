# WrenchBrowse Gentoo overlay

This directory is a ready-to-use local [Portage](https://wiki.gentoo.org/wiki/Portage) overlay with
`www-client/wrenchbrowse-bin`, a binary package that installs the official Linux x64 release of
WrenchBrowse from GitHub.

The package installs:

- `/opt/wrenchbrowse/` — the application bundle (Electron/Chromium + WrenchBrowse)
- `/usr/bin/wrenchbrowse` — launcher
- `/usr/share/applications/wrenchbrowse.desktop` — desktop entry
- `/usr/share/icons/hicolor/512x512/apps/wrenchbrowse.png` — app icon

Your data still lives in your user profile at `$XDG_CONFIG_HOME/WrenchBrowse` (usually
`~/.config/WrenchBrowse`), the same layout the AppImage and tarball use.

## Install

Requirements: Gentoo Linux on `amd64` (x86-64) with a desktop environment.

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

The ebuild is keyworded `~amd64`, hence the `package.accept_keywords` entry. Once installed, launch
**WrenchBrowse** from your application menu or run `wrenchbrowse` in a terminal.

## Update

```sh
git -C wrenchbrowse pull
sudo cp -a wrenchbrowse/packaging/gentoo/. /var/db/repos/wrenchbrowse/
sudo emerge --ask --update www-client/wrenchbrowse-bin
```

The overlay's `Manifest` pins the release tarball checksums and is refreshed for each WrenchBrowse
release.

## Notes

- This is a binary package: Portage downloads the official `WrenchBrowse-<version>-linux-x64.tar.gz`
  from the GitHub release and installs it. No compilation happens on your machine.
- Chromium's setuid sandbox helper (`/opt/wrenchbrowse/chrome-sandbox`) is installed setuid root so
  the browser sandbox works even if unprivileged user namespaces are disabled. Do not run
  WrenchBrowse as root, and do not disable the sandbox with `--no-sandbox`.
- The ebuild does not register WrenchBrowse as the system default browser or as an `http`/`https`
  URL handler.
- Uninstalling the package removes the application files but leaves your profile in
  `~/.config/WrenchBrowse`. Delete that folder yourself if you also want to remove history,
  bookmarks, saved articles, settings and the password vault.
- The application is MIT licensed. Bundled components (Electron/Chromium, Mozilla Readability,
  qrcode-generator and the Ghostery adblocker) keep their own licenses; see the repository's
  `README.md` and `LICENSE`.
