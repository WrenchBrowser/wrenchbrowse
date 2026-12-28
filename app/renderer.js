'use strict';
const $ = (id) => document.getElementById(id);
const APPEARANCE = window.WBAppearance;
const SECTIONS = ['bookmarks', 'history', 'downloads', 'saved', 'passwords', 'settings', 'about'];
let state = null;
let currentAppearance = APPEARANCE.appearanceDefaults();
let urlFocused = false;
let panelOpen = false;
let section = 'bookmarks';
let histTimer = null;
let pwEntries = [];
let saveAfterUnlock = false;
let tabSearchOpen = false;
let tabSearchSel = 0;
let savedRows = [];
let toastTimer = null;
let lastRenderedPrivate = false;

function activeTab() {
  return state ? state.tabs.find((t) => t.id === state.active) : null;
}
function toast(text) {
  const t = $('toast');
  t.textContent = text;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 2800);
}

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
function btn(label, onClick) {
  const b = el('button', '', label);
  b.onclick = onClick;
  return b;
}
function fmtBytes(n) {
  if (!(n > 0)) return '?';
  const u = ['B', 'KB', 'MB', 'GB'];
  let i = 0;
  while (n >= 1024 && i < 3) { n /= 1024; i++; }
  return n.toFixed(i ? 1 : 0) + ' ' + u[i];
}
function item(title, sub, onOpen, actions, cls) {
  const r = el('div', 'item' + (cls ? ' ' + cls : ''));
  const m = el('div', 'main');
  m.append(el('div', 't', title || sub), el('div', 'u', sub));
  if (onOpen) m.onclick = onOpen;
  r.append(m);
  for (const a of actions || []) r.append(a);
  return { row: r, sub: m.lastChild };
}
function emptyNote(parent, text) { parent.append(el('div', 'empty', text)); }

function renderTabs(s) {
  const tabsEl = $('tabs');
  tabsEl.textContent = '';
  for (const t of s.tabs) {
    const e = el('div', 'tab' + (t.id === s.active ? ' on' : '') + (t.sleeping ? ' zz' : '') + (t.private ? ' pv' : ''));
    if (t.private) e.title = 'Private tab — no history is saved, and cookies, cache and site data are wiped when the last private tab closes.';
    else if (t.sleeping) e.title = 'Sleeping to save memory. Click to wake it.';
    const x = el('b', '', '×');
    x.onclick = (ev) => { ev.stopPropagation(); window.api.closeTab(t.id); };
    e.onclick = () => window.api.selectTab(t.id);
    e.append(el('span', '', (t.loading ? '… ' : '') + (t.private ? '🕶 ' : '') + t.title), x);
    tabsEl.append(e);
  }
  tabsEl.append(btn('+', () => window.api.newTab()));
  const pv = btn('🕶', () => window.api.newPrivateTab());
  pv.className = 'pvadd';
  pv.title = 'New private tab (Ctrl+Shift+N)';
  pv.setAttribute('aria-label', 'New private tab');
  tabsEl.append(pv);
}

function renderBar(s) {
  const bm = $('bm');
  bm.textContent = '';
  bm.className = '';
  if (s.capture) {
    bm.className = 'prompt';
    const who = s.capture.username ? ` (${s.capture.username})` : '';
    bm.append(el('span', '', s.capture.signup ? `New account on ${s.capture.host}${who}. Save it?  ` : `Save password for ${s.capture.host}${who}?  `));
    bm.append(btn('Save', async () => {
      const r = await window.api.captureSave();
      if (r.ok) return;
      saveAfterUnlock = r.error === 'novault' || r.error === 'locked';
      openPanel('passwords');
      $('pwMsg').textContent = r.error === 'novault' ? 'Create a vault and your login will be saved right after.'
        : r.error === 'locked' ? 'Unlock the vault and your login will be saved right after.' : r.error;
    }));
    bm.append(btn('Not now', () => window.api.captureDismiss()));
    bm.append(btn('Never for this site', () => window.api.captureNever()));
    return;
  }
  if (!s.bookmarks.length) { bm.append(el('span', 'hint', 'Press ☆ to bookmark a page')); return; }
  for (const b of s.bookmarks) {
    const x = el('button', 'bmk', b.title);
    x.title = b.url;
    x.onclick = () => window.api.go(b.url);
    bm.append(x);
  }
}

