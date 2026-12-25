'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { LEVELS, MIN, MAX, clamp, step, originKey, format, sanitize } = require('../zoom');

test('zoom steps through the preset levels in both directions', () => {
  assert.equal(step(1, 1), 1.1);
  assert.equal(step(1.1, 1), 1.25);
  assert.equal(step(1, -1), 0.9);
  assert.equal(step(0.9, -1), 0.8);
  assert.equal(step(1, 1), 1.1);
});

test('zoom clamps at the ends of the range and resets to 100%', () => {
  assert.equal(step(MAX, 1), MAX);
  assert.equal(step(MIN, -1), MIN);
  assert.equal(step(0.33, 1), 0.5);
  assert.equal(step(0.33, -1), 0.25);
  assert.equal(clamp(99), MAX);
  assert.equal(clamp(0.01), MIN);
  assert.equal(clamp('nonsense'), 1);
  for (let i = 1; i < LEVELS.length; i++) assert.ok(LEVELS[i] > LEVELS[i - 1]);
});

test('only http and https origins get a saved zoom level', () => {
  assert.equal(originKey('https://Example.com:443/path?q=1'), 'https://example.com');
  assert.equal(originKey('http://example.com:8080/x'), 'http://example.com:8080');
  assert.equal(originKey('https://sub.example.com/'), 'https://sub.example.com');
  assert.equal(originKey('file:///C:/app/newtab.html'), '');
  assert.equal(originKey('data:text/html,hi'), '');
  assert.equal(originKey('not a url'), '');
  assert.equal(originKey(null), '');
});

test('stored zoom map is sanitized', () => {
  const clean = sanitize({
    'https://example.com': 1.25,
    'http://example.org:8080': 0.8,
    'https://default.example': 1,
    'https://too-big.example': 99,
    'https://negative.example': -1,
    'https://bad.example/path': 1.5,
    'file:///C:/x': 2,
    'not-an-origin': 1.5,
    'https://nan.example': 'abc',
  });
  assert.deepEqual(clean, { 'https://example.com': 1.25, 'http://example.org:8080': 0.8 });
  assert.deepEqual(sanitize(null), {});
  assert.deepEqual(sanitize([1, 2]), {});
});

test('zoom factors are formatted as percentages', () => {
  assert.equal(format(1), '100%');
  assert.equal(format(1.25), '125%');
  assert.equal(format(0.9), '90%');
  assert.equal(format(0.33), '33%');
});
