'use strict';
const crypto = require('node:crypto');
const fs = require('node:fs');
const { promisify } = require('node:util');
const scrypt = promisify(crypto.scrypt);

// Vault format v2 uses envelope encryption: one random 256-bit data key encrypts the
// entries, and that key is wrapped independently by the master password and (optionally)
// a one-time recovery key. Changing either secret only rewraps the data key; the saved
// logins never have to be re-encrypted. Older v1 files are migrated on first unlock.
const KDF = { name: 'scrypt', N: 32768, r: 8, p: 1, keyLen: 32, maxmem: 128 * 1024 * 1024 };
const MIN_MASTER = 8;
const MAX_ENTRIES = 5000;
const LIMITS = { title: 200, url: 2048, username: 256, password: 1024, notes: 4000 };
const MAX_TAGS = 12;
const MAX_TAG_LEN = 32;
const MAX_ALT_URLS = 8;
const MAX_PASSWORD_HISTORY = 10;
const FILE_VERSION = 2;
const AAD_DATA = Buffer.from('wrenchbrowse-vault-v2:data');
const wrapAad = (slot) => Buffer.from('wrenchbrowse-vault-v2:wrap:' + slot);

// Recovery keys are 160 bits of base32 (Crockford-style alphabet without I, O, 0 and 1),
// shown as 8 groups of 4 characters so they are easy to read off paper.
const RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const RECOVERY_CHARS = 32;

function makeRecoveryKey() {
  let out = '';
  for (let i = 0; i < RECOVERY_CHARS; i++) out += RECOVERY_ALPHABET[crypto.randomInt(RECOVERY_ALPHABET.length)];
  return out.match(/.{1,4}/g).join('-');
}
function normalizeRecoveryKey(input) {
  const s = String(input == null ? '' : input).toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (s.length !== RECOVERY_CHARS) return '';
  for (const c of s) if (!RECOVERY_ALPHABET.includes(c)) return '';
  return s.match(/.{1,4}/g).join('-');
}
const recoverySecret = (normalized) => normalized.replace(/-/g, '');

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

function normalizeTags(raw) {
  let arr;
  if (Array.isArray(raw)) arr = raw;
  else if (typeof raw === 'string') arr = raw.split(',');
  else arr = [];
  const out = [];
  const seen = new Set();
  for (const item of arr) {
    if (typeof item !== 'string') continue;
    const tag = item.replace(/[\u0000-\u001f\u007f]/g, '').trim().replace(/^#/, '').slice(0, MAX_TAG_LEN);
    if (!tag) continue;
    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(tag);
    if (out.length >= MAX_TAGS) break;
  }
  return out;
}

function normalizeAltUrls(raw, primary) {
  let arr;
  if (Array.isArray(raw)) arr = raw;
  else if (typeof raw === 'string') arr = raw.split(/\r?\n/);
  else arr = [];
  const primaryParsed = parseWebUrl(primary);
  const primaryKey = primaryParsed ? primaryParsed.href.replace(/\/$/, '') : '';
  const out = [];
  const seen = new Set();
  for (const item of arr) {
    if (typeof item !== 'string') continue;
    const s = item.trim().slice(0, LIMITS.url);
    if (!s) continue;
    const u = parseWebUrl(s);
    if (!u) throw new Error('Each extra website must be a full http:// or https:// address.');
    const key = u.href.replace(/\/$/, '');
    if (key === primaryKey || seen.has(key)) continue;
    seen.add(key);
    out.push(u.href);
    if (out.length >= MAX_ALT_URLS) break;
  }
  return out;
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
  out.favorite = e.favorite === true;
  out.tags = normalizeTags(e.tags);
  out.urls = normalizeAltUrls(e.urls, out.url);
  return out;
}

function normalizePasswordHistory(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const h of raw) {
    if (!h || typeof h.password !== 'string' || !h.password || h.password.length > LIMITS.password) continue;
    const changedAt = Number(h.changedAt);
    out.push({ password: h.password, changedAt: Number.isFinite(changedAt) && changedAt > 0 ? changedAt : 0 });
  }
  return out.slice(-MAX_PASSWORD_HISTORY);
}

