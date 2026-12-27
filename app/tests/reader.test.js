'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const reader = require('../reader');

const appDir = path.join(__dirname, '..');
const repoDir = path.join(appDir, '..');
const sample = () => ({
  url: 'https://example.com/story',
  title: '  A   Story\nwith   spaces  ',
  byline: 'By  Ada',
  site: 'Example News',
  excerpt: 'Short summary',
  blocks: [
    { t: 'h', text: 'A Story with spaces' },
    { t: 'p', text: 'First   paragraph\nwith whitespace.' },
    { t: 'q', text: 'A quoted line.' },
    { t: 'li', text: 'First item' },
    { t: 'pre', text: 'code\r\n  indented   \r\n\r\n\r\nend' },
    { t: 'script', text: 'alert(1)' },
    { t: 'p', text: '   ' },
    { t: 'p', text: 12345 },
  ],
});

test('articles are normalized to plain text blocks and never keep markup', () => {
  const a = reader.normalizeArticle(sample());
  assert.ok(a);
  assert.equal(a.url, 'https://example.com/story');
  assert.equal(a.title, 'A Story with spaces');
  assert.equal(a.byline, 'By Ada');
  assert.equal(a.site, 'Example News');
  assert.equal(a.excerpt, 'Short summary');
  // The first heading duplicates the title, so it is dropped.
  assert.deepEqual(a.blocks.map((b) => b.t), ['p', 'q', 'li', 'pre', 'p']);
  assert.equal(a.blocks[0].text, 'First paragraph with whitespace.');
  assert.equal(a.blocks[3].text, 'code\n  indented\n\nend');
  assert.equal(a.blocks[4].text, '12345');
});

test('invalid or empty articles are rejected', () => {
  assert.equal(reader.normalizeArticle(null), null);
  assert.equal(reader.normalizeArticle({ url: 'javascript:alert(1)', blocks: [{ t: 'p', text: 'x' }] }), null);
  assert.equal(reader.normalizeArticle({ url: 'file:///C:/secret.txt', blocks: [{ t: 'p', text: 'x' }] }), null);
  assert.equal(reader.normalizeArticle({ url: 'https://example.com', blocks: [] }), null);
  assert.equal(reader.normalizeArticle({ url: 'https://example.com', blocks: [{ t: 'img', text: 'x' }] }), null);
});

test('fallbacks fill missing url, title, site and excerpt', () => {
  const a = reader.normalizeArticle(
    { url: '', title: '', site: '', excerpt: '', blocks: [{ t: 'p', text: 'Body text.' }] },
    { url: 'https://www.Example.org/path', title: 'Fallback title' }
  );
  assert.ok(a);
  assert.equal(a.url, 'https://www.Example.org/path');
  assert.equal(a.title, 'Fallback title');
  assert.equal(a.site, 'example.org');
  assert.equal(a.excerpt, 'Body text.');
});

test('block text is capped so a hostile page cannot bloat saved data', () => {
  const huge = 'x'.repeat(reader.MAX_BLOCK_CHARS + 5000);
  const blocks = [];
  for (let i = 0; i < reader.MAX_BLOCKS + 50; i++) blocks.push({ t: 'p', text: huge });
  const out = reader.normalizeBlocks(blocks);
  const total = out.reduce((n, b) => n + b.text.length, 0);
  assert.equal(total, reader.MAX_TOTAL_CHARS);
  assert.equal(out.length, reader.MAX_TOTAL_CHARS / reader.MAX_BLOCK_CHARS);
  assert.equal(out[0].text.length, reader.MAX_BLOCK_CHARS);
  assert.ok(out.length <= reader.MAX_BLOCKS);
});

test('saving the same URL refreshes the snapshot and moves it to the top', () => {
  const first = reader.upsertSaved([], sample(), { id: 's1', now: 1000 });
  assert.equal(first.updated, false);
  assert.equal(first.article.id, 's1');
  assert.equal(first.list.length, 1);

  const other = reader.upsertSaved(first.list, {
    url: 'https://other.example/post', title: 'Other post', blocks: [{ t: 'p', text: 'Other body.' }],
  }, { id: 's2', now: 2000 });
  assert.equal(other.list[0].id, 's2');
  assert.equal(other.list.length, 2);

  const updated = reader.upsertSaved(other.list, { ...sample(), title: 'Updated title' }, { id: 'ignored', now: 3000 });
  assert.equal(updated.updated, true);
  assert.equal(updated.article.id, 's1', 'the existing id is kept when refreshing the same URL');
  assert.equal(updated.list[0].title, 'Updated title');
  assert.equal(updated.list.length, 2);
});

test('saved list sanitizing drops bad rows, duplicates and trims old snapshots', () => {
  const good = { id: 'ok1', url: 'https://example.com/a', title: 'A', blocks: [{ t: 'p', text: 'Body.' }], savedAt: 10 };
  const dup = { id: 'ok2', url: 'https://example.com/a', title: 'A again', blocks: [{ t: 'p', text: 'Body.' }], savedAt: 20 };
  const bad = [
    null,
    { id: '', url: 'https://example.com/b', blocks: [{ t: 'p', text: 'x' }], savedAt: 5 },
    { id: 'ok3', url: 'javascript:x', blocks: [{ t: 'p', text: 'x' }], savedAt: 5 },
    { id: 'ok4', url: 'https://example.com/c', blocks: [{ t: 'p', text: 'x' }], savedAt: 'nope' },
  ];
  const list = reader.sanitizeSavedList([good, dup, ...bad]);
  assert.equal(list.length, 1);
  assert.equal(list[0].id, 'ok2', 'newest duplicate wins after sorting');
  assert.equal(reader.sanitizeSavedList('nope').length, 0);
  assert.equal(reader.meta(list[0]).chars, 5);
});

test('the mobile extractor and Readability copies ship identically with their license', () => {
  const extract = fs.readFileSync(path.join(appDir, 'reader-extract.js'), 'utf8');
  const androidExtract = fs.readFileSync(path.join(repoDir, 'android', 'app', 'src', 'main', 'assets', 'reader-extract.js'), 'utf8');
  assert.equal(extract, androidExtract, 'desktop and Android must run the same extractor script');
  const readability = fs.readFileSync(path.join(appDir, 'vendor', 'readability', 'Readability.js'), 'utf8');
  const androidReadability = fs.readFileSync(path.join(repoDir, 'android', 'app', 'src', 'main', 'assets', 'readability.js'), 'utf8');
  assert.equal(readability, androidReadability, 'desktop and Android must bundle the same Readability version');
  assert.match(readability, /Apache License, Version 2\.0/);
  assert.match(fs.readFileSync(path.join(appDir, 'vendor', 'readability', 'LICENSE.md'), 'utf8'), /Apache License/);
  assert.match(fs.readFileSync(path.join(repoDir, 'android', 'app', 'src', 'main', 'assets', 'readability.LICENSE.txt'), 'utf8'), /Apache License/);
});
