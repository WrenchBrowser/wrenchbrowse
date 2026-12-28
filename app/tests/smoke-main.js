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
    const appearance = {};
    if (toolbar2) {
      await toolbar2.executeJavaScript("document.getElementById('menu').click(); document.querySelector('#side button[data-sec=\"settings\"]').click(); true");
      appearance.themeOptions = await toolbar2.executeJavaScript("document.querySelectorAll('#theme option').length");
      appearance.swatches = await toolbar2.executeJavaScript("document.querySelectorAll('#accentSwatches .swatch').length");
      await toolbar2.executeJavaScript("(() => { const s = document.getElementById('theme'); s.value = 'light'; s.dispatchEvent(new Event('change')); return true; })()");
      appearance.lightSaved = await waitFor(toolbar2, "window.api.getState().then(s => s.settings.theme === 'light' && s.settings.accent === '#6366f1')");
      appearance.toolbarLight = await toolbar2.executeJavaScript("document.documentElement.style.getPropertyValue('--bg') === '#f5f3fa' && getComputedStyle(document.body).backgroundColor === 'rgb(245, 243, 250)'");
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
      appearance.barHidden = await toolbar2.executeJavaScript("document.body.classList.contains('nobm') && document.getElementById('bm').offsetParent === null && getComputedStyle(document.getElementById('panel')).top === '88px'");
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
      && results.donateClosed && results.appearanceOk && results.privateOk && results.readerOk);
  } catch (err) {
    results.error = String(err && err.stack || err);
    results.ok = false;
  }
  fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(results, null, 2));
  log(JSON.stringify(results, null, 2));
  server.close();
  app.exit(results.ok ? 0 : 1);
});
