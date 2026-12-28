'use strict';
const { app, BrowserWindow, WebContentsView, ipcMain, session, dialog, shell, clipboard } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { suggest } = require('./suggest');
const { Vault, importCsvEntries, generatePassword, siteMatches, hostKey, parseWebUrl, MIN_MASTER } = require('./vault');
const { commandFor, isRepeatable } = require('./shortcuts');
const zoom = require('./zoom');
const reader = require('./reader');
const WBAppearance = require('./appearance');

// Keep one stable data directory regardless of how the app was packaged, so bookmarks, history,
// saved articles and the vault survive upgrades: %APPDATA%\WrenchBrowse on Windows and
// $XDG_CONFIG_HOME/WrenchBrowse (usually ~/.config/WrenchBrowse) on Linux.
app.setName('WrenchBrowse');
// Optional override used by automated tests and portable setups; normal installs use the paths above.
if (process.env.WB_USER_DATA) app.setPath('userData', path.resolve(process.env.WB_USER_DATA));
const PROJECT_URL = 'https://github.com/WrenchBrowser/wrenchbrowse';

const TABS_TOOLBAR_H = 88; // tab strip 40 + toolbar 48
const BOOKMARKS_BAR_H = 32;
const FIND_H = 36;
const ENGINES = {
  brave: { name: 'Brave Search', url: 'https://search.brave.com/search?q=%s' },
  duckduckgo: { name: 'DuckDuckGo', url: 'https://duckduckgo.com/?q=%s' },
  mojeek: { name: 'Mojeek', url: 'https://www.mojeek.com/search?q=%s' },
  ecosia: { name: 'Ecosia', url: 'https://www.ecosia.org/search?q=%s' },
  google: { name: 'Google', url: 'https://www.google.com/search?q=%s' },
  bing: { name: 'Bing', url: 'https://www.bing.com/search?q=%s' },
};
const MAX_HISTORY = 5000;
const MAX_BOOKMARKS = 5000;
const MAX_CLOSED_TABS = 20;
const dataFile = (n) => path.join(app.getPath('userData'), n);
const READER_PAGE = path.join(__dirname, 'reader.html');
const WINDOW_ICON = path.join(__dirname, process.platform === 'win32' ? 'icon.ico' : 'icon.png');
// Bundled Readability + our plain-text block extractor, run inside the page when Reader is opened.
const READER_EXTRACT_SRC = (() => {
  try {
    const readability = fs.readFileSync(path.join(__dirname, 'vendor', 'readability', 'Readability.js'), 'utf8');
    const extract = fs.readFileSync(path.join(__dirname, 'reader-extract.js'), 'utf8');
    return '(function(){\nvar module;\n' + readability + ';\nreturn (\n' + extract + '\n);\n})()';
  } catch (err) {
    console.error('reader extractor unavailable', err);
    return '';
  }
})();

let win = null;
let ses = null;
let privateSes = null; // in-memory session shared by the open private tabs; destroyed when the last one closes
let privateSeq = 0;
let blocker = null; // ad/tracker blocker, enabled on both the normal and the private session
let nextId = 1;
let nextDl = 1;
let activeId = null;
let overlayOpen = false;
let chromeH = TABS_TOOLBAR_H + BOOKMARKS_BAR_H;
const tabs = new Map(); // id -> { id, view (null while sleeping), url, title, last }
let closedTabs = []; // most recently closed last: { url, title, internal }
let zoomMap = {}; // origin -> zoom factor
let quickTabsOpen = false;
const findState = { open: false, query: '', matches: 0, active: 0 };
const SLEEP_AFTER_MS = Number(process.env.WB_SLEEP_MS) || 5 * 60 * 1000;
let visitIndex = new Map(); // url -> { title, n, last }
let sugView = null;
let sugLoaded = null;
let sugItems = [];
let sugHover = false;
let pushTimer = null;
let settings = { engine: 'brave', custom: '', ...WBAppearance.appearanceDefaults() };
let bookmarks = [];
let history = [];
let savedArticles = []; // Offline Reader snapshots: { id, url, title, byline, site, excerpt, blocks, savedAt }
let downloads = [];
let historyTimer = null;
let vault = null;
let vaultTimer = null;
let capture = null;
let neverSites = [];
const AUTOLOCK_MS = 5 * 60 * 1000;
const CAPTURE_TTL_MS = 5 * 60 * 1000;

const active = () => { const r = tabs.get(activeId); return r ? r.view : null; };
const activeWc = () => { const v = active(); return v ? v.webContents : null; };
const send = (c) => { if (win && !win.isDestroyed()) win.webContents.send('cmd', c); };
const sendFindResult = (matches, active) => {
  if (win && !win.isDestroyed()) win.webContents.send('find:result', { matches, active });
};
const isWeb = (u) => /^https?:\/\//i.test(String(u));
const APP_VERSION = require('./package.json').version;
const fromToolbar = (e) => !!win && !win.isDestroyed() && !!e && e.sender === win.webContents;
const stripElectronUA = (ua) => String(ua || '').replace(/\s*Electron\/\S+/i, '').replace(/\s*wrenchbrowse\/\S+/i, '');

// ---- private tabs: a separate, non-persistent ("no persist: prefix") Electron session ----
function ensurePrivateSession() {
  if (privateSes) return privateSes;
  const s = session.fromPartition(`wb-private-${Date.now()}-${++privateSeq}`);
  s.setUserAgent(stripElectronUA(s.getUserAgent()));
  s.setPermissionRequestHandler((_wc, perm, cb) => cb(perm === 'fullscreen'));
  attachDownloads(s);
  if (blocker) { try { blocker.enableBlockingInSession(s); } catch { /* keep browsing without the blocker */ } }
  privateSes = s;
  return s;
}
function teardownPrivateSession() {
  const s = privateSes;
  privateSes = null;
  if (!s) return;
  try { s.clearStorageData(); } catch { /* ignore */ }
  try { s.clearCache(); } catch { /* ignore */ }
  try { s.clearAuthCache(); } catch { /* ignore */ }
  try { s.clearHostResolverCache(); } catch { /* ignore */ }
  try { s.closeAllConnections(); } catch { /* ignore */ }
}
function maybeTeardownPrivate() {
  for (const r of tabs.values()) if (r.private) return;
  teardownPrivateSession();
}
function isPrivateWc(wc) {
  for (const r of tabs.values()) if (r.view && r.view.webContents === wc) return !!r.private;
  return false;
}

// ---- donations: local config only, validated so the donate page can never render anything unexpected ----
const DONATE_PAGE = path.join(__dirname, 'donate.html');
const donateViews = new Set(); // webContents ids that belong to our built-in donate page
function loadDonations() {
  try {
    const obj = JSON.parse(fs.readFileSync(path.join(__dirname, 'donations.json'), 'utf8'));
    const list = Array.isArray(obj && obj.coins) ? obj.coins : [];
    const clean = (v, n) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, n) : '');
    const out = [];
    for (const c of list) {
      if (!c || typeof c !== 'object') continue;
      const address = clean(c.address, 128);
      const ticker = clean(c.ticker, 10).toUpperCase();
      const name = clean(c.name, 40);
      if (!ticker || !name || address.length < 20 || /\s/.test(address)) continue;
      const id = (clean(c.id, 24) || ticker).toLowerCase().replace(/[^a-z0-9-]/g, '');
      out.push({
        id: id || ticker.toLowerCase(),
        name, ticker,
        network: clean(c.network, 48),
        address,
        uri: clean(c.uri, 24),
      });
      if (out.length >= 12) break;
    }
    return out;
  } catch { return []; }
}
const donations = loadDonations();

