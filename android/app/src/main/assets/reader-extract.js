// Runs inside the page (Electron executeJavaScript / Android evaluateJavascript) with the
// bundled Mozilla Readability source prepended inside the same function scope.
// It only reads the DOM and returns plain text blocks; the reader UI renders every block with
// textContent/escaping, so untrusted page HTML can never reach the reader as markup.
(function () {
  'use strict';

  var MAX_BLOCKS = 2000;
  var MAX_BLOCK_CHARS = 20000;
  var MAX_TOTAL_CHARS = 300000;
  var MIN_CHARS = 40;
  var BLOCK_TAGS = { P: 'p', H1: 'h', H2: 'h', H3: 'h', H4: 'h', H5: 'h', H6: 'h', BLOCKQUOTE: 'q', LI: 'li' };
  var SKIP_TAGS = {
    SCRIPT: 1, STYLE: 1, NOSCRIPT: 1, TEMPLATE: 1, SVG: 1, CANVAS: 1, IFRAME: 1, FORM: 1, BUTTON: 1,
    INPUT: 1, SELECT: 1, TEXTAREA: 1, VIDEO: 1, AUDIO: 1, NAV: 1, ASIDE: 1, FOOTER: 1
  };
  var INLINE_TAGS = {
    A: 1, ABBR: 1, B: 1, BDI: 1, BDO: 1, CITE: 1, CODE: 1, DATA: 1, DEL: 1, DFN: 1, EM: 1, FONT: 1,
    I: 1, INS: 1, KBD: 1, MARK: 1, Q: 1, S: 1, SAMP: 1, SMALL: 1, SPAN: 1, STRONG: 1, SUB: 1, SUP: 1,
    TIME: 1, U: 1, VAR: 1, WBR: 1
  };

  function stripControls(value) {
    return String(value == null ? '' : value)
      .replace(/\u00a0/g, ' ')
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '');
  }
  function cleanText(value) {
    return stripControls(value).replace(/\s+/g, ' ').trim();
  }
  function cleanPre(value) {
    return stripControls(value)
      .replace(/\r\n?/g, '\n')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  var blocks = [];
  var total = 0;
  function push(type, text) {
    if (!text || blocks.length >= MAX_BLOCKS || total >= MAX_TOTAL_CHARS) return;
    var room = Math.min(MAX_BLOCK_CHARS, MAX_TOTAL_CHARS - total);
    if (text.length > room) text = text.slice(0, room);
    if (!text.trim()) return;
    blocks.push({ t: type, text: text });
    total += text.length;
  }
  function walkChildren(node) {
    for (var c = node.firstChild; c; c = c.nextSibling) walk(c);
  }
  function walk(node) {
    if (blocks.length >= MAX_BLOCKS || total >= MAX_TOTAL_CHARS) return;
    if (node.nodeType === 3) {
      var stray = cleanText(node.nodeValue);
      if (stray) push('p', stray);
      return;
    }
    if (node.nodeType !== 1) return;
    var tag = node.tagName ? String(node.tagName).toUpperCase() : '';
    if (SKIP_TAGS[tag]) return;
    if (tag === 'PRE') { push('pre', cleanPre(node.textContent)); return; }
    if (BLOCK_TAGS[tag]) { push(BLOCK_TAGS[tag], cleanText(node.textContent)); return; }
    if (tag === 'FIGCAPTION' || tag === 'CAPTION') { push('p', cleanText(node.textContent)); return; }
    if (tag === 'BR' || tag === 'HR' || tag === 'IMG' || tag === 'PICTURE' || tag === 'SOURCE') return;
    if (INLINE_TAGS[tag]) {
      var inline = cleanText(node.textContent);
      if (inline) push('p', inline);
      return;
    }
    walkChildren(node);
  }

  var parsed = null;
  try {
    var reader = new Readability(document.cloneNode(true), { charThreshold: 120, keepClasses: false });
    parsed = reader.parse();
  } catch (_) {
    parsed = null;
  }

  var fallbackRoot = null;
  var hadContent = !!(parsed && typeof parsed.content === 'string' && parsed.content.trim());
  if (hadContent) {
    try {
      var holder = new DOMParser().parseFromString(parsed.content, 'text/html');
      if (holder && holder.body) walkChildren(holder.body);
    } catch (_) {
      blocks = [];
      total = 0;
    }
  }
  if (!blocks.length || total < MIN_CHARS) {
    // Readability found nothing useful (very short or unusual page): try <article>/<main> directly.
    blocks = [];
    total = 0;
    try {
      fallbackRoot = document.querySelector('article, main, [role="main"]');
    } catch (_) {
      fallbackRoot = null;
    }
    if (fallbackRoot) {
      try { walkChildren(fallbackRoot); } catch (_) { blocks = []; total = 0; }
    }
  }
  if (!blocks.length || total < MIN_CHARS) return null;

  var title = '';
  var byline = '';
  var site = '';
  var excerpt = '';
  var lang = '';
  if (hadContent && parsed) {
    title = cleanText(parsed.title);
    byline = cleanText(parsed.byline);
    site = cleanText(parsed.siteName);
    excerpt = cleanText(parsed.excerpt);
  }
  if (!title) {
    var heading = fallbackRoot ? fallbackRoot.querySelector('h1') : null;
    title = cleanText((heading && heading.textContent) || document.title || '');
  }
  if (!title) title = cleanText(location.hostname || '');
  if (!lang) {
    try { lang = cleanText((parsed && parsed.lang) || document.documentElement.getAttribute('lang') || ''); } catch (_) { lang = ''; }
  }

  return {
    url: String(location.href || ''),
    title: title.slice(0, 400),
    byline: byline.slice(0, 200),
    site: site.slice(0, 120) || String(location.hostname || '').replace(/^www\./i, ''),
    excerpt: excerpt.slice(0, 500) || cleanText(blocks[0].text).slice(0, 500),
    lang: lang.slice(0, 20),
    blocks: blocks
  };
})()