function renderBookmarksList(s) {
  const list = $('bmList');
  list.textContent = '';
  if (!s.bookmarks.length) { emptyNote(list, 'No bookmarks yet.'); return; }
  for (const b of s.bookmarks) {
    list.append(item(b.title, b.url, () => window.api.go(b.url), [btn('Remove', () => window.api.removeBookmark(b.url))]).row);
  }
}

function renderDownloads(s) {
  const list = $('dList');
  list.textContent = '';
  if (!s.downloads.length) { emptyNote(list, 'No downloads yet.'); return; }
  for (const d of [...s.downloads].reverse()) {
    let status;
    if (d.state === 'progressing') {
      status = d.total > 0 ? `${Math.floor((d.received / d.total) * 100)}% of ${fmtBytes(d.total)}` : `${fmtBytes(d.received)} so far`;
    } else if (d.state === 'completed') status = 'Done · ' + fmtBytes(d.received);
    else status = d.state;
    const acts = d.canShow ? [btn('Show in folder', () => window.api.showDownload(d.id))] : [];
    list.append(item(d.name, status, null, acts).row);
  }
}

/* ---------- saved articles (Offline Reader) ---------- */
async function loadSaved() {
  const list = $('savedList');
  list.textContent = '';
  $('savedMsg').textContent = '';
  const cur = activeTab();
  if (cur && cur.private) {
    savedRows = [];
    emptyNote(list, 'Saved articles aren\'t available in private tabs.');
    return;
  }
  const rows = await window.api.readerList();
  savedRows = Array.isArray(rows) ? rows : [];
  if (section !== 'saved' || !panelOpen) return;
  if (!savedRows.length) {
    emptyNote(list, 'No saved articles yet. Open a page, choose 📖 Reader view, then Save offline.');
    return;
  }
  for (const a of savedRows) {
    const when = new Date(a.savedAt).toLocaleString();
    const sub = [a.site || a.url, 'Saved ' + when].filter(Boolean).join('  ·  ');
    const made = item(a.title || a.url, sub, async () => {
      const r = await window.api.readerOpen(a.id);
      if (!r || !r.ok) { $('savedMsg').textContent = (r && r.error) || 'Could not open that article.'; return; }
      closePanel();
    });
    let armed = false;
    const del = btn('Remove', async () => {
      if (!armed) {
        armed = true;
        del.textContent = 'Sure?';
        setTimeout(() => { armed = false; del.textContent = 'Remove'; }, 3000);
        return;
      }
      const r = await window.api.readerDelete(a.id);
      if (!r || !r.ok) { $('savedMsg').textContent = 'Could not remove that article.'; return; }
      loadSaved();
    });
    made.row.append(del);
    list.append(made.row);
  }
}

async function loadHistory() {
  const rows = await window.api.historyGet($('hq').value);
  const list = $('hList');
  list.textContent = '';
  if (!rows.length) { emptyNote(list, 'Nothing here.'); return; }
  for (const h of rows) {
    list.append(item(h.title, `${h.url}  ·  ${new Date(h.t).toLocaleString()}`, () => window.api.go(h.url)).row);
  }
}