function normalizeStoredEntry(e) {
  if (!e || typeof e !== 'object') return null;
  let core;
  try { core = cleanEntry(e); } catch { return null; }
  const id = typeof e.id === 'string' && e.id ? e.id : '';
  if (!id) return null;
  const created = Number(e.created);
  const updated = Number(e.updated);
  return {
    ...core,
    id,
    created: Number.isFinite(created) && created > 0 ? created : Date.now(),
    updated: Number.isFinite(updated) && updated > 0 ? updated : Date.now(),
    passwordHistory: normalizePasswordHistory(e.passwordHistory),
  };
}

function entryUrls(entry) {
  if (!entry || typeof entry !== 'object') return [];
  return [entry.url, ...(Array.isArray(entry.urls) ? entry.urls : [])].filter((u) => typeof u === 'string' && u);
}
function entrySiteMatches(entry, pageUrl) {
  return entryUrls(entry).some((u) => siteMatches(u, pageUrl));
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

// Chrome/Edge/Brave/Firefox password exports: header row with url, username, password (and optionally name, note).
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
        password: iPass !== undefined ? r[iPass] : '', notes: iNote >= 0 ? r[iNote] : '',
      }));
    } catch { skipped++; }
  }
  return { entries, skipped };
}

// ---- password generator (random passwords + diceware-style passphrases) ----
const GEN_SETS = {
  lowercase: 'abcdefghijklmnopqrstuvwxyz',
  uppercase: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  numbers: '0123456789',
  symbols: '!@#$%^&*()-_=+[]{};:,.?',
};
const AMBIGUOUS_CHARS = 'il1LI0O';
const PASSPHRASE_WORDS = (
  'acorn amber apple arrow atlas attic badge baker basil beach beacon berry birch blade bloom board ' +
  'boat bold bolt bonus book booth box brave bread brick bridge bright broom brush bubble bucket ' +
  'bugle cabin cable cactus camel candle candy canoe canyon carbon carpet carrot castle cedar chain chalk ' +
  'charm cheese cherry chess chief city clamp clay cliff clock cloud clover coast cobalt cocoa coffee ' +
  'comet compass copper coral cosmos cotton cougar crane crater crayon creek crest cricket crown crystal cube ' +
  'daisy dance dawn deer delta denim desert diamond dinner dock dolphin domain donut dragon drawer drift ' +
  'drum dune eagle earth echo eclipse ember engine falcon feather fence fern ferry fiddle field fig ' +
  'finch flame flint flower flute fog forest fossil fox frame frost galaxy garden garlic gecko gem ' +
  'giant ginger glacier glade glass globe glove gold goose granite grape grass gravel green grove guitar ' +
  'hammer harbor harp harvest hawk hazel helmet herb hill honey horizon horse hotel house husky ice ' +
  'igloo indigo ink iris island ivory jade jaguar jar jasmine jasper jelly jewel jigsaw jungle juniper ' +
  'kayak kelp kernel kettle key kite kitten kiwi knight koala ladder lagoon lake lantern leaf lemon ' +
  'leopard lever lilac lily lime linen lion lizard lobster lotus lumber lunar lynx magnet mango maple ' +
  'marble meadow melon metal meteor mint mirror mist moose mosaic moss movie mural mushroom music narwhal ' +
  'nebula nectar needle nickel night noble north nova nutmeg oak oasis ocean olive onyx opal orange orbit ' +
  'orchid otter owl oyster panda paper parcel peach pearl pebble pelican pepper piano picnic pilot pine'
).split(' ');

