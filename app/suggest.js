'use strict';
// Address-bar suggestions from local data only: nothing typed here leaves the machine.

const withoutScheme = (u) => String(u).replace(/^https?:\/\//i, '');
const strip = (u) => withoutScheme(u).replace(/^www\./i, '').replace(/\/$/, '');
const looksLikeUrl = (s) => !/\s/.test(s) && (/^https?:\/\//i.test(s) || /^[^\s/]+\.[^\s/]{2,}(\/.*)?$/.test(s));
const isWebUrl = (u) => /^https?:\/\//i.test(u);

// Visit count, decayed by how long ago the last visit was (halves roughly every 5 weeks).
function frecency(e, now) {
  const days = Math.max(0, (now - e.last) / 86400000);
  return e.n / (1 + days / 7);
}

// Lowercased match keys, built once per entry instead of once per keystroke.
function keys(url, title) {
  const tl = String(title).toLowerCase();
  return { t: title, s1: strip(url).toLowerCase(), s2: withoutScheme(url).toLowerCase(), tl, words: tl.split(/[^\p{L}\p{N}]+/u).filter(Boolean) };
}

function suggest(query, opts) {
  const { visits, bookmarks, engineName, now = Date.now(), allowInline = true, limit = 8 } = opts;
  const typed = String(query).trim();
  if (!typed) return { items: [], inline: '' };
  const low = typed.toLowerCase();

  // One candidate per URL, merging history and bookmarks.
  const cand = new Map();
  for (const [url, e] of visits) {
    if (!isWebUrl(url)) continue;
    const title = e.title || url;
    const k = e._k && e._k.t === title ? e._k : (e._k = keys(url, title));
    cand.set(url, { url, title, n: e.n, score: frecency(e, now), bookmarked: false, k });
  }
  for (const b of bookmarks) {
    if (!isWebUrl(b.url)) continue;
    const c = cand.get(b.url);
    if (c) { c.bookmarked = true; if (b.title) { c.title = b.title; c.k = keys(b.url, b.title); } }
    else cand.set(b.url, { url: b.url, title: b.title || b.url, n: 0, score: 0, bookmarked: true, k: keys(b.url, b.title || b.url) });
  }

  const matches = [];
  for (const c of cand.values()) {
    const { s1, s2, tl, words } = c.k;
    const label = s1.startsWith(low) ? strip(c.url) : s2.startsWith(low) ? withoutScheme(c.url).replace(/\/$/, '') : '';
    let tier = 0;
    if (label) tier = 3;
    else if (words.some((w) => w.startsWith(low))) tier = 2;
    else if (s1.includes(low) || tl.includes(low)) tier = 1;
    if (!tier) continue;
    matches.push({ ...c, tier, prefixLabel: label, rank: c.score + (c.bookmarked ? 2 : 0) });
  }
  matches.sort((a, b) => (b.tier - a.tier) || (b.rank - a.rank) || a.url.length - b.url.length);

  // Inline completion: only for a page you actually use a lot (3+ visits) or bookmarked,
  // and only when it is a plain address (no query string) the typed text is a prefix of.
  let inlineItem = null;
  if (allowInline && !/\s/.test(typed)) {
    inlineItem = matches
      .filter((m) => m.tier === 3 && (m.n >= 3 || m.bookmarked) && !m.url.includes('?') && m.prefixLabel.length > typed.length)
      .sort((a, b) => (b.rank - a.rank) || a.prefixLabel.length - b.prefixLabel.length)[0] || null;
  }

  const toItem = (m) => ({ type: m.bookmarked ? 'bookmark' : 'history', title: m.title, url: m.url, label: strip(m.url) });
  const searchRow = { type: 'search', title: `${typed} - ${String(engineName).replace(/\s*search$/i, '')} Search`, url: '', label: typed };
  const rest = matches.filter((m) => m !== inlineItem).map(toItem);

  let items;
  if (inlineItem) items = [{ ...toItem(inlineItem), label: inlineItem.prefixLabel }, searchRow, ...rest];
  else if (looksLikeUrl(typed)) items = [{ type: 'nav', title: typed, url: '', label: typed }, ...rest, searchRow];
  else items = [searchRow, ...rest];

  return { items: items.slice(0, limit), inline: inlineItem ? inlineItem.prefixLabel.slice(typed.length) : '' };
}

module.exports = { suggest, frecency, strip, looksLikeUrl };
