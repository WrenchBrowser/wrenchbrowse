'use strict';
// Renders a Reader article using textContent only. Nothing from the source page is inserted as HTML.
const $ = (id) => document.getElementById(id);
const SIZE_MIN = 15;
const SIZE_MAX = 30;
const SIZE_KEY = 'wb-reader-size';
const PREFS_KEY = 'wb-reader-prefs';
const FONT_STACKS = {
  serif: 'Georgia, "Iowan Old Style", "Palatino Linotype", serif',
  sans: 'system-ui, -apple-system, "Segoe UI", sans-serif',
  mono: 'ui-monospace, "Cascadia Mono", Consolas, monospace',
};
const WIDTHS = { 620: true, 740: true, 920: true };
const LINES = { '1.5': true, '1.72': true, '2.0': true };
const THEMES = { dim: true, sepia: true, paper: true };

let size = 19;
let info = null;
const prefs = { font: 'serif', width: '740', line: '1.72', theme: 'dim' };

function readPrefs() {
  let stored = null;
  try { stored = JSON.parse(localStorage.getItem(PREFS_KEY) || 'null'); } catch { stored = null; }
  if (stored && typeof stored === 'object') {
    if (typeof stored.font === 'string' && FONT_STACKS[stored.font]) prefs.font = stored.font;
    if (typeof stored.width === 'string' && WIDTHS[stored.width]) prefs.width = stored.width;
    if (typeof stored.line === 'string' && LINES[stored.line]) prefs.line = stored.line;
    if (typeof stored.theme === 'string' && THEMES[stored.theme]) prefs.theme = stored.theme;
    const v = parseInt(stored.size, 10);
    if (Number.isFinite(v)) size = Math.min(SIZE_MAX, Math.max(SIZE_MIN, v));
  }
  // Migrate the old size-only preference.
  try {
    const legacy = parseInt(localStorage.getItem(SIZE_KEY) || '', 10);
    if (Number.isFinite(legacy) && !(stored && Number.isFinite(parseInt(stored.size, 10)))) {
      size = Math.min(SIZE_MAX, Math.max(SIZE_MIN, legacy));
    }
  } catch { /* storage may be unavailable on file:// */ }
}
function savePrefs() {
  try {
    localStorage.setItem(SIZE_KEY, String(size));
    localStorage.setItem(PREFS_KEY, JSON.stringify({
      size, font: prefs.font, width: prefs.width, line: prefs.line, theme: prefs.theme,
    }));
  } catch { /* ignore */ }
}
function applyPrefs() {
  const root = document.documentElement.style;
  root.setProperty('--size', size + 'px');
  root.setProperty('--lh', prefs.line);
  root.setProperty('--width', prefs.width + 'px');
  root.setProperty('--article-font', FONT_STACKS[prefs.font]);
  root.setProperty('--heading-font', prefs.font === 'mono' ? FONT_STACKS.sans : FONT_STACKS[prefs.font]);
  document.body.className = 'theme-' + prefs.theme;
  $('smallerBtn').disabled = size <= SIZE_MIN;
  $('largerBtn').disabled = size >= SIZE_MAX;
  $('readerFont').value = prefs.font;
  $('readerWidth').value = prefs.width;
  $('readerLine').value = prefs.line;
  $('readerTheme').value = prefs.theme;
}
function changeSize(d) {
  size = Math.min(SIZE_MAX, Math.max(SIZE_MIN, size + d));
  applyPrefs();
  savePrefs();
}

function render(data) {
  info = data;
  const a = data.article;
  document.title = a.title || 'Reader';
  $('title').textContent = a.title || 'Reader';
  const meta = $('meta');
  meta.textContent = '';
  const parts = [];
  if (a.byline) parts.push({ text: a.byline });
  if (a.site) parts.push({ text: a.site });
  if (data.live && a.url) parts.push({ text: a.url, cls: 'url' });
  for (const p of parts) {
    if (meta.childNodes.length) {
      const dot = document.createElement('span');
      dot.className = 'dot';
      dot.textContent = '·';
      meta.append(dot);
    }
    const s = document.createElement('span');
    s.className = p.cls || '';
    s.textContent = p.text;
    meta.append(s);
  }
  if (!data.live) {
    const s = document.createElement('span');
    s.className = 'saved';
    if (meta.childNodes.length) {
      const dot = document.createElement('span');
      dot.className = 'dot';
      dot.textContent = '·';
      meta.append(dot);
    }
    s.textContent = 'Saved offline';
    meta.append(s);
  }

  const article = $('article');
  article.textContent = '';
  let list = null;
  for (const b of a.blocks) {
    if (b.t === 'li') {
      if (!list) {
        list = document.createElement('ul');
        article.append(list);
      }
      const li = document.createElement('li');
      li.textContent = b.text;
      list.append(li);
      continue;
    }
    list = null;
    if (b.t === 'h') {
      const h = document.createElement('h2');
      h.textContent = b.text;
      article.append(h);
    } else if (b.t === 'q') {
      const q = document.createElement('blockquote');
      q.textContent = b.text;
      article.append(q);
    } else if (b.t === 'pre') {
      const pre = document.createElement('pre');
      pre.textContent = b.text;
      article.append(pre);
    } else {
      const p = document.createElement('p');
      p.textContent = b.text;
      article.append(p);
    }
  }
  $('foot').textContent = 'WrenchBrowse Reader · text only · no scripts, ads or trackers';

  const back = $('backBtn');
  back.hidden = !data.live;
  back.onclick = () => { if (window.readerApi) window.readerApi.close(); };
  const modeTag = $('modeTag');
  modeTag.hidden = data.live;
  modeTag.textContent = 'Saved article';
  $('note').textContent = data.private ? 'Private tab — not saved' : '';

  const save = $('saveBtn');
  if (data.canSave) {
    save.hidden = false;
    save.textContent = data.saved ? 'Saved ✓' : 'Save offline';
    save.title = data.saved ? 'Saved on this PC — click to update the saved copy' : 'Save this article to read offline later';
    save.onclick = async () => {
      if (!window.readerApi) return;
      save.disabled = true;
      try {
        const r = await window.readerApi.save();
        if (r && r.ok) {
          save.textContent = 'Saved ✓';
          save.title = 'Saved on this PC — click to update the saved copy';
          save.classList.add('on');
          setTimeout(() => save.classList.remove('on'), 900);
        } else {
          save.textContent = 'Save failed';
        }
      } catch {
        save.textContent = 'Save failed';
      }
      save.disabled = false;
    };
  } else {
    save.hidden = true;
  }
}

$('smallerBtn').onclick = () => changeSize(-1);
$('largerBtn').onclick = () => changeSize(1);
$('readerFont').onchange = () => { prefs.font = $('readerFont').value; applyPrefs(); savePrefs(); };
$('readerWidth').onchange = () => { prefs.width = $('readerWidth').value; applyPrefs(); savePrefs(); };
$('readerLine').onchange = () => { prefs.line = $('readerLine').value; applyPrefs(); savePrefs(); };
$('readerTheme').onchange = () => { prefs.theme = $('readerTheme').value; applyPrefs(); savePrefs(); };
readPrefs();
applyPrefs();
(async () => {
  try {
    const data = window.readerApi ? await window.readerApi.get() : null;
    if (!data || !data.ok || !data.article) {
      $('title').textContent = 'Reader';
      $('article').textContent = 'This article is not available.';
      return;
    }
    render(data);
  } catch {
    $('article').textContent = 'This article could not be loaded.';
  }
})();