function clampInt(v, min, max, fallback) {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

function normalizeGenOptions(lengthOrOpts, maybeOpts) {
  let o;
  if (lengthOrOpts && typeof lengthOrOpts === 'object') o = { ...lengthOrOpts };
  else {
    o = { ...(maybeOpts && typeof maybeOpts === 'object' ? maybeOpts : {}) };
    if (lengthOrOpts !== undefined && lengthOrOpts !== null) o.length = lengthOrOpts;
  }
  const mode = o.mode === 'passphrase' ? 'passphrase' : 'random';
  const sepOptions = ['-', ' ', '.', '_', ''];
  const separator = typeof o.separator === 'string' && sepOptions.includes(o.separator) ? o.separator : '-';
  return {
    mode,
    length: clampInt(o.length, 8, 128, 20),
    lowercase: o.lowercase !== false,
    uppercase: o.uppercase !== false,
    numbers: o.numbers !== false,
    symbols: o.symbols !== false,
    excludeAmbiguous: o.excludeAmbiguous !== false && o.ambiguous !== true,
    words: clampInt(o.words, 3, 12, 6),
    separator,
    capitalize: o.capitalize === true,
  };
}

function strengthFromBits(bits) {
  const b = Math.max(0, Number(bits) || 0);
  let score = 0;
  if (b >= 28) score = 1;
  if (b >= 40) score = 2;
  if (b >= 60) score = 3;
  if (b >= 80) score = 4;
  const labels = ['Very weak', 'Weak', 'Fair', 'Strong', 'Very strong'];
  return { score, label: labels[score], bits: Math.round(b) };
}

// Rough offline estimate for a password that was not generated here (no network, no breach lookup).
function passwordStrength(password) {
  const s = String(password == null ? '' : password);
  if (!s) return strengthFromBits(0);
  let pool = 0;
  if (/[a-z]/.test(s)) pool += 26;
  if (/[A-Z]/.test(s)) pool += 26;
  if (/[0-9]/.test(s)) pool += 10;
  if (/[^A-Za-z0-9]/.test(s)) pool += 33;
  let bits = s.length * Math.log2(Math.max(2, pool));
  // Repeated characters and long runs of the same character type are weaker than raw length suggests.
  const unique = new Set(s).size;
  if (unique <= 3) bits *= 0.55;
  else if (unique < s.length / 3) bits *= 0.78;
  if (/^(.)\1+$/.test(s)) bits = Math.min(bits, 8);
  if (/^(?:password|qwerty|letmein|welcome|admin|iloveyou|monkey|dragon)/i.test(s)) bits = Math.min(bits, 12);
  return strengthFromBits(bits);
}

function generatePasswordResult(lengthOrOpts, maybeOpts) {
  const o = normalizeGenOptions(lengthOrOpts, maybeOpts);
  if (o.mode === 'passphrase') {
    const parts = [];
    for (let i = 0; i < o.words; i++) {
      let w = PASSPHRASE_WORDS[crypto.randomInt(PASSPHRASE_WORDS.length)];
      if (o.capitalize) w = w[0].toUpperCase() + w.slice(1);
      parts.push(w);
    }
    const password = parts.join(o.separator);
    const bits = o.words * 8; // 256-word list = 8 bits per word
    return { password, strength: strengthFromBits(bits), options: o };
  }
  const sets = [];
  for (const name of ['lowercase', 'uppercase', 'numbers', 'symbols']) {
    if (!o[name]) continue;
    let chars = GEN_SETS[name];
    if (o.excludeAmbiguous) chars = [...chars].filter((c) => !AMBIGUOUS_CHARS.includes(c)).join('');
    if (chars) sets.push(chars);
  }
  if (!sets.length) sets.push(GEN_SETS.lowercase);
  const all = sets.join('');
  const pick = (s) => s[crypto.randomInt(s.length)];
  const n = o.length;
  const chars = sets.slice(0, n).map(pick);
  while (chars.length < n) chars.push(pick(all));
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  const password = chars.join('');
  const bits = n * Math.log2(all.length);
  return { password, strength: strengthFromBits(bits), options: o };
}

function generatePassword(lengthOrOpts, maybeOpts) {
  return generatePasswordResult(lengthOrOpts, maybeOpts).password;
}

// ---- crypto helpers ----
function validKdf(k) {
  return !!k && k.name === 'scrypt' && Number.isInteger(k.N) && (k.N & (k.N - 1)) === 0
    && k.N >= 1024 && k.N <= 2 ** 20 && [1, 2, 4, 8, 16].includes(k.r) && [1, 2, 4].includes(k.p);
}
async function deriveWrapKey(secret, kdf) {
  return scrypt(String(secret), Buffer.from(kdf.salt, 'base64'), KDF.keyLen, { N: kdf.N, r: kdf.r, p: kdf.p, maxmem: KDF.maxmem });
}
function newKdf() {
  return { name: 'scrypt', N: KDF.N, r: KDF.r, p: KDF.p, salt: crypto.randomBytes(16).toString('base64') };
}
function encryptBuffer(key, plaintext, aad) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  c.setAAD(aad);
  const data = Buffer.concat([c.update(plaintext), c.final()]);
  return { iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), data: data.toString('base64') };
}
function decryptBuffer(key, box, aad) {
  const d = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(box.iv, 'base64'));
  d.setAAD(aad);
  d.setAuthTag(Buffer.from(box.tag, 'base64'));
  return Buffer.concat([d.update(Buffer.from(box.data, 'base64')), d.final()]);
}
async function wrapDataKey(dataKey, secret, slot) {
  const kdf = newKdf();
  const wrapKey = await deriveWrapKey(secret, kdf);
  try {
    const box = encryptBuffer(wrapKey, dataKey, wrapAad(slot));
    return { kdf, ...box };
  } finally { wrapKey.fill(0); }
}
async function unwrapDataKey(wrap, secret, slot) {
  if (!wrap || !validKdf(wrap.kdf)) throw new Error('Unsupported vault format.');
  const wrapKey = await deriveWrapKey(secret, wrap.kdf);
  try {
    const raw = decryptBuffer(wrapKey, wrap, wrapAad(slot));
    if (raw.length !== 32) throw new Error('bad key');
    return raw;
  } finally { wrapKey.fill(0); }
}

