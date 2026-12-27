'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { commandFor, isRepeatable } = require('../shortcuts');

const key = (k, mods = {}, extra = {}) => ({
  type: 'keyDown', key: k, code: extra.code || '', control: false, alt: false, shift: false, meta: false, ...mods, ...extra,
});

test('existing browser shortcuts keep working', () => {
  assert.equal(commandFor(key('t', { control: true })), 'tab.new');
  assert.equal(commandFor(key('w', { control: true })), 'tab.close');
  assert.equal(commandFor(key('l', { control: true })), 'focus.address');
  assert.equal(commandFor(key('d', { control: true })), 'bookmark.toggle');
  assert.equal(commandFor(key('r', { control: true })), 'reload');
  assert.equal(commandFor(key('h', { control: true })), 'panel.history');
  assert.equal(commandFor(key('j', { control: true })), 'panel.downloads');
});

test('new tab and window-management shortcuts', () => {
  assert.equal(commandFor(key('T', { control: true, shift: true })), 'tab.reopen');
  assert.equal(commandFor(key('N', { control: true, shift: true })), 'tab.private');
  assert.equal(commandFor(key('A', { control: true, shift: true })), 'tabs.search');
  assert.equal(commandFor(key('Tab', { control: true })), 'tab.next');
  assert.equal(commandFor(key('Tab', { control: true, shift: true })), 'tab.prev');
  assert.equal(commandFor(key('PageDown', { control: true })), 'tab.next');
  assert.equal(commandFor(key('PageUp', { control: true })), 'tab.prev');
  for (let n = 1; n <= 9; n++) assert.equal(commandFor(key(String(n), { control: true })), 'tab.goto.' + n);
});

test('find, zoom and help shortcuts', () => {
  assert.equal(commandFor(key('f', { control: true })), 'find.open');
  assert.equal(commandFor(key('F3')), 'find.next');
  assert.equal(commandFor(key('F3', { shift: true })), 'find.prev');
  assert.equal(commandFor(key('F1')), 'about');
  assert.equal(commandFor(key('F5')), 'reload');
  assert.equal(commandFor(key('F9')), 'reader.toggle');
  assert.equal(commandFor(key('F9', { shift: true })), null);
  assert.equal(commandFor(key('F9', { control: true })), null);
  assert.equal(commandFor(key('=', { control: true })), 'zoom.in');
  assert.equal(commandFor(key('+', { control: true, shift: true })), 'zoom.in');
  assert.equal(commandFor(key('', { control: true }, { code: 'NumpadAdd' })), 'zoom.in');
  assert.equal(commandFor(key('-', { control: true })), 'zoom.out');
  assert.equal(commandFor(key('_', { control: true, shift: true })), 'zoom.out');
  assert.equal(commandFor(key('', { control: true }, { code: 'NumpadSubtract' })), 'zoom.out');
  assert.equal(commandFor(key('0', { control: true })), 'zoom.reset');
});

test('Alt+Left/Right navigate history and Alt+other is ignored', () => {
  assert.equal(commandFor(key('ArrowLeft', { alt: true })), 'back');
  assert.equal(commandFor(key('ArrowRight', { alt: true })), 'forward');
  assert.equal(commandFor(key('Left', { alt: true })), 'back');
  assert.equal(commandFor(key('Right', { alt: true })), 'forward');
  assert.equal(commandFor(key('ArrowLeft', { alt: true, control: true })), null);
  assert.equal(commandFor(key('ArrowDown', { alt: true })), null);
  assert.equal(commandFor(key('BrowserBack')), 'back');
  assert.equal(commandFor(key('BrowserForward')), 'forward');
});

test('plain typing, key-up events and unrelated chords are ignored', () => {
  assert.equal(commandFor(key('a')), null);
  assert.equal(commandFor(key('F1', { control: true })), null);
  assert.equal(commandFor({ ...key('t', { control: true }), type: 'keyUp' }), null);
  assert.equal(commandFor(key('t', { meta: true })), null);
  assert.equal(commandFor(key('t', { control: true, alt: true })), null);
  assert.equal(commandFor(key('Tab')), null);
  assert.equal(commandFor(null), null);
});

test('repeatable commands are only zoom and find steps', () => {
  assert.equal(isRepeatable('zoom.in'), true);
  assert.equal(isRepeatable('find.next'), true);
  assert.equal(isRepeatable('tab.new'), false);
  assert.equal(isRepeatable('tab.private'), false);
  assert.equal(isRepeatable('tab.close'), false);
  assert.equal(isRepeatable('reader.toggle'), false);
});