/* ---------- passwords ---------- */
function pwView() {
  const v = state && state.vault;
  $('pwSetup').style.display = v && !v.exists ? 'block' : 'none';
  $('pwLocked').style.display = v && v.exists && !v.unlocked ? 'block' : 'none';
  $('pwMain').style.display = v && v.unlocked ? 'block' : 'none';
}
async function refreshPw() {
  pwView();
  if (!state || !state.vault.unlocked) return;
  const r = await window.api.pwList();
  if (!r.ok) { $('pwMsg').textContent = r.error; return; }
  pwEntries = r.entries;
  renderPwList();
}
function renderPwList() {
  const list = $('pwList');
  list.textContent = '';
  const q = $('pq').value.trim().toLowerCase();
  const rows = pwEntries.filter((e) => !q || `${e.title} ${e.url} ${e.username}`.toLowerCase().includes(q));
  if (!rows.length) { emptyNote(list, pwEntries.length ? 'No matches.' : 'No logins yet. Add one, or import a CSV from your old browser.'); return; }
  for (const e of rows) {
    const acts = [];
    if (e.match) acts.push(btn('Fill', async () => { const r = await window.api.pwFill(e.id); if (!r.ok) $('pwMsg').textContent = r.error; }));
    acts.push(btn('User', () => window.api.pwCopy(e.id, 'user').then(() => { $('pwMsg').textContent = 'Username copied.'; })));
    acts.push(btn('Pass', () => window.api.pwCopy(e.id, 'pass').then(() => { $('pwMsg').textContent = 'Password copied. The clipboard clears in 30 seconds.'; })));
    const made = item(e.title, `${e.username || '(no username)'} · ${e.url}`, null, acts, e.match ? 'match' : '');
    const showBtn = btn('Show', async () => {
      const r = await window.api.pwReveal(e.id);
      if (!r.ok) { $('pwMsg').textContent = r.error; return; }
      made.sub.textContent = r.password;
      setTimeout(() => { made.sub.textContent = `${e.username || '(no username)'} · ${e.url}`; }, 10000);
    });
    const editBtn = btn('Edit', async () => {
      const r = await window.api.pwGet(e.id);
      if (r.ok) openPwForm(r.entry); else $('pwMsg').textContent = r.error;
    });
    let armed = false;
    const delBtn = btn('Delete', async () => {
      if (!armed) { armed = true; delBtn.textContent = 'Sure?'; setTimeout(() => { armed = false; delBtn.textContent = 'Delete'; }, 3000); return; }
      const r = await window.api.pwDelete(e.id);
      if (!r.ok) $('pwMsg').textContent = r.error; else refreshPw();
    });
    made.row.append(showBtn, editBtn, delBtn);
    list.append(made.row);
  }
}
function openPwForm(e) {
  const x = e || {};
  $('pwForm').style.display = 'block';
  $('pwForm').dataset.id = x.id || '';
  $('pfUrl').value = x.url || '';
  $('pfTitle').value = x.title || '';
  $('pfUser').value = x.username || '';
  $('pfPass').value = x.password || '';
  $('pfPass').type = 'password';
  $('pfNotes').value = x.notes || '';
}
function closePwForm() {
  $('pwForm').style.display = 'none';
  for (const id of ['pfUrl', 'pfTitle', 'pfUser', 'pfPass', 'pfNotes']) $(id).value = '';
}

/* ---------- settings ---------- */
function applyAppearanceToChrome(a) {
  const norm = APPEARANCE.normalizeAppearance(a);
  APPEARANCE.apply(document.documentElement, norm);
  document.body.classList.toggle('nobm', !norm.bookmarksBar);
  return norm;
}
function syncAppearanceControls(a) {
  const norm = APPEARANCE.normalizeAppearance(a);
  $('theme').value = norm.theme;
  $('accentCustom').value = norm.accent;
  $('accentHex').textContent = norm.accent;
  for (const b of $('accentSwatches').children) b.classList.toggle('on', b.dataset.accent === norm.accent);
  $('optBookmarksBar').checked = norm.bookmarksBar;
  $('optClock').checked = norm.ntClock;
  $('optLinks').checked = norm.ntLinks;
  $('optReduceMotion').checked = norm.reduceMotion;
}
async function saveAppearance(patch, okMsg) {
  if (!state) return;
  currentAppearance = applyAppearanceToChrome(APPEARANCE.mergeAppearance(currentAppearance, patch));
  syncAppearanceControls(currentAppearance);
  const r = await window.api.setSettings(patch);
  $('appearanceMsg').textContent = r.ok ? (okMsg || 'Saved.') : (r.error || 'Could not save appearance.');
  if (!r.ok) {
    currentAppearance = applyAppearanceToChrome(state.settings);
    syncAppearanceControls(currentAppearance);
  }
}
function fillSettings() {
  if (!state) return;
  const sel = $('engine');
  sel.textContent = '';
  for (const e of state.engines) { const o = el('option', '', e.name); o.value = e.id; sel.append(o); }
  const c = el('option', '', 'Custom address'); c.value = 'custom'; sel.append(c);
  sel.value = state.settings.engine;
  $('customUrl').value = state.settings.custom;
  $('customWrap').style.display = sel.value === 'custom' ? 'block' : 'none';
  syncAppearanceControls(currentAppearance);
}