function readJson(name, fallback) {
  try {
    const v = JSON.parse(fs.readFileSync(dataFile(name), 'utf8'));
    return Array.isArray(v) ? v : fallback;
  } catch { return fallback; }
}
function writeJson(name, value) {
  try {
    const tmp = dataFile(name) + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(value));
    fs.renameSync(tmp, dataFile(name));
  } catch (err) { console.error('write failed', name, err); }
}
function saveHistorySoon() {
  if (historyTimer) return;
  historyTimer = setTimeout(() => { historyTimer = null; writeJson('history.json', history); }, 2000);
}
function flushHistory() {
  if (historyTimer) { clearTimeout(historyTimer); historyTimer = null; }
  writeJson('history.json', history);
}

function readObj(name, fallback) {
  try {
    const v = JSON.parse(fs.readFileSync(dataFile(name), 'utf8'));
    return v && typeof v === 'object' && !Array.isArray(v) ? v : fallback;
  } catch { return fallback; }
}
function validTemplate(t) {
  if (typeof t !== 'string' || t.length > 500 || !t.startsWith('https://') || t.split('%s').length !== 2) return false;
  try { new URL(t.replace('%s', 'x')); return true; } catch { return false; }
}
function searchTemplate() {
  if (settings.engine === 'custom' && validTemplate(settings.custom)) return settings.custom;
  return (ENGINES[settings.engine] || ENGINES.brave).url;
}
const baseChromeH = () => TABS_TOOLBAR_H + (settings.bookmarksBar ? BOOKMARKS_BAR_H : 0);
function appearanceSnapshot() { return WBAppearance.normalizeAppearance(settings); }
function applyAppearanceLive() {
  const a = appearanceSnapshot();
  const vars = WBAppearance.varsFor(a);
  const payload = JSON.stringify(a);
  if (win && !win.isDestroyed()) {
    try { win.setBackgroundColor(vars['--bg']); } catch { /* window closing */ }
  }
  if (sugView && !sugView.webContents.isDestroyed()) {
    try {
      sugView.setBackgroundColor(vars['--surface']);
      sugView.webContents.executeJavaScript(`window.__wbApplyAppearance && window.__wbApplyAppearance(${payload})`).catch(() => {});
    } catch { /* view gone */ }
  }
  for (const rec of tabs.values()) {
    const wc = rec.view && rec.view.webContents;
    if (!wc) continue;
    let u = '';
    try { u = wc.getURL(); } catch { continue; }
    if (!/^file:\/\/.*\/newtab\.html(#|$)/i.test(u)) continue;
    try {
      wc.executeJavaScript(`window.__wbApplyAppearance && window.__wbApplyAppearance(${payload})`).catch(() => {});
    } catch { /* tab closing */ }
  }
}
function loadNewTab(wc) {
  const p = new URLSearchParams({ e: settings.engine });
  if (settings.engine === 'custom' && validTemplate(settings.custom)) p.set('t', settings.custom);
  const a = appearanceSnapshot();
  p.set('th', a.theme);
  p.set('ac', a.accent);
  p.set('clk', a.ntClock ? '1' : '0');
  p.set('lnk', a.ntLinks ? '1' : '0');
  p.set('rm', a.reduceMotion ? '1' : '0');
  wc.loadFile(path.join(__dirname, 'newtab.html'), { hash: p.toString() });
}

function normalize(input) {
  const s = String(input || '').trim();
  if (!s) return 'about:blank';
  // Only plain web addresses are loaded directly. Anything else (file:, data:, javascript:,
  // custom schemes) is treated as a search query so typed text can never open a local file.
  if (/^https?:\/\/\S+$/i.test(s)) return s;
  if (/^[^\s]+\.[^\s]{2,}$/.test(s) && !s.includes(' ') && !/^[a-z][a-z0-9+.-]*:/i.test(s)) return 'https://' + s;
  return searchTemplate().replace('%s', encodeURIComponent(s));
}

function isReaderPageUrl(u) {
  try {
    const x = new URL(String(u));
    if (x.protocol !== 'file:') return false;
    return decodeURIComponent(x.pathname).replace(/\\/g, '/').toLowerCase().endsWith('/reader.html');
  } catch { return false; }
}
function recForWc(wc) {
  for (const r of tabs.values()) if (r.view && r.view.webContents === wc) return r;
  return null;
}
const activeRec = () => tabs.get(activeId) || null;
const isReaderRec = (r) => !!r && (r.readerMode === true || r.internal === 'saved');
// Address/title shown for a tab: reader tabs keep the original article's URL instead of reader.html.
function tabUrl(r) {
  if (!r) return '';
  if (isReaderRec(r)) return r.url || '';
  const wc = r.view && r.view.webContents;
  return (wc && wc.getURL()) || r.url || '';
}
function tabTitle(r) {
  if (!r) return '';
  if (isReaderRec(r) && r.readerArticle && r.readerArticle.title) return r.readerArticle.title;
  const wc = r.view && r.view.webContents;
  return (wc ? wc.getTitle() : r.title) || (wc ? wc.getURL() : r.url) || 'New tab';
}
function readerState(r) {
  if (!r) return { available: false, active: false };
  return {
    available: !!(r.view && r.internal !== 'donate' && r.internal !== 'saved' && isWeb(tabUrl(r))),
    active: isReaderRec(r),
  };
}
function saveReaderArticle(article) {
  try {
    const out = reader.upsertSaved(savedArticles, article, { id: 's' + crypto.randomUUID(), now: Date.now() });
    savedArticles = out.list;
    writeJson('saved-articles.json', savedArticles);
    return out;
  } catch { return null; }
}

function snapshot() {
  const curRec = activeRec();
  const cur = curRec ? curRec.view : null;
  const curUrl = tabUrl(curRec);
  return {
    active: activeId,
    tabs: [...tabs.entries()].map(([id, r]) => {
      const wc = r.view && r.view.webContents;
      return {
        id,
        sleeping: !r.view,
        private: !!r.private,
        title: tabTitle(r),
        url: tabUrl(r),
        loading: !!wc && wc.isLoading(),
        canBack: isReaderRec(r) ? r.internal !== 'saved' : canGoBack(wc),
        canForward: !isReaderRec(r) && canGoForward(wc),
      };
    }),
    bookmarks,
    bookmarked: isWeb(curUrl) && bookmarks.some((b) => b.url === curUrl),
    reader: readerState(curRec),
    zoom: Math.round((cur && cur.webContents ? Math.max(0.01, cur.webContents.getZoomFactor()) : 1) * 100),
    version: APP_VERSION,
    downloads: downloads.map((d) => ({ id: d.id, name: d.name, received: d.received, total: d.total, state: d.state, canShow: !!d.path })),
    settings: { engine: settings.engine, custom: settings.custom, ...appearanceSnapshot() },
    engines: Object.entries(ENGINES).map(([id, e]) => ({ id, name: e.name })),
    vault: { exists: !!vault && vault.exists(), unlocked: !!vault && vault.unlocked() },
    capture: currentCapture(),
  };
}

// Electron 45's navigationHistory.canGoBack()/goBack() can disagree with getActiveIndex()/goToOffset().
// Derive capability from the active index (which matches the entries) and navigate by relative offset.
function canGoBack(wc) {
  try {
    const h = wc && wc.navigationHistory;
    return !!h && (h.getActiveIndex() > 0 || h.canGoBack());
  } catch { return false; }
}
function canGoForward(wc) {
  try {
    const h = wc && wc.navigationHistory;
    return !!h && (h.getActiveIndex() < h.length() - 1 || h.canGoForward());
  } catch { return false; }
}
function goBack(wc) {
  try {
    const h = wc && wc.navigationHistory;
    if (h && canGoBack(wc)) h.goToOffset(-1);
  } catch { /* view gone */ }
}
function goForward(wc) {
  try {
    const h = wc && wc.navigationHistory;
    if (h && canGoForward(wc)) h.goToOffset(1);
  } catch { /* view gone */ }
}
// Reader pages are not part of the tab's navigation history: Back leaves reader mode (reloading the
// article live), and Forward is ignored while a reader is showing.
function desktopBack() {
  const rec = activeRec();
  if (rec && isReaderRec(rec)) {
    if (rec.internal !== 'saved') exitReader(rec);
    return;
  }
  goBack(activeWc());
}
function desktopForward() {
  const rec = activeRec();
  if (rec && isReaderRec(rec)) return;
  goForward(activeWc());
}

// Many page events fire in bursts; send the toolbar one snapshot per ~40 ms instead of one per event.
function pushState() {
  if (pushTimer) return;
  pushTimer = setTimeout(() => {
    pushTimer = null;
    if (win && !win.isDestroyed()) win.webContents.send('state', snapshot());
  }, 40);
}

function layout() {
  if (!win || win.isDestroyed()) return;
  const [w, h] = win.getContentSize();
  const bounds = { x: 0, y: chromeH, width: w, height: Math.max(0, h - chromeH) };
  for (const [id, r] of tabs) {
    if (!r.view) continue;
    r.view.setBounds(bounds);
    r.view.setVisible(id === activeId && !overlayOpen);
  }
}

function closeOverlay() {
  if (!overlayOpen && !quickTabsOpen) return;
  overlayOpen = false;
  if (quickTabsOpen) { quickTabsOpen = false; send('tabs:search-close'); }
  send('panel:close');
  layout();
}
function openPanelCmd(section) {
  closeFind();
  if (quickTabsOpen) { quickTabsOpen = false; send('tabs:search-close'); }
  overlayOpen = true;
  layout();
  send('panel:' + section);
}

function errorPage(desc, url) {
  const vars = WBAppearance.varsFor(appearanceSnapshot());
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const html = `<body style="font:16px system-ui;background:${vars['--bg']};color:${vars['--text']};padding:48px"><h2>Couldn't load page</h2><p>${esc(url)}</p><p>${esc(desc)}</p></body>`;
  return 'data:text/html;charset=utf-8,' + encodeURIComponent(html);
}

function toggleBookmark() {
  const rec = activeRec();
  const wc = rec?.view?.webContents;
  if (!rec || !wc) return;
  const url = tabUrl(rec);
  if (!isWeb(url)) return;
  const i = bookmarks.findIndex((b) => b.url === url);
  if (i >= 0) bookmarks.splice(i, 1);
  else if (bookmarks.length < MAX_BOOKMARKS) {
    const title = (isReaderRec(rec) && rec.readerArticle && rec.readerArticle.title) || wc.getTitle() || url;
    bookmarks.push({ url, title });
  }
  writeJson('bookmarks.json', bookmarks);
  pushState();
}

function indexVisit(url, title, t) {
  const e = visitIndex.get(url);
  if (e) { e.n++; e.last = t; if (title) e.title = title; }
  else visitIndex.set(url, { title: title || url, n: 1, last: t });
}
function rebuildIndex() {
  visitIndex = new Map();
  for (const h of history) indexVisit(h.url, h.title, h.t);
}

function recordHistory(url, title) {
  if (!isWeb(url)) return;
  const last = history[history.length - 1];
  if (last && last.url === url && Date.now() - last.t < 2000) return;
  history.push({ url, title: title || url, t: Date.now() });
  indexVisit(url, title, Date.now());
  if (history.length > MAX_HISTORY) history.splice(0, history.length - MAX_HISTORY);
  saveHistorySoon();
}
function updateHistoryTitle(url, title) {
  for (let i = history.length - 1; i >= 0 && i > history.length - 20; i--) {
    if (history[i].url === url) {
      history[i].title = title;
      const e = visitIndex.get(url);
      if (e) e.title = title;
      saveHistorySoon();
      return;
    }
  }
}

function handleKey(event, input) {
  if (input.type !== 'keyDown') return;
  if (input.key === 'Escape' && findState.open) { event.preventDefault(); closeFind({ focusPage: true }); return; }
  if (input.key === 'Escape' && quickTabsOpen) { event.preventDefault(); closeOverlay(); activeWc()?.focus(); return; }
  const cmd = commandFor(input);
  if (!cmd) return;
  event.preventDefault();
  if (input.isAutoRepeat && !isRepeatable(cmd)) return;
  runCommand(cmd);
}

function runCommand(cmd) {
  if (cmd === 'tab.new') return createTab();
  if (cmd === 'tab.private') return createPrivateTab();
  if (cmd === 'tab.close') return closeTab(activeId);
  if (cmd === 'tab.reopen') return reopenClosedTab();
  if (cmd === 'tab.next') return cycleTab(1);
  if (cmd === 'tab.prev') return cycleTab(-1);
  if (cmd.startsWith('tab.goto.')) return selectTabNumber(Number(cmd.slice(9)));
  if (cmd === 'tabs.search') return toggleQuickTabs();
  if (cmd === 'focus.address') { closeOverlay(); closeSuggest(); win.webContents.focus(); send('focus-url'); return; }
  if (cmd === 'bookmark.toggle') return toggleBookmark();
  if (cmd === 'reader.toggle') return toggleReader();
  if (cmd === 'reload') { activeWc()?.reload(); return; }
  if (cmd === 'back') { desktopBack(); return; }
  if (cmd === 'forward') { desktopForward(); return; }
  if (cmd === 'panel.history') return openPanelCmd('history');
  if (cmd === 'panel.downloads') return openPanelCmd('downloads');
  if (cmd === 'about') return openPanelCmd('about');
  if (cmd === 'find.open') return openFind();
  if (cmd === 'find.next') return findStep(true);
  if (cmd === 'find.prev') return findStep(false);
  if (cmd === 'zoom.in') return zoomStep(1);
  if (cmd === 'zoom.out') return zoomStep(-1);
  if (cmd === 'zoom.reset') return zoomReset();
}

function cycleTab(dir) {
  const ids = [...tabs.keys()];
  if (ids.length < 2) return;
  const i = ids.indexOf(activeId);
  selectTab(ids[(i + dir + ids.length) % ids.length], true);
}
function selectTabNumber(n) {
  const ids = [...tabs.keys()];
  if (!ids.length || !Number.isFinite(n) || n < 1) return;
  const id = ids[Math.min(ids.length, n) - 1];
  if (id !== undefined) selectTab(id, true);
}

function rememberClosed(rec) {
  if (!rec || rec.private || rec.internal === 'saved') return; // private tabs and saved readers are never remembered
  const wc = rec.view && rec.view.webContents;
  const url = tabUrl(rec) || (wc && wc.getURL()) || rec.url || '';
  const entry = {
    url,
    title: ((isReaderRec(rec) && rec.readerArticle && rec.readerArticle.title) || rec.title || ''),
    internal: rec.internal === 'donate' ? 'donate' : null,
  };
  if (entry.internal !== 'donate' && !isWeb(url)) return;
  closedTabs.push(entry);
  if (closedTabs.length > MAX_CLOSED_TABS) closedTabs.splice(0, closedTabs.length - MAX_CLOSED_TABS);
}
function reopenClosedTab() {
  const item = closedTabs.pop();
  if (!item) return;
  if (item.internal === 'donate') openDonateTab();
  else if (isWeb(item.url)) createTab(item.url);
}

function toggleQuickTabs() {
  if (quickTabsOpen) { closeOverlay(); activeWc()?.focus(); return; }
  if (!win || win.isDestroyed()) return;
  closeFind();
  closeOverlay();
  closeSuggest();
  quickTabsOpen = true;
  overlayOpen = true;
  layout();
  win.webContents.focus();
  send('tabs:search');
}

// ---- find in page (native Chromium search; runs on the active tab only) ----
function startFind(wc, text) {
  if (!wc) return;
  try { findState.req = wc.findInPage(text, { forward: true, findNext: true }); } catch { findState.req = 0; }
}
function openFind() {
  if (!win || win.isDestroyed() || !activeWc()) return;
  closeOverlay();
  if (!findState.open) {
    findState.open = true;
    findState.query = '';
    findState.matches = 0;
    findState.active = 0;
    findState.req = 0;
    chromeH = baseChromeH() + FIND_H;
    layout();
    win.webContents.focus();
    send('find:open');
  } else {
    win.webContents.focus();
    send('find:focus');
  }
}
function closeFind(opts) {
  const focusPage = !!(opts && opts.focusPage);
  if (!findState.open) { if (focusPage) activeWc()?.focus(); return; }
  const wc = activeWc();
  findState.open = false;
  findState.query = '';
  findState.matches = 0;
  findState.active = 0;
  findState.req = 0;
  if (wc) { try { wc.stopFindInPage(focusPage ? 'keepSelection' : 'clearSelection'); } catch { /* view closing */ } }
  if (chromeH !== baseChromeH()) { chromeH = baseChromeH(); layout(); }
  send('find:closed');
  if (focusPage && wc) wc.focus();
}
function findSet(q) {
  const wc = activeWc();
  if (!findState.open || !wc) return;
  const text = String(q == null ? '' : q).slice(0, 200);
  findState.query = text;
  findState.matches = 0;
  findState.active = 0;
  findState.req = 0;
  if (!text) {
    try { wc.stopFindInPage('clearSelection'); } catch { /* ignore */ }
    sendFindResult(0, 0);
    return;
  }
  startFind(wc, text);
}
function findStep(forward) {
  const wc = activeWc();
  if (!findState.open || !wc || !findState.query) return;
  try { findState.req = wc.findInPage(findState.query, { forward: !!forward, findNext: false }); } catch { /* ignore */ }
}

// ---- per-site zoom ----
function applyStoredZoom(wc, url) {
  const key = zoom.originKey(url);
  // Private tabs always start at 100% and never read or write the saved per-site zoom map.
  const factor = !isPrivateWc(wc) && key && zoomMap[key] ? zoomMap[key] : 1;
  try {
    if (Math.abs(wc.getZoomFactor() - factor) > 0.001) wc.setZoomFactor(factor);
  } catch { /* view gone */ }
}
function changeZoom(wc, factor) {
  if (!wc) return;
  const next = zoom.clamp(factor);
  try { wc.setZoomFactor(next); } catch { return; }
  if (isPrivateWc(wc)) { pushState(); return; }
  const key = zoom.originKey(wc.getURL());
  if (key) {
    if (Math.abs(next - 1) < 0.001) delete zoomMap[key];
    else zoomMap[key] = next;
    zoomMap = zoom.sanitize(zoomMap);
    writeJson('zoom.json', zoomMap);
  }
  pushState();
}
function zoomStep(direction) {
  const wc = activeWc();
  if (wc) changeZoom(wc, zoom.step(wc.getZoomFactor(), direction));
}
function zoomReset() {
  const wc = activeWc();
  if (wc) changeZoom(wc, 1);
}

function makeView(rec) {
  const isDonate = rec.internal === 'donate';
  const view = new WebContentsView({
    webPreferences: {
      session: rec.private ? ensurePrivateSession() : ses, sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false,
      preload: path.join(__dirname, isDonate ? 'donate-preload.js' : 'page-preload.js'),
    },
  });
  const wc = view.webContents;
  if (isDonate) {
    donateViews.add(wc.id);
    wc.once('destroyed', () => donateViews.delete(wc.id));
  }
  // Pop-ups (window.open / target=_blank) open as tabs in the same mode as the page that asked for them.
  wc.setWindowOpenHandler(({ url: u }) => { createTab(u, undefined, rec.private); return { action: 'deny' }; });
  wc.on('before-input-event', handleKey);
  wc.on('focus', () => send('url:abandon')); // the user clicked into the page: leave the address bar
  for (const ev of ['page-title-updated', 'did-navigate', 'did-navigate-in-page', 'did-start-loading', 'did-stop-loading']) {
    wc.on(ev, pushState);
  }
  wc.on('did-navigate', (_e, u) => {
    if (isReaderPageUrl(u)) {
      if (isReaderRec(rec)) {
        // A reader replaces the tab's history: reader.html must never be reachable via Back/Forward.
        try { wc.navigationHistory.clear(); } catch { /* ignore */ }
      }
      pushState();
      return;
    }
    if (rec.readerMode) { rec.readerMode = false; rec.readerArticle = null; }
    if (rec.internal === 'saved') rec.internal = null;
    rec.url = u;
    applyStoredZoom(wc, u);
    if (!rec.private) recordHistory(u, wc.getTitle());
  });
  wc.on('did-navigate-in-page', (_e, u, isMain) => {
    if (isMain && !isReaderPageUrl(u) && !rec.readerMode && rec.internal !== 'saved') rec.url = u;
  });
  wc.on('dom-ready', () => {
    const u = wc.getURL();
    if (!u.startsWith('data:') && !isReaderPageUrl(u)) applyStoredZoom(wc, u);
  });
  wc.on('did-stop-loading', () => {
    if (findState.open && findState.query && wc === activeWc()) startFind(wc, findState.query);
  });
  wc.on('found-in-page', (_e, result) => {
    if (!findState.open || wc !== activeWc() || result.requestId !== findState.req) return;
    findState.matches = Math.max(0, result.matches || 0);
    findState.active = Math.max(0, result.activeMatchOrdinal || 0);
    sendFindResult(findState.matches, findState.active);
  });
  wc.on('zoom-changed', (event, direction) => {
    event.preventDefault();
    changeZoom(wc, zoom.step(wc.getZoomFactor(), direction === 'in' ? 1 : -1));
  });
  wc.on('page-title-updated', (_e, title) => {
    rec.title = title;
    if (!rec.private && !rec.readerMode && rec.internal !== 'saved') updateHistoryTitle(wc.getURL(), title);
  });
  wc.on('did-fail-load', (_e, code, desc, failedUrl, isMainFrame) => {
    if (isMainFrame && code !== -3 && !failedUrl.startsWith('data:') && !isReaderPageUrl(failedUrl)) {
      wc.loadURL(errorPage(`${desc} (${code})`, failedUrl));
    }
  });
  rec.view = view;
  win.contentView.addChildView(view);
  return view;
}

function createTab(url, internal, isPrivate) {
  closeFind();
  closeOverlay();
  closeSuggest();
  const prev = tabs.get(activeId);
  if (prev) prev.last = Date.now();
  const id = nextId++;
  const priv = isPrivate === true && internal !== 'donate';
  const rec = { id, view: null, url: '', title: '', internal: internal === 'donate' ? 'donate' : null, private: priv, last: Date.now() };
  tabs.set(id, rec);
  const view = makeView(rec);
  activeId = id;
  layout();
  if (rec.internal === 'donate') view.webContents.loadFile(DONATE_PAGE);
  else if (url) view.webContents.loadURL(normalize(url));
  else loadNewTab(view.webContents);
  pushState();
  return id;
}

// Private tabs live in one in-memory session: no history, no saved passwords from forms, no saved zoom.
// Closing the last private tab wipes that session's cookies, cache and site storage.
function createPrivateTab(url) { return createTab(url, undefined, true); }

// Our built-in "Support WrenchBrowse" page. Opened on every launch and from the menu.
function openDonateTab() { return createTab(undefined, 'donate'); }

// ---- Offline Reader Mode (local reader.html in the same tab view) ----
function readerTabFor(e) {
  if (!e || !e.senderFrame || e.senderFrame !== e.sender.mainFrame) return null;
  const rec = recForWc(e.sender);
  if (!rec || !isReaderRec(rec)) return null;
  if (!isReaderPageUrl(e.sender.getURL())) return null;
  return rec;
}
async function enterReader(rec) {
  if (!rec || !rec.view || rec.readerMode || rec.internal === 'saved') return;
  const wc = rec.view.webContents;
  const fromUrl = tabUrl(rec);
  if (!isWeb(fromUrl) || !READER_EXTRACT_SRC) {
    send('toast:Reader view isn\'t available on this page.');
    return;
  }
  let raw = null;
  try { raw = await wc.executeJavaScript(READER_EXTRACT_SRC, true); } catch { raw = null; }
  if (!tabs.has(rec.id) || !rec.view || rec.view.webContents !== wc) return;
  if (rec.readerMode || tabUrl(rec) !== fromUrl) return;
  const article = reader.normalizeArticle(raw, { url: fromUrl, title: wc.getTitle() });
  if (!article) {
    send('toast:Reader view isn\'t available on this page.');
    return;
  }
  rec.readerArticle = article;
  rec.readerMode = true;
  rec.url = article.url;
  rec.title = article.title;
  try { await wc.loadFile(READER_PAGE); } catch { /* tab may have been closed */ }
  pushState();
}
function exitReader(rec) {
  if (!rec || !rec.readerMode || rec.internal === 'saved' || !rec.view) return;
  rec.readerMode = false;
  rec.readerArticle = null;
  closeFind();
  try { rec.view.webContents.loadURL(rec.url); } catch { /* ignore */ }
  pushState();
}
function toggleReader() {
  const rec = activeRec();
  if (!rec || rec.internal === 'saved') return;
  if (rec.readerMode) exitReader(rec);
  else enterReader(rec);
}
function createSavedTab(article) {
  closeFind();
  closeOverlay();
  closeSuggest();
  const prev = tabs.get(activeId);
  if (prev) prev.last = Date.now();
  const id = nextId++;
  const rec = {
    id, view: null, url: article.url, title: article.title, internal: 'saved', private: false,
    last: Date.now(), readerMode: true, readerArticle: article,
  };
  tabs.set(id, rec);
  const view = makeView(rec);
  activeId = id;
  layout();
  view.webContents.loadFile(READER_PAGE).catch(() => {});
  pushState();
  return id;
}
function registerReaderIpc() {
  ipcMain.handle('reader:toggle', (e) => {
    if (!fromToolbar(e)) return { ok: false };
    toggleReader();
    return { ok: true };
  });
  ipcMain.handle('reader:get', (e) => {
    const rec = readerTabFor(e);
    if (!rec || !rec.readerArticle) return { ok: false };
    const article = rec.readerArticle;
    const saved = !rec.private && savedArticles.some((x) => x.url === article.url);
    return {
      ok: true,
      live: rec.internal !== 'saved',
      article,
      private: !!rec.private,
      canSave: rec.internal !== 'saved' && !rec.private,
      saved,
    };
  });
  ipcMain.handle('reader:save', (e) => {
    const rec = readerTabFor(e);
    if (!rec) return { ok: false, error: 'Not a reader page.' };
    if (rec.private) return { ok: false, error: 'Private tabs never save articles.' };
    if (rec.internal === 'saved') return { ok: true, saved: true, id: rec.readerArticle.id };
    const out = saveReaderArticle(rec.readerArticle);
    if (!out) return { ok: false, error: 'Could not save this article.' };
    rec.readerArticle = out.article;
    pushState();
    return { ok: true, saved: true, id: out.article.id, updated: out.updated };
  });
  ipcMain.handle('reader:close', (e) => {
    const rec = readerTabFor(e);
    if (!rec || rec.internal === 'saved') return { ok: false };
    exitReader(rec);
    return { ok: true };
  });
  ipcMain.handle('reader:list', (e) => (fromToolbar(e) && !(activeRec() && activeRec().private) ? savedArticles.map(reader.meta) : []));
  ipcMain.handle('reader:open', (e, id) => {
    if (!fromToolbar(e) || (activeRec() && activeRec().private)) return { ok: false };
    const a = savedArticles.find((x) => x.id === String(id));
    if (!a) return { ok: false, error: 'Saved article not found.' };
    createSavedTab(a);
    return { ok: true, id: a.id };
  });
  ipcMain.handle('reader:delete', (e, id) => {
    if (!fromToolbar(e) || (activeRec() && activeRec().private)) return { ok: false };
    const key = String(id);
    const before = savedArticles.length;
    savedArticles = savedArticles.filter((x) => x.id !== key);
    if (savedArticles.length !== before) writeJson('saved-articles.json', savedArticles);
    return { ok: true, removed: before - savedArticles.length };
  });
}

// A sleeping tab keeps its place, title and address but has no renderer process, so it costs almost nothing.
function wakeTab(rec) {
  if (rec.view) return;
  const view = makeView(rec);
  if (rec.internal === 'donate') view.webContents.loadFile(DONATE_PAGE);
  else if (rec.internal === 'saved' || (rec.readerMode && rec.readerArticle)) view.webContents.loadFile(READER_PAGE);
  else if (!rec.url || /newtab\.html/.test(rec.url)) loadNewTab(view.webContents);
  else view.webContents.loadURL(rec.url);
}
function sleepTab(rec) {
  if (!rec.view || rec.id === activeId) return;
  const wc = rec.view.webContents;
  if (!isReaderRec(rec)) {
    rec.url = wc.getURL() || rec.url;
    rec.title = wc.getTitle() || rec.title;
  }
  win.contentView.removeChildView(rec.view);
  wc.close();
  rec.view = null;
}
function sleepIdleTabs() {
  const now = Date.now();
  for (const rec of tabs.values()) {
    if (!rec.view || rec.id === activeId || now - rec.last < SLEEP_AFTER_MS) continue;
    const wc = rec.view.webContents;
    if (wc.isLoading() || wc.isCurrentlyAudible()) continue;
    sleepTab(rec);
  }
  pushState();
}

function selectTab(id, focusPage) {
  const rec = tabs.get(id);
  if (!rec) return;
  const fromQuick = quickTabsOpen;
  closeFind();
  closeOverlay();
  closeSuggest();
  const prev = tabs.get(activeId);
  if (prev) prev.last = Date.now();
  activeId = id;
  rec.last = Date.now();
  wakeTab(rec);
  layout();
  if (focusPage || fromQuick) rec.view?.webContents.focus();
  pushState();
}

function closeTab(id, remember = true) {
  const rec = tabs.get(id);
  if (!rec) return;
  if (remember) rememberClosed(rec);
  if (id === activeId) closeFind();
  if (rec.view) { win.contentView.removeChildView(rec.view); rec.view.webContents.close(); }
  tabs.delete(id);
  if (rec.private) maybeTeardownPrivate();
  if (tabs.size === 0) { createTab(); return; }
  if (activeId === id) {
    activeId = [...tabs.keys()].pop();
    const next = tabs.get(activeId);
    next.last = Date.now();
    wakeTab(next);
  }
  layout();
  pushState();
}

// ---- address-bar suggestions: a separate view layered above the page ----
const engineName = () => (settings.engine === 'custom' ? 'Custom' : (ENGINES[settings.engine] || ENGINES.brave).name);

function closeSuggest() {
  sugItems = [];
  sugHover = false;
  if (sugView) sugView.setVisible(false);
}
async function showSuggest(items, rect) {
  if (!items.length || !rect || !win) { closeSuggest(); return; }
  if (!sugView) {
    const a = appearanceSnapshot();
    sugView = new WebContentsView({
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false, preload: path.join(__dirname, 'suggest-preload.js') },
    });
    sugView.setBackgroundColor(WBAppearance.varsFor(a)['--surface']);
    sugView.setVisible(false);
    win.contentView.addChildView(sugView);
    const hash = new URLSearchParams({ th: a.theme, ac: a.accent }).toString();
    sugLoaded = sugView.webContents.loadFile(path.join(__dirname, 'suggest.html'), { hash });
  }
  const hadFocus = win.webContents.isFocused();
  await sugLoaded;
  sugItems = items;
  const [cw, ch] = win.getContentSize();
  const x = Math.max(0, Math.min(Math.floor(rect.x), cw - 240));
  const y = Math.max(0, Math.floor(rect.y));
  const width = Math.max(240, Math.min(Math.floor(rect.w), cw - x));
  const height = Math.max(0, Math.min(items.length * 40 + 13, ch - y));
  sugView.setBounds({ x, y, width, height });
  win.contentView.addChildView(sugView); // re-adding moves it above every tab view
  sugView.setVisible(true);
  // Showing a view can pull keyboard focus into it; the address bar must keep it so typing continues.
  if (hadFocus && !win.webContents.isFocused()) win.webContents.focus();
  sugView.webContents.send('items', { items: items.map(({ type, title, label }) => ({ type, title, label })), sel: 0 });
}

function registerSuggestIpc() {
  ipcMain.handle('suggest:query', async (e, q, allowInline, rect) => {
    if (!fromToolbar(e)) return { items: [], inline: '' };
    const r = suggest(String(q).slice(0, 200), { visits: visitIndex, bookmarks, engineName: engineName(), allowInline: allowInline === true });
    const ok = rect && [rect.x, rect.y, rect.w].every(Number.isFinite);
    await showSuggest(r.items, ok ? { x: rect.x, y: rect.y, w: rect.w } : null);
    return { items: r.items.map((i) => ({ type: i.type, title: i.title, label: i.label, url: i.url })), inline: r.inline };
  });
  ipcMain.handle('suggest:select', (e, i) => { if (fromToolbar(e) && sugView) sugView.webContents.send('select', Number(i) | 0); });
  ipcMain.handle('suggest:close', (e) => { if (fromToolbar(e)) closeSuggest(); });
  ipcMain.handle('suggest:blur', (e) => { if (fromToolbar(e) && !sugHover) closeSuggest(); });
  ipcMain.on('suggest:hover', (e, b) => { if (sugView && e.sender === sugView.webContents) sugHover = !!b; });
  ipcMain.on('suggest:pick', (e, i) => {
    if (!sugView || e.sender !== sugView.webContents) return;
    const it = sugItems[Number(i)];
    if (!it) return;
    closeSuggest();
    closeOverlay();
    layout();
    if (it.type === 'search') active()?.webContents.loadURL(searchTemplate().replace('%s', encodeURIComponent(it.label)));
    else active()?.webContents.loadURL(normalize(it.url || it.label));
    send('suggest:done');
  });
}

function uniquePath(dir, name) {
  const safe = path.basename(name) || 'download';
  const ext = path.extname(safe);
  const base = path.basename(safe, ext);
  let p = path.join(dir, safe);
  for (let i = 1; fs.existsSync(p) && i < 1000; i++) p = path.join(dir, `${base} (${i})${ext}`);
  return p;
}

function attachDownloads(s) {
  let lastPush = 0;
  s.on('will-download', (_e, item) => {
    const entry = { id: nextDl++, name: path.basename(item.getFilename()), received: 0, total: item.getTotalBytes(), state: 'progressing', path: '' };
    item.setSavePath(uniquePath(app.getPath('downloads'), entry.name));
    downloads.push(entry);
    if (downloads.length > 100) downloads.shift();
    item.on('updated', () => {
      entry.received = item.getReceivedBytes();
      entry.total = item.getTotalBytes();
      const n = Date.now();
      if (n - lastPush > 250) { lastPush = n; pushState(); }
    });
    item.once('done', (_ev, state) => {
      entry.state = state;
      entry.received = item.getReceivedBytes();
      if (state === 'completed') entry.path = item.getSavePath();
      pushState();
    });
    pushState();
  });
}

function currentCapture() {
  if (capture && Date.now() - capture.t > CAPTURE_TTL_MS) capture = null;
  if (!capture) return null;
  return { host: capture.host, username: capture.username, signup: capture.signup, ready: !!vault && vault.unlocked() };
}

function touchVault() {
  if (vaultTimer) { clearTimeout(vaultTimer); vaultTimer = null; }
  if (vault && vault.unlocked()) vaultTimer = setTimeout(() => { vault.lock(); pushState(); }, AUTOLOCK_MS);
}

const clip = { text: '', timer: null };
function copySecret(text) {
  clipboard.writeText(text);
  clip.text = text;
  if (clip.timer) clearTimeout(clip.timer);
  clip.timer = setTimeout(() => {
    if (clip.text && clipboard.readText() === clip.text) clipboard.clear();
    clip.text = '';
  }, 30000);
}

// Vault calls only come from our own toolbar window, never from a web page, and never throw across IPC.
function vaultGuard(fn) {
  return async (e, ...args) => {
    if (!win || e.sender !== win.webContents || !vault) return { ok: false, error: 'Denied.' };
    try {
      const r = await fn(e, ...args);
      touchVault();
      return r;
    } catch (err) {
      return { ok: false, error: String((err && err.message) || err) };
    }
  };
}

function registerPasswordIpc() {
  ipcMain.on('pw:captured', (e, d) => {
    const tab = [...tabs.values()].find((r) => r.view && r.view.webContents === e.sender);
    // Never offer to save passwords typed into a private tab.
    if (!tab || tab.private || !e.senderFrame || e.senderFrame !== e.sender.mainFrame) return;
    if (!d || typeof d.password !== 'string' || typeof d.username !== 'string') return;
    if (!d.password || d.password.length > 1024 || d.username.length > 256) return;
    const email = typeof d.email === 'string' && d.email.length <= 256 ? d.email : '';
    const url = e.sender.getURL();
    const u = parseWebUrl(url);
    if (!u || neverSites.includes(hostKey(u))) return;
    if (vault && vault.unlocked()) {
      const dup = vault.list().find((x) => siteMatches(x.url, url) && x.username === d.username);
      if (dup && vault.get(dup.id).password === d.password) return;
    }
    capture = { host: hostKey(u), origin: u.origin, url, username: d.username, email, signup: d.signup === true, password: d.password, t: Date.now() };
    pushState();
  });

  ipcMain.handle('pw:create', vaultGuard(async (_e, master) => {
    await vault.create(String(master));
    pushState();
    return { ok: true };
  }));
  ipcMain.handle('pw:unlock', vaultGuard(async (_e, master) => {
    await vault.unlock(String(master));
    pushState();
    return { ok: true };
  }));
  ipcMain.handle('pw:lock', vaultGuard(async () => {
    vault.lock();
    if (vaultTimer) { clearTimeout(vaultTimer); vaultTimer = null; }
    pushState();
    return { ok: true };
  }));
  ipcMain.handle('pw:list', vaultGuard(async () => {
    const url = tabUrl(activeRec());
    const entries = vault.list().map((x) => ({ ...x, match: siteMatches(x.url, url) }));
    entries.sort((a, b) => (b.match - a.match) || a.title.localeCompare(b.title));
    return { ok: true, entries };
  }));
  ipcMain.handle('pw:get', vaultGuard(async (_e, id) => ({ ok: true, entry: vault.get(String(id)) })));
  ipcMain.handle('pw:save', vaultGuard(async (_e, x) => {
    const saved = x && x.id ? vault.update(String(x.id), x) : vault.add(x || {});
    return { ok: true, id: saved.id };
  }));
  ipcMain.handle('pw:delete', vaultGuard(async (_e, id) => { vault.remove(String(id)); return { ok: true }; }));
  ipcMain.handle('pw:reveal', vaultGuard(async (_e, id) => ({ ok: true, password: vault.get(String(id)).password })));
  ipcMain.handle('pw:copy', vaultGuard(async (_e, id, what) => {
    const en = vault.get(String(id));
    copySecret(what === 'user' ? en.username : en.password);
    return { ok: true };
  }));
  ipcMain.handle('pw:fill', vaultGuard(async (_e, id) => {
    const en = vault.get(String(id));
    const tab = active();
    if (!tab || !siteMatches(en.url, tab.webContents.getURL())) return { ok: false, error: 'This login is saved for a different site.' };
    closeOverlay();
    layout();
    tab.webContents.send('pw:fill', { username: en.username, password: en.password });
    return { ok: true };
  }));
  ipcMain.handle('pw:generate', vaultGuard(async (_e, o) => ({ ok: true, password: generatePassword(o && o.length, o || {}) })));
  ipcMain.handle('pw:import', vaultGuard(async () => {
    if (!vault.unlocked()) return { ok: false, error: 'Unlock the vault first.' };
    const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'CSV', extensions: ['csv'] }] });
    if (r.canceled || !r.filePaths[0]) return { ok: false, error: 'Cancelled.' };
    if (fs.statSync(r.filePaths[0]).size > 10 * 1024 * 1024) return { ok: false, error: 'File is too large.' };
    const { entries, skipped } = importCsvEntries(fs.readFileSync(r.filePaths[0], 'utf8'));
    const { added, dup } = vault.addMany(entries);
    return { ok: true, added, dup, skipped };
  }));

  ipcMain.handle('pw:capture-save', vaultGuard(async () => {
    if (!capture) return { ok: false, error: 'Nothing to save.' };
    if (!vault.exists()) return { ok: false, error: 'novault' };
    if (!vault.unlocked()) return { ok: false, error: 'locked' };
    const existing = vault.list().find((x) => siteMatches(x.url, capture.url) && x.username === capture.username);
    if (existing) vault.update(existing.id, { password: capture.password });
    else vault.add({ title: capture.host, url: capture.origin, username: capture.username, password: capture.password, notes: capture.email ? `Email: ${capture.email}` : '' });
    capture = null;
    pushState();
    return { ok: true };
  }));
  ipcMain.handle('pw:capture-dismiss', vaultGuard(async () => { capture = null; pushState(); return { ok: true }; }));
  ipcMain.handle('pw:capture-never', vaultGuard(async () => {
    if (capture && !neverSites.includes(capture.host)) { neverSites.push(capture.host); writeJson('pw-never.json', neverSites); }
    capture = null;
    pushState();
    return { ok: true };
  }));

}

