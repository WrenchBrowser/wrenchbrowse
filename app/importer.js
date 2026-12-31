'use strict';
// Local browser migration helpers. Reads other browsers' profile files on this PC only:
// no network requests and nothing is uploaded. Chromium browsers expose Bookmarks JSON,
// Preferences JSON and a History SQLite database; encrypted Login Data is deliberately
// not touched (the wizard guides the user through the browser's own CSV export instead).
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');

const ENGINES = {
  brave: /(^|\.)search\.brave\.com$/i,
  duckduckgo: /(^|\.)duckduckgo\.com$/i,
  google: /(^|\.)google\.[a-z.]+$/i,
  bing: /(^|\.)bing\.com$/i,
  ecosia: /(^|\.)ecosia\.org$/i,
  mojeek: /(^|\.)mojeek\.com$/i,
};

const KNOWN_BROWSERS = {
  brave: { name: 'Brave', passwordHint: 'Brave: Menu → Passwords and autofill → Settings → Export passwords' },
  chrome: { name: 'Google Chrome', passwordHint: 'Chrome: Menu → Passwords and autofill → Google Password Manager → Settings → Export passwords' },
  edge: { name: 'Microsoft Edge', passwordHint: 'Edge: Menu → Passwords → … → Export passwords' },
  chromium: { name: 'Chromium', passwordHint: 'Chromium: Menu → Passwords and autofill → Google Password Manager → Settings → Export passwords' },
  vivaldi: { name: 'Vivaldi', passwordHint: 'Vivaldi: Menu → Passwords → … → Export passwords' },
  opera: { name: 'Opera', passwordHint: 'Opera: Menu → Passwords → … → Export passwords' },
  firefox: { name: 'Firefox', passwordHint: 'Firefox: Menu → Passwords → … → Export passwords' },
};

function isWebUrl(s) {
  try {
    const u = new URL(String(s));
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch { return false; }
}
function cleanText(s, max) {
  return String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}
function normalizeBookmark(b) {
  if (!b || typeof b !== 'object') return null;
  const url = typeof b.url === 'string' ? b.url.trim() : '';
  if (!isWebUrl(url)) return null;
  return { url, title: cleanText(b.title, 300) || url };
}

// ---- profile discovery ----
function browserRoots(opts = {}) {
  const platform = opts.platform || process.platform;
  const env = opts.env || process.env;
  const home = opts.home || os.homedir();
  const roots = [];
  const push = (id, userDataDir, extra = {}) => roots.push({ id, name: KNOWN_BROWSERS[id].name, userDataDir, ...extra });
  const chromeLike = (base, entries) => {
    for (const [id, rel] of entries) push(id, path.join(base, ...rel.split('/')));
  };
  if (platform === 'win32') {
    const local = env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
    const roaming = env.APPDATA || path.join(home, 'AppData', 'Roaming');
    chromeLike(local, [
      ['brave', 'BraveSoftware/Brave-Browser/User Data'],
      ['chrome', 'Google/Chrome/User Data'],
      ['edge', 'Microsoft/Edge/User Data'],
      ['chromium', 'Chromium/User Data'],
      ['vivaldi', 'Vivaldi/User Data'],
    ]);
    push('opera', path.join(roaming, 'Opera Software', 'Opera Stable'), { direct: true });
    return { roots, firefoxDir: path.join(roaming, 'Mozilla', 'Firefox') };
  }
  if (platform === 'linux') {
    const cfg = env.XDG_CONFIG_HOME || path.join(home, '.config');
    chromeLike(cfg, [
      ['brave', 'BraveSoftware/Brave-Browser'],
      ['chrome', 'google-chrome'],
      ['edge', 'microsoft-edge'],
      ['chromium', 'chromium'],
      ['vivaldi', 'vivaldi'],
    ]);
    push('opera', path.join(cfg, 'opera'), { direct: true });
    return { roots, firefoxDir: path.join(home, '.mozilla', 'firefox') };
  }
  return { roots, firefoxDir: '' };
}

function hasProfileData(dir) {
  try {
    return ['Bookmarks', 'History', 'Preferences'].some((f) => fs.existsSync(path.join(dir, f)));
  } catch { return false; }
}

function listChromiumProfiles(root) {
  const dirs = [];
  if (root.direct) {
    if (hasProfileData(root.userDataDir)) dirs.push({ profile: 'Default', dir: root.userDataDir });
    return dirs;
  }
  let names = [];
  try { names = fs.readdirSync(root.userDataDir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name); } catch { return dirs; }
  names = names.filter((n) => n === 'Default' || /^Profile \d+$/.test(n)).sort((a, b) => {
    if (a === 'Default') return -1;
    if (b === 'Default') return 1;
    return Number(a.split(' ')[1]) - Number(b.split(' ')[1]);
  });
  for (const profile of names) {
    const dir = path.join(root.userDataDir, profile);
    if (hasProfileData(dir)) dirs.push({ profile, dir });
  }
  return dirs;
}

// ---- bookmarks ----
function flattenChromiumBookmarks(node, out) {
  if (!node || typeof node !== 'object') return;
  if (node.type === 'url') {
    const b = normalizeBookmark({ url: node.url, title: node.name });
    if (b) out.push(b);
    return;
  }
  if (Array.isArray(node.children)) for (const child of node.children) flattenChromiumBookmarks(child, out);
}
function parseChromiumBookmarksObject(obj) {
  const out = [];
  if (!obj || typeof obj !== 'object') return out;
  const roots = obj.roots && typeof obj.roots === 'object' ? obj.roots : obj;
  for (const key of Object.keys(roots)) {
    const node = roots[key];
    if (node && typeof node === 'object') flattenChromiumBookmarks(node, out);
  }
  return dedupeBookmarks(out);
}
function readChromiumBookmarks(profileDir) {
  try {
    const obj = JSON.parse(fs.readFileSync(path.join(profileDir, 'Bookmarks'), 'utf8'));
    return parseChromiumBookmarksObject(obj);
  } catch { return []; }
}

function dedupeBookmarks(list) {
  const seen = new Set();
  const out = [];
  for (const raw of Array.isArray(list) ? list : []) {
    const b = normalizeBookmark(raw);
    if (!b || seen.has(b.url)) continue;
    seen.add(b.url);
    out.push(b);
  }
  return out;
}

function decodeEntities(s) {
  return String(s == null ? '' : s)
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_m, h) => String.fromCodePoint(parseInt(h, 16) || 32))
    .replace(/&#(\d+);/g, (_m, d) => String.fromCodePoint(parseInt(d, 10) || 32));
}

