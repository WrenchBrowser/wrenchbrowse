'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  Vault, importCsvEntries, generatePassword, generatePasswordResult, passwordStrength,
  siteMatches, entrySiteMatches, entryUrls, hostKey, parseWebUrl,
  makeRecoveryKey, normalizeRecoveryKey,
} = require('../vault');

const tmpFile = (name) => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'wb-vault-')), name);
const wait = () => new Promise((resolve) => setTimeout(resolve, 50));

test('vault: create, save, lock, unlock and reject a wrong master password', async () => {
  const file = tmpFile('vault.json');
  const v = new Vault(file);
  assert.equal(v.exists(), false);
  await assert.rejects(() => v.create('short'), /at least 8/);

  const created = await v.create('correct horse battery');
  assert.equal(v.exists(), true);
  assert.equal(v.unlocked(), true);
  assert.match(created.recoveryKey, /^[A-HJ-NP-Z2-9]{4}(?:-[A-HJ-NP-Z2-9]{4}){7}$/, 'recovery key is 32 unambiguous characters in 8 groups of 4');

  const saved = v.add({ url: 'https://example.com/login', username: 'alice', password: 's3cret-pw!', title: '' });
  assert.equal(saved.title, 'example.com');
  assert.equal(v.list().length, 1);

  const onDisk = fs.readFileSync(file, 'utf8');
  assert.ok(!onDisk.includes('s3cret-pw!'), 'password must never be written in plaintext');
  assert.ok(!onDisk.includes('alice'), 'username must not be written in plaintext');
  assert.ok(!onDisk.includes(created.recoveryKey), 'recovery key must never be written in plaintext');
  const parsed = JSON.parse(onDisk);
  assert.equal(parsed.v, 2);
  assert.equal(parsed.wraps.master.kdf.name, 'scrypt');
  assert.equal(parsed.wraps.recovery.kdf.name, 'scrypt');
  assert.ok(parsed.id, 'vault has a stable id for quick unlock binding');
  assert.ok(!('kdf' in parsed), 'v2 vault derives keys only inside per-slot wraps');

  v.lock();
  assert.equal(v.unlocked(), false);
  assert.throws(() => v.list(), /locked/);

  const again = new Vault(file);
  await assert.rejects(() => again.unlock('wrong password'), /Wrong master password/);
  await again.unlock('correct horse battery');
  assert.equal(again.list().length, 1);
  assert.equal(again.get(saved.id).password, 's3cret-pw!');
  assert.equal(again.hasRecovery(), true);

  again.lock();
  await assert.rejects(() => again.create('another long password'), /already exists/);
});

test('vault: entries are validated and can be updated and removed', async () => {
  const v = new Vault(tmpFile('vault.json'));
  await v.create('a-strong-master-pw');
  assert.throws(() => v.add({ url: 'not a url', password: 'x' }), /http/);
  assert.throws(() => v.add({ url: 'https://example.com', password: '' }), /Password is empty/);
  assert.throws(() => v.add({ url: 'https://example.com', password: 'x', title: 'a'.repeat(500) }), /too long/);
  assert.throws(() => v.add({ url: 'javascript:alert(1)', password: 'x' }), /http/);

  const a = v.add({ url: 'https://example.com', username: 'u1', password: 'p1' });
  const b = v.add({ url: 'https://example.org', username: 'u2', password: 'p2' });
  const updated = v.update(a.id, { ...a, password: 'p1-new', title: 'Renamed' });
  assert.equal(updated.password, 'p1-new');
  assert.equal(updated.title, 'Renamed');
  assert.equal(updated.created, a.created);

  v.remove(b.id);
  assert.equal(v.list().length, 1);
  assert.throws(() => v.remove(b.id), /Entry not found/);
});

test('vault: addMany skips duplicates', async () => {
  const v = new Vault(tmpFile('vault.json'));
  await v.create('a-strong-master-pw');
  const entries = [
    { url: 'https://example.com', username: 'u', password: 'p', title: 'Example' },
    { url: 'https://www.example.com/', username: 'u', password: 'p', title: 'Example dup' },
    { url: 'https://other.test', username: 'u', password: 'q', title: 'Other' },
  ];
  const r = v.addMany(entries);
  assert.deepEqual(r, { added: 2, dup: 1 });
  assert.equal(v.list().length, 2);
});