/* ---------- panel ---------- */
function showSection() {
  for (const b of document.querySelectorAll('#side button[data-sec]')) b.classList.toggle('on', b.dataset.sec === section);
  for (const s of document.querySelectorAll('.sec')) s.style.display = s.id === 'sec-' + section ? 'block' : 'none';
  if (section === 'history') loadHistory();
  if (section === 'saved') loadSaved();
  if (section === 'settings') fillSettings();
  if (section === 'passwords') refreshPw();
  if (state) { renderBookmarksList(state); renderDownloads(state); }
}
function openPanel(sec) {
  closeSuggest();
  if (SECTIONS.includes(sec)) section = sec;
  panelOpen = true;
  $('panel').style.display = 'flex';
  window.api.setOverlay(true);
  showSection();
}
function closePanel(notify) {
  panelOpen = false;
  $('panel').style.display = 'none';
  if (notify !== false) window.api.setOverlay(false);
}

function render(s) {
  const prevUnlocked = state && state.vault.unlocked;
  state = s;
  currentAppearance = applyAppearanceToChrome(s.settings);
  renderTabs(s);
  renderBar(s);
  const cur = s.tabs.find((t) => t.id === s.active);
  if (cur && !urlFocused) $('url').value = /^(data|file):/.test(cur.url) ? '' : cur.url;
  const priv = !!(cur && cur.private);
  if (priv !== lastRenderedPrivate) {
    lastRenderedPrivate = priv;
    if (panelOpen && section === 'saved') loadSaved();
  }
  document.body.classList.toggle('private', priv);
  $('privateBadge').hidden = !priv;
  $('url').placeholder = priv ? 'Search privately or enter address' : 'Search or enter address';
  document.title = priv ? 'Private — WrenchBrowse' : 'WrenchBrowse';
  $('back').disabled = !cur || !cur.canBack;
  $('fwd').disabled = !cur || !cur.canForward;
  $('star').textContent = s.bookmarked ? '★' : '☆';
  $('star').className = s.bookmarked ? 'on' : '';
  const rd = s.reader || { available: false, active: false };
  $('readerBtn').hidden = !rd.available;
  $('readerBtn').classList.toggle('on', !!rd.active);
  $('readerBtn').title = rd.active ? 'Reader view is on — click or press F9 for the original page' : 'Reader view (F9)';
  const zoomPct = s.zoom || 100;
  $('zoomBtn').hidden = zoomPct === 100;
  $('zoomBtn').textContent = zoomPct + '%';
  $('aboutVersion').textContent = s.version ? 'v' + s.version : '';
  if (tabSearchOpen) renderTabSearch();
  const busy = s.downloads.filter((d) => d.state === 'progressing').length;
  $('dlBtn').textContent = busy ? `⬇ ${busy}` : '⬇';
  $('dlBtn').className = busy ? 'busy' : '';
  if (panelOpen) {
    if (section === 'bookmarks') renderBookmarksList(s);
    if (section === 'downloads') renderDownloads(s);
    if (section === 'passwords') {
      if (prevUnlocked !== s.vault.unlocked) { if (!s.vault.unlocked) { pwEntries = []; closePwForm(); } refreshPw(); } else pwView();
    }
  }
}

