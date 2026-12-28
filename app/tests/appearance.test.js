'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const A = require('../appearance');

function parseHex(hex) {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
function contrast(a, b) {
  const lin = (hex) => parseHex(hex).map((n) => {
    const s = n / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  const lum = (hex) => { const [r, g, b] = lin(hex); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const x = lum(a); const y = lum(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

test('appearance defaults are local, conservative and valid', () => {
  const d = A.appearanceDefaults();
  assert.deepEqual(d, { theme: 'default', accent: '#8b5cf6', bookmarksBar: true, ntClock: true, ntLinks: true, reduceMotion: false });
  assert.ok(A.validTheme('default') && A.validTheme('light'));
  assert.ok(!A.validTheme('neon') && !A.validTheme('__proto__'));
  assert.ok(A.validAccent('#8b5cf6') && A.validAccent('#ABCDEF'));
  for (const bad of ['red', '#fff', '#12345g', 'javascript:alert(1)', null, 42]) assert.ok(!A.validAccent(bad));
});

test('normalizeAppearance falls back for invalid values and lowercases accents', () => {
  assert.deepEqual(A.normalizeAppearance(null), A.appearanceDefaults());
  assert.deepEqual(A.normalizeAppearance({ theme: 'nope', accent: 'url(x)', bookmarksBar: 'yes', ntClock: 0 }), A.appearanceDefaults());
  const out = A.normalizeAppearance({ theme: 'light', accent: '#ABCDEF', bookmarksBar: false, ntClock: false, ntLinks: false, reduceMotion: true });
  assert.deepEqual(out, { theme: 'light', accent: '#abcdef', bookmarksBar: false, ntClock: false, ntLinks: false, reduceMotion: true });
});

test('mergeAppearance patches only valid fields', () => {
  const base = A.normalizeAppearance({ theme: 'forest', accent: '#22c55e', ntClock: false });
  const merged = A.mergeAppearance(base, { theme: 'ember', accent: '#F97316', ntLinks: false });
  assert.deepEqual(merged, { theme: 'ember', accent: '#f97316', bookmarksBar: true, ntClock: false, ntLinks: false, reduceMotion: false });
  // Invalid or hostile patch values leave the current appearance untouched.
  const same = A.mergeAppearance(merged, { theme: 'x', accent: 'red', ntClock: 'false', reduceMotion: 1 });
  assert.deepEqual(same, merged);
});

test('every theme and accent preset is complete and well-formed', () => {
  const fields = ['name', 'dark', 'accent', 'bg', 'panelBg', 'surface', 'surface2', 'hover', 'hoverSoft', 'line', 'lineSoft',
    'text', 'muted', 'startBg', 'startSurface', 'startSurface2', 'startLine', 'startMuted',
    'privateSurface', 'privateStrong', 'privateBar', 'privateBm', 'privateBadge', 'privateText',
    'warnBg', 'warnBorder', 'danger', 'matchBg', 'busyBg', 'gold', 'scrim', 'shadow'];
  assert.equal(A.THEME_ORDER.length, 5);
  for (const id of A.THEME_ORDER) {
    const t = A.THEMES[id];
    assert.ok(t, `missing theme ${id}`);
    for (const f of fields) assert.ok(f in t, `theme ${id} missing ${f}`);
    assert.ok(A.validAccent(t.accent), `theme ${id} accent invalid`);
    const preset = A.ACCENTS.find((a) => a.hex === t.accent);
    assert.ok(preset, `theme ${id} default accent should be one of the swatches`);
    for (const f of fields) {
      if (typeof t[f] === 'string' && t[f].startsWith('#')) assert.ok(A.validAccent(t[f]), `theme ${id}.${f} not a hex color`);
    }
  }
  for (const a of A.ACCENTS) {
    assert.ok(a.id && a.name && A.validAccent(a.hex));
    assert.equal(a.hex, a.hex.toLowerCase());
  }
  const hexes = A.ACCENTS.map((a) => a.hex);
  assert.equal(new Set(hexes).size, hexes.length, 'accent swatches must be unique');
});

test('varsFor returns theme variables and applies accent overrides', () => {
  const def = A.varsFor({});
  assert.equal(def['--bg'], '#16131c');
  assert.equal(def['--accent'], '#8b5cf6');
  assert.equal(def['--scheme'], 'dark');
  assert.equal(def['--start-bg'], '#13131a');
  const custom = A.varsFor({ theme: 'midnight', accent: '#14b8a6' });
  assert.equal(custom['--bg'], A.THEMES.midnight.bg);
  assert.equal(custom['--accent'], '#14b8a6');
  assert.notEqual(custom['--accent-soft'], def['--accent-soft']);
  assert.notEqual(custom['--accent-glow'], def['--accent-glow']);
  const light = A.varsFor({ theme: 'light' });
  assert.equal(light['--scheme'], 'light');
  assert.equal(light['--bg'], A.THEMES.light.bg);
});

test('accent ink stays readable on every accent for every theme', () => {
  for (const theme of A.THEME_ORDER) {
    for (const accent of [A.DEFAULT_ACCENT, ...A.ACCENTS.map((a) => a.hex)]) {
      const vars = A.varsFor({ theme, accent });
      const ratio = contrast(vars['--accent'], vars['--accent-ink']);
      assert.ok(ratio >= 4.0, `accent ${accent} in ${theme}: ink contrast ${ratio.toFixed(2)}`);
      const softRatio = contrast(vars['--accent-soft'], vars[theme === 'light' ? '--bg' : '--bg']);
      assert.ok(softRatio >= 3.0, `accent-soft ${accent} in ${theme}: contrast ${softRatio.toFixed(2)}`);
    }
  }
});

test('apply writes CSS custom properties to an element', () => {
  const props = {};
  const fake = { style: { setProperty: (k, v) => { props[k] = v; } } };
  A.apply(fake, { theme: 'light', accent: '#ec4899' });
  assert.equal(props['--accent'], '#ec4899');
  assert.equal(props['--scheme'], 'light');
  assert.equal(props['--bg'], A.THEMES.light.bg);
  assert.equal(A.apply(null, {}), undefined);
});

test('desktop pages load the shared appearance model and expose customization controls', () => {
  const dir = path.join(__dirname, '..');
  const index = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
  assert.ok(index.indexOf('src="appearance.js"') < index.indexOf('src="renderer.js"'));
  for (const id of ['theme', 'accentSwatches', 'accentCustom', 'optBookmarksBar', 'optClock', 'optLinks', 'optReduceMotion', 'resetAppearance']) {
    assert.ok(index.includes(`id="${id}"`), `settings tab missing control #${id}`);
  }
  assert.ok(index.includes('body.nobm #bm') && index.includes('body.nobm #panel'), 'bookmarks bar toggle must update layout');
  const newtab = fs.readFileSync(path.join(dir, 'newtab.html'), 'utf8');
  assert.ok(newtab.includes('src="appearance.js"'));
  assert.ok(newtab.includes('__wbApplyAppearance'));
  assert.ok(newtab.includes('no-clock') && newtab.includes('no-links') && newtab.includes('reduce-motion'));
  const suggest = fs.readFileSync(path.join(dir, 'suggest.html'), 'utf8');
  assert.ok(suggest.includes('src="appearance.js"') && suggest.includes('suggest-ui.js'));
  const renderer = fs.readFileSync(path.join(dir, 'renderer.js'), 'utf8');
  assert.ok(renderer.includes('window.api.setSettings') && renderer.includes('appearanceMsg'));
  const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
  assert.ok(pkg.build.files.includes('appearance.js'), 'packaged app must include appearance.js');
});
