'use strict';
// Renders a Reader article using textContent only. Nothing from the source page is inserted as HTML.
const $ = (id) => document.getElementById(id);
const SIZE_MIN = 15;
const SIZE_MAX = 28;
const SIZE_KEY = 'wb-reader-size';
let size = 19;
let info = null;

function loadSize() {
  try {
    const v = parseInt(localStorage.getItem(SIZE_KEY) || '', 10);
    if (Number.isFinite(v)) size = Math.min(SIZE_MAX, Math.max(SIZE_MIN, v));
  } catch { /* storage may be unavailable on file:// */ }
  applySize();
}
function applySize() {
  document.documentElement.style.setProperty('--size', size + 'px');
  $('smallerBtn').disabled = size <= SIZE_MIN;
  $('largerBtn').disabled = size >= SIZE_MAX;
}
function changeSize(d) {
  size = Math.min(SIZE_MAX, Math.max(SIZE_MIN, size + d));
  applySize();
  try { localStorage.setItem(SIZE_KEY, String(size)); } catch { /* ignore */ }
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
loadSize();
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
