'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const imp = require('../importer');

const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'wb-import-test-'));

test('importer: parses Netscape bookmark export HTML with entities and ignores non-web links', () => {
  const html = `<!DOCTYPE NETSCAPE-Bookmark-file-1>
  <DL><p>
    <DT><A HREF="https://example.com/a?x=1&amp;y=2">Example &amp; Co</A>
    <DT><A HREF="https://example.com/a?x=1&amp;y=2">Duplicate</A>
    <DT><A HREF="javascript:alert(1)">Bad</A>
    <DT><A HREF='http://other.test/page'>Other &#8212; page</A>
    <DT><A HREF="file:///C:/secret.txt">Local file</A>
  </DL>`;
  const list = imp.parseBookmarksHtml(html);
  assert.deepEqual(list, [
    { url: 'https://example.com/a?x=1&y=2', title: 'Example & Co' },
    { url: 'http://other.test/page', title: 'Other — page' },
  ]);
});

test('importer: parseBookmarkFile understands our export, raw Chromium Bookmarks and plain arrays', () => {
  const own = imp.parseBookmarkFile(JSON.stringify({
    format: 'wrenchbrowse-bookmarks', version: 1,
    bookmarks: [{ url: 'https://a.test', title: 'A' }, { url: 'javascript:1', title: 'bad' }, { url: 'https://a.test', title: 'dup' }],
  }), 'bookmarks.json');
  assert.deepEqual(own, [{ url: 'https://a.test', title: 'A' }]);

  const chromium = imp.parseBookmarkFile(JSON.stringify({
    roots: {
      bookmark_bar: { type: 'folder', children: [
        { type: 'url', url: 'https://b.test', name: 'B' },
        { type: 'folder', name: 'Sub', children: [{ type: 'url', url: 'https://c.test', name: 'C' }] },
      ] },
      other: { type: 'url', url: 'chrome://settings', name: 'internal' },
    },
  }), 'Bookmarks');
  assert.deepEqual(chromium.map((b) => b.url), ['https://b.test', 'https://c.test']);

  assert.deepEqual(imp.parseBookmarkFile('[{"url":"https://d.test","title":"D"}]', 'x.json'), [{ url: 'https://d.test', title: 'D' }]);
  assert.deepEqual(imp.parseBookmarkFile('not json', 'x.json'), []);
  assert.deepEqual(imp.parseBookmarkFile('<a href="https://e.test">E</a>', 'e.html'), [{ url: 'https://e.test', title: 'E' }]);
});

test('importer: mergeBookmarks skips duplicates, respects the cap and reports counts', () => {
  const existing = [{ url: 'https://a.test', title: 'A' }];
  const r = imp.mergeBookmarks(existing, [
    { url: 'https://a.test', title: 'A again' },
    { url: 'https://b.test', title: 'B' },
    { url: 'https://c.test', title: 'C' },
    { url: 'not-a-url', title: 'bad' },
  ], 2);
  assert.equal(r.added, 1);
  assert.equal(r.dup, 2);
  assert.deepEqual(r.bookmarks.map((b) => b.url), ['https://a.test', 'https://b.test']);
  // Repeatable import: merging the same list again adds nothing new.
  const again = imp.mergeBookmarks(r.bookmarks, [{ url: 'https://b.test', title: 'B' }], 10);
  assert.equal(again.added, 0);
  assert.equal(again.dup, 1);
});

test('importer: maps Chromium search engine and bookmarks-bar preferences', () => {
  assert.deepEqual(imp.mapChromiumPreferences({
    default_search_provider_data: { template_url_data: { url: 'https://search.brave.com/search?q={searchTerms}' } },
    bookmark_bar: { show_on_all_tabs: true },
  }), { engine: 'brave', bookmarksBar: true });

  assert.deepEqual(imp.mapChromiumPreferences({
    default_search_provider_data: { template_url_data: { url: 'https://duckduckgo.com/?q={searchTerms}&t=ff' } },
    bookmark_bar: { show_on_all_tabs: false },
  }), { engine: 'duckduckgo', bookmarksBar: false });

  assert.deepEqual(imp.mapChromiumPreferences({
    default_search_provider_data: { template_url_data: { url: 'https://www.google.com/search?q={searchTerms}' } },
  }), { engine: 'google' });

  assert.deepEqual(imp.mapChromiumPreferences({
    default_search_provider_data: { template_url_data: { url: 'https://my.search.test/find?q={searchTerms}' } },
  }), { engine: 'custom', custom: 'https://my.search.test/find?q=%s' });

  // Insecure templates, ones without a placeholder, and multiple placeholders are ignored.
  assert.deepEqual(imp.mapChromiumPreferences({ default_search_provider_data: { template_url_data: { url: 'http://search.brave.com/?q={searchTerms}' } } }), {});
  assert.deepEqual(imp.mapChromiumPreferences({ default_search_provider_data: { template_url_data: { url: 'https://search.brave.com/' } } }), {});
  assert.deepEqual(imp.mapChromiumPreferences({ default_search_provider_data: { template_url_data: { url: 'https://search.brave.com/?q={searchTerms}&r={searchTerms}' } } }), {});
  assert.deepEqual(imp.mapChromiumPreferences(null), {});
});