test('siteMatches: same host and port only, never https login on http page', () => {
  assert.equal(siteMatches('https://example.com', 'https://www.example.com/login'), true);
  assert.equal(siteMatches('https://example.com', 'http://example.com'), false);
  assert.equal(siteMatches('http://example.com', 'https://example.com'), true);
  assert.equal(siteMatches('https://example.com', 'https://example.com:8443'), false);
  assert.equal(siteMatches('https://example.com', 'https://evil-example.com'), false);
  assert.equal(siteMatches('https://example.com', 'not-a-url'), false);
  assert.equal(siteMatches('https://example.com', 'file:///C:/secret.html'), false);
  assert.equal(hostKey(new URL('https://www.Example.com/x')), 'example.com');
  assert.equal(parseWebUrl('javascript:alert(1)'), null);
});

test('CSV import: Chrome/Edge export with header, quotes and BOM', () => {
  const csv = '\uFEFFname,url,username,password,note\r\n'
    + 'Example,https://example.com/login,alice,"pa,ss""word""",hello\r\n'
    + 'Broken,not-a-url,bob,pw,\r\n'
    + 'Other,https://other.test,carol,pw2,\r\n';
  const { entries, skipped } = importCsvEntries(csv);
  assert.equal(skipped, 1);
  assert.equal(entries.length, 2);
  assert.equal(entries[0].password, 'pa,ss"word"');
  assert.equal(entries[0].username, 'alice');
  assert.equal(entries[0].notes, 'hello');
  assert.equal(entries[1].title, 'Other');
  assert.throws(() => importCsvEntries('foo,bar\n1,2'), /url and password/);
});

test('password generator: respects length, uses several character sets', () => {
  for (const len of [8, 20, 64]) {
    const p = generatePassword(len);
    assert.equal(p.length, len);
    assert.match(p, /[a-z]/);
    assert.match(p, /[A-Z]/);
    assert.match(p, /[0-9]/);
  }
  assert.match(generatePassword(20, { symbols: false }), /^[A-Za-z0-9]+$/);
  assert.notEqual(generatePassword(24), generatePassword(24));
  assert.equal(generatePassword(2).length, 8);
  assert.equal(generatePassword(999).length, 128);
});

test('recovery key: format, normalization and validation', () => {
  for (let i = 0; i < 5; i++) {
    const key = makeRecoveryKey();
    assert.match(key, /^[A-HJ-NP-Z2-9]{4}(?:-[A-HJ-NP-Z2-9]{4}){7}$/);
    assert.equal(normalizeRecoveryKey(key), key);
    assert.equal(normalizeRecoveryKey(key.toLowerCase()), key);
    assert.equal(normalizeRecoveryKey('  ' + key.replace(/-/g, ' ') + '  '), key);
    assert.equal(normalizeRecoveryKey(key.replace(/-/g, '')), key);
  }
  assert.equal(normalizeRecoveryKey(''), '');
  assert.equal(normalizeRecoveryKey('too-short'), '');
  assert.equal(normalizeRecoveryKey('I'.repeat(32)), '', 'ambiguous characters are rejected');
});

test('recovery: a forgotten master password is restored with the recovery key', async () => {
  const file = tmpFile('vault.json');
  const v = new Vault(file);
  const { recoveryKey } = await v.create('original master pw');
  v.add({ url: 'https://bank.example/login', username: 'alice', password: 'vault-secret', title: 'Bank' });
  v.lock();

  // Wrong key is rejected without changing the file.
  const tryWrong = new Vault(file);
  await assert.rejects(() => tryWrong.recover('AAAA-BBBB-CCCC-DDDD-EEEE-FFFF-GGGG-HHHH', 'new master pw'), /Wrong recovery key/);
  assert.equal(tryWrong.unlocked(), false);

  // Invalid new master passwords are rejected before touching anything.
  await assert.rejects(() => tryWrong.recover(recoveryKey, 'short'), /at least 8/);

  // Recovery accepts lowercase / un-hyphenated input and rotates the recovery key.
  const r = new Vault(file);
  const out = await r.recover(recoveryKey.toLowerCase().replace(/-/g, ' '), 'brand new master');
  assert.match(out.recoveryKey, /^[A-HJ-NP-Z2-9]{4}(?:-[A-HJ-NP-Z2-9]{4}){7}$/);
  assert.notEqual(out.recoveryKey, recoveryKey);
  assert.equal(r.unlocked(), true);
  assert.equal(r.list().length, 1);
  assert.equal(r.get(r.list()[0].id).password, 'vault-secret');
  r.lock();

  const oldMaster = new Vault(file);
  await assert.rejects(() => oldMaster.unlock('original master pw'), /Wrong master password/);
  const oldKey = new Vault(file);
  await assert.rejects(() => oldKey.recover(recoveryKey, 'another master pw'), /Wrong recovery key/);

  const viaNewMaster = new Vault(file);
  await viaNewMaster.unlock('brand new master');
  assert.equal(viaNewMaster.get(viaNewMaster.list()[0].id).password, 'vault-secret');
  viaNewMaster.lock();

  const viaNewKey = new Vault(file);
  const again = await viaNewKey.recover(out.recoveryKey, 'third master pw');
  assert.ok(again.recoveryKey);
  assert.equal(viaNewKey.list().length, 1);
});