/* ---------- wiring ---------- */
/* ---------- address bar suggestions ---------- */
const sug = { items: [], sel: 0, typed: '', inline: '', seq: 0 };
const urlRect = () => { const r = $('url').getBoundingClientRect(); return { x: r.left, y: r.bottom + 4, w: r.width }; };
function closeSuggest() {
  sug.seq++;
  sug.items = []; sug.sel = 0; sug.inline = '';
  window.api.suggestClose();
}
function restoreUrl() {
  const cur = state && state.tabs.find((t) => t.id === state.active);
  $('url').value = cur && !/^(data|file):/.test(cur.url) ? cur.url : '';
}
function showSel() {
  const u = $('url');
  const it = sug.items[sug.sel];
  if (sug.sel === 0) {
    u.value = sug.typed + sug.inline;
    if (sug.inline) u.setSelectionRange(sug.typed.length, u.value.length);
  } else if (it) {
    u.value = it.label;
    u.setSelectionRange(u.value.length, u.value.length);
  }
  window.api.suggestSelect(sug.sel);
}
$('url').addEventListener('input', async (e) => {
  const typed = $('url').value;
  const seq = ++sug.seq;
  if (!typed.trim()) { sug.items = []; window.api.suggestClose(); return; }
  const deleting = !!(e.inputType && e.inputType.startsWith('delete'));
  const r = await window.api.suggest(typed, !deleting, urlRect());
  if (seq !== sug.seq) return;
  sug.typed = typed; sug.items = r.items; sug.sel = 0; sug.inline = r.inline;
  if (r.inline && $('url').value === typed) {
    $('url').value = typed + r.inline;
    $('url').setSelectionRange(typed.length, typed.length + r.inline.length);
  }
});
$('url').onfocus = () => { urlFocused = true; if (!sug.items.length) $('url').select(); };
// A blur while this document has lost focus is not the user leaving the box (the dropdown view can
// briefly take focus). Real clicks on the page arrive from the main process as 'url:abandon'.
$('url').onblur = () => {
  if (!document.hasFocus()) return; // still editing: keep urlFocused so a refresh does not overwrite the text
  urlFocused = false;
  window.api.suggestBlur();
  restoreUrl();
};
$('url').onkeydown = (e) => {
  const n = sug.items.length;
  if (e.key === 'Enter') {
    e.preventDefault();
    const it = sug.items[sug.sel];
    if (sug.sel > 0 && it) { if (it.type === 'search') window.api.search(it.label); else window.api.go(it.url || it.label); }
    else window.api.go($('url').value);
    closeSuggest();
    $('url').blur();
  } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && n) {
    e.preventDefault();
    sug.sel = (sug.sel + (e.key === 'ArrowDown' ? 1 : n - 1)) % n;
    showSel();
  } else if (e.key === 'Escape') {
    e.preventDefault();
    if (n) { closeSuggest(); $('url').value = sug.typed; } else { $('url').blur(); }
  }
};
$('back').onclick = () => window.api.back();
$('fwd').onclick = () => window.api.forward();
$('rel').onclick = () => window.api.reload();
$('star').onclick = () => window.api.toggleBookmark();
$('readerBtn').onclick = () => window.api.toggleReader();
$('dlBtn').onclick = () => (panelOpen && section === 'downloads' ? closePanel() : openPanel('downloads'));
$('keyBtn').onclick = () => (panelOpen && section === 'passwords' ? closePanel() : openPanel('passwords'));
$('menu').onclick = () => (panelOpen ? closePanel() : openPanel('bookmarks'));
for (const b of document.querySelectorAll('#side button[data-sec]')) b.onclick = () => { section = b.dataset.sec; showSection(); };
$('donateBtn').onclick = () => window.api.openDonate();
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && panelOpen) closePanel(); });

$('hq').oninput = () => { clearTimeout(histTimer); histTimer = setTimeout(loadHistory, 150); };
$('hClear').onclick = async () => { await window.api.historyClear(); loadHistory(); };
$('bmExport').onclick = async () => {
  const r = await window.api.exportBookmarks();
  $('bmMsg').textContent = r.ok ? `Exported ${r.count} bookmarks.` : r.error;
};
$('bmImport').onclick = async () => {
  const r = await window.api.importBookmarks();
  $('bmMsg').textContent = r.ok ? `Imported ${r.added} new bookmarks.` : r.error;
};

$('pwCreate').onclick = async () => {
  const a = $('pwNew1').value;
  if (a !== $('pwNew2').value) { $('pwMsg').textContent = 'The two passwords do not match.'; return; }
  const r = await window.api.pwCreate(a);
  $('pwNew1').value = ''; $('pwNew2').value = '';
  $('pwMsg').textContent = r.ok ? 'Vault created and unlocked.' : r.error;
  if (r.ok) finishPendingSave();
};
async function finishPendingSave() {
  if (!saveAfterUnlock) return;
  saveAfterUnlock = false;
  const r = await window.api.captureSave();
  if (r.ok) $('pwMsg').textContent = 'Unlocked, and your new login is saved.';
}
async function doUnlock() {
  const r = await window.api.pwUnlock($('pwUnlockInput').value);
  $('pwUnlockInput').value = '';
  $('pwMsg').textContent = r.ok ? '' : r.error;
  if (r.ok) finishPendingSave();
}
$('pwUnlock').onclick = doUnlock;
$('pwUnlockInput').onkeydown = (e) => { if (e.key === 'Enter') doUnlock(); };
$('pwLock').onclick = () => window.api.pwLock();
$('pq').oninput = renderPwList;
$('pwAdd').onclick = () => openPwForm({});
$('pfCancel').onclick = closePwForm;
$('pfGen').onclick = async () => {
  const r = await window.api.pwGenerate({ length: 20 });
  if (r.ok) { $('pfPass').value = r.password; $('pfPass').type = 'text'; }
};
$('pfSave').onclick = async () => {
  const r = await window.api.pwSave({
    id: $('pwForm').dataset.id || undefined, url: $('pfUrl').value.trim(), title: $('pfTitle').value,
    username: $('pfUser').value, password: $('pfPass').value, notes: $('pfNotes').value,
  });
  if (!r.ok) { $('pwMsg').textContent = r.error; return; }
  $('pwMsg').textContent = 'Saved.';
  closePwForm();
  refreshPw();
};
$('pwImport').onclick = async () => {
  const r = await window.api.pwImport();
  if (!r.ok) { $('pwMsg').textContent = r.error; return; }
  $('pwMsg').textContent = `Imported ${r.added} logins (${r.dup} already there, ${r.skipped} skipped). The CSV you exported is plain text, so delete that file now.`;
  refreshPw();
};

