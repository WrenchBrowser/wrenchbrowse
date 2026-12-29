'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const appDir = path.join(__dirname, '..');
const repoDir = path.join(appDir, '..');
const siteDir = path.join(repoDir, 'site');
const read = (...parts) => fs.readFileSync(path.join(...parts), 'utf8');
const pkg = JSON.parse(read(appDir, 'package.json'));
const CREDIT = 'slightlycrazyforyou on Discord (Owner)';

test('site version, structured data and CSP stay in sync with the app version', () => {
  const html = read(siteDir, 'index.html');
  const script = read(siteDir, 'script.js');
  const headers = read(siteDir, '_headers');

  assert.match(script, new RegExp(`version:\\s*"${pkg.version.replace(/\./g, '\\.')}"`), 'CONFIG.version must match app/package.json');

  const installers = [...html.matchAll(/WrenchBrowse-Setup-(\d+\.\d+\.\d+)\.exe/g)].map((m) => m[1]);
  assert.ok(installers.length >= 2, 'expected static installer links on the landing page');
  assert.deepEqual([...new Set(installers)], [pkg.version], 'installer links must point at the current version');
  assert.ok(html.includes(`Download WrenchBrowse ${pkg.version}`));
  assert.ok(html.includes(`New in ${pkg.version}`));
  // Android APK links, size and checksum are shown alongside the Windows installer.
  const apks = [...html.matchAll(/WrenchBrowse-Android-(\d+\.\d+\.\d+)\.apk/g)].map((m) => m[1]);
  assert.ok(apks.length >= 2, 'expected static Android APK links on the landing page');
  assert.deepEqual([...new Set(apks)], [pkg.version], 'Android links must point at the current version');
  assert.ok(html.includes('WrenchBrowse-Android-' + pkg.version + '.apk'));
  const androidSize = html.match(/Android size<\/dt><dd>(\d+) MB<\/dd>/);
  assert.ok(androidSize && Number(androidSize[1]) > 0, 'download section must list the Android APK size');
  assert.ok(html.includes('File might be harmful'), 'site must explain the Chrome Android sideload warning');
  const androidButtons = [...html.matchAll(/<a class="([^"]+)"[^>]*data-android/g)].map((m) => m[1]);
  assert.ok(androidButtons.length >= 2, 'expected Android download buttons in hero and download section');
  assert.ok(
    androidButtons.every((cls) => cls.split(/\s+/).includes('btn--primary')),
    'Android download buttons must use the same primary style as the Windows download button'
  );
  // Linux tarball (the primary/recommended download) and optional AppImage links, sizes and checksums.
  const appImages = [...html.matchAll(/WrenchBrowse-(\d+\.\d+\.\d+)-linux-x64\.AppImage/g)].map((m) => m[1]);
  assert.ok(appImages.length >= 1, 'expected a static Linux AppImage link on the landing page');
  assert.deepEqual([...new Set(appImages)], [pkg.version], 'Linux AppImage links must point at the current version');
  const tarballs = [...html.matchAll(/WrenchBrowse-(\d+\.\d+\.\d+)-linux-x64\.tar\.gz/g)].map((m) => m[1]);
  assert.ok(tarballs.length >= 2, 'expected static Linux tarball links in hero and download section');
  assert.deepEqual([...new Set(tarballs)], [pkg.version], 'Linux tarball links must point at the current version');
  assert.ok(html.includes(`WrenchBrowse-${pkg.version}-linux-x64.AppImage`));
  assert.ok(html.includes(`WrenchBrowse-${pkg.version}-linux-x64.tar.gz`));
  const appImageSize = html.match(/Linux AppImage size<\/dt><dd>(\d+) MB<\/dd>/);
  const tarSize = html.match(/Linux tar\.gz size<\/dt><dd>(\d+) MB<\/dd>/);
  assert.ok(appImageSize && Number(appImageSize[1]) > 0, 'download section must list the Linux AppImage size');
  assert.ok(tarSize && Number(tarSize[1]) > 0, 'download section must list the Linux tarball size');
  assert.ok(html.includes('www-client/wrenchbrowse-bin'), 'site must mention the Gentoo package');
  const linuxButtons = [...html.matchAll(/<a class="([^"]+)"[^>]*href="([^"]+)"[^>]*data-linux(?:\s|>)/g)];
  assert.ok(linuxButtons.length >= 2, 'expected static Linux tarball buttons in hero and download section');
  assert.ok(
    linuxButtons.every(([, cls]) => cls.split(/\s+/).includes('btn--primary')),
    'Linux tarball buttons must use the same primary style as the Windows download button'
  );
  assert.ok(
    linuxButtons.every(([, , href]) => href.endsWith(`WrenchBrowse-${pkg.version}-linux-x64.tar.gz`)),
    'primary Linux buttons must download the tarball, not the AppImage'
  );
  const linuxAppImageButtons = [...html.matchAll(/<a class="([^"]+)"[^>]*href="([^"]+)"[^>]*data-linux-appimage(?:\s|>)/g)];
  assert.ok(linuxAppImageButtons.length >= 1, 'expected an optional Linux AppImage download button');
  assert.ok(
    linuxAppImageButtons.every(([, , href]) => href.endsWith(`WrenchBrowse-${pkg.version}-linux-x64.AppImage`)),
    'optional Linux AppImage button must download the AppImage'
  );
  assert.match(script, /var LINUX_URL = .*linux-x64\.tar\.gz"/, 'script LINUX_URL must point at the tarball');
  assert.match(script, /var LINUX_APPIMAGE_URL = .*linux-x64\.AppImage"/, 'script must keep the optional AppImage URL');
  // The displayed checksums must be real full SHA-256 values, not pre-release placeholders.
  const winSha = html.match(/id="shaText">([0-9a-f]{64})<\/code>/);
  const linuxSha = html.match(/id="linuxShaText">([0-9a-f]{64})<\/code>/);
  const linuxTarSha = html.match(/id="linuxTarShaText">([0-9a-f]{64})<\/code>/);
  const apkSha = html.match(/id="androidShaText">([0-9a-f]{64})<\/code>/);
  assert.ok(winSha, 'site must display a full lowercase SHA-256 checksum for the Windows installer');
  assert.ok(linuxSha, 'site must display a full lowercase SHA-256 checksum for the Linux AppImage');
  assert.ok(linuxTarSha, 'site must display a full lowercase SHA-256 checksum for the Linux tarball');
  assert.ok(apkSha, 'site must display a full lowercase SHA-256 for the Android APK');
  for (const [label, match] of [
    ['Windows installer', winSha],
    ['Linux AppImage', linuxSha],
    ['Linux tarball', linuxTarSha],
    ['Android APK', apkSha],
  ]) {
    assert.ok(!/^0+$/.test(match[1]), `${label} SHA-256 must be a real checksum, not a placeholder`);
  }
  const winSize = html.match(/Windows size<\/dt><dd>(\d+) MB<\/dd>/);
  assert.ok(winSize && Number(winSize[1]) > 0, 'download section must list the installer size');

  const ldMatch = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  assert.ok(ldMatch, 'expected a JSON-LD block in site/index.html');
  // GitHub Pages serves the committed LF bytes, but Windows checkouts may turn LF into CRLF.
  // Hash the LF form so the CSP hash check is identical on every runner and matches what Pages serves.
  const ldBody = ldMatch[1].replace(/\r\n/g, '\n');
  const ld = JSON.parse(ldBody);
  assert.equal(ld['@type'], 'SoftwareApplication');
  assert.equal(ld.name, 'WrenchBrowse');
  assert.ok(Array.isArray(ld.alternateName) && ld.alternateName.includes('WrenchBrowser'));
  assert.equal(ld.softwareVersion, pkg.version);
  assert.equal(ld.isAccessibleForFree, true);
  assert.equal(ld.offers.price, '0');
  assert.equal(ld.codeRepository, 'https://github.com/WrenchBrowser/wrenchbrowse');
  assert.equal(ld.releaseNotes, `https://github.com/WrenchBrowser/wrenchbrowse/releases/tag/v${pkg.version}`);
  assert.match(ld.operatingSystem, /Linux/);
  assert.ok(ld.featureList.some((f) => /Gentoo/.test(f)), 'feature list must mention Gentoo support');
  assert.match(String(ld.author && ld.author.name), /slightlycrazyforyou/);
  assert.equal(ld.author.description, 'Owner');

  // The site CSP is strict (no unsafe-inline). The JSON-LD data block is allowed by its exact hash.
  const hash = crypto.createHash('sha256').update(ldBody, 'utf8').digest('base64');
  const csp = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/);
  assert.ok(csp, 'expected CSP meta tag');
  assert.ok(csp[1].includes(`'sha256-${hash}'`), 'meta CSP must include the JSON-LD sha256 hash');
  assert.ok(!/unsafe-inline/i.test(csp[1]));
  assert.ok(headers.includes(`'sha256-${hash}'`), '_headers CSP must include the JSON-LD sha256 hash');
  assert.match(csp[1], /connect-src 'none'/);

  // Open Graph preview image is self-hosted and the declared dimensions match the actual PNG.
  const png = fs.readFileSync(path.join(siteDir, 'assets', 'og-image.png'));
  assert.equal(png.subarray(1, 4).toString('ascii'), 'PNG');
  assert.equal(png.readUInt32BE(16), 1200);
  assert.equal(png.readUInt32BE(20), 630);
  assert.match(html, /property="og:image" content="https:\/\/wrenchbrowser\.github\.io\/wrenchbrowse\/assets\/og-image\.png"/);

  assert.ok(fs.existsSync(path.join(siteDir, 'llms.txt')));
  const llms = read(siteDir, 'llms.txt');
  assert.match(llms, /WrenchBrowse/);
  assert.match(llms, /WrenchBrowser/);
  assert.match(llms, /https:\/\/github\.com\/WrenchBrowser\/wrenchbrowse/);
  assert.ok(llms.includes(CREDIT));
  assert.match(read(siteDir, 'sitemap.xml'), /<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/);
});

test('the package lockfile and changelog mention the current version', () => {
  const lock = JSON.parse(read(appDir, 'package-lock.json'));
  assert.equal(lock.version, pkg.version);
  assert.equal(lock.packages[''].version, pkg.version);
  const changelog = read(repoDir, 'CHANGELOG.md');
  assert.ok(changelog.includes(`## [${pkg.version}]`), 'CHANGELOG needs an entry for the current version');
});

test('Linux packaging config and Gentoo overlay match the current version', () => {
  assert.equal(pkg.desktopName, 'wrenchbrowse.desktop');
  assert.match(pkg.scripts['dist:linux'], /electron-builder --linux/);
  const linux = pkg.build && pkg.build.linux;
  assert.ok(linux, 'app/package.json must configure Linux builds');
  const targets = linux.target.map((t) => (typeof t === 'string' ? t : t.target));
  assert.ok(targets.includes('AppImage'), 'Linux builds must include an AppImage target');
  assert.ok(targets.includes('tar.gz'), 'Linux builds must include a tar.gz target');
  assert.equal(linux.executableName, 'wrenchbrowse');
  assert.equal(linux.artifactName, 'WrenchBrowse-${version}-linux-${arch}.${ext}');
  assert.equal(pkg.build.appImage?.artifactName, 'WrenchBrowse-${version}-linux-x64.${ext}', 'AppImage name must stay linux-x64 (electron-builder maps ${arch} to x86_64 for AppImage)');
  assert.equal(linux.syncDesktopName, true);
  assert.ok(pkg.build.files.includes('icon.png'), 'Linux window/app icon must be packaged');

  const overlay = path.join(repoDir, 'packaging', 'gentoo');
  const pkgDir = path.join(overlay, 'www-client', 'wrenchbrowse-bin');
  const ebuildPath = path.join(pkgDir, `wrenchbrowse-bin-${pkg.version}.ebuild`);
  assert.ok(fs.existsSync(ebuildPath), `missing Gentoo ebuild for ${pkg.version}`);
  const ebuild = fs.readFileSync(ebuildPath, 'utf8');
  assert.match(ebuild, /^EAPI=8$/m);
  assert.ok(ebuild.includes('https://github.com/WrenchBrowser/wrenchbrowse/releases/download/v${PV}/WrenchBrowse-${PV}-linux-x64.tar.gz'));
  assert.ok(ebuild.includes('S="${WORKDIR}/WrenchBrowse-${PV}-linux-x64"'));
  assert.match(ebuild, /fperms 4755 .*chrome-sandbox/);
  assert.match(ebuild, /pax-mark m/);
  assert.match(ebuild, /dobin/);
  assert.match(ebuild, /domenu/);
  assert.ok(fs.existsSync(path.join(pkgDir, 'metadata.xml')));
  assert.ok(fs.existsSync(path.join(pkgDir, 'files', 'wrenchbrowse.png')));
  const desktop = fs.readFileSync(path.join(pkgDir, 'files', 'wrenchbrowse.desktop'), 'utf8');
  assert.match(desktop, /^Exec=\/usr\/bin\/wrenchbrowse$/m);
  assert.match(desktop, /^Icon=wrenchbrowse$/m);
  assert.match(desktop, /^StartupWMClass=wrenchbrowse$/m);
  assert.match(fs.readFileSync(path.join(overlay, 'metadata', 'layout.conf'), 'utf8'), /^masters = gentoo$/m);
  assert.equal(fs.readFileSync(path.join(overlay, 'profiles', 'repo_name'), 'utf8').trim(), 'wrenchbrowse');
  assert.match(fs.readFileSync(path.join(overlay, 'README.md'), 'utf8'), /emerge --ask www-client\/wrenchbrowse-bin/);
  const manifest = fs.readFileSync(path.join(pkgDir, 'Manifest'), 'utf8').trim();
  assert.match(
    manifest,
    new RegExp(
      `^DIST WrenchBrowse-${pkg.version.replace(/\./g, '\\.')}-linux-x64\\.tar\\.gz \\d+ BLAKE2B [0-9a-f]{128} SHA512 [0-9a-f]{128}$`
    ),
    'Gentoo Manifest must pin the release tarball with size, BLAKE2B and SHA512'
  );
  assert.ok(!manifest.includes('0'.repeat(128)), 'Gentoo Manifest must contain real checksums, not placeholders');
});

test('owner credit is visible across the project', () => {
  const places = [
    path.join(repoDir, 'README.md'),
    path.join(repoDir, 'CHANGELOG.md'),
    path.join(appDir, 'index.html'),
    path.join(appDir, 'donate.html'),
    path.join(siteDir, 'index.html'),
    path.join(siteDir, 'llms.txt'),
  ];
  for (const file of places) {
    assert.ok(read(file).includes(CREDIT), `${path.relative(repoDir, file)} must include the owner credit "${CREDIT}"`);
  }
  // The in-app credit must be visible text, not only an HTML comment or attribute.
  assert.match(read(appDir, 'index.html'), new RegExp(`<strong>${CREDIT.replace(/[()]/g, '\\$&')}</strong>`));
});
