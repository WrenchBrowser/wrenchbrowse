'use strict';
const crypto = require('node:crypto');
const fs = require('node:fs');
const { promisify } = require('node:util');
const scrypt = promisify(crypto.scrypt);

const KDF = { name: 'scrypt', N: 32768, r: 8, p: 1, keyLen: 32, maxmem: 128 * 1024 * 1024 };
const MIN_MASTER = 8;
const MAX_ENTRIES = 5000;
const LIMITS = { title: 200, url: 2048, username: 256, password: 1024, notes: 4000 };

function parseWebUrl(s) {
  try {
    const u = new URL(String(s));
    return u.protocol === 'http:' || u.protocol === 'https:' ? u : null;
  } catch { return null; }
}
const hostKey = (u) => u.hostname.replace(/^www\./i, '').toLowerCase();
const portOf = (u) => u.port || (u.protocol === 'https:' ? '443' : '80');

// A saved login may only be used on the same host and port, and never on http when it was saved for https.
function siteMatches(entryUrl, pageUrl) {
  const a = parseWebUrl(entryUrl);
  const b = parseWebUrl(pageUrl);
  if (!a || !b) return false;
  if (hostKey(a) !== hostKey(b)) return false;
  if (a.protocol === 'https:' && b.protocol !== 'https:') return false;
  // Saving a login on plain http and later signing in on the https version of the same default port is safe.
  if (a.protocol === 'http:' && b.protocol === 'https:' && portOf(a) === '80' && portOf(b) === '443') return true;
  return portOf(a) === portOf(b);
}

function cleanEntry(e) {
  const out = {};
  for (const k of Object.keys(LIMITS)) {
    const v = e[k] === undefined || e[k] === null ? '' : e[k];
    if (typeof v !== 'string') throw new Error(`Invalid ${k}.`);
    if (v.length > LIMITS[k]) throw new Error(`${k} is too long.`);
    out[k] = v;
  }
  const u = parseWebUrl(out.url);
  if (!u) throw new Error('Website must be a full http:// or https:// address.');
  if (!out.password) throw new Error('Password is empty.');
  if (!out.title.trim()) out.title = hostKey(u);
  return out;
}

function parseCsv(text) {
  const s = String(text).replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let field = '';
  let q = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"') { if (s[i + 1] === '"') { field += '"'; i++; } else q = false; }
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(field); field = ''; rows.push(row); row = [];
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => !(r.length === 1 && r[0] === ''));
}

// Chrome/Edge/Firefox password exports: header row with url, username, password (and optionally name, note).
function importCsvEntries(text) {
  const rows = parseCsv(text);
  if (!rows.length) return { entries: [], skipped: 0 };
  const head = rows[0].map((h) => h.trim().toLowerCase());
  const col = (...names) => head.findIndex((h) => names.includes(h));
  const iUrl = col('url', 'login_uri', 'origin');
  const iUser = col('username', 'login_username', 'user');
  const iPass = col('password', 'login_password');
  const iName = col('name', 'title');
  const iNote = col('note', 'notes');
  if (iUrl < 0 || iPass < 0) throw new Error('This CSV has no url and password columns.');
  const entries = [];
  let skipped = 0;
  for (const r of rows.slice(1)) {
    try {
      entries.push(cleanEntry({
        title: iName >= 0 ? r[iName] : '', url: r[iUrl], username: iUser >= 0 ? r[iUser] : '',
        password: r[iPass], notes: iNote >= 0 ? r[iNote] : '',
      }));
    } catch { skipped++; }
  }
  return { entries, skipped };
}

