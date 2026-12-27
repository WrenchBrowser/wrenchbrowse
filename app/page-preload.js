'use strict';
// Runs in an isolated world inside every tab's top frame. It exposes nothing to web pages.
const { contextBridge, ipcRenderer } = require('electron');

const TEXT_TYPES = new Set(['text', 'email', 'tel', 'search', '']);
const usable = (el) => !el.disabled && !el.readOnly && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
const before = (a, b) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
const info = (el) => `${el.autocomplete || ''} ${el.name || ''} ${el.id || ''} ${el.getAttribute('aria-label') || ''} ${el.placeholder || ''}`;

function setValue(input, value) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  input.focus();
  setter.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

function textInputs(root) {
  return [...root.querySelectorAll('input')].filter((i) => TEXT_TYPES.has((i.getAttribute('type') || '').toLowerCase()));
}

function fill(d) {
  if (!d || typeof d.username !== 'string' || typeof d.password !== 'string') return;
  const pw = [...document.querySelectorAll('input[type="password"]')].find(usable);
  if (pw) {
    const scope = pw.form || document;
    const user = textInputs(scope).filter((i) => usable(i) && before(i, pw)).pop();
    if (user && d.username) setValue(user, d.username);
    setValue(pw, d.password);
    return;
  }
  // Two-step logins: only the username field is on screen, so fill just that.
  const ins = textInputs(document).filter(usable);
  const user = ins.find((i) => /user|email|login/i.test(info(i))) || ins[0];
  if (user && d.username) setValue(user, d.username);
}

// Reads the credentials out of a form or form-like container. Returns null when there is no typed password.
function extract(root) {
  const pws = [...root.querySelectorAll('input[type="password"]')].filter((i) => i.value);
  if (!pws.length) return null;
  const pw = pws[pws.length - 1];
  const fields = textInputs(root).filter((i) => i.value && before(i, pw));
  const email = fields.find((i) => (i.getAttribute('type') || '').toLowerCase() === 'email' || /e-?mail/i.test(info(i)));
  const user = fields.find((i) => i !== email && (/username/i.test(i.autocomplete) || /user|login|nick|handle|account/i.test(info(i))));
  const nearest = fields[fields.length - 1];
  const primary = user || email || nearest;
  return {
    username: primary ? primary.value : '',
    email: user && email && email.value !== user.value ? email.value : '',
    password: pw.value,
    signup: pws.length >= 2 || /new-password/i.test(pw.autocomplete),
  };
}

let lastKey = '';
let lastAt = 0;
function send(d) {
  const key = d.username + '\0' + d.password;
  const now = Date.now();
  if (key === lastKey && now - lastAt < 3000) return;
  lastKey = key;
  lastAt = now;
  ipcRenderer.send('pw:captured', d);
}

// Classic forms: the submit event is the signal.
document.addEventListener('submit', (ev) => {
  if (!(ev.target instanceof HTMLFormElement)) return;
  const d = extract(ev.target);
  if (d) send(d);
}, true);

// Script-driven forms (no submit event): treat a click or Enter as a try, and only offer to save
// if the password field is gone a moment later. That filters out the show-password eye and failed logins.
function containerFor(el) {
  const f = el.closest('form');
  if (f) return f;
  let n = el;
  for (let i = 0; i < 8 && n.parentElement; i++) {
    n = n.parentElement;
    if (n.querySelector('input[type="password"]')) return n;
  }
  return null;
}
function tryLater(root) {
  const d = extract(root);
  if (!d) return;
  setTimeout(() => {
    const stillThere = [...document.querySelectorAll('input[type="password"]')].some((i) => i.isConnected && i.getClientRects().length > 0 && i.value === d.password);
    if (!stillThere) send(d);
  }, 800);
}
document.addEventListener('click', (ev) => {
  const t = ev.target instanceof Element ? ev.target.closest('button, input[type="submit"], input[type="button"], [role="button"]') : null;
  if (!t || t.closest('form')) return;
  const c = containerFor(t);
  if (c) tryLater(c);
}, true);
document.addEventListener('keydown', (ev) => {
  if (ev.key !== 'Enter' || !(ev.target instanceof HTMLInputElement) || ev.target.closest('form')) return;
  const c = containerFor(ev.target);
  if (c) tryLater(c);
}, true);

ipcRenderer.on('pw:fill', (_e, d) => fill(d));

// The bundled local reader page is the only document that gets the reader bridge. Main-process
// handlers still verify the sender is a tab currently showing the reader before doing anything.
try {
  if (location.protocol === 'file:' && /\/reader\.html$/i.test(location.pathname)) {
    contextBridge.exposeInMainWorld('readerApi', {
      get: () => ipcRenderer.invoke('reader:get'),
      save: () => ipcRenderer.invoke('reader:save'),
      close: () => ipcRenderer.invoke('reader:close'),
    });
  }
} catch { /* not available in some frames */ }