test('importer: reads Chromium Bookmarks and Preferences from a profile directory', () => {
  const dir = tmpDir();
  fs.writeFileSync(path.join(dir, 'Bookmarks'), JSON.stringify({
    roots: { bookmark_bar: { type: 'folder', children: [{ type: 'url', url: 'https://brave.test/', name: 'Brave Test' }] } },
  }));
  fs.writeFileSync(path.join(dir, 'Preferences'), JSON.stringify({
    default_search_provider_data: { template_url_data: { url: 'https://search.brave.com/search?q={searchTerms}' } },
    bookmark_bar: { show_on_all_tabs: true },
  }));
  assert.deepEqual(imp.readChromiumBookmarks(dir), [{ url: 'https://brave.test/', title: 'Brave Test' }]);
  assert.deepEqual(imp.readChromiumPreferences(dir), { engine: 'brave', bookmarksBar: true });
  assert.deepEqual(imp.readChromiumBookmarks(path.join(dir, 'missing')), []);
});

test('importer: chromium timestamps and history merge', () => {
  // 2024-01-01T00:00:00Z = 13348540800000000 in Chromium microseconds since 1601.
  assert.equal(imp.chromiumTimeToMs(13348540800000000), Date.UTC(2024, 0, 1));
  assert.equal(imp.chromiumTimeToMs(0), 0);
  assert.equal(imp.chromiumTimeToMs('nonsense'), 0);

  const t1 = Date.UTC(2024, 0, 1);
  const t2 = Date.UTC(2024, 0, 2);
  const t3 = Date.UTC(2024, 0, 3);
  const base = [{ url: 'https://a.test', title: 'A', t: t1 }];
  const r = imp.mergeHistory(base, [
    { url: 'https://a.test', title: 'A', t: t1 },
    { url: 'https://c.test', title: 'C', t: t3 },
    { url: 'https://b.test', title: 'B', t: t2 },
    { url: 'javascript:1', title: 'bad', t: t2 },
  ]);
  assert.equal(r.added, 2);
  assert.equal(r.dup, 1);
  assert.deepEqual(r.history.map((h) => h.url), ['https://a.test', 'https://b.test', 'https://c.test'], 'chronological order');

  // A very old imported entry that falls off the start of the trimmed history is not counted as added.
  const recent = [{ url: 'https://b.test', title: 'B', t: t2 }, { url: 'https://c.test', title: 'C', t: t3 }];
  const capped = imp.mergeHistory(recent, [{ url: 'https://a.test', title: 'A', t: t1 }], 2);
  assert.deepEqual(capped.history.map((h) => h.url), ['https://b.test', 'https://c.test']);
  assert.equal(capped.added, 0);
});

test('importer: browserRoots, scanProfiles and missing SQLite are safe on this platform', () => {
  const cfg = tmpDir();
  const userData = path.join(cfg, 'BraveSoftware', 'Brave-Browser', 'User Data');
  const profileDir = path.join(userData, 'Default');
  fs.mkdirSync(profileDir, { recursive: true });
  fs.writeFileSync(path.join(profileDir, 'Bookmarks'), JSON.stringify({
    roots: { bookmark_bar: { type: 'folder', children: [{ type: 'url', url: 'https://local.test/', name: 'Local' }] } },
  }));
  fs.writeFileSync(path.join(profileDir, 'Preferences'), JSON.stringify({ bookmark_bar: { show_on_all_tabs: false } }));
  // Not a real SQLite file: scanning must not throw and simply reports no history.
  fs.writeFileSync(path.join(profileDir, 'History'), 'not sqlite');
  fs.writeFileSync(path.join(profileDir, 'Login Data'), 'encrypted blob');

  const opts = { platform: 'win32', env: { LOCALAPPDATA: cfg, APPDATA: cfg }, home: cfg };
  const roots = imp.browserRoots(opts);
  assert.ok(roots.roots.some((r) => r.id === 'brave' && r.userDataDir === userData));
  assert.ok(roots.roots.some((r) => r.id === 'firefox') === false);

  const scan = imp.scanProfiles(opts);
  assert.equal(scan.profiles.length, 1);
  const p = scan.profiles[0];
  assert.equal(p.browserId, 'brave');
  assert.equal(p.profile, 'Default');
  assert.equal(p.bookmarks, 1);
  assert.equal(p.hasPasswords, true);
  assert.match(p.passwordHint, /Export passwords/);
  assert.deepEqual(imp.scanProfiles({ platform: 'linux', env: { XDG_CONFIG_HOME: tmpDir() }, home: tmpDir() }).profiles, []);
});

test('importer: reads Chromium History SQLite via node:sqlite when available', (t) => {
  const sqlite = imp.loadSqlite();
  if (!sqlite || typeof sqlite.DatabaseSync !== 'function') { t.skip('node:sqlite not available in this Node build'); return; }
  const dir = tmpDir();
  const db = new sqlite.DatabaseSync(path.join(dir, 'History'));
  db.exec('CREATE TABLE urls (id INTEGER PRIMARY KEY, url TEXT, title TEXT, hidden INTEGER DEFAULT 0, last_visit_time INTEGER)');
  const insert = db.prepare('INSERT INTO urls (url, title, hidden, last_visit_time) VALUES (?, ?, ?, ?)');
  insert.run('https://one.test/', 'One', 0, 13348540800000000);
  insert.run('https://hidden.test/', 'Hidden page', 1, 13348540800000000);
  insert.run('https://two.test/', 'Two', 0, 13349356800000000);
  db.close();

  const rows = imp.readChromiumHistory(dir);
  assert.deepEqual(rows.map((r) => r.url), ['https://two.test/', 'https://one.test/'], 'newest first, hidden rows skipped');
  assert.equal(rows[1].t, Date.UTC(2024, 0, 1));
  assert.equal(rows[0].title, 'Two');
  assert.deepEqual(imp.readChromiumHistory(path.join(dir, 'nope')), []);
});