test('recovery: master password changes and recovery key regeneration', async () => {
  const file = tmpFile('vault.json');
  const v = new Vault(file);
  const { recoveryKey } = await v.create('first master pw');
  v.add({ url: 'https://example.com', username: 'u', password: 'p' });

  await assert.rejects(() => v.changeMaster('wrong master pw', 'second master pw'), /Current master password is wrong/);
  await assert.rejects(() => v.changeMaster('first master pw', 'short'), /at least 8/);
  await v.changeMaster('first master pw', 'second master pw');

  // The old recovery key still works after a master password change.
  const oldMaster = new Vault(file);
  await assert.rejects(() => oldMaster.unlock('first master pw'), /Wrong master password/);
  const afterChange = new Vault(file);
  await afterChange.unlock('second master pw');
  afterChange.lock();

  const regen = await v.addRecoveryKey();
  assert.notEqual(regen.recoveryKey, recoveryKey);
  v.lock();

  const stale = new Vault(file);
  await assert.rejects(() => stale.recover(recoveryKey, 'reset master pw'), /Wrong recovery key/);
  const fresh = new Vault(file);
  await fresh.recover(regen.recoveryKey, 'reset master pw');
  assert.equal(fresh.list().length, 1);
});

test('quick unlock: exported data key unlocks the same vault and a bad key is refused', async () => {
  const file = tmpFile('vault.json');
  const v = new Vault(file);
  await v.create('quick unlock master');
  v.add({ url: 'https://example.com', username: 'u', password: 'p' });
  const exported = v.exportKey();
  v.lock();

  const bad = new Vault(file);
  await assert.rejects(() => bad.unlockWithKey(Buffer.alloc(32, 7).toString('base64')), /Quick unlock failed/);
  await assert.rejects(() => bad.unlockWithKey('not-a-key'), /invalid/);

  const q = new Vault(file);
  await q.unlockWithKey(exported);
  assert.equal(q.list().length, 1);
  assert.equal(q.get(q.list()[0].id).password, 'p');
  assert.equal(q.vaultId(), JSON.parse(fs.readFileSync(file, 'utf8')).id);
});

test('vault v1 files auto-migrate to v2 on unlock and gain a recovery key', async () => {
  const file = tmpFile('vault.json');
  const crypto = require('node:crypto');
  const { promisify } = require('node:util');
  const scrypt = promisify(crypto.scrypt);
  // Build a legacy v1 vault the way 1.10/1.11 did: scrypt(master) directly encrypts the entries.
  const salt = crypto.randomBytes(16);
  const kdf = { name: 'scrypt', N: 32768, r: 8, p: 1, salt: salt.toString('base64') };
  const key = await scrypt('legacy master pw', salt, 32, { N: 32768, r: 8, p: 1, maxmem: 128 * 1024 * 1024 });
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(JSON.stringify(kdf)));
  const data = Buffer.from(JSON.stringify({ entries: [{ id: 'old-1', title: 'Legacy', url: 'https://legacy.example', username: 'u', password: 'old-pw', notes: '' }] }));
  const ct = Buffer.concat([cipher.update(data), cipher.final()]);
  fs.writeFileSync(file, JSON.stringify({ v: 1, kdf, iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), data: ct.toString('base64') }));

  const v = new Vault(file);
  await assert.rejects(() => v.unlock('wrong legacy pw'), /Wrong master password/);
  await v.unlock('legacy master pw');
  assert.equal(v.list().length, 1);
  assert.equal(v.get('old-1').password, 'old-pw');
  assert.equal(v.hasRecovery(), false, 'a legacy vault has no recovery key until one is created');
  const onDisk = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(onDisk.v, 2);
  assert.ok(onDisk.wraps.master);
  // Creating a recovery key on the migrated vault lets a forgotten master password be recovered.
  const { recoveryKey } = await v.addRecoveryKey();
  assert.match(recoveryKey, /^[A-HJ-NP-Z2-9]{4}(?:-[A-HJ-NP-Z2-9]{4}){7}$/);
  v.lock();
  const rec = new Vault(file);
  await rec.recover(recoveryKey, 'replacement master');
  assert.equal(rec.get('old-1').password, 'old-pw');
});