function registerIpc() {
  registerPasswordIpc();
  registerSuggestIpc();
  registerReaderIpc();
  ipcMain.handle('tab:new', (_e, url) => createTab(url));
  ipcMain.handle('tab:new-private', (_e, url) => createPrivateTab(url));
  ipcMain.handle('tab:close', (_e, id) => closeTab(id));
  ipcMain.handle('tab:select', (_e, id) => selectTab(id, quickTabsOpen));
  ipcMain.handle('tabs:search-close', (e) => {
    if (!fromToolbar(e)) return { ok: false };
    if (quickTabsOpen) { closeOverlay(); activeWc()?.focus(); }
    return { ok: true };
  });
  ipcMain.handle('find:set', (e, q) => { if (!fromToolbar(e)) return { ok: false }; findSet(q); return { ok: true }; });
  ipcMain.handle('find:next', (e, back) => { if (!fromToolbar(e)) return { ok: false }; findStep(back !== true); return { ok: true }; });
  ipcMain.handle('find:close', (e) => { if (!fromToolbar(e)) return { ok: false }; closeFind({ focusPage: true }); return { ok: true }; });
  ipcMain.handle('zoom:reset', (e) => { if (!fromToolbar(e)) return { ok: false }; zoomReset(); return { ok: true }; });
  ipcMain.handle('app:open-project', (e) => {
    if (!fromToolbar(e)) return { ok: false };
    shell.openExternal(PROJECT_URL);
    return { ok: true };
  });
  ipcMain.handle('nav:go', (_e, input) => { closeSuggest(); closeOverlay(); layout(); activeRec()?.view?.webContents.loadURL(normalize(input)); });
  ipcMain.handle('nav:search', (_e, q) => { closeSuggest(); closeOverlay(); layout(); activeRec()?.view?.webContents.loadURL(searchTemplate().replace('%s', encodeURIComponent(String(q)))); });
  ipcMain.handle('nav:back', () => desktopBack());
  ipcMain.handle('nav:forward', () => desktopForward());
  ipcMain.handle('nav:reload', () => { active()?.webContents.reload(); });
  ipcMain.handle('state:get', () => snapshot());
  ipcMain.handle('settings:set', (e, x) => {
    if (!win || e.sender !== win.webContents) return { ok: false, error: 'Denied.' };
    const patch = x && typeof x === 'object' ? x : {};
    const next = { ...settings };
    if ('engine' in patch || 'custom' in patch) {
      const engine = String(patch.engine || '');
      if (engine !== 'custom' && !ENGINES[engine]) return { ok: false, error: 'Unknown search engine.' };
      const custom = String(patch.custom || '').trim();
      if (engine === 'custom' && !validTemplate(custom)) return { ok: false, error: 'The custom address must start with https:// and contain %s exactly once.' };
      next.engine = engine;
      if (validTemplate(custom)) next.custom = custom;
    }
    const appearanceKeys = ['theme', 'accent', 'bookmarksBar', 'ntClock', 'ntLinks', 'reduceMotion'];
    if (appearanceKeys.some((k) => k in patch)) {
      if ('theme' in patch && !WBAppearance.validTheme(patch.theme)) return { ok: false, error: 'Unknown theme.' };
      if ('accent' in patch && !WBAppearance.validAccent(patch.accent)) return { ok: false, error: 'Accent color must be a #rrggbb hex value.' };
      for (const k of ['bookmarksBar', 'ntClock', 'ntLinks', 'reduceMotion']) {
        if (k in patch && typeof patch[k] !== 'boolean') return { ok: false, error: 'Invalid appearance option.' };
      }
      Object.assign(next, WBAppearance.mergeAppearance(appearanceSnapshot(), patch));
    }
    const barChanged = next.bookmarksBar !== settings.bookmarksBar;
    settings = next;
    writeJson('settings.json', settings);
    if (barChanged) {
      chromeH = baseChromeH() + (findState.open ? FIND_H : 0);
      layout();
    }
    applyAppearanceLive();
    pushState();
    return { ok: true };
  });
  ipcMain.handle('ui:overlay', (_e, open) => {
    if (open) closeFind();
    overlayOpen = !!open;
    layout();
  });

  ipcMain.handle('bm:toggle', () => toggleBookmark());
  ipcMain.handle('bm:remove', (_e, url) => {
    bookmarks = bookmarks.filter((b) => b.url !== String(url));
    writeJson('bookmarks.json', bookmarks);
    pushState();
  });
  ipcMain.handle('bm:export', async () => {
    try {
      const r = await dialog.showSaveDialog(win, { defaultPath: 'wrenchbrowse-bookmarks.json', filters: [{ name: 'JSON', extensions: ['json'] }] });
      if (r.canceled || !r.filePath) return { ok: false, error: 'Cancelled.' };
      fs.writeFileSync(r.filePath, JSON.stringify({ format: 'wrenchbrowse-bookmarks', version: 1, bookmarks }, null, 2));
      return { ok: true, count: bookmarks.length };
    } catch (err) { return { ok: false, error: String(err.message || err) }; }
  });
  ipcMain.handle('bm:import', async () => {
    try {
      const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'JSON', extensions: ['json'] }] });
      if (r.canceled || !r.filePaths[0]) return { ok: false, error: 'Cancelled.' };
      const obj = JSON.parse(fs.readFileSync(r.filePaths[0], 'utf8'));
      if (!obj || obj.format !== 'wrenchbrowse-bookmarks' || !Array.isArray(obj.bookmarks)) {
        return { ok: false, error: 'Not a WrenchBrowse bookmarks file.' };
      }
      let added = 0;
      for (const b of obj.bookmarks) {
        if (bookmarks.length >= MAX_BOOKMARKS) break;
        if (b && typeof b.url === 'string' && isWeb(b.url) && !bookmarks.some((x) => x.url === b.url)) {
          bookmarks.push({ url: b.url, title: String(b.title || b.url).slice(0, 300) });
          added++;
        }
      }
      writeJson('bookmarks.json', bookmarks);
      pushState();
      return { ok: true, added };
    } catch (err) { return { ok: false, error: String(err.message || err) }; }
  });

  ipcMain.handle('hist:get', (_e, q) => {
    const needle = String(q || '').toLowerCase();
    const out = [];
    for (let i = history.length - 1; i >= 0 && out.length < 300; i--) {
      const h = history[i];
      if (!needle || h.url.toLowerCase().includes(needle) || String(h.title).toLowerCase().includes(needle)) out.push(h);
    }
    return out;
  });
  ipcMain.handle('hist:clear', () => { history = []; visitIndex.clear(); flushHistory(); });

  ipcMain.handle('dl:show', (_e, id) => {
    const d = downloads.find((x) => x.id === id);
    if (d && d.path) shell.showItemInFolder(d.path);
  });

  // ---- donation page (only the built-in donate view may talk to these) ----
  ipcMain.handle('donate:open', (e) => {
    if (!win || e.sender !== win.webContents) return { ok: false };
    openDonateTab();
    return { ok: true };
  });
  ipcMain.handle('donate:info', (e) => {
    if (!donateViews.has(e.sender.id)) return { ok: false, coins: [] };
    return { ok: true, coins: donations, version: APP_VERSION, projectUrl: PROJECT_URL };
  });
  ipcMain.handle('donate:copy', (e, text) => {
    if (!donateViews.has(e.sender.id)) return { ok: false };
    const s = String(text || '');
    if (!donations.some((c) => c.address === s)) return { ok: false };
    clipboard.writeText(s);
    return { ok: true };
  });
  ipcMain.handle('donate:start-browsing', (e) => {
    const rec = [...tabs.values()].find((r) => r.view && r.view.webContents === e.sender);
    if (!rec) return { ok: false };
    closeTab(rec.id, false); // closing the last tab opens a fresh new tab for you
    return { ok: true };
  });
}

