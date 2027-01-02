'use strict';
// End-to-end smoke test: boots the real app with a throw-away profile, checks that the
// Support tab opens on launch, copies a donation address, presses "Start browsing" and
// captures screenshots of each view. Run with: npm run smoke
const path = require('node:path');
const fs = require('node:fs');
const http = require('node:http');

// A readable local fixture for Offline Reader Mode (enough text for Readability to extract).
const ARTICLE_HTML = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Reader Test Article</title></head>
<body>
<header><nav><a href="/">Home</a> <a href="/about">About</a></nav></header>
<main><article>
<h1>Reader Test Article</h1>
<p class="byline">By Smoke Tester</p>
<p>This is the first paragraph of a fairly long local test article. It exists only so Reader view has enough real text to find and extract, without touching the internet at all.</p>
<p>The second paragraph adds more sentences and a few extra details, so the extraction threshold is comfortably reached and the reading pane has something meaningful to show.</p>
<h2>A subheading inside the story</h2>
<p>The third paragraph rounds things out with a closing thought, some extra words, and a simple structure that Readability should keep together for offline reading.</p>
<ul><li>First list item in the article</li><li>Second list item in the article</li></ul>
</article></main>
<footer>Footer junk that should not appear in the reader.</footer>
</body></html>`;

// Local-only test server: lets the smoke test navigate tabs without touching the internet.
const server = http.createServer((req, res) => {
  if (req.url && req.url.startsWith('/set-cookie')) {
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Set-Cookie': ['sid=abc123; Path=/', 'pref=dark; Path=/'],
    });
    res.end('<!doctype html><title>Cookie Page</title><h1>Cookie test</h1>');
    return;
  }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  if (req.url && req.url.startsWith('/article-test')) {
    res.end(ARTICLE_HTML);
    return;
  }
  res.end(`<!doctype html><title>${req.url === '/private-test' ? 'Private Test Page' : 'Regular Test Page'}</title><h1>WrenchBrowse smoke test</h1>`);
});
const listening = new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));

const outDir = process.env.WB_SMOKE_OUT || path.join(__dirname, '..', '.smoke');
const profile = path.join(outDir, 'profile');
fs.rmSync(profile, { recursive: true, force: true });
fs.mkdirSync(profile, { recursive: true });
process.env.WB_USER_DATA = profile;

const { app, webContents, clipboard } = require('electron');
require('../main.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log('[smoke]', ...a);

async function shot(wc, name) {
  // Screenshots need a real display surface; on headless CI this fails and is skipped.
  try {
    const img = await wc.capturePage();
    const png = img.toPNG();
    if (png.length) fs.writeFileSync(path.join(outDir, name + '.png'), png);
  } catch (err) {
    log('screenshot skipped for', name, '-', err.message);
  }
}

app.whenReady().then(async () => {
  const results = {};
  try {
    await sleep(5000);
    const all = webContents.getAllWebContents();
    results.startup = all.map((wc) => ({ id: wc.id, type: wc.getType(), url: wc.getURL(), title: wc.getTitle() }));
    const find = (part) => all.find((wc) => wc.getURL().includes(part));

    const toolbar = find('index.html');
    const donate = find('donate.html');
    const newtab = find('newtab.html');
    results.hasToolbar = !!toolbar;
    results.hasDonate = !!donate;
    results.hasNewtab = !!newtab;

    if (toolbar) await shot(toolbar, 'toolbar-donate');
    if (donate) {
      await shot(donate, 'donate');
      results.coins = await donate.executeJavaScript('[...document.querySelectorAll(".coin")].map(c => c.querySelector(".coin__ticker").textContent)');
      results.qrCount = await donate.executeJavaScript('document.querySelectorAll(".qr svg").length');
      results.clickedCopy = await donate.executeJavaScript('document.querySelector(".copy").click(); true');
      await sleep(400);
      results.copyLabel = await donate.executeJavaScript('document.querySelector(".copy").textContent');
      results.clipboard = await clipboard.readText();
      await shot(donate, 'donate-copied');
      await donate.executeJavaScript('document.getElementById("start").click(); true');
      await sleep(1500);
    }
    const after = webContents.getAllWebContents();
    results.afterStart = after.map((wc) => ({ id: wc.id, type: wc.getType(), url: wc.getURL(), title: wc.getTitle() }));
    results.donateClosed = !after.some((wc) => wc.getURL().includes('donate.html'));
    const toolbar2 = after.find((wc) => wc.getURL().includes('index.html'));
    const newtab2 = after.find((wc) => wc.getURL().includes('newtab.html'));
    if (toolbar2) await shot(toolbar2, 'toolbar-newtab');
    if (newtab2) await shot(newtab2, 'newtab');

    // ---- Settings > Appearance: themes, accent, bookmarks bar and new tab toggles ----
    const port = await listening;
    const waitFor = async (toolbarWc, expr, ms = 6000) => {
      const until = Date.now() + ms;
      while (Date.now() < until) {
        if (await toolbarWc.executeJavaScript(expr)) return true;
        await sleep(150);
      }
      return false;
    };
    const waitForWc = async (wc, expr, ms = 6000) => {
      const until = Date.now() + ms;
      while (Date.now() < until) {
        try { if (await wc.executeJavaScript(expr)) return true; } catch { /* mid-reload */ }
        await sleep(150);
      }
      return false;
    };
    // ---- First-run "Switch to WrenchBrowse" wizard (fresh profile has onboarded:false) ----
    const onboarding = {};
    if (toolbar2) {
      onboarding.shownOnFirstRun = await toolbar2.executeJavaScript("(() => { const w = document.getElementById('wizard'); return !!w && !w.hidden; })()");
      onboarding.stateBefore = await toolbar2.executeJavaScript("window.api.getState().then(s => s.settings.onboarded)");
      await toolbar2.executeJavaScript("document.getElementById('wizDone').click(); true");
      onboarding.finished = await waitFor(toolbar2, "window.api.getState().then(s => s.settings.onboarded === true)");
      onboarding.hidden = await toolbar2.executeJavaScript("document.getElementById('wizard').hidden");
      try {
        const saved = JSON.parse(fs.readFileSync(path.join(profile, 'settings.json'), 'utf8'));
        onboarding.disk = saved.onboarded === true;
      } catch { onboarding.disk = false; }
      // Reopening from Settings must show it again; closing without changes keeps onboarded true.
      await toolbar2.executeJavaScript("document.getElementById('menu').click(); document.querySelector('#side button[data-sec=\"settings\"]').click(); document.getElementById('openWizardFromSettings').click(); true");
      onboarding.reopened = await toolbar2.executeJavaScript("!document.getElementById('wizard').hidden");
      await toolbar2.executeJavaScript("document.getElementById('wizClose').click(); true");
      onboarding.reclosed = await waitFor(toolbar2, "document.getElementById('wizard').hidden === true");
      await toolbar2.executeJavaScript("document.getElementById('menu').click(); true");
    }
    results.onboarding = onboarding;
    results.onboardingOk = !!(onboarding.shownOnFirstRun && onboarding.stateBefore === false && onboarding.finished && onboarding.hidden
      && onboarding.disk && onboarding.reopened && onboarding.reclosed);

    const appearance = {};
    if (toolbar2) {
      await toolbar2.executeJavaScript("document.getElementById('menu').click(); document.querySelector('#side button[data-sec=\"settings\"]').click(); true");
      appearance.themeOptions = await toolbar2.executeJavaScript("document.querySelectorAll('#theme option').length");
      appearance.swatches = await toolbar2.executeJavaScript("document.querySelectorAll('#accentSwatches .swatch').length");
      await toolbar2.executeJavaScript("(() => { const s = document.getElementById('theme'); s.value = 'light'; s.dispatchEvent(new Event('change')); return true; })()");
      appearance.lightSaved = await waitFor(toolbar2, "window.api.getState().then(s => s.settings.theme === 'light' && s.settings.accent === '#6366f1')");
      appearance.toolbarLight = await waitFor(toolbar2, "document.documentElement.style.getPropertyValue('--bg') === '#f5f3fa' && getComputedStyle(document.body).backgroundColor === 'rgb(245, 243, 250)'");
      appearance.newtabLight = newtab2
        ? await waitForWc(newtab2, "getComputedStyle(document.body).backgroundColor === 'rgb(247, 245, 252)' && getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() === '#6366f1'")
        : false;
      if (toolbar2) await shot(toolbar2, 'toolbar-settings-light');

      await toolbar2.executeJavaScript("(() => { const i = document.getElementById('accentCustom'); i.value = '#3b82f6'; i.dispatchEvent(new Event('change')); return true; })()");
      appearance.accentSaved = await waitFor(toolbar2, "window.api.getState().then(s => s.settings.accent === '#3b82f6')");
      appearance.newtabAccent = newtab2
        ? await waitForWc(newtab2, "getComputedStyle(document.querySelector('.go')).backgroundColor === 'rgb(59, 130, 246)' && getComputedStyle(document.querySelector('.go')).color === 'rgb(18, 16, 26)'")
        : false;

      await toolbar2.executeJavaScript("(() => { const c = document.getElementById('optBookmarksBar'); c.click(); return true; })()");
      appearance.barSaved = await waitFor(toolbar2, "window.api.getState().then(s => s.settings.bookmarksBar === false)");
      appearance.barHidden = await waitFor(toolbar2, "document.body.classList.contains('nobm') && document.getElementById('bm').offsetParent === null && getComputedStyle(document.getElementById('panel')).top === '88px'");
      await toolbar2.executeJavaScript("(() => { for (const id of ['optClock', 'optLinks', 'optReduceMotion']) document.getElementById(id).click(); return true; })()");
      appearance.togglesSaved = await waitFor(toolbar2, "window.api.getState().then(s => !s.settings.ntClock && !s.settings.ntLinks && s.settings.reduceMotion)");
      appearance.newtabToggles = newtab2
        ? await waitForWc(newtab2, "document.body.classList.contains('no-clock') && document.body.classList.contains('no-links') && document.body.classList.contains('reduce-motion') && getComputedStyle(document.querySelector('.clock')).display === 'none' && getComputedStyle(document.querySelector('.tiles')).display === 'none' && getComputedStyle(document.querySelector('.glow')).animationName === 'none'")
        : false;
      if (newtab2) await shot(newtab2, 'newtab-custom-light');

      await toolbar2.executeJavaScript("document.getElementById('resetAppearance').click(); true");
      appearance.resetSaved = await waitFor(toolbar2, "window.api.getState().then(s => s.settings.theme === 'default' && s.settings.accent === '#8b5cf6' && s.settings.bookmarksBar && s.settings.ntClock && s.settings.ntLinks && !s.settings.reduceMotion)");
      appearance.resetUi = await waitFor(toolbar2, "document.documentElement.style.getPropertyValue('--bg') === '#16131c' && getComputedStyle(document.body).backgroundColor === 'rgb(22, 19, 28)' && !document.body.classList.contains('nobm')");
      appearance.resetNewtab = newtab2
        ? await waitForWc(newtab2, "!document.body.classList.contains('no-clock') && !document.body.classList.contains('no-links') && !document.body.classList.contains('reduce-motion') && getComputedStyle(document.body).backgroundColor === 'rgb(19, 19, 26)' && getComputedStyle(document.querySelector('.go')).backgroundColor === 'rgb(139, 92, 246)'")
        : false;
      await toolbar2.executeJavaScript("document.getElementById('menu').click(); true");
      appearance.panelClosed = await toolbar2.executeJavaScript("getComputedStyle(document.getElementById('panel')).display === 'none'");
      try {
        const saved = JSON.parse(fs.readFileSync(path.join(profile, 'settings.json'), 'utf8'));
        appearance.disk = { theme: saved.theme, accent: saved.accent, bookmarksBar: saved.bookmarksBar, ntClock: saved.ntClock, ntLinks: saved.ntLinks, reduceMotion: saved.reduceMotion, engine: saved.engine };
      } catch { appearance.disk = null; }
    }
    results.appearance = appearance;
    results.appearanceOk = !!(appearance.themeOptions === 5 && appearance.swatches === 9 && appearance.lightSaved
      && appearance.toolbarLight && appearance.newtabLight && appearance.accentSaved && appearance.newtabAccent
      && appearance.barSaved && appearance.barHidden && appearance.togglesSaved && appearance.newtabToggles
      && appearance.resetSaved && appearance.resetUi && appearance.resetNewtab && appearance.panelClosed
      && appearance.disk && appearance.disk.theme === 'default' && appearance.disk.accent === '#8b5cf6'
      && appearance.disk.bookmarksBar === true && appearance.disk.ntClock === true && appearance.disk.ntLinks === true
      && appearance.disk.reduceMotion === false && appearance.disk.engine === 'brave');
    if (toolbar2) await shot(toolbar2, 'toolbar-appearance-reset');

    // ---- 1.12 features: new tab, layout, tab groups, vault, cookie controls, Why page, migration scan ----
    const F = {};
    if (toolbar2) {
      const js = (expr) => toolbar2.executeJavaScript(expr);
      const setSt = (patch) => js(`window.api.setSettings(${JSON.stringify(patch)})`);
      const shape = (r) => ({ ok: !!(r && r.ok), restartNeeded: !!(r && r.restartNeeded), error: r && r.error });

      // New Tab customization: background presets, density, minimal mode, editable quick links.
      F.ntAuroraSaved = shape(await setSt({ ntBackground: 'aurora' }));
      F.ntAurora = newtab2 ? await waitForWc(newtab2, "document.body.classList.contains('nt-aurora')") : false;
      F.ntCompactSaved = shape(await setSt({ ntDensity: 'compact' }));
      F.ntCompact = newtab2 ? await waitForWc(newtab2, "document.body.classList.contains('nt-compact')") : false;
      F.ntMinimalSaved = shape(await setSt({ ntMinimal: true }));
      F.ntMinimal = newtab2 ? await waitForWc(newtab2, "document.body.classList.contains('nt-minimal') && getComputedStyle(document.querySelector('.hero')).display === 'none'") : false;
      F.ntImageNeedsFile = shape(await setSt({ ntBackground: 'image' }));
      F.ntBadBackground = shape(await setSt({ ntBackground: 'neon' }));
      F.ntResetSaved = shape(await setSt({ ntBackground: 'theme', ntDensity: 'comfortable', ntMinimal: false }));
      F.ntResetUi = newtab2 ? await waitForWc(newtab2, "!document.body.classList.contains('nt-aurora') && !document.body.classList.contains('nt-compact') && !document.body.classList.contains('nt-minimal') && getComputedStyle(document.querySelector('.hero')).display !== 'none'") : false;
      if (newtab2) {
        F.ntLink = await newtab2.executeJavaScript(`(() => {
          const add = document.querySelector('.tile.add'); if (!add) return { ok: false };
          add.click();
          document.getElementById('lnName').value = 'Example';
          document.getElementById('lnUrl').value = 'example.com';
          document.getElementById('addForm').dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
          const tile = [...document.querySelectorAll('.tile:not(.add)')].find((t) => t.textContent.includes('Example'));
          if (!tile) return { ok: false, step: 'add' };
          const href = tile.getAttribute('href');
          const rm = tile.closest('.slot').querySelector('[title^="Remove"]');
          if (rm) rm.click();
          const gone = ![...document.querySelectorAll('.tile:not(.add)')].some((t) => t.textContent.includes('Example'));
          return { ok: true, href, gone };
        })()`);
      }

      // Vertical tabs + compact density + panel geometry (matches main.js chromeMetrics).
      F.verticalSaved = shape(await setSt({ tabsLayout: 'vertical' }));
      F.vertical = await waitFor(toolbar2, "document.body.classList.contains('vertical') && getComputedStyle(document.getElementById('tabs')).position === 'fixed' && getComputedStyle(document.getElementById('tabs')).width === '180px'");
      F.compactSaved = shape(await setSt({ compact: true }));
      F.compact = await waitFor(toolbar2, "document.body.classList.contains('compact') && getComputedStyle(document.getElementById('tabs')).width === '156px' && getComputedStyle(document.getElementById('bar')).height === '36px'");
      await js("document.getElementById('menu').click(); true");
      F.panelTopCompactVertical = await js("getComputedStyle(document.getElementById('panel')).top");
      await js("document.getElementById('menu').click(); true");
      F.layoutResetSaved = shape(await setSt({ tabsLayout: 'horizontal', compact: false }));
      F.layoutReset = await waitFor(toolbar2, "!document.body.classList.contains('vertical') && !document.body.classList.contains('compact') && getComputedStyle(document.getElementById('bar')).height === '48px'");
      F.layoutBad = shape(await setSt({ tabsLayout: 'diagonal' }));
      F.compactBad = shape(await setSt({ compact: 'yes' }));
      F.defaultsRestored = await waitFor(toolbar2, "document.body.classList.contains('vertical') === false && document.body.classList.contains('compact') === false");

      // Tab groups: create, assign from the panel, collapse/expand from the strip, rename, delete.
      await js("document.getElementById('menu').click(); document.querySelector('#side button[data-sec=\"groups\"]').click(); true");
      await js("(() => { document.getElementById('grpName').value = 'Work'; document.getElementById('grpColor').value = '#22c55e'; document.getElementById('grpCreate').click(); return true; })()");
      F.groupCreated = await waitFor(toolbar2, "window.api.getState().then(s => s.groups.length === 1 && s.groups[0].name === 'Work' && s.groups[0].color === '#22c55e' && s.groups[0].collapsed === false)");
      F.groupUi = await waitFor(toolbar2, "document.querySelectorAll('#grpList .grp-row').length === 1 && document.querySelectorAll('#grpTabList .site-row').length >= 1");
      F.groupNoOverlap = await js(`(() => {
        const row = document.querySelector('#grpTabList .site-row');
        if (!row) return { ok: false, step: 'no-row' };
        const left = row.querySelector('div'); const sel = row.querySelector('select'); const host = row.querySelector('.host');
        if (!left || !sel || !host) return { ok: false, step: 'missing' };
        const lr = left.getBoundingClientRect(); const sr = sel.getBoundingClientRect(); const hr = host.getBoundingClientRect();
        const hs = getComputedStyle(host); const ls = getComputedStyle(left);
        return {
          ok: lr.right <= sr.left + 0.5 && hr.right <= lr.right + 0.5 && hs.display === 'block' && hs.overflow === 'hidden' && hs.textOverflow === 'ellipsis' && ls.overflow === 'hidden',
          leftRight: Math.round(lr.right), selectLeft: Math.round(sr.left), hostRight: Math.round(hr.right),
        };
      })()`);
      const gState = await js("window.api.getState()");
      const gId = gState.groups[0] && gState.groups[0].id;
      const firstTabId = gState.tabs[0] && gState.tabs[0].id;
      await js("window.api.newTab(); true");
      F.groupNewTab = await waitFor(toolbar2, `window.api.getState().then(s => s.tabs.length === ${gState.tabs.length + 1})`);
      await js("document.getElementById('menu').click(); document.querySelector('#side button[data-sec=\"groups\"]').click(); true");
      F.groupAssign = await js(`(() => { const sel = document.querySelector('#grpTabList .site-row select'); if (!sel) return { ok: false }; sel.value = ${JSON.stringify(gId)}; sel.dispatchEvent(new Event('change')); return { ok: true }; })()`);
      F.groupAssigned = await waitFor(toolbar2, `window.api.getState().then(s => s.tabs.some(t => t.id === ${Number(firstTabId)} && t.groupId === ${JSON.stringify(gId)})) && document.querySelectorAll('#tabs .grp-chip').length === 1 && document.querySelectorAll('#tabs .tab.grouped').length === 1`);
      await js("document.querySelector('#tabs .grp-chip').click(); true");
      F.groupCollapsed = await waitFor(toolbar2, "window.api.getState().then(s => s.groups[0].collapsed === true) && document.querySelectorAll('#tabs .grp-chip').length === 1 && document.querySelectorAll('#tabs .tab.grouped').length === 0");
      await js("document.querySelector('#tabs .grp-chip').click(); true");
      F.groupExpanded = await waitFor(toolbar2, "window.api.getState().then(s => s.groups[0].collapsed === false) && document.querySelectorAll('#tabs .tab.grouped').length === 1");
      await js("(() => { const i = document.querySelector('#grpList .grp-row input[type=text]'); i.value = 'Projects'; i.dispatchEvent(new Event('change')); return true; })()");
      F.groupRenamed = await waitFor(toolbar2, "window.api.getState().then(s => s.groups[0].name === 'Projects')");
      try { const gj = JSON.parse(fs.readFileSync(path.join(profile, 'tab-groups.json'), 'utf8')); F.groupsDisk = Array.isArray(gj) && gj.length === 1 && gj[0].name === 'Projects'; } catch { F.groupsDisk = false; }
      await js("(() => { const b = [...document.querySelectorAll('#grpList .grp-row button')].find((x) => x.textContent === 'Delete group'); if (b) { b.click(); b.click(); } return true; })()");
      F.groupDeleted = await waitFor(toolbar2, `window.api.getState().then(s => s.groups.length === 0 && s.tabs.length === ${gState.tabs.length + 1} && s.tabs.every(t => !t.groupId) && document.querySelectorAll('#tabs .grp-chip').length === 0)`);
      F.groupDiskGone = !fs.existsSync(path.join(profile, 'tab-groups.json'));
      const gNow = await js("window.api.getState()");
      await js(`window.api.closeTab(${Number(gNow.active)}); true`);
      await waitFor(toolbar2, `window.api.getState().then(s => s.tabs.length === ${gState.tabs.length})`);

      // ---- rebuilt password vault: create, recovery key, entries, generator, change master, recover, quick unlock, reset ----
      const V = {};
      await js("document.querySelector('#side button[data-sec=\"passwords\"]').click(); true");
      V.setupShown = await waitFor(toolbar2, "getComputedStyle(document.getElementById('pwSetup')).display !== 'none' && getComputedStyle(document.getElementById('pwMain')).display === 'none'");
      await js("(() => { document.getElementById('pwNew1').value = 'smoke master one'; document.getElementById('pwNew2').value = 'different master'; document.getElementById('pwCreate').click(); return true; })()");
      V.mismatch = await waitFor(toolbar2, "document.getElementById('pwMsg').textContent.includes('do not match')");
      await js("(() => { document.getElementById('pwNew1').value = 'smoke master one'; document.getElementById('pwNew2').value = 'smoke master one'; document.getElementById('pwCreate').click(); return true; })()");
      V.keyPanel = await waitFor(toolbar2, "!document.getElementById('pwKeyPanel').hidden && /^[A-HJ-NP-Z2-9]{4}(-[A-HJ-NP-Z2-9]{4}){7}$/.test(document.getElementById('pwKeyText').textContent)");
      V.key1 = await js("document.getElementById('pwKeyText').textContent");
      V.continueDisabled = await js("document.getElementById('pwKeyContinue').disabled === true");
      V.status1 = await js("window.api.getState().then(s => ({ exists: s.vault.exists, unlocked: s.vault.unlocked, hasRecovery: s.vault.hasRecovery }))");
      try {
        const raw = fs.readFileSync(path.join(profile, 'vault.json'), 'utf8');
        const j = JSON.parse(raw);
        V.disk = { v: j.v, master: !!(j.wraps && j.wraps.master), recovery: !!(j.wraps && j.wraps.recovery), leaksKey: raw.includes(V.key1), leaksMaster: raw.includes('smoke master one') };
      } catch { V.disk = null; }
      await js("document.getElementById('pwKeyCopy').click(); true");
      V.keyCopied = await waitFor(toolbar2, "document.getElementById('pwKeyMsg').textContent.includes('copied')");
      V.clipboardKey = await clipboard.readText();
      await js("(() => { const a = document.getElementById('pwKeyAck'); a.checked = true; a.dispatchEvent(new Event('change')); document.getElementById('pwKeyContinue').click(); return true; })()");
      V.mainShown = await waitFor(toolbar2, "getComputedStyle(document.getElementById('pwMain')).display !== 'none' && document.getElementById('pwKeyPanel').hidden");

      // Add a login through the form: website, tags, extra URL, favorite.
      await js(`(() => {
        document.getElementById('pwAdd').click();
        document.getElementById('pfUrl').value = 'https://bank.example/login';
        document.getElementById('pfTitle').value = 'Bank';
        document.getElementById('pfUser').value = 'alice';
        document.getElementById('pfPass').value = 'first-secret-pw';
        document.getElementById('pfTags').value = 'work, money';
        document.getElementById('pfUrls').value = 'https://app.bank.example/signin';
        document.getElementById('pfFav').checked = true;
        document.getElementById('pfSave').click();
        return true;
      })()`);
      V.entrySaved = await waitFor(toolbar2, "window.api.pwList().then(r => r.ok && r.entries.length === 1 && r.entries[0].title === 'Bank' && r.entries[0].favorite === true && r.entries[0].tags.join(',') === 'work,money' && r.entries[0].urls.length === 1 && r.entries[0].urls[0] === 'https://app.bank.example/signin')");
      V.listUi = await waitFor(toolbar2, "document.querySelectorAll('#pwList .item').length === 1 && document.querySelectorAll('#pwList .tagchip').length === 2");
      V.starBefore = await js("(() => { const s = document.querySelector('#pwList .fav'); if (!s) return null; const before = s.textContent; s.click(); return before; })()");
      V.unfavorited = await waitFor(toolbar2, "window.api.pwList().then(r => r.ok && r.entries[0].favorite === false) && document.querySelector('#pwList .fav') && document.querySelector('#pwList .fav').textContent === '☆'");
      V.favFilter = await js("(() => { const c = document.getElementById('pwFavOnly'); c.checked = true; c.dispatchEvent(new Event('change')); const none = document.querySelectorAll('#pwList .item').length; c.checked = false; c.dispatchEvent(new Event('change')); return { none, all: document.querySelectorAll('#pwList .item').length }; })()");
      V.tagFilter = await js("(() => { const chips = [...document.querySelectorAll('#pwTags .chip')]; const money = chips.find((c) => c.textContent.startsWith('money')); if (money) money.click(); const filtered = document.querySelectorAll('#pwList .item').length; const all = [...document.querySelectorAll('#pwTags .chip')].find((c) => c.textContent.startsWith('All logins')); if (all) all.click(); return { chips: chips.length, filtered, afterAll: document.querySelectorAll('#pwList .item').length }; })()");
      V.searchFilter = await js("(() => { const q = document.getElementById('pq'); q.value = 'zzz-no-such-login'; q.dispatchEvent(new Event('input')); const no = document.querySelectorAll('#pwList .item').length; q.value = 'bank'; q.dispatchEvent(new Event('input')); const yes = document.querySelectorAll('#pwList .item').length; q.value = ''; q.dispatchEvent(new Event('input')); return { no, yes }; })()");

      // Generator 2.0: random password, passphrase mode, strength meter, "Use in form".
      await js("document.getElementById('pwGenToggle').click(); true");
      V.genRandom = await waitFor(toolbar2, "getComputedStyle(document.getElementById('pwGen')).display !== 'none' && document.getElementById('genOut').value.length === 20 && document.getElementById('genStrengthLabel').textContent.length > 0");
      V.genPassphrase = await js(`(() => {
        const m = document.getElementById('genMode'); m.value = 'passphrase'; m.dispatchEvent(new Event('change'));
        return new Promise((resolve) => setTimeout(() => {
          const out = document.getElementById('genOut').value;
          resolve({ words: out.split('-').length, label: document.getElementById('genStrengthLabel').textContent });
        }, 300));
      })()`);
      V.genUsed = await js(`(() => {
        const out = document.getElementById('genOut').value;
        document.getElementById('genUse').click();
        const res = {
          shown: getComputedStyle(document.getElementById('pwForm')).display !== 'none',
          matched: document.getElementById('pfPass').value === out && out.length > 0,
          genHidden: getComputedStyle(document.getElementById('pwGen')).display === 'none',
        };
        document.getElementById('pfCancel').click();
        return res;
      })()`);

      // Reveal a saved password, then delete and undo the deletion.
      await js("(() => { const b = [...document.querySelectorAll('#pwList .item button')].find((x) => x.textContent === 'Show'); if (b) b.click(); return true; })()");
      V.reveal = await waitFor(toolbar2, "[...document.querySelectorAll('#pwList .item .u')].some((u) => u.textContent.includes('first-secret-pw'))");
      await js("(() => { const b = [...document.querySelectorAll('#pwList .item button')].find((x) => x.textContent === 'Hide'); if (b) b.click(); return true; })()");
      await js("(() => { const b = [...document.querySelectorAll('#pwList .item button')].find((x) => x.textContent === 'Delete'); if (b) { b.click(); b.click(); } return true; })()");
      V.undoShown = await waitFor(toolbar2, "document.querySelectorAll('#pwList .item').length === 0 && !document.getElementById('pwUndoWrap').hidden && document.getElementById('pwUndoText').textContent.includes('Bank')");
      await js("document.getElementById('pwUndo').click(); true");
      V.restored = await waitFor(toolbar2, "window.api.pwList().then(r => r.ok && r.entries.length === 1 && r.entries[0].tags.join(',') === 'work,money' && r.entries[0].urls[0] === 'https://app.bank.example/signin') && document.querySelectorAll('#pwList .item').length === 1");

      // Lock, reject a wrong master password, unlock.
      await js("document.getElementById('pwLock').click(); true");
      V.locked = await waitFor(toolbar2, "window.api.getState().then(s => s.vault.unlocked === false) && getComputedStyle(document.getElementById('pwLocked')).display !== 'none' && getComputedStyle(document.getElementById('pwMain')).display === 'none'");
      await js("(() => { document.getElementById('pwUnlockInput').value = 'not the master'; document.getElementById('pwUnlock').click(); return true; })()");
      V.wrongMaster = await waitFor(toolbar2, "document.getElementById('pwMsg').textContent.includes('Wrong master password')");
      await js("(() => { document.getElementById('pwUnlockInput').value = 'smoke master one'; document.getElementById('pwUnlock').click(); return true; })()");
      V.unlocked = await waitFor(toolbar2, "window.api.getState().then(s => s.vault.unlocked === true) && getComputedStyle(document.getElementById('pwMain')).display !== 'none'");
      V.afterUnlock = await waitFor(toolbar2, "document.querySelectorAll('#pwList .item').length === 1");

      // Change master password, then regenerate the recovery key (the old one stops working).
      await js("document.getElementById('pwToolsToggle').click(); true");
      V.toolsShown = await waitFor(toolbar2, "getComputedStyle(document.getElementById('pwTools')).display !== 'none'");
      await js("(() => { document.getElementById('pwCurMaster').value = 'smoke master one'; document.getElementById('pwNewMaster').value = 'smoke master two'; document.getElementById('pwNewMaster2').value = 'smoke master two'; document.getElementById('pwChangeMasterBtn').click(); return true; })()");
      V.masterChanged = await waitFor(toolbar2, "document.getElementById('pwMsg').textContent.includes('Master password changed')");
      V.oldMasterRejected = await js("(async () => { await window.api.pwLock(); const bad = await window.api.pwUnlock('smoke master one'); const good = await window.api.pwUnlock('smoke master two'); return { bad: bad.ok, badErr: bad.error, good: good.ok }; })()");
      await js("document.getElementById('pwRegenBtn').click(); true");
      V.key2Shown = await waitFor(toolbar2, "!document.getElementById('pwKeyPanel').hidden && document.getElementById('pwKeyText').textContent !== " + JSON.stringify(V.key1) + " && /^[A-HJ-NP-Z2-9]{4}(-[A-HJ-NP-Z2-9]{4}){7}$/.test(document.getElementById('pwKeyText').textContent)");
      V.key2 = await js("document.getElementById('pwKeyText').textContent");
      await js("(() => { const a = document.getElementById('pwKeyAck'); a.checked = true; a.dispatchEvent(new Event('change')); document.getElementById('pwKeyContinue').click(); return true; })()");
      V.mainAgain = await waitFor(toolbar2, "getComputedStyle(document.getElementById('pwMain')).display !== 'none' && document.getElementById('pwKeyPanel').hidden");

      // Forgot master password: old recovery key is refused; the current key recovers the vault and rotates the key.
      await js("document.getElementById('pwLock').click(); true");
      await waitFor(toolbar2, "window.api.getState().then(s => s.vault.unlocked === false)");
      await js("document.getElementById('pwForgot').click(); true");
      V.recoveryShown = await waitFor(toolbar2, "!document.getElementById('pwRecovery').hidden && getComputedStyle(document.getElementById('pwLocked')).display === 'none'");
      const fillRecover = (key, pw) => js(`(() => { document.getElementById('pwRecKey').value = ${JSON.stringify(key)}; document.getElementById('pwRecNew1').value = ${JSON.stringify(pw)}; document.getElementById('pwRecNew2').value = ${JSON.stringify(pw)}; document.getElementById('pwRecoverBtn').click(); return true; })()`);
      await fillRecover(V.key1, 'recovered master pw');
      V.oldKeyRejected = await waitFor(toolbar2, "document.getElementById('pwMsg').textContent.includes('Wrong recovery key')");
      await fillRecover(V.key2, 'recovered master pw');
      V.key3Shown = await waitFor(toolbar2, "!document.getElementById('pwKeyPanel').hidden && document.getElementById('pwKeyText').textContent !== " + JSON.stringify(V.key2) + " && /^[A-HJ-NP-Z2-9]{4}(-[A-HJ-NP-Z2-9]{4}){7}$/.test(document.getElementById('pwKeyText').textContent)");
      V.key3 = await js("document.getElementById('pwKeyText').textContent");
      V.recoveredReason = await js("document.getElementById('pwKeyReason').textContent");
      V.entriesKept = await js("window.api.pwList().then(r => r.ok && r.entries.length === 1 && r.entries[0].title === 'Bank')");
      await js("(() => { const a = document.getElementById('pwKeyAck'); a.checked = true; a.dispatchEvent(new Event('change')); document.getElementById('pwKeyContinue').click(); return true; })()");
      V.recoveredMain = await waitFor(toolbar2, "getComputedStyle(document.getElementById('pwMain')).display !== 'none' && document.getElementById('pwKeyPanel').hidden");
      V.recoveredUnlock = await js("(async () => { await window.api.pwLock(); const old = await window.api.pwUnlock('smoke master two'); const again = await window.api.pwUnlock('recovered master pw'); return { old: old.ok, good: again.ok }; })()");

      // OS-keychain quick unlock: enable, lock, unlock without the master password, disable.
      const qStatus = await js("window.api.getState().then(s => s.vault)");
      if (qStatus.quickUnlockAvailable) {
        await js("(() => { if (getComputedStyle(document.getElementById('pwTools')).display === 'none') document.getElementById('pwToolsToggle').click(); const c = document.getElementById('pwQuickToggle'); if (!c.checked) c.click(); return true; })()");
        V.quickEnabled = await waitFor(toolbar2, "window.api.getState().then(s => s.vault.quickUnlockEnabled === true)");
        V.quickFile = fs.existsSync(path.join(profile, 'quick-unlock.bin'));
        await js("document.getElementById('pwLock').click(); true");
        V.quickLocked = await waitFor(toolbar2, "window.api.getState().then(s => s.vault.unlocked === false) && !document.getElementById('pwQuickWrap').hidden");
        await js("document.getElementById('pwQuickUnlock').click(); true");
        V.quickUnlocked = await waitFor(toolbar2, "window.api.getState().then(s => s.vault.unlocked === true) && getComputedStyle(document.getElementById('pwMain')).display !== 'none'");
        V.quickAfter = await js("window.api.pwList().then(r => r.ok && r.entries.length === 1)");
        await js("(() => { if (getComputedStyle(document.getElementById('pwTools')).display === 'none') document.getElementById('pwToolsToggle').click(); const c = document.getElementById('pwQuickToggle'); if (c.checked) c.click(); return true; })()");
        V.quickDisabled = await waitFor(toolbar2, "window.api.getState().then(s => s.vault.quickUnlockEnabled === false)");
        V.quickFileGone = !fs.existsSync(path.join(profile, 'quick-unlock.bin'));
      } else {
        V.quickUnlockSkipped = true;
      }

      // Reset vault: needs the typed RESET confirmation, erases saved logins only.
      await js("(() => { if (getComputedStyle(document.getElementById('pwTools')).display === 'none') document.getElementById('pwToolsToggle').click(); return true; })()");
      await js("document.getElementById('pwOpenRecovery').click(); true");
      V.resetShown = await waitFor(toolbar2, "!document.getElementById('pwRecovery').hidden && document.getElementById('pwResetBtn').disabled === true");
      await js("(() => { const c = document.getElementById('pwResetConfirm'); c.value = 'reset'; c.dispatchEvent(new Event('input')); return true; })()");
      V.resetNeedsCaps = await js("document.getElementById('pwResetBtn').disabled === true");
      await js("(() => { const c = document.getElementById('pwResetConfirm'); c.value = 'RESET'; c.dispatchEvent(new Event('input')); document.getElementById('pwResetBtn').click(); return true; })()");
      V.resetDone = await waitFor(toolbar2, "window.api.getState().then(s => s.vault.exists === false && s.vault.unlocked === false) && getComputedStyle(document.getElementById('pwSetup')).display !== 'none'");
      V.resetDisk = !fs.existsSync(path.join(profile, 'vault.json')) && !fs.existsSync(path.join(profile, 'quick-unlock.bin'));
      V.resetMsg = await js("document.getElementById('pwMsg').textContent");
      F.vault = V;
      F.vaultOk = !!(V.setupShown && V.mismatch && V.keyPanel && V.key1 && V.continueDisabled && V.status1 && V.status1.exists && V.status1.unlocked && V.status1.hasRecovery
        && V.disk && V.disk.v === 2 && V.disk.master && V.disk.recovery && !V.disk.leaksKey && !V.disk.leaksMaster
        && V.keyCopied && V.clipboardKey === V.key1 && V.mainShown && V.entrySaved && V.listUi && V.starBefore === '★' && V.unfavorited
        && V.favFilter && V.favFilter.none === 0 && V.favFilter.all === 1
        && V.tagFilter && V.tagFilter.chips === 3 && V.tagFilter.filtered === 1 && V.tagFilter.afterAll === 1
        && V.searchFilter && V.searchFilter.no === 0 && V.searchFilter.yes === 1
        && V.genRandom && V.genPassphrase && V.genPassphrase.words === 6 && V.genUsed && V.genUsed.shown && V.genUsed.matched && V.genUsed.genHidden
        && V.undoShown && V.restored && V.reveal
        && V.locked && V.wrongMaster && V.unlocked && V.afterUnlock && V.toolsShown && V.masterChanged
        && V.oldMasterRejected && V.oldMasterRejected.bad === false && V.oldMasterRejected.good === true && String(V.oldMasterRejected.badErr).includes('Wrong master password')
        && V.key2Shown && V.key2 && V.key2 !== V.key1 && V.mainAgain
        && V.recoveryShown && V.oldKeyRejected && V.key3Shown && V.key3 && V.key3 !== V.key2 && V.entriesKept
        && String(V.recoveredReason).includes('old recovery key no longer works') && V.recoveredMain
        && V.recoveredUnlock && V.recoveredUnlock.old === false && V.recoveredUnlock.good === true
        && (V.quickUnlockSkipped ? true : (V.quickEnabled && V.quickFile && V.quickLocked && V.quickUnlocked && V.quickAfter && V.quickDisabled && V.quickFileGone))
        && V.resetShown && V.resetNeedsCaps && V.resetDone && V.resetDisk && V.resetMsg.includes('Vault erased'));

      // ---- cookie & site data controls ----
      const P = {};
      await js(`window.api.go('http://127.0.0.1:${port}/set-cookie'); true`);
      P.nav = await waitFor(toolbar2, "window.api.getState().then(s => /\\/set-cookie$/.test(s.tabs.find(t => t.id === s.active).url))", 8000);
      await sleep(900);
      P.status1 = await js("window.api.privacyStatus()");
      P.clearSite = await js("window.api.clearSiteData('127.0.0.1')");
      P.status2 = await js("window.api.privacyStatus()");
      P.badSite = await js("window.api.clearSiteData('not a site')");
      P.allowSave = await js("window.api.setSettings({ closeAllowlist: 'Example.com\\nhttps://sub.example.org/x\\nbad domain', clearOnClose: true })");
      P.allowState = await js("window.api.getState().then(s => ({ allow: s.settings.closeAllowlist, clear: s.settings.clearOnClose }))");
      P.thirdOn = await js("window.api.setSettings({ blockThirdPartyCookies: true })");
      P.thirdOff = await js("window.api.setSettings({ blockThirdPartyCookies: false, clearOnClose: false })");
      P.badBool = await js("window.api.setSettings({ clearOnClose: 'yes' })");
      P.clearAll = await js("window.api.clearAllCookies()");
      await js(`window.api.go('http://127.0.0.1:${port}/set-cookie'); true`);
      P.nav2 = await waitFor(toolbar2, "window.api.getState().then(s => /\\/set-cookie$/.test(s.tabs.find(t => t.id === s.active).url))", 8000);
      await sleep(900);
      await js("document.getElementById('menu').click(); document.querySelector('#side button[data-sec=\"settings\"]').click(); true");
      P.uiSites = await waitFor(toolbar2, "document.querySelectorAll('#siteDataList .site-row').length >= 1");
      P.uiHost = await js("document.querySelector('#siteDataList .site-row .host') && document.querySelector('#siteDataList .site-row .host').textContent");
      P.uiAllow = await js("document.getElementById('closeAllowlist').value");
      await js("document.getElementById('clearAllCookies').click(); document.getElementById('clearAllCookies').click(); true");
      P.uiCleared = await waitFor(toolbar2, "document.getElementById('privacyMsg').textContent.includes('cleared') && document.querySelectorAll('#siteDataList .site-row').length === 0");
      F.privacy = P;
      F.privacyOk = !!(P.nav && P.status1 && P.status1.ok && Array.isArray(P.status1.domains) && P.status1.domains.some((d) => d.domain === '127.0.0.1' && d.count >= 2)
        && P.clearSite && P.clearSite.ok && P.clearSite.removed >= 2
        && P.status2 && P.status2.ok && !P.status2.domains.some((d) => d.domain === '127.0.0.1')
        && P.badSite && P.badSite.ok === false
        && P.allowSave && P.allowSave.ok && P.allowState && Array.isArray(P.allowState.allow) && P.allowState.allow.join(',') === 'example.com,sub.example.org' && P.allowState.clear === true
        && P.thirdOn && P.thirdOn.ok && P.thirdOn.restartNeeded === true
        && P.thirdOff && P.thirdOff.ok && P.thirdOff.restartNeeded === true
        && P.badBool && P.badBool.ok === false
        && P.clearAll && P.clearAll.ok
        && P.nav2 && P.uiSites && P.uiHost === '127.0.0.1' && P.uiAllow.includes('example.com') && P.uiAllow.includes('sub.example.org') && !P.uiAllow.includes('bad domain')
        && P.uiCleared);

      // ---- Why WrenchBrowse (bundled local page, no network) + Switch to WrenchBrowse scan ----
      await js("document.getElementById('openWhyFromSettings').click(); true");
      let whyWc = null;
      for (let i = 0; i < 40 && !whyWc; i++) {
        whyWc = webContents.getAllWebContents().find((wc) => /why\.html/i.test(wc.getURL()));
        if (!whyWc) await sleep(150);
      }
      F.whyWc = !!whyWc;
      if (whyWc) {
        F.whyInfo = await whyWc.executeJavaScript("({ title: document.title, rows: document.querySelectorAll('table tbody tr').length, credit: document.body.textContent.includes('slightlycrazyforyou on Discord (Owner)'), network: performance.getEntriesByType('resource').filter((r) => /^https?:/.test(r.name)).length })");
        const wState = await js("window.api.getState()");
        const wTab = wState.tabs.find((t) => t.id === wState.active);
        F.whyTab = !!(wTab && /why\.html/i.test(wTab.url) && wTab.title === 'Why WrenchBrowse?');
        await js(`window.api.closeTab(${Number(wState.active)}); true`);
        await waitFor(toolbar2, "window.api.getState().then(s => s.tabs.every(t => !/why\\.html/.test(t.url)))");
      }
      F.whyOk = !!(F.whyWc && F.whyInfo && F.whyInfo.title === 'Why WrenchBrowse?' && F.whyInfo.rows >= 8 && F.whyInfo.credit && F.whyInfo.network === 0 && F.whyTab);

      // ---- Offline Arcade (bundled local games, no network) ----
      await js("document.getElementById('arcadeBtn').click(); true");
      let arcWc = null;
      for (let i = 0; i < 40 && !arcWc; i++) {
        arcWc = webContents.getAllWebContents().find((wc) => /arcade\.html/i.test(wc.getURL()));
        if (!arcWc) await sleep(150);
      }
      F.arcadeWc = !!arcWc;
      if (arcWc) {
        F.arcadeInfo = await arcWc.executeJavaScript(`(() => {
          const cards = document.querySelectorAll('#hub .card').length;
          const play = document.querySelector('[data-play="2048"]');
          if (play) play.click();
          const tiles = document.querySelectorAll('#s2048Board .tile2048').length;
          const filled = document.querySelectorAll('#s2048Board .tile2048:not(.empty)').length;
          const network = performance.getEntriesByType('resource').filter((r) => /^https?:/.test(r.name)).length;
          return { title: document.title, cards, tiles, filled, network,
            playing: !document.getElementById('game-2048').hidden,
            core: !!(window.ArcadeCore && window.ArcadeCore.canMove2048),
            credit: document.body.textContent.includes('slightlycrazyforyou on Discord (Owner)') };
        })()`);
        const aState = await js("window.api.getState()");
        const aTab = aState.tabs.find((t) => t.id === aState.active);
        F.arcadeTab = !!(aTab && /arcade\.html/i.test(aTab.url) && aTab.title === 'Offline Arcade');
        await js(`window.api.closeTab(${Number(aState.active)}); true`);
        await waitFor(toolbar2, "window.api.getState().then(s => s.tabs.every(t => !/arcade\\.html/.test(t.url)))");
      }
      F.arcadeOk = !!(F.arcadeWc && F.arcadeInfo && F.arcadeInfo.title === 'Offline Arcade'
        && F.arcadeInfo.cards === 3 && F.arcadeInfo.playing && F.arcadeInfo.tiles === 16
        && F.arcadeInfo.filled >= 2 && F.arcadeInfo.network === 0 && F.arcadeInfo.core && F.arcadeInfo.credit && F.arcadeTab);

      await js("document.getElementById('menu').click(); document.querySelector('#side button[data-sec=\"migrate\"]').click(); document.getElementById('migScan').click(); true");
      F.scanDone = await waitFor(toolbar2, "(() => { const m = document.getElementById('migMsg').textContent; return m.length > 0 && !m.startsWith('Scanning'); })()", 15000);
      F.scanMsg = await js("document.getElementById('migMsg').textContent");
      F.scanUi = await js("({ profiles: document.querySelectorAll('#migList .wiz-profile').length, notes: document.querySelectorAll('#migList .note').length })");
      F.scanApi = await js("window.api.migrateScan().then(r => ({ ok: r.ok, profiles: Array.isArray(r.profiles), manual: Array.isArray(r.manual), pathsHidden: (r.profiles || []).every(p => !('dir' in p)) }))");
      await js("document.getElementById('menu').click(); true");
      F.scanOk = !!(F.scanDone && F.scanMsg && F.scanApi && F.scanApi.ok && F.scanApi.profiles && F.scanApi.manual && F.scanApi.pathsHidden
        && (F.scanMsg.includes('Found ') || F.scanMsg.includes('No Chromium-based') || F.scanMsg.includes('No other browser')));

      // Password CSV export tutorial: accessible from Passwords, Switch to WrenchBrowse and the wizard, local-only, closes with Escape.
      await js("document.getElementById('migCsvGuide').click(); true");
      F.csvGuideFocus = await js("document.activeElement && document.activeElement.id");
      F.csvGuide = await js(`(() => {
        const g = document.getElementById('csvGuide');
        const txt = g.textContent;
        const visible = !g.hidden && getComputedStyle(g).display !== 'none';
        const browsers = [...g.querySelectorAll('details.guide-browser summary')].map((s) => s.textContent);
        const hasAll = ['Brave', 'Chrome', 'Edge', 'Firefox', 'Vivaldi', 'Opera'].every((n) => browsers.some((b) => b.includes(n)));
        const hasSteps = txt.includes('Import CSV') && txt.includes('not encrypted') && txt.includes('url') && txt.includes('password');
        const triggers = ['pwCsvGuide', 'migCsvGuide', 'wizCsvGuide'].every((id) => document.getElementById(id));
        const remote = g.querySelectorAll('a[href], img, iframe, script, link').length;
        return { visible, hasAll, hasSteps, triggers, remote, textLen: txt.length };
      })()`);
      await js("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); true");
      F.csvGuideClosed = await js("document.getElementById('csvGuide').hidden === true");
      F.csvGuideOk = !!(F.csvGuide && F.csvGuide.visible && F.csvGuide.hasAll && F.csvGuide.hasSteps && F.csvGuide.triggers && F.csvGuide.remote === 0 && F.csvGuideFocus === 'csvGuideClose' && F.csvGuideClosed);

      results.features = F;
      results.featuresOk = !!(F.ntAuroraSaved.ok && F.ntAurora && F.ntCompactSaved.ok && F.ntCompact && F.ntMinimalSaved.ok && F.ntMinimal
        && F.ntImageNeedsFile.ok === false && F.ntBadBackground.ok === false && F.ntResetSaved.ok && F.ntResetUi
        && F.ntLink && F.ntLink.ok && F.ntLink.href === 'https://example.com/' && F.ntLink.gone
        && F.verticalSaved.ok && F.vertical && F.compactSaved.ok && F.compact && F.panelTopCompactVertical === '62px'
        && F.layoutResetSaved.ok && F.layoutReset && F.layoutBad.ok === false && F.compactBad.ok === false && F.defaultsRestored
        && F.groupCreated && F.groupUi && F.groupNoOverlap && F.groupNoOverlap.ok && F.groupNewTab && F.groupAssign && F.groupAssign.ok && F.groupAssigned && F.groupCollapsed && F.groupExpanded
        && F.groupRenamed && F.groupsDisk && F.groupDeleted && F.groupDiskGone
        && F.vaultOk && F.privacyOk && F.whyOk && F.arcadeOk && F.scanOk && F.csvGuideOk);
      if (toolbar2) await shot(toolbar2, 'toolbar-1.12-features');
    }

    // ---- private tabs: open one, browse, confirm nothing lands in history, close it ----
    if (toolbar2) {
      await toolbar2.executeJavaScript("document.querySelector('.pvadd').click(); true");
      results.privateOpened = await waitFor(toolbar2, "window.api.getState().then(s => { const t = s.tabs.find(x => x.id === s.active); return !!(t && t.private); })");
      results.privateChrome = await waitFor(toolbar2, "document.body.classList.contains('private') && !document.getElementById('privateBadge').hidden");
      await shot(toolbar2, 'toolbar-private');
      await toolbar2.executeJavaScript(`window.api.go('http://127.0.0.1:${port}/private-test'); true`);
      results.privateNavigated = await waitFor(toolbar2, `window.api.getState().then(s => { const t = s.tabs.find(x => x.id === s.active); return !!(t && t.private && t.title === 'Private Test Page'); })`);
      results.privateHistory = await toolbar2.executeJavaScript("window.api.historyGet('private-test')");
      results.privateHistoryEmpty = Array.isArray(results.privateHistory) && results.privateHistory.length === 0;
      const privState = await toolbar2.executeJavaScript("window.api.getState()");
      const privTab = privState.tabs.find((t) => t.private);
      results.privateTabShown = !!privTab;
      if (privTab) await toolbar2.executeJavaScript(`window.api.closeTab(${Number(privTab.id)}); true`);
      results.privateClosed = await waitFor(toolbar2, "window.api.getState().then(s => s.tabs.length > 0 && s.tabs.every(t => !t.private))");

      // The regular tab that was underneath still records history as usual.
      await toolbar2.executeJavaScript(`window.api.go('http://127.0.0.1:${port}/regular-test'); true`);
      await waitFor(toolbar2, "window.api.getState().then(s => { const t = s.tabs.find(x => x.id === s.active); return !!(t && !t.private && t.title === 'Regular Test Page'); })");
      results.regularHistory = await toolbar2.executeJavaScript("window.api.historyGet('regular-test')");
      results.regularHistoryOk = Array.isArray(results.regularHistory) && results.regularHistory.length === 1 && results.regularHistory[0].url.endsWith('/regular-test');
      results.privateOk = !!(results.privateOpened && results.privateChrome && results.privateNavigated
        && results.privateHistoryEmpty && results.privateTabShown && results.privateClosed && results.regularHistoryOk);

      // ---- Offline Reader Mode + saved articles (regular and private tabs) ----
      const waitReader = async (pred, ms = 7000) => {
        const until = Date.now() + ms;
        while (Date.now() < until) {
          for (const wc of webContents.getAllWebContents()) {
            if (!/\/reader\.html$/i.test(wc.getURL())) continue;
            try {
              if (await wc.executeJavaScript(pred)) return wc;
            } catch { /* page is still loading */ }
          }
          await sleep(150);
        }
        return null;
      };
      await toolbar2.executeJavaScript(`window.api.go('http://127.0.0.1:${port}/article-test'); true`);
      results.readerPageLoaded = await waitFor(toolbar2, "window.api.getState().then(s => { const t = s.tabs.find(x => x.id === s.active); return !!(t && !t.private && /\\/article-test$/.test(t.url) && t.title === 'Reader Test Article' && s.reader && s.reader.available && !s.reader.active); })", 8000);
      await sleep(250);
      await toolbar2.executeJavaScript("document.getElementById('readerBtn').click(); true");
      results.readerOn = await waitFor(toolbar2, "window.api.getState().then(s => { const t = s.tabs.find(x => x.id === s.active); return !!(t && s.reader && s.reader.active && !t.private && /\\/article-test$/.test(t.url) && t.title === 'Reader Test Article'); })", 8000);
      const readerWc = await waitReader("(() => { const a = document.getElementById('article'); const m = document.getElementById('modeTag'); return !!(a && a.textContent.length > 0 && (!m || m.hidden)); })()");
      results.readerRendered = false;
      if (readerWc) {
        const info = await readerWc.executeJavaScript(`({
          title: document.getElementById('title').textContent,
          text: document.getElementById('article').textContent,
          tags: document.querySelectorAll('#article script, #article img, #article iframe').length,
          saveVisible: !document.getElementById('saveBtn').hidden,
          backVisible: !document.getElementById('backBtn').hidden,
          note: document.getElementById('note').textContent,
        })`);
        results.readerInfo = { title: info.title, tags: info.tags, saveVisible: info.saveVisible, backVisible: info.backVisible, note: info.note };
        results.readerRendered = info.title === 'Reader Test Article'
          && info.text.includes('third paragraph rounds things out')
          && info.tags === 0 && info.saveVisible && info.backVisible && info.note === '';
        // Reader typography: theme, font, width, line spacing and size persist in wb-reader-prefs.
        results.readerTypography = await readerWc.executeJavaScript(`(() => {
          const set = (id, value) => { const el = document.getElementById(id); el.value = value; el.dispatchEvent(new Event('change')); };
          set('readerTheme', 'sepia'); set('readerFont', 'sans'); set('readerWidth', '620'); set('readerLine', '2.0');
          document.getElementById('largerBtn').click();
          const root = document.documentElement.style;
          let stored = null;
          try { stored = JSON.parse(localStorage.getItem('wb-reader-prefs') || 'null'); } catch { stored = null; }
          return {
            cls: document.body.className,
            bg: getComputedStyle(document.body).backgroundColor,
            width: root.getPropertyValue('--width').trim(),
            lh: root.getPropertyValue('--lh').trim(),
            size: root.getPropertyValue('--size').trim(),
            font: root.getPropertyValue('--article-font').trim(),
            fontSize: getComputedStyle(document.getElementById('article')).fontSize,
            stored,
          };
        })()`);
        results.readerTypographyOk = !!(results.readerTypography && results.readerTypography.cls === 'theme-sepia'
          && results.readerTypography.bg === 'rgb(244, 236, 216)' && results.readerTypography.width === '620px'
          && results.readerTypography.lh === '2.0' && results.readerTypography.size === '20px' && results.readerTypography.fontSize === '20px'
          && /system-ui/.test(results.readerTypography.font)
          && results.readerTypography.stored && results.readerTypography.stored.theme === 'sepia'
          && results.readerTypography.stored.font === 'sans' && results.readerTypography.stored.width === '620'
          && results.readerTypography.stored.line === '2.0' && results.readerTypography.stored.size === 20);
        await shot(readerWc, 'reader');
        await readerWc.executeJavaScript("document.getElementById('saveBtn').click(); true");
        results.readerSavedUi = false;
        const until = Date.now() + 5000;
        while (Date.now() < until) {
          const label = await readerWc.executeJavaScript("document.getElementById('saveBtn').textContent");
          if (label.includes('Saved')) { results.readerSavedUi = true; break; }
          await sleep(150);
        }
      }
      results.readerSavedList = await toolbar2.executeJavaScript("window.api.readerList()");
      const savedRow = Array.isArray(results.readerSavedList) && results.readerSavedList.find((a) => a.title === 'Reader Test Article');
      results.readerSavedDisk = (() => {
        try {
          const j = JSON.parse(fs.readFileSync(path.join(profile, 'saved-articles.json'), 'utf8'));
          return Array.isArray(j) && j.some((a) => a.title === 'Reader Test Article' && Array.isArray(a.blocks) && a.blocks.length > 0);
        } catch { return false; }
      })();

      // Open the saved copy in its own tab; it must render as an offline snapshot with no Save/Back buttons.
      if (savedRow) {
        results.readerOpenResult = await toolbar2.executeJavaScript(`window.api.readerOpen(${JSON.stringify(savedRow.id)})`);
        const savedWc = await waitReader("(() => { const m = document.getElementById('modeTag'); const a = document.getElementById('article'); return !!(m && !m.hidden && a && a.textContent.length > 0); })()");
        results.readerSavedView = !!savedWc && await savedWc.executeJavaScript(`(() => {
          const save = document.getElementById('saveBtn');
          const back = document.getElementById('backBtn');
          return document.getElementById('article').textContent.includes('third paragraph rounds things out')
            && save.hidden && back.hidden && document.getElementById('modeTag').textContent === 'Saved article';
        })()`);
        const savedState = await toolbar2.executeJavaScript("window.api.getState()");
        results.readerSavedTab = savedState.tabs.some((t) => t.id === savedState.active && /\/article-test$/.test(t.url) && t.title === 'Reader Test Article');
        // A different reader window must pick up the saved typography preferences too.
        results.readerTypographyRestored = !!savedWc && await savedWc.executeJavaScript(`(() => {
          const root = document.documentElement.style;
          return document.body.className === 'theme-sepia'
            && root.getPropertyValue('--size').trim() === '20px'
            && root.getPropertyValue('--width').trim() === '620px'
            && root.getPropertyValue('--lh').trim() === '2.0'
            && /system-ui/.test(root.getPropertyValue('--article-font'))
            && document.getElementById('readerTheme').value === 'sepia'
            && getComputedStyle(document.getElementById('article')).fontSize === '20px';
        })()`);
        if (savedWc) await shot(savedWc, 'reader-saved');
        await toolbar2.executeJavaScript(`window.api.closeTab(${Number(savedState.active)}); true`);
        await sleep(500);
      }

      // Go back to the original live reader tab and exit reader view.
      const afterSavedClose = await toolbar2.executeJavaScript("window.api.getState()");
      const liveReaderTab = afterSavedClose.tabs.find((t) => !t.private && /\/article-test$/.test(t.url));
      if (liveReaderTab) {
        await toolbar2.executeJavaScript(`window.api.selectTab(${Number(liveReaderTab.id)}); true`);
        await sleep(300);
        // Back (or its shortcut) leaves Reader view and reloads the original page live.
        await toolbar2.executeJavaScript("window.api.back(); true");
      }
      results.readerOff = await waitFor(toolbar2, "window.api.getState().then(s => { const t = s.tabs.find(x => x.id === s.active); return !!(t && s.reader && !s.reader.active && /\\/article-test$/.test(t.url)); })", 8000);

      // Private tab: Reader view works in memory, never offers Save, and the saved library is hidden.
      await toolbar2.executeJavaScript(`window.api.newPrivateTab('http://127.0.0.1:${port}/article-test'); true`);
      results.privateReaderReady = await waitFor(toolbar2, "window.api.getState().then(s => { const t = s.tabs.find(x => x.id === s.active); return !!(t && t.private && /\\/article-test$/.test(t.url) && t.title === 'Reader Test Article'); })", 8000);
      await sleep(250);
      await toolbar2.executeJavaScript("document.getElementById('readerBtn').click(); true");
      results.privateReaderOn = await waitFor(toolbar2, "window.api.getState().then(s => { const t = s.tabs.find(x => x.id === s.active); return !!(t && t.private && s.reader && s.reader.active); })", 8000);
      const privReaderWc = await waitReader("(() => { const n = document.getElementById('note'); const a = document.getElementById('article'); return !!(a && a.textContent.length > 0 && n && n.textContent.includes('Private')); })()");
      results.privateReaderInfo = !!privReaderWc && await privReaderWc.executeJavaScript(`({
        saveHidden: document.getElementById('saveBtn').hidden,
        note: document.getElementById('note').textContent,
        textOk: document.getElementById('article').textContent.includes('third paragraph rounds things out'),
      })`);
      results.privateReaderList = await toolbar2.executeJavaScript("window.api.readerList()");
      const privNow = await toolbar2.executeJavaScript("window.api.getState()");
      const privReaderTab = privNow.tabs.find((t) => t.id === privNow.active);
      if (privReaderTab) await toolbar2.executeJavaScript(`window.api.closeTab(${Number(privReaderTab.id)}); true`);
      results.privateReaderClosed = await waitFor(toolbar2, "window.api.getState().then(s => { const t = s.tabs.find(x => x.id === s.active); return !!(t && !t.private); })");
      results.readerListAfterPrivate = await toolbar2.executeJavaScript("window.api.readerList()");
      results.readerOk = !!(results.readerPageLoaded && results.readerOn && results.readerRendered && results.readerSavedUi
        && results.readerTypographyOk && results.readerTypographyRestored
        && savedRow && results.readerSavedDisk && results.readerOpenResult && results.readerOpenResult.ok && results.readerSavedView
        && results.readerSavedTab && results.readerOff && results.privateReaderReady && results.privateReaderOn
        && results.privateReaderInfo && results.privateReaderInfo.saveHidden && results.privateReaderInfo.textOk
        && results.privateReaderInfo.note.includes('Private')
        && Array.isArray(results.privateReaderList) && results.privateReaderList.length === 0
        && results.privateReaderClosed && Array.isArray(results.readerListAfterPrivate) && results.readerListAfterPrivate.length === 1);
    }

    results.ok = !!(results.hasToolbar && results.hasDonate && results.hasNewtab
      && results.coins && results.coins.length === 3 && results.qrCount === 3
      && results.copyLabel && results.copyLabel.includes('Copied')
      && results.clipboard === 'bc1qcrc6m4xc68v5cr80fszk9257e5xe9pxqhgmu6h'
      && results.donateClosed && results.onboardingOk && results.appearanceOk && results.featuresOk && results.privateOk && results.readerOk);
  } catch (err) {
    results.error = String(err && err.stack || err);
    results.ok = false;
  }
  fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(results, null, 2));
  log(JSON.stringify(results, null, 2));
  server.close();
  app.exit(results.ok ? 0 : 1);
});
