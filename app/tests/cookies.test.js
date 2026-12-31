'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../cookies');

test('cookies: siteOf handles common multi-part public suffixes and IPs', () => {
  assert.equal(C.siteOf('www.example.com'), 'example.com');
  assert.equal(C.siteOf('.shop.example.co.uk'), 'example.co.uk');
  assert.equal(C.siteOf('a.b.c.com.au'), 'c.com.au');
  assert.equal(C.siteOf('localhost'), 'localhost');
  assert.equal(C.siteOf('127.0.0.1'), '127.0.0.1');
  assert.equal(C.siteOf('[::1]'), '::1');
  assert.equal(C.siteOf(''), '');
});

test('cookies: isThirdParty compares registrable domains and ignores non-http contexts', () => {
  assert.equal(C.isThirdParty('https://cdn.example.com/a.js', 'https://shop.example.com/'), false);
  assert.equal(C.isThirdParty('https://tracker.net/pixel', 'https://shop.example.com/'), true);
  assert.equal(C.isThirdParty('https://a.example.co.uk/x', 'https://b.example.co.uk/'), false);
  assert.equal(C.isThirdParty('https://other.co.uk/x', 'https://example.co.uk/'), true);
  assert.equal(C.isThirdParty('https://cdn.example.com/a.js', 'file:///C:/page.html'), false);
  assert.equal(C.isThirdParty('chrome-extension://abc/x', 'https://example.com/'), false);
  assert.equal(C.isThirdParty('not a url', 'https://example.com/'), false);
});

test('cookies: normalizeDomain accepts addresses and rejects junk', () => {
  assert.equal(C.normalizeDomain('Example.COM'), 'example.com');
  assert.equal(C.normalizeDomain('https://example.com:8443/login?x=1'), 'example.com');
  assert.equal(C.normalizeDomain('sub.example.com/path'), 'sub.example.com');
  assert.equal(C.normalizeDomain('.example.com'), 'example.com');
  assert.equal(C.normalizeDomain('example.com:8080'), 'example.com');
  assert.equal(C.normalizeDomain('localhost'), 'localhost');
  assert.equal(C.normalizeDomain(''), '');
  assert.equal(C.normalizeDomain('http://'), '');
  assert.equal(C.normalizeDomain('ftp://example.com'), '');
  assert.equal(C.normalizeDomain('exa mple.com'), '');
  assert.equal(C.normalizeDomain('-bad.example.com'), '');
  assert.equal(C.normalizeDomain('a'.repeat(260)), '');
  assert.equal(C.normalizeDomain('javascript:alert(1)'), '');
});

test('cookies: allowlist keeps a domain and its subdomains only', () => {
  const allow = ['example.com', ' https://Bank.Example.org/login ', 'bad domain'];
  assert.equal(C.domainAllowed('example.com', allow), true);
  assert.equal(C.domainAllowed('accounts.example.com', allow), true);
  assert.equal(C.domainAllowed('notexample.com', allow), false);
  assert.equal(C.domainAllowed('bank.example.org', allow), true);
  assert.equal(C.domainAllowed('example.org', allow), false);
  assert.equal(C.domainAllowed('example.com', []), false);
  assert.equal(C.domainAllowed('', allow), false);
});

test('cookies: cookiesToClear removes exactly what the allowlist does not cover', () => {
  const jar = [
    { domain: '.example.com', name: 'sid' },
    { domain: 'accounts.example.com', name: 'pref' },
    { domain: '.tracker.net', name: 'tid' },
    { domain: 'news.ycombinator.com', name: 'user' },
    { domain: '', name: 'weird' },
  ];
  const clear = C.cookiesToClear(jar, ['example.com', 'ycombinator.com']);
  assert.deepEqual(clear.map((c) => c.name), ['tid', 'weird']);
  assert.equal(C.cookiesToClear(jar, []).length, jar.length);
});

test('cookies: grouping, host cleanup and removal URLs', () => {
  const jar = [
    { domain: '.b.example.com', name: 'a', path: '/' },
    { domain: 'b.example.com', name: 'b', path: '/x', secure: true },
    { domain: '.a.example.com', name: 'c' },
    { domain: '', name: 'skip' },
  ];
  assert.deepEqual(C.groupCookies(jar), [
    { domain: 'a.example.com', count: 1 },
    { domain: 'b.example.com', count: 2 },
  ]);
  assert.equal(C.cookieHost({ domain: '.Example.COM' }), 'example.com');
  assert.equal(C.cookieRemovalUrl({ domain: '.example.com', path: '/', secure: false }), 'http://example.com/');
  assert.equal(C.cookieRemovalUrl({ domain: '.example.com', path: '/app', secure: true }), 'https://example.com/app');
  assert.equal(C.cookieRemovalUrl({ domain: 'example.com' }), 'http://example.com/');
  assert.equal(C.cookieRemovalUrl({ domain: '' }), '');
  assert.ok(C.COOKIE_STORAGE_TYPES.includes('cookies') && C.COOKIE_STORAGE_TYPES.includes('localStorage'));
});