app.on('before-quit', () => { flushHistory(); if (vault) vault.lock(); teardownPrivateSession(); });

// Loaded after the window is up, and the compiled filter engine is cached on disk (refreshed weekly),
// so startup no longer waits on the network.
async function initBlocker() {
  const cachePath = dataFile('adblock-engine.bin');
  try {
    const { ElectronBlocker } = require('@ghostery/adblocker-electron');
    const crossFetch = require('cross-fetch');
    const caching = {
      path: cachePath,
      read: async (p) => {
        const st = await fs.promises.stat(p);
        if (Date.now() - st.mtimeMs > 7 * 24 * 3600 * 1000) throw new Error('cache is stale');
        return fs.promises.readFile(p);
      },
      write: (p, buf) => fs.promises.writeFile(p, buf),
    };
    try {
      blocker = await ElectronBlocker.fromPrebuiltAdsAndTracking(crossFetch, caching);
    } catch (err) {
      // Offline with an expired cache: an old filter list is better than none.
      blocker = await ElectronBlocker.deserialize(await fs.promises.readFile(cachePath));
    }
    blocker.enableBlockingInSession(ses);
    if (privateSes) blocker.enableBlockingInSession(privateSes);
  } catch (err) {
    console.error('adblocker init failed, continuing without it:', err);
  }
}

