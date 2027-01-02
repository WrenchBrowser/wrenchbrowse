'use strict';
const $ = (id) => document.getElementById(id);
const APPEARANCE = window.WBAppearance;
const SECTIONS = ['bookmarks', 'history', 'downloads', 'saved', 'passwords', 'groups', 'settings', 'migrate', 'about'];
let state = null;
let currentAppearance = APPEARANCE.appearanceDefaults();
let urlFocused = false;
let panelOpen = false;
let section = 'bookmarks';
let histTimer = null;
let pwEntries = [];
let pwTag = '';
let pwUndoEntry = null;
let pwUndoTimer = null;
let pwPendingKey = '';
let pwPendingReason = '';
let pwRecoveryOpen = false;
let saveAfterUnlock = false;
let tabSearchOpen = false;
let tabSearchSel = 0;
let savedRows = [];
let toastTimer = null;
let lastRenderedPrivate = false;
let wizardOpen = false;
let wizardDismissed = false;
let csvGuideOpen = false;
let genLast = '';
let clearAllArmed = false;
let clearAllTimer = null;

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

/* ---------- tabs + tab groups ---------- */
function renderTabs(s) {
  const tabsEl = $('tabs');
  tabsEl.textContent = '';
  const vertical = s.settings.tabsLayout === 'vertical';
  const groupMap = new Map((s.groups || []).map((g) => [g.id, g]));
  const addTab = (t) => {
    const grp = t.groupId ? groupMap.get(t.groupId) : null;
    const e = el('div', 'tab' + (t.id === s.active ? ' on' : '') + (t.sleeping ? ' zz' : '') + (t.private ? ' pv' : '') + (grp ? ' grouped' : ''));
    if (grp) e.style.setProperty('--grp', grp.color);
    const base = (t.private ? 'Private tab — no history is saved, and cookies, cache and site data are wiped when the last private tab closes.' : (t.sleeping ? 'Sleeping to save memory. Click to wake it.' : ''));
    e.title = (grp ? `Group: ${grp.name}. ` : '') + (base || t.url || '');
    const x = el('b', '', '×');
    x.onclick = (ev) => { ev.stopPropagation(); window.api.closeTab(t.id); };
    e.onclick = () => window.api.selectTab(t.id);
    e.append(el('span', '', (t.loading ? '… ' : '') + (t.private ? '🕶 ' : '') + t.title), x);
    tabsEl.append(e);
  };
  const addGroupHead = (g, count) => {
    const h = el('button', vertical ? 'grp-head' : 'grp-chip', `${g.collapsed ? '▸' : '▾'} ${g.name} (${count})`);
    h.type = 'button';
    h.style.setProperty('--grp', g.color);
    h.title = `Group: ${g.name} — click to ${g.collapsed ? 'expand' : 'collapse'}`;
    h.onclick = () => window.api.updateGroup(g.id, { collapsed: !g.collapsed });
    tabsEl.append(h);
  };
  // Ungrouped tabs first, then one labelled run per group in the order the groups were created.
  for (const t of s.tabs) {
    if (!t.groupId || !groupMap.has(t.groupId)) addTab(t);
  }
  for (const g of s.groups || []) {
    const members = s.tabs.filter((t) => t.groupId === g.id);
    if (!members.length) continue;
    addGroupHead(g, members.length);
    if (!g.collapsed) for (const t of members) addTab(t);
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

/* ---------- passwords vault ---------- */
function pwView() {
  const v = (state && state.vault) || { exists: false, unlocked: false };
  const showKey = !!pwPendingKey && !!v.unlocked;
  $('pwSetup').style.display = !v.exists && !showKey ? 'block' : 'none';
  $('pwLocked').style.display = v.exists && !v.unlocked && !pwRecoveryOpen && !showKey ? 'block' : 'none';
  $('pwRecovery').hidden = !(v.exists && !v.unlocked && pwRecoveryOpen);
  $('pwKeyPanel').hidden = !showKey;
  $('pwMain').style.display = v.exists && v.unlocked && !showKey ? 'block' : 'none';
  $('pwQuickWrap').hidden = !v.quickUnlockEnabled;
  if (state && state.vault && state.vault.exists) {
    $('pwRegenBtn').textContent = v.hasRecovery ? 'Generate a new recovery key (replaces the old one)' : 'Create a recovery key';
  }
  if (showKey) {
    $('pwKeyText').textContent = pwPendingKey;
    $('pwKeyReason').textContent = pwPendingReason || 'This is the only time it will be shown.';
    const ack = $('pwKeyAck');
    $('pwKeyContinue').disabled = !ack.checked;
  }
  const quick = $('pwQuickToggle');
  if (quick && state && state.vault) {
    quick.checked = !!v.quickUnlockEnabled;
    quick.disabled = !v.quickUnlockAvailable;
    $('pwQuickHint').textContent = v.quickUnlockAvailable
      ? 'Stores a random vault key encrypted by this device\'s OS credential store (Windows DPAPI, macOS Keychain, or Linux libsecret/kwallet). Your master password is never stored. Anyone who can use your OS account can unlock the vault.'
      : 'Not available: this system has no secure OS keychain that WrenchBrowse can use, so quick unlock stays off.';
  }
}
function clearPendingKey() {
  pwPendingKey = '';
  pwPendingReason = '';
  const ack = $('pwKeyAck');
  if (ack) ack.checked = false;
  const t = $('pwKeyText');
  if (t) t.textContent = '';
  const m = $('pwKeyMsg');
  if (m) m.textContent = '';
}
function pwMsg(text, ok) {
  const m = $('pwMsg');
  m.textContent = text || '';
  m.className = 'msg' + (ok ? ' ok' : '');
}
async function refreshPw() {
  pwView();
  if (!state || !state.vault.unlocked) return;
  const r = await window.api.pwList();
  if (!r.ok) { pwMsg(r.error); return; }
  pwEntries = r.entries;
  renderPwTags();
  renderPwList();
}
function renderPwTags() {
  const box = $('pwTags');
  box.textContent = '';
  const counts = new Map();
  for (const e of pwEntries) for (const tag of e.tags || []) counts.set(tag, (counts.get(tag) || 0) + 1);
  if (pwTag && !counts.has(pwTag)) pwTag = '';
  if (!counts.size) return;
  const mk = (label, tag, n) => {
    const b = btn(`${label}${n !== undefined ? ` (${n})` : ''}`, () => { pwTag = tag; renderPwTags(); renderPwList(); });
    b.type = 'button';
    b.className = 'chip' + (pwTag === tag ? ' on' : '');
    return b;
  };
  box.append(mk('All logins', '', pwEntries.length));
  for (const [tag, n] of [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0]))) box.append(mk(tag, tag, n));
}
function renderPwList() {
  const list = $('pwList');
  list.textContent = '';
  const q = $('pq').value.trim().toLowerCase();
  const favOnly = $('pwFavOnly').checked;
  const rows = pwEntries.filter((e) => {
    if (favOnly && !e.favorite) return false;
    if (pwTag && !(e.tags || []).includes(pwTag)) return false;
    if (!q) return true;
    return `${e.title} ${e.url} ${e.username} ${(e.tags || []).join(' ')}`.toLowerCase().includes(q);
  });
  const sort = $('pwSort').value;
  rows.sort((a, b) => {
    if (sort === 'recent') return (b.updated || 0) - (a.updated || 0);
    if (sort === 'site') return String(a.url).localeCompare(String(b.url)) || String(a.title).localeCompare(String(b.title));
    return String(a.title || a.url).localeCompare(String(b.title || b.url));
  });
  if (!rows.length) {
    emptyNote(list, pwEntries.length ? 'No matches.' : 'No logins yet. Add one, generate a strong password, or import a CSV from your old browser.');
    return;
  }
  for (const e of rows) {
    const subline = `${e.username || '(no username)'} · ${e.url}`;
    const made = item(e.title || e.url, subline, null, [], e.match ? 'match' : '');
    const titleEl = made.row.querySelector('.t');
    for (const tag of e.tags || []) titleEl.append(el('span', 'tagchip', tag));

    const star = btn(e.favorite ? '★' : '☆', async () => {
      const r = await window.api.pwSave({ id: e.id, favorite: !e.favorite });
      if (!r.ok) { pwMsg(r.error); return; }
      refreshPw();
    });
    star.type = 'button';
    star.className = 'fav';
    star.title = e.favorite ? 'Remove from favorites' : 'Mark as favorite';
    star.setAttribute('aria-label', star.title);
    made.row.insertBefore(star, made.row.firstChild);

    const acts = el('div', 'item-actions');
    if (e.match) acts.append(btn('Fill', async () => { const r = await window.api.pwFill(e.id); if (!r.ok) pwMsg(r.error); }));
    acts.append(btn('Copy user', async () => {
      const r = await window.api.pwCopy(e.id, 'user');
      pwMsg(r.ok ? 'Username copied.' : r.error, r.ok);
    }));
    acts.append(btn('Copy pass', async () => {
      const r = await window.api.pwCopy(e.id, 'pass');
      pwMsg(r.ok ? 'Password copied. The clipboard clears in 30 seconds.' : r.error, r.ok);
    }));

    let shown = false;
    let hideTimer = null;
    const showBtn = btn('Show', async () => {
      if (shown) {
        shown = false; showBtn.textContent = 'Show'; clearTimeout(hideTimer);
        made.sub.textContent = subline;
        return;
      }
      const r = await window.api.pwReveal(e.id);
      if (!r.ok) { pwMsg(r.error); return; }
      shown = true; showBtn.textContent = 'Hide';
      made.sub.textContent = `${e.username || '(no username)'} · ${r.password}`;
      clearTimeout(hideTimer);
      hideTimer = setTimeout(() => { shown = false; showBtn.textContent = 'Show'; made.sub.textContent = subline; }, 15000);
    });
    acts.append(showBtn);

    acts.append(btn('Edit', async () => {
      const r = await window.api.pwGet(e.id);
      if (r.ok) { openPwForm(r.entry); $('pwForm').scrollIntoView({ block: 'nearest' }); }
      else pwMsg(r.error);
    }));

    let armed = false;
    let armTimer = null;
    const delBtn = btn('Delete', async () => {
      if (!armed) {
        armed = true; delBtn.textContent = 'Sure?';
        clearTimeout(armTimer);
        armTimer = setTimeout(() => { armed = false; delBtn.textContent = 'Delete'; }, 3000);
        return;
      }
      clearTimeout(armTimer);
      const r = await window.api.pwDelete(e.id);
      if (!r.ok) { pwMsg(r.error); return; }
      if (r.entry) showPwUndo(r.entry);
      pwMsg('');
      refreshPw();
    });
    acts.append(delBtn);
    made.row.append(acts);
    list.append(made.row);
  }
}
function showPwUndo(entry) {
  clearTimeout(pwUndoTimer);
  pwUndoEntry = entry;
  $('pwUndoText').textContent = `Deleted “${entry.title || entry.url}”.`;
  $('pwUndoWrap').hidden = false;
  pwUndoTimer = setTimeout(hidePwUndo, 15000);
}
function hidePwUndo() {
  clearTimeout(pwUndoTimer);
  pwUndoTimer = null;
  pwUndoEntry = null;
  const w = $('pwUndoWrap');
  if (w) w.hidden = true;
}
function renderPfHistory(hist) {
  const wrap = $('pfHistoryWrap');
  const box = $('pfHistory');
  box.textContent = '';
  if (!hist || !hist.length) { wrap.hidden = true; return; }
  wrap.hidden = false;
  const entries = hist.filter((h) => h && h.password).slice().reverse();
  if (!entries.length) { wrap.hidden = true; return; }
  for (const h of entries) {
    const row = el('div', '', `${new Date(h.changedAt || Date.now()).toLocaleString()} — `);
    const pw = el('span', 'mono', '••••••••');
    let vis = false;
    const b = btn('Show', () => { vis = !vis; pw.textContent = vis ? h.password : '••••••••'; b.textContent = vis ? 'Hide' : 'Show'; });
    b.style.height = '22px'; b.style.padding = '0 6px'; b.style.marginLeft = '4px'; b.style.fontSize = '11.5px';
    row.append(pw, b);
    box.append(row);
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
  $('pfTags').value = (x.tags || []).join(', ');
  $('pfUrls').value = (x.urls || []).join('\n');
  $('pfFav').checked = !!x.favorite;
  $('pfNotes').value = x.notes || '';
  renderPfHistory(x.passwordHistory || []);
}
function closePwForm() {
  $('pwForm').style.display = 'none';
  $('pwForm').dataset.id = '';
  for (const id of ['pfUrl', 'pfTitle', 'pfUser', 'pfPass', 'pfTags', 'pfUrls', 'pfNotes']) $(id).value = '';
  $('pfFav').checked = false;
  $('pfHistoryWrap').hidden = true;
  $('pfHistory').textContent = '';
}
function setGenOpen(open) {
  $('pwGen').style.display = open ? 'block' : 'none';
  if (open) {
    syncGenMode();
    runGen();
  }
}
function syncGenMode() {
  const pass = $('genMode').value === 'passphrase';
  $('genRandomOpts').hidden = pass;
  $('genPhraseOpts').hidden = !pass;
}
function genOpts() {
  if ($('genMode').value === 'passphrase') {
    return { mode: 'passphrase', words: Number($('genWords').value), separator: $('genSep').value, capitalize: $('genCap').checked };
  }
  return {
    mode: 'random', length: Number($('genLen').value),
    lowercase: $('genLower').checked, uppercase: $('genUpper').checked,
    numbers: $('genNum').checked, symbols: $('genSym').checked,
    excludeAmbiguous: $('genAmb').checked,
  };
}
async function runGen() {
  const r = await window.api.pwGenerate(genOpts());
  if (!r.ok) { $('genOut').value = ''; genLast = ''; $('genStrengthLabel').textContent = r.error || 'Could not generate a password.'; $('genStrengthBar').style.width = '0%'; return; }
  genLast = r.password;
  $('genOut').value = r.password;
  const st = r.strength || { score: 0, label: 'Very weak', bits: 0 };
  $('genStrengthBar').style.width = [12, 30, 52, 76, 100][Math.max(0, Math.min(4, st.score))] + '%';
  $('genStrengthLabel').textContent = `${st.label} · about ${st.bits} bits of entropy`;
}

/* ---------- settings ---------- */
function applyAppearanceToChrome(a) {
  const norm = APPEARANCE.normalizeAppearance(a);
  APPEARANCE.apply(document.documentElement, norm);
  document.body.classList.toggle('nobm', !norm.bookmarksBar);
  return norm;
}
function applyLayout(st) {
  const compact = st.compact === true;
  const vertical = st.tabsLayout === 'vertical';
  document.body.classList.toggle('compact', compact);
  document.body.classList.toggle('vertical', vertical);
  const root = document.documentElement.style;
  root.setProperty('--tabs-h', (compact ? 28 : 40) + 'px');
  root.setProperty('--bar-h', (compact ? 36 : 48) + 'px');
  root.setProperty('--bm-h', (compact ? 26 : 32) + 'px');
  root.setProperty('--rail-w', (compact ? 156 : 180) + 'px');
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

  const st = state.settings;
  $('tabsLayout').value = st.tabsLayout === 'vertical' ? 'vertical' : 'horizontal';
  $('optCompact').checked = st.compact === true;
  $('optMemorySaver').checked = st.memorySaver !== false;
  $('memoryMinutes').value = String(st.memorySaverMinutes || 5);
  $('memWrap').hidden = st.memorySaver === false;
  $('ntBackground').value = st.ntBackground || 'theme';
  $('ntDensity').value = st.ntDensity || 'comfortable';
  $('optNtMinimal').checked = st.ntMinimal === true;
  $('optBlockThirdParty').checked = st.blockThirdPartyCookies === true;
  $('optClearOnClose').checked = st.clearOnClose === true;
  $('closeAllowlist').value = (st.closeAllowlist || []).join('\n');
}

/* ---------- cookies & site data ---------- */
async function loadSites() {
  const list = $('siteDataList');
  const r = await window.api.privacyStatus();
  list.textContent = '';
  if (!r || !r.ok) { emptyNote(list, 'Could not read stored cookies.'); return; }
  if (!r.domains || !r.domains.length) { emptyNote(list, 'No cookies stored on this PC right now.'); return; }
  for (const d of r.domains) {
    const row = el('div', 'site-row');
    const left = el('div');
    left.append(el('span', 'host', d.domain), el('span', 'cnt', `${d.count} cookie${d.count === 1 ? '' : 's'}`));
    left.style.minWidth = '0';
    const clear = btn('Clear', async () => {
      const res = await window.api.clearSiteData(d.domain);
      if (!res.ok) { $('privacyMsg').textContent = res.error || 'Could not clear that site.'; return; }
      $('privacyMsg').textContent = `Cleared cookies and site data for ${d.domain}.`;
      loadSites();
    });
    clear.type = 'button';
    row.append(left, clear);
    list.append(row);
  }
}
function resetClearAllButton() {
  clearAllArmed = false;
  clearTimeout(clearAllTimer);
  $('clearAllCookies').textContent = 'Clear all cookies & site data now';
}

/* ---------- tab groups panel ---------- */
function renderGroups() {
  if (!state) return;
  const groups = state.groups || [];
  const list = $('grpList');
  list.textContent = '';
  if (!groups.length) emptyNote(list, 'No groups yet. Create one above, then assign tabs to it below.');
  const colors = ['#8b5cf6', '#3b82f6', '#22c55e', '#f59e0b', '#ef4444', '#ec4899', '#14b8a6', '#64748b'];
  const colorNames = { '#8b5cf6': 'Violet', '#3b82f6': 'Blue', '#22c55e': 'Green', '#f59e0b': 'Amber', '#ef4444': 'Red', '#ec4899': 'Pink', '#14b8a6': 'Teal', '#64748b': 'Slate' };
  for (const g of groups) {
    const row = el('div', 'grp-row');
    const pill = el('span', 'bar-pill');
    pill.style.background = g.color;
    const name = el('input');
    name.type = 'text'; name.value = g.name; name.maxLength = 40; name.spellcheck = false;
    name.setAttribute('aria-label', 'Group name');
    name.onchange = async () => {
      const r = await window.api.updateGroup(g.id, { name: name.value });
      if (!r.ok) $('grpMsg').textContent = r.error || 'Could not rename group.';
    };
    const col = el('select');
    col.setAttribute('aria-label', 'Group color');
    for (const c of colors) { const o = el('option', '', colorNames[c] || c); o.value = c; col.append(o); }
    col.value = g.color;
    col.onchange = async () => {
      const r = await window.api.updateGroup(g.id, { color: col.value });
      if (!r.ok) $('grpMsg').textContent = r.error || 'Could not change color.';
    };
    const count = state.tabs.filter((t) => t.groupId === g.id).length;
    const toggle = btn(g.collapsed ? 'Expand' : 'Collapse', async () => {
      const r = await window.api.updateGroup(g.id, { collapsed: !g.collapsed });
      if (!r.ok) $('grpMsg').textContent = r.error || 'Could not update group.';
    });
    toggle.type = 'button';
    let armed = false;
    let armTimer = null;
    const del = btn('Delete group', async () => {
      if (!armed) {
        armed = true; del.textContent = 'Sure? Tabs stay open';
        clearTimeout(armTimer);
        armTimer = setTimeout(() => { armed = false; del.textContent = 'Delete group'; }, 3500);
        return;
      }
      clearTimeout(armTimer);
      const r = await window.api.deleteGroup(g.id);
      if (!r.ok) $('grpMsg').textContent = r.error || 'Could not delete group.';
      else $('grpMsg').textContent = 'Group deleted. Its tabs are still open.';
    });
    del.type = 'button';
    del.className = 'danger';
    row.append(pill, name, el('span', 'small', `${count} tab${count === 1 ? '' : 's'}`), col, toggle, del);
    list.append(row);
  }
  const tabList = $('grpTabList');
  tabList.textContent = '';
  if (!state.tabs.length) { emptyNote(tabList, 'No open tabs.'); return; }
  for (const t of state.tabs) {
    const row = el('div', 'site-row');
    const left = el('div');
    left.style.minWidth = '0';
    left.append(el('span', 'host', (t.private ? '🕶 ' : '') + (t.title || 'New tab')), el('span', 'cnt', t.url || ''));
    const sel = el('select');
    sel.setAttribute('aria-label', `Group for ${t.title || 'tab'}`);
    const none = el('option', '', 'No group'); none.value = ''; sel.append(none);
    for (const g of groups) { const o = el('option', '', g.name); o.value = g.id; sel.append(o); }
    sel.value = t.groupId && groups.some((g) => g.id === t.groupId) ? t.groupId : '';
    sel.onchange = async () => {
      const r = await window.api.setTabGroup(t.id, sel.value);
      if (!r.ok) $('grpMsg').textContent = r.error || 'Could not move tab.';
    };
    row.append(left, sel);
    tabList.append(row);
  }
}

/* ---------- Switch to WrenchBrowse (migration) ---------- */
async function scanProfilesInto(listEl, msgEl, getOpts) {
  msgEl.textContent = 'Scanning this PC for browser profiles…';
  listEl.textContent = '';
  const r = await window.api.migrateScan();
  if (!r || !r.ok) { msgEl.textContent = 'Could not scan browser profiles on this PC.'; return; }
  const profiles = r.profiles || [];
  const manual = r.manual || [];
  if (!profiles.length && !manual.length) {
    msgEl.textContent = 'No other browser profiles were found on this PC.';
    emptyNote(listEl, 'Nothing to import automatically. You can still import a bookmarks HTML or JSON file.');
    return;
  }
  msgEl.textContent = profiles.length ? `Found ${profiles.length} browser profile${profiles.length === 1 ? '' : 's'} on this PC. Nothing leaves this PC.` : 'No Chromium-based profiles were found on this PC.';
  for (const p of profiles) {
    const row = el('div', 'wiz-profile');
    const left = el('div');
    left.style.minWidth = '0';
    left.append(el('strong', '', `${p.browser} — ${p.profile}`));
    const parts = [`${p.bookmarks} bookmark${p.bookmarks === 1 ? '' : 's'}`, `${p.history} history entr${p.history === 1 ? 'y' : 'ies'}`];
    if (p.hasPasswords) parts.push('passwords: use Export passwords');
    left.append(el('div', 'u', parts.join(' · ')));
    if (p.hasPasswords && p.passwordHint) left.append(el('div', 'u', p.passwordHint));
    const b = btn('Import', async () => {
      const o = getOpts();
      if (!o.bookmarks && !o.history && !o.settings) { msgEl.textContent = 'Tick at least one thing to import.'; return; }
      b.disabled = true;
      const res = await window.api.migrateImport(p.id, o);
      b.disabled = false;
      if (!res || !res.ok) { msgEl.textContent = (res && res.error) || 'Import failed.'; return; }
      const bits = [];
      if (o.bookmarks) bits.push(`${res.bookmarks} new bookmarks (${res.bookmarksDup} already there)`);
      if (o.history) bits.push(`${res.history} new history entries (${res.historyDup} already there)`);
      if (o.settings) {
        const keys = Object.keys(res.applied || {});
        bits.push(keys.length ? `preferences applied: ${keys.join(', ')}` : 'preferences: nothing recognised to apply');
      }
      msgEl.textContent = `Imported from ${p.browser} (${p.profile}): ${bits.join('; ')}. You can run this again anytime; duplicates are skipped.`;
    });
    b.type = 'button';
    row.append(left, b);
    listEl.append(row);
  }
  for (const m of manual) {
    const note = el('div', 'note');
    note.append(el('strong', '', `${m.name}: `), document.createTextNode(m.hint || ''));
    listEl.append(note);
  }
}
function sectionMigrateOpts() { return { bookmarks: true, history: true, settings: true }; }
function wizardOpts() {
  return { bookmarks: $('wizOptBookmarks').checked, history: $('wizOptHistory').checked, settings: $('wizOptSettings').checked };
}

/* ---------- panel + wizard overlay ---------- */
function syncOverlay() {
  window.api.setOverlay(!!(panelOpen || wizardOpen || tabSearchOpen || csvGuideOpen));
}
function showCsvGuide() {
  csvGuideOpen = true;
  $('csvGuide').hidden = false;
  syncOverlay();
  $('csvGuideClose').focus();
}
function closeCsvGuide() {
  if (!csvGuideOpen) return;
  csvGuideOpen = false;
  $('csvGuide').hidden = true;
  syncOverlay();
}
function showWizard() {
  wizardOpen = true;
  wizardDismissed = false;
  $('wizard').hidden = false;
  $('wizList').textContent = '';
  $('wizMsg').textContent = '';
  syncOverlay();
  // Scan right away so Brave (or any other browser on this PC) is offered as the first-launch import option.
  setTimeout(() => {
    if (!wizardOpen) return;
    scanProfilesInto($('wizList'), $('wizMsg'), wizardOpts);
  }, 60);
}
async function finishWizard() {
  if (!wizardOpen) return;
  wizardOpen = false;
  wizardDismissed = true;
  $('wizard').hidden = true;
  syncOverlay();
  try { await window.api.finishOnboarding(); } catch { /* keep browsing */ }
}
function showSection() {
  for (const b of document.querySelectorAll('#side button[data-sec]')) b.classList.toggle('on', b.dataset.sec === section);
  for (const s of document.querySelectorAll('.sec')) s.style.display = s.id === 'sec-' + section ? 'block' : 'none';
  if (section === 'history') loadHistory();
  if (section === 'saved') loadSaved();
  if (section === 'settings') { fillSettings(); loadSites(); }
  if (section === 'passwords') { pwView(); refreshPw(); }
  if (section === 'groups') renderGroups();
  if (state) { renderBookmarksList(state); renderDownloads(state); }
}
function openPanel(sec) {
  closeSuggest();
  if (SECTIONS.includes(sec)) section = sec;
  panelOpen = true;
  $('panel').style.display = 'flex';
  syncOverlay();
  showSection();
}
function closePanel(notify) {
  panelOpen = false;
  $('panel').style.display = 'none';
  if (notify !== false) syncOverlay();
}

function render(s) {
  if (!s) return;
  const prevUnlocked = state && state.vault.unlocked;
  state = s;
  currentAppearance = applyAppearanceToChrome(s.settings);
  applyLayout(s.settings);
  if (s.settings.onboarded === false && !wizardOpen && !wizardDismissed) showWizard();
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
    if (section === 'groups') renderGroups();
    if (section === 'passwords') {
      if (prevUnlocked !== s.vault.unlocked) {
        if (!s.vault.unlocked) {
          pwEntries = []; pwTag = '';
          closePwForm(); hidePwUndo(); clearPendingKey();
          if (prevUnlocked === true) pwMsg('');
        }
        refreshPw();
      } else pwView();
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
$('arcadeBtn').onclick = () => window.api.openArcade();
$('donateBtn').onclick = () => window.api.openDonate();
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (csvGuideOpen) { closeCsvGuide(); return; }
  if (wizardOpen) { finishWizard(); return; }
  if (panelOpen) closePanel();
});

$('hq').oninput = () => { clearTimeout(histTimer); histTimer = setTimeout(loadHistory, 150); };
$('hClear').onclick = async () => { await window.api.historyClear(); loadHistory(); };
$('bmExport').onclick = async () => {
  const r = await window.api.exportBookmarks();
  $('bmMsg').textContent = r.ok ? `Exported ${r.count} bookmarks.` : r.error;
};
$('bmImport').onclick = async () => {
  const r = await window.api.importBookmarks();
  $('bmMsg').textContent = r.ok ? `Imported ${r.added} new bookmarks (${r.dup || 0} already there).` : r.error;
};

/* ---------- vault: setup, unlock, recovery, key panel ---------- */
function optimisticVault(patch) { if (state && state.vault) Object.assign(state.vault, patch); }
$('pwCreate').onclick = async () => {
  const a = $('pwNew1').value;
  if (a.length < 8) { pwMsg('Master password needs at least 8 characters.'); return; }
  if (a !== $('pwNew2').value) { pwMsg('The two passwords do not match.'); return; }
  const r = await window.api.pwCreate(a);
  $('pwNew1').value = ''; $('pwNew2').value = '';
  if (!r.ok) { pwMsg(r.error); return; }
  pwMsg('');
  optimisticVault({ exists: true, unlocked: true, hasRecovery: true, quickUnlockEnabled: false });
  pwRecoveryOpen = false;
  pwPendingKey = r.recoveryKey || '';
  pwPendingReason = 'This recovery key was just created for your new vault.';
  $('pwKeyAck').checked = false;
  pwView();
  refreshPw();
  finishPendingSave();
};
async function finishPendingSave() {
  if (!saveAfterUnlock) return;
  saveAfterUnlock = false;
  const r = await window.api.captureSave();
  if (r.ok) pwMsg('Unlocked, and your new login is saved.', true);
}
async function doUnlock() {
  const master = $('pwUnlockInput').value;
  if (!master) { pwMsg('Enter your master password.'); return; }
  const r = await window.api.pwUnlock(master);
  $('pwUnlockInput').value = '';
  if (!r.ok) { pwMsg(r.error); return; }
  pwMsg('');
  const hadRecovery = !!state.vault.hasRecovery;
  optimisticVault({ unlocked: true });
  pwRecoveryOpen = false;
  pwView();
  refreshPw();
  if (!hadRecovery) pwMsg('Unlocked. This vault has no recovery key yet — open Vault settings and create one so a forgotten master password can be recovered.', true);
  finishPendingSave();
}
$('pwUnlock').onclick = doUnlock;
$('pwUnlockInput').onkeydown = (e) => { if (e.key === 'Enter') doUnlock(); };
$('pwQuickUnlock').onclick = async () => {
  const r = await window.api.pwQuickUnlock();
  if (!r.ok) { pwMsg(r.error); optimisticVault({ quickUnlockEnabled: false }); pwView(); return; }
  pwMsg('');
  optimisticVault({ unlocked: true });
  pwRecoveryOpen = false;
  pwView();
  refreshPw();
  finishPendingSave();
};
$('pwForgot').onclick = () => {
  pwRecoveryOpen = true;
  pwMsg('');
  for (const id of ['pwRecKey', 'pwRecNew1', 'pwRecNew2', 'pwResetConfirm']) $(id).value = '';
  $('pwResetBtn').disabled = true;
  pwView();
  $('pwRecKey').focus();
};
$('pwRecoveryBack').onclick = () => {
  pwRecoveryOpen = false;
  for (const id of ['pwRecKey', 'pwRecNew1', 'pwRecNew2', 'pwResetConfirm']) $(id).value = '';
  $('pwResetBtn').disabled = true;
  pwView();
};
$('pwResetConfirm').addEventListener('input', () => {
  $('pwResetBtn').disabled = $('pwResetConfirm').value.trim() !== 'RESET';
});
$('pwRecoverBtn').onclick = async () => {
  const key = $('pwRecKey').value.trim();
  const n1 = $('pwRecNew1').value;
  const n2 = $('pwRecNew2').value;
  if (!key) { pwMsg('Enter the recovery key you saved when the vault was created.'); return; }
  if (n1.length < 8) { pwMsg('New master password needs at least 8 characters.'); return; }
  if (n1 !== n2) { pwMsg('The two new passwords do not match.'); return; }
  const r = await window.api.pwRecover(key, n1);
  for (const id of ['pwRecKey', 'pwRecNew1', 'pwRecNew2']) $(id).value = '';
  if (!r.ok) { pwMsg(r.error); return; }
  pwMsg('');
  optimisticVault({ exists: true, unlocked: true, hasRecovery: true });
  pwRecoveryOpen = false;
  pwPendingKey = r.recoveryKey || '';
  pwPendingReason = 'Your vault was recovered. Your old recovery key no longer works; this is your new one.';
  $('pwKeyAck').checked = false;
  pwView();
  refreshPw();
  finishPendingSave();
};
$('pwResetBtn').onclick = async () => {
  const confirmText = $('pwResetConfirm').value.trim();
  if (confirmText !== 'RESET') return;
  const r = await window.api.pwReset(confirmText);
  $('pwResetConfirm').value = '';
  $('pwResetBtn').disabled = true;
  if (!r.ok) { pwMsg(r.error); return; }
  clearPendingKey();
  pwRecoveryOpen = false;
  pwEntries = []; pwTag = '';
  closePwForm(); hidePwUndo();
  optimisticVault({ exists: false, unlocked: false, hasRecovery: false, quickUnlockEnabled: false });
  pwMsg('Vault erased. Every saved login was deleted from this PC. Your bookmarks, history and settings were not touched.', true);
  pwView();
};
$('pwKeyAck').addEventListener('change', () => { $('pwKeyContinue').disabled = !$('pwKeyAck').checked; });
$('pwKeyCopy').onclick = async () => {
  if (!pwPendingKey) return;
  const r = await window.api.copySecret(pwPendingKey);
  $('pwKeyMsg').textContent = r.ok ? 'Recovery key copied. Store it somewhere safe and offline.' : 'Could not copy the key.';
};
$('pwKeySave').onclick = async () => {
  if (!pwPendingKey) return;
  const r = await window.api.pwSaveRecoveryFile(pwPendingKey);
  $('pwKeyMsg').textContent = r.ok ? `Saved to ${r.path}` : (r.error === 'Cancelled.' ? 'Cancelled — the key was not saved to a file.' : (r.error || 'Could not save the file.'));
};
$('pwKeyContinue').onclick = () => {
  if (!$('pwKeyAck').checked) return;
  clearPendingKey();
  pwView();
  refreshPw();
  $('pwMsg').textContent = 'Recovery key saved. Keep it somewhere safe and offline.';
};
$('pwLock').onclick = () => window.api.pwLock();
$('pq').oninput = renderPwList;
$('pwSort').onchange = renderPwList;
$('pwFavOnly').onchange = renderPwList;
$('pwAdd').onclick = () => { openPwForm({}); $('pwForm').scrollIntoView({ block: 'nearest' }); $('pfUrl').focus(); };
$('pfCancel').onclick = closePwForm;
$('pfGen').onclick = () => setGenOpen(true);
$('pfSave').onclick = async () => {
  const r = await window.api.pwSave({
    id: $('pwForm').dataset.id || undefined,
    url: $('pfUrl').value.trim(),
    title: $('pfTitle').value,
    username: $('pfUser').value,
    password: $('pfPass').value,
    notes: $('pfNotes').value,
    tags: $('pfTags').value.split(','),
    urls: $('pfUrls').value.split(/\r?\n/),
    favorite: $('pfFav').checked,
  });
  if (!r.ok) { pwMsg(r.error); return; }
  pwMsg('Saved.', true);
  closePwForm();
  refreshPw();
};
$('pwImport').onclick = async () => {
  if (!state || !state.vault.exists) { pwMsg('Create a vault first.'); return; }
  if (!state.vault.unlocked) { pwMsg('Unlock the vault first.'); return; }
  const r = await window.api.pwImport();
  if (!r.ok) { pwMsg(r.error); return; }
  pwMsg(`Imported ${r.added} logins (${r.dup} already there, ${r.skipped} skipped). The CSV you exported is plain text, so delete that file now.`, true);
  refreshPw();
};
$('pwUndo').onclick = async () => {
  const entry = pwUndoEntry;
  hidePwUndo();
  if (!entry) return;
  const r = await window.api.pwRestore(entry);
  pwMsg(r.ok ? 'Login restored.' : r.error, r.ok);
  refreshPw();
};

/* ---------- generator ---------- */
function initGenerator() {
  $('genMode').onchange = () => { syncGenMode(); runGen(); };
  $('genLen').oninput = () => { $('genLenVal').textContent = $('genLen').value; };
  $('genLen').onchange = runGen;
  for (const id of ['genLower', 'genUpper', 'genNum', 'genSym', 'genAmb', 'genWords', 'genSep', 'genCap']) $(id).onchange = runGen;
  $('genRun').onclick = runGen;
  $('genCopy').onclick = async () => {
    if (!genLast) return;
    const r = await window.api.copySecret(genLast);
    pwMsg(r.ok ? 'Password copied. The clipboard clears in 30 seconds.' : 'Could not copy the password.', r.ok);
  };
  $('genUse').onclick = () => {
    if (!genLast) return;
    if ($('pwForm').style.display === 'none') openPwForm({ password: genLast });
    else { $('pfPass').value = genLast; $('pfPass').type = 'text'; }
    setGenOpen(false);
    pwMsg('Generated password placed in the form. Save the login to keep it.', true);
  };
  $('genClose').onclick = () => setGenOpen(false);
  $('pwGenToggle').onclick = () => setGenOpen($('pwGen').style.display === 'none');
}
initGenerator();

/* ---------- vault settings ---------- */
$('pwToolsToggle').onclick = () => { $('pwTools').style.display = $('pwTools').style.display === 'none' ? 'block' : 'none'; pwView(); };
$('pwQuickToggle').onchange = async () => {
  const on = $('pwQuickToggle').checked;
  const r = on ? await window.api.pwQuickEnable() : await window.api.pwQuickDisable();
  if (!r.ok) { $('pwQuickToggle').checked = !on; pwMsg(r.error); return; }
  optimisticVault({ quickUnlockEnabled: on });
  pwMsg(on ? 'Quick unlock enabled for this device.' : 'Quick unlock turned off and its stored key removed.', true);
  pwView();
};
$('pwChangeMasterBtn').onclick = async () => {
  const cur = $('pwCurMaster').value;
  const n1 = $('pwNewMaster').value;
  const n2 = $('pwNewMaster2').value;
  if (!cur) { pwMsg('Enter your current master password.'); return; }
  if (n1.length < 8) { pwMsg('New master password needs at least 8 characters.'); return; }
  if (n1 !== n2) { pwMsg('The two new passwords do not match.'); return; }
  const r = await window.api.pwChangeMaster(cur, n1);
  $('pwCurMaster').value = ''; $('pwNewMaster').value = ''; $('pwNewMaster2').value = '';
  if (!r.ok) { pwMsg(r.error); return; }
  pwMsg('Master password changed. Your existing recovery key still works — you can generate a new one below.', true);
};
$('pwRegenBtn').onclick = async () => {
  const r = await window.api.pwRegenRecovery();
  if (!r.ok) { pwMsg(r.error); return; }
  pwMsg('');
  pwPendingKey = r.recoveryKey || '';
  pwPendingReason = 'This replaces your previous recovery key, which no longer works.';
  $('pwKeyAck').checked = false;
  $('pwTools').style.display = 'none';
  pwView();
};
$('pwOpenRecovery').onclick = async () => {
  await window.api.pwLock();
  pwRecoveryOpen = true;
  clearPendingKey();
  $('pwTools').style.display = 'none';
  pwMsg('');
  pwView();
};

/* ---------- settings wiring ---------- */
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

$('tabsLayout').onchange = async () => {
  const r = await window.api.setSettings({ tabsLayout: $('tabsLayout').value });
  $('layoutMsg').textContent = r.ok ? 'Tab layout saved.' : r.error;
};
$('optCompact').onchange = async () => {
  const r = await window.api.setSettings({ compact: $('optCompact').checked });
  $('layoutMsg').textContent = r.ok ? 'Density saved.' : r.error;
  if (!r.ok) $('optCompact').checked = !$('optCompact').checked;
};
$('optMemorySaver').onchange = async () => {
  const on = $('optMemorySaver').checked;
  const r = await window.api.setSettings({ memorySaver: on });
  if (!r.ok) { $('optMemorySaver').checked = !on; $('layoutMsg').textContent = r.error; return; }
  $('memWrap').hidden = !on;
  $('layoutMsg').textContent = on ? `Memory Saver on. Inactive tabs sleep after ${$('memoryMinutes').value} minutes.` : 'Memory Saver off. Open tabs stay loaded until you close them.';
};
$('memoryMinutes').onchange = async () => {
  const r = await window.api.setSettings({ memorySaverMinutes: Number($('memoryMinutes').value) });
  $('layoutMsg').textContent = r.ok ? `Inactive tabs will sleep after ${$('memoryMinutes').value} minutes.` : r.error;
};

$('ntBackground').onchange = async () => {
  const want = $('ntBackground').value;
  const r = await window.api.setSettings({ ntBackground: want });
  if (!r.ok) {
    $('ntMsg').textContent = r.error;
    $('ntBackground').value = (state && state.settings.ntBackground) || 'theme';
    return;
  }
  $('ntMsg').textContent = want === 'image' ? 'Custom image background saved.' : 'New tab background saved.';
};
$('ntPickBg').onclick = async () => {
  const r = await window.api.pickNewTabBg();
  if (!r.ok) { $('ntMsg').textContent = r.error === 'Cancelled.' ? '' : r.error; return; }
  $('ntBackground').value = 'image';
  $('ntMsg').textContent = 'Background image saved to this PC and shown on New Tab pages.';
};
$('ntClearBg').onclick = async () => {
  const r = await window.api.clearNewTabBg();
  if (!r.ok) { $('ntMsg').textContent = r.error; return; }
  $('ntBackground').value = 'theme';
  $('ntMsg').textContent = 'Background image removed. New Tab matches your theme again.';
};
$('ntDensity').onchange = async () => {
  const r = await window.api.setSettings({ ntDensity: $('ntDensity').value });
  $('ntMsg').textContent = r.ok ? 'New tab density saved.' : r.error;
};
$('optNtMinimal').onchange = async () => {
  const on = $('optNtMinimal').checked;
  const r = await window.api.setSettings({ ntMinimal: on });
  if (!r.ok) { $('optNtMinimal').checked = !on; $('ntMsg').textContent = r.error; return; }
  $('ntMsg').textContent = on ? 'Minimal start page on.' : 'Minimal start page off.';
};

$('optBlockThirdParty').onchange = async () => {
  const on = $('optBlockThirdParty').checked;
  const r = await window.api.setSettings({ blockThirdPartyCookies: on });
  if (!r.ok) { $('optBlockThirdParty').checked = !on; $('privacyMsg').textContent = r.error; return; }
  $('privacyMsg').textContent = r.restartNeeded
    ? 'Saved. Restart WrenchBrowse to apply third-party cookie blocking (the setting is read at startup).'
    : 'Third-party cookie blocking setting saved.';
};
$('optClearOnClose').onchange = async () => {
  const on = $('optClearOnClose').checked;
  const r = await window.api.setSettings({ clearOnClose: on });
  if (!r.ok) { $('optClearOnClose').checked = !on; $('privacyMsg').textContent = r.error; return; }
  $('privacyMsg').textContent = on
    ? 'WrenchBrowse will clear cookies and site data when it closes, except for the allowed sites below.'
    : 'Cookies and site data will be kept when WrenchBrowse closes.';
};
$('savePrivacy').onclick = async () => {
  const r = await window.api.setSettings({
    blockThirdPartyCookies: $('optBlockThirdParty').checked,
    clearOnClose: $('optClearOnClose').checked,
    closeAllowlist: $('closeAllowlist').value,
  });
  if (!r.ok) { $('privacyMsg').textContent = r.error; return; }
  $('privacyMsg').textContent = (r.restartNeeded
    ? 'Saved. Restart WrenchBrowse to apply third-party cookie blocking. '
    : '') + 'Cookie settings saved.';
  loadSites();
};
$('clearAllCookies').onclick = async () => {
  const b = $('clearAllCookies');
  if (!clearAllArmed) {
    clearAllArmed = true;
    b.textContent = 'Click again to clear everything';
    clearAllTimer = setTimeout(resetClearAllButton, 5000);
    return;
  }
  resetClearAllButton();
  const r = await window.api.clearAllCookies();
  $('privacyMsg').textContent = r.ok ? 'All cookies, cache and site data were cleared.' : (r.error || 'Could not clear data.');
  loadSites();
};
$('refreshSites').onclick = () => { $('privacyMsg').textContent = ''; loadSites(); };

/* ---------- tab groups wiring ---------- */
$('grpCreate').onclick = async () => {
  const r = await window.api.createGroup($('grpName').value, $('grpColor').value);
  if (!r.ok) { $('grpMsg').textContent = r.error || 'Could not create group.'; return; }
  $('grpName').value = '';
  $('grpMsg').textContent = 'Group created. Assign tabs to it below, or drag-free from the group header in the tab strip.';
};

/* ---------- migration wiring ---------- */
$('migScan').onclick = () => scanProfilesInto($('migList'), $('migMsg'), sectionMigrateOpts);
$('migBookmarksFile').onclick = async () => {
  const r = await window.api.importBookmarks();
  $('migMsg').textContent = r.ok ? `Imported ${r.added} new bookmarks (${r.dup || 0} already there).` : r.error;
};
$('migPasswordsFile').onclick = async () => {
  const r = await window.api.pwImport();
  $('migMsg').textContent = r.ok
    ? `Imported ${r.added} logins into the vault (${r.dup} already there, ${r.skipped} skipped). Delete the exported CSV file now.`
    : r.error;
};
for (const id of ['migWhy', 'openWhyFromSettings', 'openWhyAbout']) {
  if ($(id)) $(id).onclick = () => window.api.openWhy();
}
$('openWizardFromSettings').onclick = () => showWizard();

/* ---------- password CSV export tutorial ---------- */
for (const id of ['pwCsvGuide', 'migCsvGuide', 'wizCsvGuide']) {
  const b = $(id);
  if (b) b.onclick = showCsvGuide;
}
$('csvGuideClose').onclick = closeCsvGuide;
$('csvGuideDone').onclick = closeCsvGuide;
$('csvGuide').onclick = (e) => { if (e.target === $('csvGuide')) closeCsvGuide(); };

/* ---------- first-run wizard wiring ---------- */
$('wizClose').onclick = () => finishWizard();
$('wizDone').onclick = () => finishWizard();
$('wizScan').onclick = () => scanProfilesInto($('wizList'), $('wizMsg'), wizardOpts);
$('wizBookmarksFile').onclick = async () => {
  const r = await window.api.importBookmarks();
  $('wizMsg').textContent = r.ok ? `Imported ${r.added} new bookmarks (${r.dup || 0} already there).` : r.error;
};
$('wizWhy').onclick = async () => { await finishWizard(); window.api.openWhy(); };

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
  document.body.classList.add('has-find');
  $('findCount').textContent = '';
  findInput.value = '';
  findInput.focus();
}
function focusFindBar() {
  $('findbar').hidden = false;
  document.body.classList.add('has-find');
  findInput.focus();
  findInput.select();
}
function closeFindBar() {
  $('findbar').hidden = true;
  document.body.classList.remove('has-find');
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