$('theme').textContent = '';
for (const id of APPEARANCE.THEME_ORDER) {
  const o = el('option', '', APPEARANCE.THEMES[id].name);
  o.value = id;
  $('theme').append(o);
}
$('accentSwatches').textContent = '';
for (const c of APPEARANCE.ACCENTS) {
  const b = el('button', 'swatch');
  b.type = 'button';
  b.style.background = c.hex;
  b.dataset.accent = c.hex;
  b.title = c.name;
  b.setAttribute('aria-label', c.name + ' accent');
  b.onclick = () => saveAppearance({ accent: c.hex });
  $('accentSwatches').append(b);
}
$('theme').onchange = () => {
  const theme = $('theme').value;
  const def = APPEARANCE.THEMES[theme];
  if (def) saveAppearance({ theme, accent: def.accent });
};
$('accentCustom').onchange = () => saveAppearance({ accent: $('accentCustom').value });
$('optBookmarksBar').onchange = () => saveAppearance({ bookmarksBar: $('optBookmarksBar').checked });
$('optClock').onchange = () => saveAppearance({ ntClock: $('optClock').checked });
$('optLinks').onchange = () => saveAppearance({ ntLinks: $('optLinks').checked });
$('optReduceMotion').onchange = () => saveAppearance({ reduceMotion: $('optReduceMotion').checked });
$('resetAppearance').onclick = () => {
  const d = APPEARANCE.appearanceDefaults();
  saveAppearance({
    theme: d.theme, accent: d.accent, bookmarksBar: d.bookmarksBar,
    ntClock: d.ntClock, ntLinks: d.ntLinks, reduceMotion: d.reduceMotion,
  }, 'Appearance reset.');
};
$('engine').onchange = () => { $('customWrap').style.display = $('engine').value === 'custom' ? 'block' : 'none'; };
$('saveSearch').onclick = async () => {
  const r = await window.api.setSettings({ engine: $('engine').value, custom: $('customUrl').value });
  $('setMsg').textContent = r.ok ? 'Saved. New tabs and the address bar use it now.' : r.error;
};

$('zoomBtn').onclick = () => window.api.resetZoom();
$('openProject').onclick = () => window.api.openProject();

/* ---------- find in page ---------- */
const findInput = $('findInput');
findInput.addEventListener('input', () => {
  $('findCount').textContent = '';
  window.api.findSet(findInput.value);
});
findInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    if (findInput.value) window.api.findNext(e.shiftKey);
  } else if (e.key === 'Escape') {
    e.preventDefault();
    window.api.findClose();
  }
});
$('findNext').onclick = () => { if (findInput.value) window.api.findNext(false); };
$('findPrev').onclick = () => { if (findInput.value) window.api.findNext(true); };
$('findClose').onclick = () => window.api.findClose();
function openFindBar() {
  $('findbar').hidden = false;
  $('findCount').textContent = '';
  findInput.value = '';
  findInput.focus();
}
function focusFindBar() {
  $('findbar').hidden = false;
  findInput.focus();
  findInput.select();
}
function closeFindBar() {
  $('findbar').hidden = true;
  findInput.value = '';
  $('findCount').textContent = '';
}
function showFindResult(matches, active) {
  if ($('findbar').hidden) return;
  $('findCount').textContent = !findInput.value ? '' : matches > 0 ? `${active}/${matches}` : 'No matches';
}