app.whenReady().then(async () => {
  if (process.platform === 'win32') app.setAppUserModelId('com.wrenchbrowse.app');
  ses = session.fromPartition('persist:main');
  // Google and others reject sign-in from user agents that name Electron.
  ses.setUserAgent(stripElectronUA(ses.getUserAgent()));
  ses.setPermissionRequestHandler((_wc, perm, cb) => cb(perm === 'fullscreen'));
  try { fs.unlinkSync(dataFile('vpn.json')); } catch { /* VPN feature was removed; drop its old settings */ }
  const saved = readObj('settings.json', {});
  if (typeof saved.engine === 'string' && (saved.engine === 'custom' || ENGINES[saved.engine])) settings.engine = saved.engine;
  if (validTemplate(saved.custom)) settings.custom = saved.custom;
  Object.assign(settings, WBAppearance.normalizeAppearance(saved));
  chromeH = baseChromeH();
  zoomMap = zoom.sanitize(readObj('zoom.json', {}));
  bookmarks = readJson('bookmarks.json', []);
  history = readJson('history.json', []);
  savedArticles = reader.sanitizeSavedList(readJson('saved-articles.json', []));
  rebuildIndex();
  vault = new Vault(dataFile('vault.json'));
  neverSites = readJson('pw-never.json', []);
  attachDownloads(ses);


  const winBg = WBAppearance.varsFor(appearanceSnapshot())['--bg'];
  win = new BrowserWindow({
    width: 1280, height: 800, backgroundColor: winBg, title: 'WrenchBrowse',
    icon: WINDOW_ICON,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false },
  });
  win.setMenuBarVisibility(false);
  // Linux otherwise keeps Electron's default File/Edit/View menu around in the window.
  if (process.platform !== 'win32') win.setMenu(null);
  win.on('resize', () => { layout(); closeSuggest(); });
  win.webContents.on('before-input-event', handleKey);
  registerIpc();
  await win.loadFile(path.join(__dirname, 'index.html'));
  createTab();
  // The support page opens on every launch as its own tab; close it or press "Start browsing" to dismiss it.
  openDonateTab();
  win.on('closed', () => { win = null; teardownPrivateSession(); });
  setInterval(sleepIdleTabs, Math.min(60 * 1000, SLEEP_AFTER_MS)).unref();
  initBlocker();
});

app.on('window-all-closed', () => app.quit());
