'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const appDir = path.join(__dirname, '..');
const repoDir = path.join(appDir, '..');
const donations = JSON.parse(fs.readFileSync(path.join(appDir, 'donations.json'), 'utf8'));

// --- minimal address validators so a typo can never reach the donate page ---
const BECH32 = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l';
function bech32Valid(addr) {
  const pos = addr.lastIndexOf('1');
  if (pos < 1 || pos + 7 > addr.length || addr !== addr.toLowerCase()) return false;
  const hrp = addr.slice(0, pos);
  const data = [...addr.slice(pos + 1)].map((c) => BECH32.indexOf(c));
  if (data.includes(-1)) return false;
  const GEN = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
  const values = [...[...hrp].map((c) => c.charCodeAt(0) >> 5), 0, ...[...hrp].map((c) => c.charCodeAt(0) & 31), ...data];
  let chk = 1;
  for (const v of values) {
    const top = chk >> 25;
    chk = ((chk & 0x1ffffff) << 5) ^ v;
    for (let i = 0; i < 5; i++) if ((top >> i) & 1) chk ^= GEN[i];
  }
  return chk === 1; // bech32 (segwit v0)
}
const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
function base58CheckValid(addr) {
  let n = 0n;
  for (const c of addr) {
    const i = B58.indexOf(c);
    if (i < 0) return false;
    n = n * 58n + BigInt(i);
  }
  let hex = n.toString(16);
  if (hex.length % 2) hex = '0' + hex;
  const raw = Buffer.from(hex, 'hex');
  const body = raw.subarray(0, -4);
  const check = raw.subarray(-4);
  const want = crypto.createHash('sha256').update(crypto.createHash('sha256').update(body).digest()).digest().subarray(0, 4);
  return check.equals(want);
}
const validators = {
  btc: (a) => bech32Valid(a),
  ltc: (a) => a.length === 34 && (a.startsWith('L') || a.startsWith('M')) && base58CheckValid(a),
  eth: (a) => /^0x[0-9a-fA-F]{40}$/.test(a),
};

test('donations.json: every configured coin has a well-formed address', () => {
  assert.ok(Array.isArray(donations.coins) && donations.coins.length > 0);
  for (const c of donations.coins) {
    assert.equal(typeof c.name, 'string');
    assert.match(c.ticker, /^[A-Z]{2,6}$/);
    assert.ok(c.name.length > 0 && c.name.length <= 40);
    assert.ok(c.address.length >= 20 && !/\s/.test(c.address), `bad address for ${c.ticker}`);
    const check = validators[String(c.id).toLowerCase()];
    assert.ok(check, `no validator for ${c.id}`);
    assert.equal(check(c.address), true, `${c.ticker} address failed checksum/format validation: ${c.address}`);
    assert.ok(typeof c.uri === 'string' && /^[a-z]+:$/.test(c.uri), 'uri must be a scheme prefix such as bitcoin:');
  }
});

test('site/donations.js is in sync with app/donations.json', () => {
  const sitePath = path.join(repoDir, 'site', 'donations.js');
  const src = fs.readFileSync(sitePath, 'utf8');
  const sandbox = { window: {} };
  // eslint-disable-next-line no-new-func
  new Function('window', src)(sandbox.window);
  assert.deepEqual(sandbox.window.WB_DONATIONS.coins, donations.coins);
});

test('the donate page and its preload ship alongside the app', () => {
  for (const f of ['donate.html', 'donate.js', 'donate-preload.js', 'vendor/qrcode.js', 'donations.json', 'icon.ico']) {
    assert.equal(fs.existsSync(path.join(appDir, f)), true, `missing ${f}`);
  }
  const html = fs.readFileSync(path.join(appDir, 'donate.html'), 'utf8');
  assert.match(html, /Content-Security-Policy/);
  assert.ok(!/https?:\/\/(?!github\.com\/WrenchBrowser)/.test(html.replace(/https:\/\/github\.com\/WrenchBrowser\/[^"']+/g, '')), 'donate page must not load remote resources');
  assert.ok(!/<(img|iframe|link)[^>]+https?:/i.test(html), 'donate page must not embed remote assets');
});

test('the landing page loads no third-party resources', () => {
  const siteDir = path.join(repoDir, 'site');
  const html = fs.readFileSync(path.join(siteDir, 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(siteDir, 'styles.css'), 'utf8');
  const js = fs.readFileSync(path.join(siteDir, 'script.js'), 'utf8');
  const combined = html + '\n' + css + '\n' + js;
  // Only plain links (href to GitHub) may be external; no external src/url()/fetch/import.
  assert.ok(!/(?:src|srcset)\s*=\s*["']https?:/i.test(html));
  assert.ok(!/url\(\s*["']?https?:/i.test(css));
  assert.ok(!/@import/i.test(css));
  assert.ok(!/\b(fetch|XMLHttpRequest|sendBeacon|WebSocket|EventSource)\b/.test(js));
  assert.ok(!/<script[^>]+src=["']https?:/i.test(html));
  assert.ok(!/<link[^>]+href=["']https?:\/\/(?!(?:github\.com|wrenchbrowser\.github\.io\/wrenchbrowse\/))/i.test(html));
  assert.ok(!/fonts\.googleapis|fonts\.gstatic|google-analytics|googletagmanager|cdn\./i.test(combined));
});
