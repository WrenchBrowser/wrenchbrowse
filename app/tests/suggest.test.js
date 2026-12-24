'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { suggest, frecency, strip, looksLikeUrl } = require('../suggest');

const now = Date.UTC(2026, 11, 24);
function visits(entries) {
  return new Map(entries.map(([url, title, n, daysAgo]) => [url, { title, n, last: now - daysAgo * 86400000 }]));
}

test('strip and looksLikeUrl', () => {
  assert.equal(strip('https://www.example.com/'), 'example.com');
  assert.equal(strip('http://sub.example.com/path'), 'sub.example.com/path');
  assert.equal(looksLikeUrl('example.com'), true);
  assert.equal(looksLikeUrl('example'), false);
  assert.equal(looksLikeUrl('hello world.com'), false);
  assert.equal(looksLikeUrl('https://example.com/a b'), false);
});

test('frecency favours frequent and recent visits', () => {
  const recent = frecency({ n: 4, last: now }, now);
  const old = frecency({ n: 4, last: now - 70 * 86400000 }, now);
  assert.ok(recent > old);
  assert.equal(frecency({ n: 3, last: now }, now), 3);
});

test('suggest: a bookmarked page outranks a history match of the same tier', () => {
  const r = suggest('git', {
    visits: visits([['https://github.com', 'GitHub', 1, 1]]),
    bookmarks: [{ url: 'https://gitlab.com', title: 'GitLab' }],
    engineName: 'Brave Search',
    now,
    allowInline: false,
  });
  // first row for plain words is always a search option
  assert.equal(r.items[0].type, 'search');
  assert.equal(r.items[1].type, 'bookmark');
  assert.equal(r.items[1].url, 'https://gitlab.com');
  assert.equal(r.items[2].type, 'history');
  assert.equal(r.items[2].url, 'https://github.com');
});

test('suggest: URLs typed directly become a nav row and never inline-complete for a one-off visit', () => {
  const r = suggest('example.com/p', {
    visits: visits([['https://example.com/path', 'Path', 1, 0]]),
    bookmarks: [],
    engineName: 'DuckDuckGo',
    now,
  });
  assert.equal(r.items[0].type, 'nav');
  assert.equal(r.inline, '');
});

test('suggest: inline completion only for frequently visited (3+) or bookmarked pages without query strings', () => {
  const opts = (n) => ({
    visits: visits([['https://wikipedia.org', 'Wikipedia', n, 1]]),
    bookmarks: [],
    engineName: 'Brave',
    now,
  });
  assert.equal(suggest('wiki', opts(1)).inline, '');
  assert.equal(suggest('wiki', opts(2)).inline, '');
  const frequent = suggest('wiki', opts(3));
  assert.equal(frequent.inline, 'pedia.org');
  assert.equal(frequent.items[0].type, 'history');
  assert.equal(frequent.items[0].label, 'wikipedia.org');
  const bookmarked = suggest('wiki', {
    visits: new Map(),
    bookmarks: [{ url: 'https://wikipedia.org', title: 'Wikipedia' }],
    engineName: 'Brave',
    now,
  });
  assert.equal(bookmarked.inline, 'pedia.org');
  const withQuery = suggest('exam', {
    visits: visits([['https://example.com/?q=1', 'Example', 20, 0]]),
    bookmarks: [],
    engineName: 'Brave',
    now,
  });
  assert.equal(withQuery.inline, '');
});

test('suggest: empty query returns nothing and non-web URLs are ignored', () => {
  assert.deepEqual(suggest('   ', { visits: new Map(), bookmarks: [], engineName: 'Brave', now }), { items: [], inline: '' });
  const r = suggest('file', {
    visits: visits([['file:///C:/secret.txt', 'secret', 9, 0]]),
    bookmarks: [{ url: 'javascript:alert(1)', title: 'nope' }],
    engineName: 'Brave',
    now,
  });
  assert.equal(r.items.length, 1);
  assert.equal(r.items[0].type, 'search');
});

test('suggest: respects the item limit', () => {
  const many = Array.from({ length: 30 }, (_, i) => [`https://site${i}.example.com`, `Site ${i}`, i + 1, 0]);
  const r = suggest('site', { visits: visits(many), bookmarks: [], engineName: 'Brave', now, limit: 8 });
  assert.equal(r.items.length, 8);
});