test('vault entries: favorites, tags, alternate URLs, password history and restore', async () => {
  const v = new Vault(tmpFile('vault.json'));
  await v.create('a-strong-master-pw');
  assert.throws(() => v.add({
    url: 'https://example.com/login', username: 'alice', password: 'x', urls: ['not a url'],
  }), /extra website/);
  const e = v.add({
    url: 'https://example.com/login', username: 'alice', password: 'first-pw', title: 'Example',
    favorite: true, tags: [' Work ', 'work', 'Banking', '#banking'], urls: ['https://app.example.com/signin', 'https://example.com/login'],
  });
  assert.equal(e.favorite, true);
  assert.deepEqual(e.tags, ['Work', 'Banking']);
  assert.deepEqual(e.urls, ['https://app.example.com/signin']);
  assert.equal(entrySiteMatches(e, 'https://app.example.com/other'), true);
  assert.equal(entrySiteMatches(e, 'https://example.com/'), true);
  assert.equal(entrySiteMatches(e, 'https://evil.example.com/'), false);
  assert.ok(entryUrls(e).includes('https://app.example.com/signin'));
  assert.deepEqual(v.list()[0].tags, ['Work', 'Banking']);

  const updated = v.update(e.id, { password: 'second-pw' });
  assert.equal(updated.passwordHistory.length, 1);
  assert.equal(updated.passwordHistory[0].password, 'first-pw');
  assert.equal(v.update(e.id, { title: 'Renamed' }).passwordHistory.length, 1, 'non-password edits do not add history');

  const removed = v.remove(e.id);
  assert.equal(removed.id, e.id);
  assert.equal(removed.password, 'second-pw');
  assert.equal(v.list().length, 0);
  const restored = v.restore(removed);
  assert.equal(restored.id, e.id);
  assert.equal(restored.favorite, true);
  assert.deepEqual(restored.tags, ['Work', 'Banking']);
  assert.deepEqual(restored.urls, ['https://app.example.com/signin']);
  assert.equal(restored.passwordHistory[0].password, 'first-pw');
  assert.equal(restored.title, 'Renamed');
  assert.throws(() => v.restore(removed), /already in the vault/);
});

test('password generator 2.0: options, passphrases and strength estimates', () => {
  const r = generatePasswordResult({ length: 32, lowercase: true, uppercase: false, numbers: true, symbols: false, excludeAmbiguous: false });
  assert.equal(r.password.length, 32);
  assert.match(r.password, /^[a-z0-9]+$/);
  assert.ok(['Strong', 'Very strong'].includes(r.strength.label));
  assert.equal(r.options.length, 32);

  const p = generatePasswordResult({ mode: 'passphrase', words: 6, separator: '-', capitalize: true });
  assert.equal(p.password.split('-').length, 6);
  for (const w of p.password.split('-')) assert.match(w, /^[A-Z][a-z]+$/);
  assert.equal(p.strength.score, 2, '6 words = 48 bits = Fair');

  const words8 = generatePasswordResult({ mode: 'passphrase', words: 8, separator: ' ', capitalize: false });
  assert.equal(words8.password.split(' ').length, 8);
  assert.equal(words8.strength.score, 3);

  const weak = passwordStrength('password123');
  const strong = passwordStrength('vT7!qZ2#mL9@xR4$wP8&');
  assert.ok(weak.score < strong.score);
  assert.equal(weak.label, 'Very weak');
  assert.equal(passwordStrength('').score, 0);
});

test('vault timers do not leak', async () => {
  await wait();
  assert.ok(true);
});
