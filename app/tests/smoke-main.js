'use strict';
// End-to-end smoke test: boots the real app with a throw-away profile, checks that the
// Support tab opens on launch, copies a donation address, presses "Start browsing" and
// captures screenshots of each view. Run with: npm run smoke
const path = require('node:path');
const fs = require('node:fs');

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

    results.ok = !!(results.hasToolbar && results.hasDonate && results.hasNewtab
      && results.coins && results.coins.length === 3 && results.qrCount === 3
      && results.copyLabel && results.copyLabel.includes('Copied')
      && results.clipboard === 'bc1qcrc6m4xc68v5cr80fszk9257e5xe9pxqhgmu6h'
      && results.donateClosed);
  } catch (err) {
    results.error = String(err && err.stack || err);
    results.ok = false;
  }
  fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(results, null, 2));
  log(JSON.stringify(results, null, 2));
  app.exit(results.ok ? 0 : 1);
});