// Netscape bookmark export (Firefox, Chrome, Edge, Brave "Export bookmarks" HTML).
function parseBookmarksHtml(html) {
  const text = String(html == null ? '' : html);
  const out = [];
  const re = /<a\s+([^>]*?)href\s*=\s*(?:"([^"]*)"|'([^']*)')([^>]*)>([\s\S]*?)<\/a\s*>/gi;
  let m;
  while ((m = re.exec(text))) {
    const url = decodeEntities(m[2] !== undefined ? m[2] : m[3]).trim();
    if (!isWebUrl(url)) continue;
    const title = cleanText(decodeEntities(m[5].replace(/<[^>]*>/g, ' ')), 300);
    const b = normalizeBookmark({ url, title });
    if (b) out.push(b);
  }
  return dedupeBookmarks(out);
}

// Accepts our own JSON export, a raw Chromium "Bookmarks" file, a plain array, or HTML export.
function parseBookmarkFile(text, filename) {
  const s = String(text == null ? '' : text);
  const name = String(filename || '').toLowerCase();
  const looksJson = /^\s*[{[]/.test(s);
  if (looksJson) {
    let obj;
    try { obj = JSON.parse(s); } catch { obj = null; }
    if (obj) {
      if (obj.format === 'wrenchbrowse-bookmarks' && Array.isArray(obj.bookmarks)) {
        const arr = obj.bookmarks.map((b) => normalizeBookmark(b)).filter(Boolean);
        return dedupeBookmarks(arr);
      }
      if (obj.roots && typeof obj.roots === 'object') return parseChromiumBookmarksObject(obj);
      if (Array.isArray(obj)) return dedupeBookmarks(obj.map((b) => normalizeBookmark(b)).filter(Boolean));
    }
  }
  if (name.endsWith('.html') || name.endsWith('.htm') || /<a\s/i.test(s)) return parseBookmarksHtml(s);
  return [];
}

function mergeBookmarks(existing, imported, max = 5000) {
  const out = [];
  const seen = new Set();
  for (const raw of Array.isArray(existing) ? existing : []) {
    const b = normalizeBookmark(raw);
    if (!b || seen.has(b.url) || out.length >= max) continue;
    seen.add(b.url);
    out.push(b);
  }
  let added = 0;
  let dup = 0;
  for (const raw of Array.isArray(imported) ? imported : []) {
    const b = normalizeBookmark(raw);
    if (!b) continue;
    if (seen.has(b.url)) { dup++; continue; }
    if (out.length >= max) { dup++; continue; }
    seen.add(b.url);
    out.push(b);
    added++;
  }
  return { bookmarks: out, added, dup };
}

// ---- settings (search engine, bookmarks bar) ----
function mapSearchTemplate(raw) {
  if (typeof raw !== 'string' || !raw) return null;
  let template = raw.trim();
  if (template.includes('{searchTerms}')) template = template.replace(/\{searchTerms\}/g, '%s');
  else if (!template.includes('%s')) return null;
  // Only keep the first %s; our custom engine format accepts one placeholder.
  if (template.split('%s').length !== 2) return null;
  let u;
  try { u = new URL(template.replace('%s', 'test')); } catch { return null; }
  if (u.protocol !== 'https:') return null;
  for (const [id, re] of Object.entries(ENGINES)) if (re.test(u.hostname)) return { engine: id };
  return { engine: 'custom', custom: template };
}

function mapChromiumPreferences(prefs) {
  const out = {};
  if (!prefs || typeof prefs !== 'object') return out;
  const t = prefs.default_search_provider_data && prefs.default_search_provider_data.template_url_data;
  const mapped = t && mapSearchTemplate(t.url);
  if (mapped) Object.assign(out, mapped);
  if (prefs.bookmark_bar && typeof prefs.bookmark_bar.show_on_all_tabs === 'boolean') {
    out.bookmarksBar = prefs.bookmark_bar.show_on_all_tabs;
  }
  return out;
}
function readChromiumPreferences(profileDir) {
  try {
    const prefs = JSON.parse(fs.readFileSync(path.join(profileDir, 'Preferences'), 'utf8'));
    return mapChromiumPreferences(prefs);
  } catch { return {}; }
}

// ---- history (Chromium History SQLite, read from a temporary copy) ----
let sqliteCache;
function loadSqlite() {
  if (sqliteCache !== undefined) return sqliteCache;
  try { sqliteCache = require('node:sqlite'); } catch { sqliteCache = null; }
  return sqliteCache;
}
function chromiumTimeToMs(us) {
  let n;
  try {
    if (typeof us === 'bigint') n = us;
    else if (typeof us === 'string' && /^\d+$/.test(us.trim())) n = BigInt(us.trim());
    else {
      const num = Number(us);
      if (!Number.isFinite(num) || num <= 0) return 0;
      n = BigInt(Math.trunc(num));
    }
  } catch { return 0; }
  if (n <= 0n) return 0;
  try {
    const ms = (n - 11644473600000000n) / 1000n;
    return ms > 0n ? Number(ms) : 0;
  } catch { return 0; }
}

function readChromiumHistory(profileDir, opts = {}) {
  const limit = Math.max(1, Math.min(5000, Number(opts.limit) || 2000));
  const src = path.join(profileDir, 'History');
  if (!fs.existsSync(src)) return [];
  const sqlite = loadSqlite();
  if (!sqlite || typeof sqlite.DatabaseSync !== 'function') return [];
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wb-import-'));
  const tmpFile = path.join(tmpDir, 'History');
  let db = null;
  try {
    fs.copyFileSync(src, tmpFile);
    // A live browser can also have -wal / -journal files; copy them when present.
    for (const suffix of ['-wal', '-shm']) {
      if (fs.existsSync(src + suffix)) { try { fs.copyFileSync(src + suffix, tmpFile + suffix); } catch { /* ignore */ } }
    }
    db = new sqlite.DatabaseSync(tmpFile);
    // Chromium's WebKit microseconds (~1.3e16) exceed JavaScript's safe integer range.
    // Read the timestamp as text so node:sqlite never has to coerce it to a lossy/overflowing number.
    const rows = db.prepare('SELECT url, title, CAST(last_visit_time AS TEXT) AS last_visit_time FROM urls WHERE hidden = 0 ORDER BY last_visit_time DESC LIMIT ?').all(limit);
    const seen = new Set();
    const out = [];
    for (const r of rows) {
      if (!r || !isWebUrl(r.url) || seen.has(r.url)) continue;
      const t = chromiumTimeToMs(r.last_visit_time);
      if (!t) continue;
      seen.add(r.url);
      out.push({ url: String(r.url).slice(0, 4096), title: cleanText(r.title, 300) || String(r.url).slice(0, 300), t });
    }
    return out;
  } catch {
    return [];
  } finally {
    try { if (db) db.close(); } catch { /* ignore */ }
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch { /* ignore */ }
  }
}

// Merge imported history (newest visited URLs) into our chronological history array.
function mergeHistory(existing, imported, max = 5000) {
  const base = Array.isArray(existing) ? existing.filter((h) => h && isWebUrl(h.url) && Number.isFinite(h.t)) : [];
  const imp = Array.isArray(imported) ? imported.filter((h) => h && isWebUrl(h.url) && Number.isFinite(h.t) && h.t > 0) : [];
  const seen = new Set(base.map((h) => `${h.url}\u0000${h.t}`));
  const all = base.slice();
  let added = 0;
  let dup = 0;
  for (const h of imp) {
    const key = `${h.url}\u0000${h.t}`;
    if (seen.has(key)) { dup++; continue; }
    seen.add(key);
    all.push({ url: String(h.url), title: cleanText(h.title, 300) || String(h.url).slice(0, 300), t: h.t });
    added++;
  }
  all.sort((a, b) => a.t - b.t);
  const trimmed = all.length > max ? all.slice(all.length - max) : all;
  // Count additions that survived trimming (very old imported entries can fall off the start).
  if (trimmed.length < all.length) {
    const kept = new Set(trimmed);
    added = [...kept].filter((h) => !base.includes(h)).length;
  }
  return { history: trimmed, added, dup };
}

// ---- scanning ----
function profileId(browserId, dir) {
  const hash = crypto.createHash('sha1').update(dir).digest('hex').slice(0, 12);
  return `${browserId}-${hash}`;
}

function scanProfile(browserId, dir, profileName) {
  const info = KNOWN_BROWSERS[browserId] || { name: browserId, passwordHint: '' };
  let bookmarks = [];
  try { bookmarks = readChromiumBookmarks(dir); } catch { /* empty */ }
  let history = [];
  try { history = readChromiumHistory(dir); } catch { /* empty */ }
  const prefs = readChromiumPreferences(dir);
  const hasPasswords = (() => { try { return fs.existsSync(path.join(dir, 'Login Data')); } catch { return false; } })();
  return {
    id: profileId(browserId, dir),
    browserId,
    browser: info.name,
    profile: profileName,
    dir,
    bookmarks: bookmarks.length,
    history: history.length,
    settings: prefs,
    hasPasswords,
    passwordHint: info.passwordHint,
  };
}

function scanProfiles(opts = {}) {
  const { roots, firefoxDir } = browserRoots(opts);
  const profiles = [];
  for (const root of roots) {
    for (const p of listChromiumProfiles(root)) {
      profiles.push(scanProfile(root.id, p.dir, p.profile));
    }
  }
  const manual = [];
  if (firefoxDir) {
    let installed = false;
    try { installed = fs.existsSync(path.join(firefoxDir, 'profiles.ini')) || fs.existsSync(firefoxDir); } catch { installed = false; }
    if (installed) manual.push({
      id: 'firefox',
      name: 'Firefox',
      hint: 'Firefox stores bookmarks and history in a format WrenchBrowse does not read directly. In Firefox choose Bookmarks → Manage bookmarks → Import and Backup → Export Bookmarks to HTML, then use "Import bookmarks file" here. For passwords use Firefox\'s Export passwords CSV.',
    });
  }
  return { profiles, manual };
}

module.exports = {
  ENGINES, KNOWN_BROWSERS,
  isWebUrl, normalizeBookmark, dedupeBookmarks, decodeEntities,
  browserRoots, listChromiumProfiles, profileId,
  flattenChromiumBookmarks, parseChromiumBookmarksObject, readChromiumBookmarks,
  parseBookmarksHtml, parseBookmarkFile, mergeBookmarks,
  mapSearchTemplate, mapChromiumPreferences, readChromiumPreferences,
  loadSqlite, chromiumTimeToMs, readChromiumHistory, mergeHistory,
  scanProfile, scanProfiles,
};
