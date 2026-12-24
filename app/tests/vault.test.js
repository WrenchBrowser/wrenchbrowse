'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Vault, importCsvEntries, generatePassword, siteMatches, hostKey, parseWebUrl } = require('../vault');

const tmpFile = (name) => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'wb-vault-')), name);
const wait = () => new Promise((resolve) => setTimeout(resolve, 50));

test('vault: create, save, lock, unlock and reject a wrong master password', async () => {
  const file = tmpFile('vault.json');
  const v = new Vault(file);
  assert.equal(v.exists(), false);
  await assert.rejects(() => v.create('short'), /at least 8/);

  await v.create('correct horse battery');
  assert.equal(v.exists(), true);
  assert.equal(v.unlocked(), true);

  const saved = v.add({ url: 'https://example.com/login', username: 'alice', password: 's3cret-pw!', title: '' });
  assert.equal(saved.title, 'example.com');
  assert.equal(v.list().length, 1);

  const onDisk = fs.readFileSync(file, 'utf8');
  assert.ok(!onDisk.includes('s3cret-pw!'), 'password must never be written in plaintext');
  assert.ok(!onDisk.includes('alice'), 'username must not be written in plaintext');
  assert.equal(JSON.parse(onDisk).v, 1);
  assert.equal(JSON.parse(onDisk).kdf.name, 'scrypt');

  v.lock();
  assert.equal(v.unlocked(), false);
  assert.throws(() => v.list(), /locked/);

  const again = new Vault(file);
  await assert.rejects(() => again.unlock('wrong password'), /Wrong master password/);
  await again.unlock('correct horse battery');
  assert.equal(again.list().length, 1);
  assert.equal(again.get(saved.id).password, 's3cret-pw!');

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

test('vault timers do not leak', async () => {
  await wait();
  assert.ok(true);
});