function generatePassword(length = 20, opts = {}) {
  const n = Math.min(128, Math.max(8, Math.floor(Number(length)) || 20));
  const sets = [
    'abcdefghijkmnopqrstuvwxyz',
    'ABCDEFGHJKLMNPQRSTUVWXYZ',
    '23456789',
  ];
  if (opts.symbols !== false) sets.push('!@#$%^&*()-_=+[]{};:,.?');
  const all = sets.join('');
  const pick = (s) => s[crypto.randomInt(s.length)];
  const chars = sets.map(pick);
  while (chars.length < n) chars.push(pick(all));
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

class Vault {
  constructor(file) { this.file = file; this.key = null; this.data = null; this.kdf = null; }
  exists() { return fs.existsSync(this.file); }
  unlocked() { return !!this.key; }
  _need() { if (!this.key) throw new Error('Vault is locked.'); }

  async create(master) {
    if (typeof master !== 'string' || master.length < MIN_MASTER) throw new Error(`Master password needs at least ${MIN_MASTER} characters.`);
    if (this.exists()) throw new Error('A vault already exists.');
    const salt = crypto.randomBytes(16);
    this.kdf = { name: 'scrypt', N: KDF.N, r: KDF.r, p: KDF.p, salt: salt.toString('base64') };
    this.key = await scrypt(master, salt, KDF.keyLen, { N: KDF.N, r: KDF.r, p: KDF.p, maxmem: KDF.maxmem });
    this.data = { entries: [] };
    this._save();
  }

  async unlock(master) {
    if (typeof master !== 'string' || !master) throw new Error('Enter your master password.');
    let obj;
    try { obj = JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch { throw new Error('Vault file is unreadable.'); }
    const k = obj && obj.kdf;
    if (!obj || obj.v !== 1 || !k || k.name !== 'scrypt' || !Number.isInteger(k.N) || (k.N & (k.N - 1)) !== 0
      || k.N < 1024 || k.N > 2 ** 20 || ![1, 2, 4, 8, 16].includes(k.r) || ![1, 2, 4].includes(k.p)) {
      throw new Error('Unsupported vault format.');
    }
    const key = await scrypt(master, Buffer.from(k.salt, 'base64'), KDF.keyLen, { N: k.N, r: k.r, p: k.p, maxmem: KDF.maxmem });
    try {
      const d = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(obj.iv, 'base64'));
      d.setAAD(Buffer.from(JSON.stringify(k)));
      d.setAuthTag(Buffer.from(obj.tag, 'base64'));
      const pt = Buffer.concat([d.update(Buffer.from(obj.data, 'base64')), d.final()]);
      const data = JSON.parse(pt.toString('utf8'));
      if (!data || !Array.isArray(data.entries)) throw new Error('bad');
      this.data = data;
    } catch { key.fill(0); throw new Error('Wrong master password.'); }
    this.kdf = k;
    this.key = key;
  }

  lock() { if (this.key) this.key.fill(0); this.key = null; this.data = null; }

  _save() {
    const iv = crypto.randomBytes(12);
    const c = crypto.createCipheriv('aes-256-gcm', this.key, iv);
    c.setAAD(Buffer.from(JSON.stringify(this.kdf)));
    const ct = Buffer.concat([c.update(Buffer.from(JSON.stringify(this.data), 'utf8')), c.final()]);
    const out = { v: 1, kdf: this.kdf, iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), data: ct.toString('base64') };
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(out), { mode: 0o600 });
    fs.renameSync(tmp, this.file);
  }

  list() {
    this._need();
    return this.data.entries.map(({ id, title, url, username }) => ({ id, title, url, username }));
  }
  get(id) {
    this._need();
    const e = this.data.entries.find((x) => x.id === id);
    if (!e) throw new Error('Entry not found.');
    return { ...e };
  }
  add(e) {
    this._need();
    if (this.data.entries.length >= MAX_ENTRIES) throw new Error('Vault is full.');
    const now = Date.now();
    const entry = { id: crypto.randomUUID(), ...cleanEntry(e), created: now, updated: now };
    this.data.entries.push(entry);
    this._save();
    return { ...entry };
  }
  update(id, patch) {
    this._need();
    const i = this.data.entries.findIndex((x) => x.id === id);
    if (i < 0) throw new Error('Entry not found.');
    const old = this.data.entries[i];
    const merged = { ...cleanEntry({ ...old, ...patch }), id: old.id, created: old.created, updated: Date.now() };
    this.data.entries[i] = merged;
    this._save();
    return { ...merged };
  }
  remove(id) {
    this._need();
    const n = this.data.entries.length;
    this.data.entries = this.data.entries.filter((x) => x.id !== id);
    if (this.data.entries.length === n) throw new Error('Entry not found.');
    this._save();
  }
  addMany(list) {
    this._need();
    let added = 0;
    let dup = 0;
    for (const e of list) {
      const u = parseWebUrl(e.url);
      const same = this.data.entries.some((x) => {
        const xu = parseWebUrl(x.url);
        return xu && u && hostKey(xu) === hostKey(u) && x.username === e.username && x.password === e.password;
      });
      if (same) { dup++; continue; }
      if (this.data.entries.length >= MAX_ENTRIES) break;
      const now = Date.now();
      this.data.entries.push({ id: crypto.randomUUID(), ...e, created: now, updated: now });
      added++;
    }
    if (added) this._save();
    return { added, dup };
  }
}

module.exports = { Vault, parseCsv, importCsvEntries, generatePassword, siteMatches, hostKey, parseWebUrl, MIN_MASTER };