class Vault {
  constructor(file) { this.file = file; this.key = null; this.data = null; this.wraps = null; this.id = ''; }
  exists() { return fs.existsSync(this.file); }
  unlocked() { return !!this.key; }
  _need() { if (!this.key) throw new Error('Vault is locked.'); }
  // Stable vault identifier saved inside vault.json; OS quick-unlock entries are bound to it.
  vaultId() {
    try {
      const obj = this._readFile();
      return obj && typeof obj.id === 'string' ? obj.id : '';
    } catch { return ''; }
  }

  _readFile() {
    let obj;
    try { obj = JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch { throw new Error('Vault file is unreadable.'); }
    return obj;
  }
  _hasRecoveryOnDisk() {
    try {
      const obj = this._readFile();
      return obj && obj.v === 2 && !!(obj.wraps && obj.wraps.recovery);
    } catch { return false; }
  }
  hasRecovery() {
    if (this.wraps) return !!this.wraps.recovery;
    return this._hasRecoveryOnDisk();
  }
  exportKey() {
    this._need();
    return this.key.toString('base64');
  }

  async create(master) {
    if (typeof master !== 'string' || master.length < MIN_MASTER) throw new Error(`Master password needs at least ${MIN_MASTER} characters.`);
    if (this.exists()) throw new Error('A vault already exists.');
    const dataKey = crypto.randomBytes(32);
    const recoveryKey = makeRecoveryKey();
    const masterWrap = await wrapDataKey(dataKey, master, 'master');
    const recoveryWrap = await wrapDataKey(dataKey, recoverySecret(recoveryKey), 'recovery');
    if (this.key) this.key.fill(0);
    this.id = crypto.randomUUID();
    this.key = dataKey;
    this.wraps = { master: masterWrap, recovery: recoveryWrap };
    this.data = { entries: [] };
    this._save();
    return { recoveryKey };
  }

  _decryptData(obj, dataKey) {
    const plain = decryptBuffer(dataKey, obj, AAD_DATA);
    const data = JSON.parse(plain.toString('utf8'));
    if (!data || !Array.isArray(data.entries)) throw new Error('bad vault data');
    const entries = [];
    for (const e of data.entries) {
      const clean = normalizeStoredEntry(e);
      if (clean) entries.push(clean);
    }
    return { entries };
  }

  async _unlockV1(master, obj) {
    const k = obj && obj.kdf;
    if (!obj || obj.v !== 1 || !validKdf(k)) throw new Error('Unsupported vault format.');
    const oldKey = await deriveWrapKey(master, k);
    let data;
    try {
      const plain = decryptBuffer(oldKey, obj, Buffer.from(JSON.stringify(k)));
      data = JSON.parse(plain.toString('utf8'));
      if (!data || !Array.isArray(data.entries)) throw new Error('bad');
    } catch { oldKey.fill(0); throw new Error('Wrong master password.'); }
    const entries = [];
    for (const e of data.entries) {
      const clean = normalizeStoredEntry(e);
      if (clean) entries.push(clean);
    }
    // Migrate to the envelope format immediately so recovery keys, quick unlock and master
    // password changes all work from here on. The old derived key becomes the data key.
    this.id = crypto.randomUUID();
    this.key = oldKey;
    this.wraps = { master: await wrapDataKey(oldKey, master, 'master') };
    this.data = { entries };
    this._save();
  }

  async unlock(master) {
    if (typeof master !== 'string' || !master) throw new Error('Enter your master password.');
    const obj = this._readFile();
    if (obj && obj.v === 1) return this._unlockV1(master, obj);
    if (!obj || obj.v !== FILE_VERSION || !obj.wraps || !validKdf(obj.wraps.master.kdf)) throw new Error('Unsupported vault format.');
    let dataKey;
    try { dataKey = await unwrapDataKey(obj.wraps.master, master, 'master'); }
    catch (err) {
      if (/Unsupported vault format/.test(String(err && err.message))) throw err;
      throw new Error('Wrong master password.');
    }
    try {
      const data = this._decryptData(obj, dataKey);
      this.data = data;
    } catch { dataKey.fill(0); throw new Error('Wrong master password.'); }
    this.key = dataKey;
    this.wraps = obj.wraps;
    this.id = typeof obj.id === 'string' ? obj.id : '';
  }

  // Quick unlock: the OS keychain stores a copy of the data key (never the master password).
  async unlockWithKey(keyBase64) {
    const buf = Buffer.from(String(keyBase64 || ''), 'base64');
    if (buf.length !== 32) throw new Error('Quick unlock key is invalid.');
    const obj = this._readFile();
    if (!obj || obj.v !== FILE_VERSION || !obj.wraps) { buf.fill(0); throw new Error('Quick unlock is not available for this vault.'); }
    try {
      const data = this._decryptData(obj, buf);
      this.data = data;
    } catch { buf.fill(0); throw new Error('Quick unlock failed.'); }
    if (this.key) this.key.fill(0);
    this.key = buf;
    this.wraps = obj.wraps;
    this.id = typeof obj.id === 'string' ? obj.id : '';
  }

  async recover(recoveryInput, newMaster) {
    if (typeof newMaster !== 'string' || newMaster.length < MIN_MASTER) throw new Error(`New master password needs at least ${MIN_MASTER} characters.`);
    const obj = this._readFile();
    if (!obj || obj.v !== FILE_VERSION || !obj.wraps) throw new Error('Unsupported vault format.');
    if (!obj.wraps.recovery) throw new Error('This vault has no recovery key.');
    const norm = normalizeRecoveryKey(recoveryInput);
    if (!norm) throw new Error('That recovery key is not valid. Check for typos.');
    let dataKey;
    try { dataKey = await unwrapDataKey(obj.wraps.recovery, recoverySecret(norm), 'recovery'); }
    catch { throw new Error('Wrong recovery key.'); }
    let data;
    try { data = this._decryptData(obj, dataKey); }
    catch { dataKey.fill(0); throw new Error('This vault file is damaged.'); }
    const recoveryKey = makeRecoveryKey();
    const masterWrap = await wrapDataKey(dataKey, newMaster, 'master');
    const recoveryWrap = await wrapDataKey(dataKey, recoverySecret(recoveryKey), 'recovery');
    if (this.key) this.key.fill(0);
    this.key = dataKey;
    this.wraps = { master: masterWrap, recovery: recoveryWrap };
    this.data = data;
    this.id = typeof obj.id === 'string' ? obj.id : this.id;
    this._save();
    return { recoveryKey };
  }

  async changeMaster(currentMaster, newMaster) {
    this._need();
    if (typeof newMaster !== 'string' || newMaster.length < MIN_MASTER) throw new Error(`New master password needs at least ${MIN_MASTER} characters.`);
    const obj = this._readFile();
    if (!obj || obj.v !== FILE_VERSION || !obj.wraps) throw new Error('Unsupported vault format.');
    let checkKey;
    try { checkKey = await unwrapDataKey(obj.wraps.master, String(currentMaster == null ? '' : currentMaster), 'master'); }
    catch { throw new Error('Current master password is wrong.'); }
    const same = checkKey.length === this.key.length && crypto.timingSafeEqual(checkKey, this.key);
    checkKey.fill(0);
    if (!same) throw new Error('Current master password is wrong.');
    const masterWrap = await wrapDataKey(this.key, newMaster, 'master');
    this.wraps = { ...this.wraps, master: masterWrap };
    this._save();
    return { ok: true };
  }

  async addRecoveryKey() {
    this._need();
    const recoveryKey = makeRecoveryKey();
    const recoveryWrap = await wrapDataKey(this.key, recoverySecret(recoveryKey), 'recovery');
    this.wraps = { ...this.wraps, recovery: recoveryWrap };
    this._save();
    return { recoveryKey };
  }

  lock() {
    if (this.key) this.key.fill(0);
    this.key = null; this.data = null; this.wraps = null;
  }

  _save() {
    this._need();
    if (!this.id) this.id = crypto.randomUUID();
    const box = encryptBuffer(this.key, Buffer.from(JSON.stringify(this.data), 'utf8'), AAD_DATA);
    const out = { v: FILE_VERSION, id: this.id, wraps: this.wraps, iv: box.iv, tag: box.tag, data: box.data };
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(out), { mode: 0o600 });
    fs.renameSync(tmp, this.file);
  }

