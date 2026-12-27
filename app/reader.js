'use strict';
// Pure helpers for Offline Reader Mode: validating extracted articles, rendering-safe blocks,
// and the local saved-articles list. No Electron or filesystem access, so it is easy to unit test.

const MAX_BLOCKS = 2000;
const MAX_BLOCK_CHARS = 20000;
const MAX_TOTAL_CHARS = 300000;
const MAX_TITLE = 300;
const MAX_BYLINE = 200;
const MAX_SITE = 120;
const MAX_EXCERPT = 500;
const MAX_SAVED = 200;
const MAX_SAVED_CHARS = 8000000;
const BLOCK_TYPES = new Set(['p', 'h', 'q', 'li', 'pre']);

function parseWebUrl(s) {
  try {
    const u = new URL(String(s));
    return u.protocol === 'http:' || u.protocol === 'https:' ? u : null;
  } catch { return null; }
}

function hostOf(url) {
  const u = parseWebUrl(url);
  return u ? u.hostname.replace(/^www\./i, '').toLowerCase() : '';
}

function clean(s, max) {
  return String(s == null ? '' : s)
    .replace(/\u00a0/g, ' ')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

function cleanPre(s, max) {
  return String(s == null ? '' : s)
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, max);
}

function normalizeBlocks(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  let total = 0;
  for (const b of raw) {
    if (!b || typeof b !== 'object') continue;
    if (out.length >= MAX_BLOCKS || total >= MAX_TOTAL_CHARS) break;
    const type = String(b.t || '');
    if (!BLOCK_TYPES.has(type)) continue;
    const room = Math.min(MAX_BLOCK_CHARS, MAX_TOTAL_CHARS - total);
    const text = type === 'pre' ? cleanPre(b.text, room) : clean(b.text, room);
    if (!text) continue;
    out.push({ t: type, text });
    total += text.length;
  }
  return out;
}

// Returns a clean article object, or null when there is no usable http(s) page and text.
function normalizeArticle(raw, fallback = {}) {
  if (!raw || typeof raw !== 'object') return null;
  const rawUrl = typeof raw.url === 'string' && parseWebUrl(raw.url) ? raw.url : '';
  const fbUrl = typeof fallback.url === 'string' && parseWebUrl(fallback.url) ? fallback.url : '';
  const url = rawUrl || fbUrl;
  if (!url) return null;
  let blocks = normalizeBlocks(raw.blocks);
  const title = clean(raw.title, MAX_TITLE) || clean(fallback.title, MAX_TITLE) || hostOf(url) || url;
  if (blocks.length && blocks[0].t === 'h' && clean(blocks[0].text, MAX_TITLE) === title) blocks = blocks.slice(1);
  if (!blocks.length) return null;
  const byline = clean(raw.byline, MAX_BYLINE);
  const site = clean(raw.site, MAX_SITE) || hostOf(url);
  const excerpt = clean(raw.excerpt, MAX_EXCERPT) || blocks[0].text.slice(0, MAX_EXCERPT);
  return { url, title, byline, site, excerpt, blocks };
}

function articleChars(article) {
  if (!article || !Array.isArray(article.blocks)) return 0;
  let n = 0;
  for (const b of article.blocks) n += String(b.text || '').length;
  return n;
}

function normalizeSaved(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = String(raw.id || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  if (!id) return null;
  const savedAt = Number(raw.savedAt);
  if (!Number.isFinite(savedAt) || savedAt <= 0) return null;
  const article = normalizeArticle(raw);
  if (!article) return null;
  return { id, ...article, savedAt: Math.floor(savedAt) };
}

function sanitizeSavedList(raw) {
  if (!Array.isArray(raw)) return [];
  const items = [];
  for (const x of raw) {
    const a = normalizeSaved(x);
    if (a) items.push(a);
  }
  // Newest snapshot first, then drop older duplicates of the same URL.
  items.sort((a, b) => b.savedAt - a.savedAt);
  const seen = new Set();
  const out = [];
  let total = 0;
  for (const a of items) {
    if (seen.has(a.url)) continue;
    seen.add(a.url);
    if (out.length >= MAX_SAVED) break;
    const n = articleChars(a);
    if (out.length && total + n > MAX_SAVED_CHARS) break;
    out.push(a);
    total += n;
  }
  return out;
}

// Saving the same URL again refreshes the snapshot and keeps its place at the top of the list.
function upsertSaved(list, rawArticle, opts = {}) {
  const article = normalizeArticle(rawArticle);
  if (!article) throw new Error('Nothing to save.');
  const valid = Array.isArray(list) ? list.filter((x) => x && typeof x.id === 'string' && x.url !== article.url) : [];
  const existing = Array.isArray(list) ? list.find((x) => x && x.url === article.url) : null;
  const id = existing ? existing.id : String(opts.id || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || `a${Date.now().toString(36)}`;
  const now = Number.isFinite(opts.now) ? opts.now : Date.now();
  const saved = { id, ...article, savedAt: Math.floor(now) };
  return { list: sanitizeSavedList([saved, ...valid]), article: saved, updated: !!existing };
}

function meta(a) {
  return {
    id: a.id, url: a.url, title: a.title, site: a.site, byline: a.byline,
    excerpt: a.excerpt, savedAt: a.savedAt, chars: articleChars(a),
  };
}

module.exports = {
  MAX_BLOCKS, MAX_BLOCK_CHARS, MAX_TOTAL_CHARS, MAX_TITLE, MAX_BYLINE, MAX_SITE, MAX_EXCERPT,
  MAX_SAVED, MAX_SAVED_CHARS, BLOCK_TYPES,
  parseWebUrl, hostOf, clean, cleanPre, normalizeBlocks, normalizeArticle, articleChars,
  normalizeSaved, sanitizeSavedList, upsertSaved, meta,
};