/* ---------- quick tab switcher (Ctrl+Shift+A) ---------- */
const tsq = $('tsq');
function tabResults() {
  if (!state) return [];
  const terms = tsq.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return state.tabs.filter((t) => {
    const hay = `${t.title} ${t.url}`.toLowerCase();
    return terms.every((w) => hay.includes(w));
  });
}
function updateTabSearchSel() {
  const rows = [...$('tsList').querySelectorAll('.ts-row')];
  rows.forEach((r, i) => r.classList.toggle('sel', i === tabSearchSel));
  if (rows[tabSearchSel]) rows[tabSearchSel].scrollIntoView({ block: 'nearest' });
}
function renderTabSearch() {
  if (!tabSearchOpen || !state) return;
  const rows = tabResults();
  if (tabSearchSel >= rows.length) tabSearchSel = Math.max(0, rows.length - 1);
  const list = $('tsList');
  list.textContent = '';
  if (!rows.length) { list.append(el('div', 'ts-empty', 'No open tabs match.')); return; }
  rows.forEach((t, i) => {
    const r = el('div', 'ts-row' + (i === tabSearchSel ? ' sel' : ''));
    r.append(el('span', 'ts-title', (t.private ? '🕶 ' : '') + (t.title || 'New tab')), el('span', 'ts-url', t.url || ''));
    if (t.private) r.append(el('span', 'ts-tag', 'private'));
    if (t.id === state.active) r.append(el('span', 'ts-tag', 'current'));
    else if (t.sleeping) r.append(el('span', 'ts-tag', 'sleeping'));
    r.onmouseenter = () => { if (tabSearchSel !== i) { tabSearchSel = i; updateTabSearchSel(); } };
    r.onclick = () => window.api.selectTab(t.id);
    list.append(r);
  });
  updateTabSearchSel();
}
function openTabSearch() {
  tabSearchOpen = true;
  tabSearchSel = 0;
  tsq.value = '';
  $('tabSearch').hidden = false;
  closePanel(false);
  renderTabSearch();
  tsq.focus();
}
function hideTabSearch() {
  tabSearchOpen = false;
  $('tabSearch').hidden = true;
  tsq.value = '';
  $('tsList').textContent = '';
}
function closeTabSearch() {
  if (!tabSearchOpen) return;
  hideTabSearch();
  window.api.quickTabsClose();
}
tsq.addEventListener('input', () => { tabSearchSel = 0; renderTabSearch(); });
tsq.addEventListener('keydown', (e) => {
  const rows = tabResults();
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    if (rows.length) { tabSearchSel = (tabSearchSel + 1) % rows.length; updateTabSearchSel(); }
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    if (rows.length) { tabSearchSel = (tabSearchSel - 1 + rows.length) % rows.length; updateTabSearchSel(); }
  } else if (e.key === 'Enter') {
    e.preventDefault();
    const t = rows[tabSearchSel];
    if (t) window.api.selectTab(t.id);
  } else if (e.key === 'Escape') {
    e.preventDefault();
    closeTabSearch();
  }
});
$('tabSearch').addEventListener('mousedown', (e) => { if (e.target === $('tabSearch')) { e.preventDefault(); closeTabSearch(); } });

window.api.onCmd((c) => {
  if (c === 'suggest:done') { closeSuggest(); $('url').blur(); }
  else if (c === 'url:abandon') { if (urlFocused || sug.items.length) { closeSuggest(); $('url').blur(); urlFocused = false; restoreUrl(); } }
  else if (c === 'focus-url') $('url').focus();
  else if (c === 'panel:close') closePanel(false);
  else if (c.startsWith('panel:')) openPanel(c.slice(6));
  else if (c === 'find:open') openFindBar();
  else if (c === 'find:focus') focusFindBar();
  else if (c === 'find:closed') closeFindBar();
  else if (c === 'tabs:search') openTabSearch();
  else if (c === 'tabs:search-close') hideTabSearch();
  else if (c.startsWith('toast:')) toast(c.slice(6));
});
window.api.onFindResult((r) => showFindResult(r && r.matches, r && r.active));
window.api.onState(render);
window.api.getState().then(render);
