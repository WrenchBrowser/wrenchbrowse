'use strict';
// Maps Electron `before-input-event` input objects to browser commands.
// Pure and framework-free so the shortcut table is easy to read and unit test.

const TOGGLE_COMMANDS = new Set([
  'tab.new', 'tab.private', 'tab.close', 'tab.reopen', 'tabs.search', 'bookmark.toggle',
  'reader.toggle', 'find.open', 'about', 'panel.history', 'panel.downloads', 'focus.address',
]);

function commandFor(input) {
  if (!input || input.type !== 'keyDown') return null;
  const key = String(input.key || '');
  const low = key.toLowerCase();
  const code = String(input.code || '');
  const ctrl = input.control === true;
  const alt = input.alt === true;
  const shift = input.shift === true;
  const meta = input.meta === true;

  if (meta) return null;

  // Function keys (no modifiers, or Shift+F3 for the previous find match).
  if (!ctrl && !alt) {
    if (key === 'F1' && !shift) return 'about';
    if (key === 'F3') return shift ? 'find.prev' : 'find.next';
    if (key === 'F5' && !shift) return 'reload';
    if (key === 'F9' && !shift) return 'reader.toggle';
    if (key === 'BrowserBack' && !shift) return 'back';
    if (key === 'BrowserForward' && !shift) return 'forward';
  }

  // Alt+Left / Alt+Right navigate history. Accept both DOM key names and Electron key codes.
  if (alt && !ctrl && !shift) {
    if (key === 'ArrowLeft' || key === 'Left') return 'back';
    if (key === 'ArrowRight' || key === 'Right') return 'forward';
    return null;
  }

  if (!ctrl || alt) return null;

  if (shift) {
    if (low === 't') return 'tab.reopen';
    if (low === 'n') return 'tab.private';
    if (low === 'a') return 'tabs.search';
    if (key === 'Tab') return 'tab.prev';
    if (key === 'PageUp') return 'tab.prev';
    if (key === 'PageDown') return 'tab.next';
  } else {
    if (low === 't') return 'tab.new';
    if (low === 'w') return 'tab.close';
    if (low === 'l') return 'focus.address';
    if (low === 'd') return 'bookmark.toggle';
    if (low === 'r') return 'reload';
    if (low === 'h') return 'panel.history';
    if (low === 'j') return 'panel.downloads';
    if (low === 'f') return 'find.open';
    if (key === 'Tab') return 'tab.next';
    if (key === 'PageDown') return 'tab.next';
    if (key === 'PageUp') return 'tab.prev';
    if (key === '0') return 'zoom.reset';
    if (/^[1-9]$/.test(key)) return 'tab.goto.' + key;
  }

  // Zoom works with or without Shift because "+" is Shift+"=" on most layouts.
  if (key === '=' || key === '+' || key === 'Add' || code === 'NumpadAdd') return 'zoom.in';
  if (key === '-' || key === '_' || key === 'Subtract' || code === 'NumpadSubtract') return 'zoom.out';
  return null;
}

function isRepeatable(cmd) {
  return cmd === 'zoom.in' || cmd === 'zoom.out' || cmd === 'find.next' || cmd === 'find.prev';
}

module.exports = { commandFor, isRepeatable, TOGGLE_COMMANDS };