  list() {
    this._need();
    return this.data.entries.map((e) => ({
      id: e.id, title: e.title, url: e.url, username: e.username,
      favorite: !!e.favorite, tags: e.tags || [], urls: e.urls || [],
      created: e.created, updated: e.updated,
    }));
  }
  get(id) {
    this._need();
    const e = this.data.entries.find((x) => x.id === id);
    if (!e) throw new Error('Entry not found.');
    return { ...e, tags: [...(e.tags || [])], urls: [...(e.urls || [])], passwordHistory: [...(e.passwordHistory || [])] };
  }
  add(e) {
    this._need();
    if (this.data.entries.length >= MAX_ENTRIES) throw new Error('Vault is full.');
    const now = Date.now();
    const entry = { ...cleanEntry(e), id: crypto.randomUUID(), created: now, updated: now, passwordHistory: [] };
    this.data.entries.push(entry);
    this._save();
    return this.get(entry.id);
  }
  update(id, patch) {
    this._need();
    const i = this.data.entries.findIndex((x) => x.id === id);
    if (i < 0) throw new Error('Entry not found.');
    const old = this.data.entries[i];
    const p = patch && typeof patch === 'object' ? patch : {};
    const now = Date.now();
    const merged = cleanEntry({ ...old, ...p });
    const history = [...(old.passwordHistory || [])];
    if (merged.password !== old.password) {
      history.push({ password: old.password, changedAt: old.updated || now });
      if (history.length > MAX_PASSWORD_HISTORY) history.splice(0, history.length - MAX_PASSWORD_HISTORY);
    }
    this.data.entries[i] = { ...merged, id: old.id, created: old.created, updated: now, passwordHistory: normalizePasswordHistory(history) };
    this._save();
    return this.get(id);
  }
  remove(id) {
    this._need();
    const i = this.data.entries.findIndex((x) => x.id === id);
    if (i < 0) throw new Error('Entry not found.');
    const [removed] = this.data.entries.splice(i, 1);
    this._save();
    return { ...removed };
  }
  restore(entry) {
    this._need();
    if (this.data.entries.length >= MAX_ENTRIES) throw new Error('Vault is full.');
    const clean = normalizeStoredEntry(entry);
    if (!clean) throw new Error('That login could not be restored.');
    if (this.data.entries.some((x) => x.id === clean.id)) throw new Error('That login is already in the vault.');
    this.data.entries.push(clean);
    this._save();
    return this.get(clean.id);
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
      this.data.entries.push({ ...cleanEntry(e), id: crypto.randomUUID(), created: now, updated: now, passwordHistory: [] });
      added++;
    }
    if (added) this._save();
    return { added, dup };
  }
}

module.exports = {
  Vault, parseCsv, importCsvEntries, generatePassword, generatePasswordResult, passwordStrength,
  siteMatches, entrySiteMatches, entryUrls, hostKey, parseWebUrl, MIN_MASTER,
  makeRecoveryKey, normalizeRecoveryKey, normalizeTags, normalizeAltUrls,
  PASSPHRASE_WORDS, KDF_LIMITS: KDF,
};
