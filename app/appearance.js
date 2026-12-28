'use strict';
// Shared appearance model for the toolbar/panel, new tab page and address-bar suggestions.
// Pure data + helpers only: no network, no filesystem, no Electron APIs. Used by main.js
// (validation, window/suggestion backgrounds) and by the HTML pages via <script src>.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.WBAppearance = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const DEFAULT_ACCENT = '#8b5cf6';

  const ACCENTS = [
    { id: 'violet', name: 'Violet', hex: '#8b5cf6' },
    { id: 'indigo', name: 'Indigo', hex: '#6366f1' },
    { id: 'blue', name: 'Blue', hex: '#3b82f6' },
    { id: 'teal', name: 'Teal', hex: '#14b8a6' },
    { id: 'green', name: 'Green', hex: '#22c55e' },
    { id: 'amber', name: 'Amber', hex: '#f59e0b' },
    { id: 'orange', name: 'Orange', hex: '#f97316' },
    { id: 'rose', name: 'Rose', hex: '#f43f5e' },
    { id: 'pink', name: 'Pink', hex: '#ec4899' },
  ];

  const THEME_ORDER = ['default', 'midnight', 'forest', 'ember', 'light'];

  const THEMES = {
    default: {
      name: 'Wrench Dark', dark: true, accent: '#8b5cf6',
      bg: '#16131c', panelBg: '#1c1825', surface: '#231f2d', surface2: '#332c44',
      hover: '#3b3350', hoverSoft: '#2a2438', line: '#4a4160', lineSoft: '#2c2638',
      text: '#eeeeee', muted: '#b9b3cc',
      startBg: '#13131a', startSurface: '#1c1c26', startSurface2: '#242433', startLine: '#2c2c3d', startMuted: '#8d8ba3',
      privateSurface: '#2b2140', privateStrong: '#45356b', privateBar: '#382c5c', privateBm: '#2c2445',
      privateBadge: '#4a3a7a', privateText: '#e4dcff',
      warnBg: '#3a2f1c', warnBorder: '#7a6030', danger: '#ffb3c7', matchBg: '#263326', busyBg: '#2d4a6b', gold: '#ffd166',
      scrim: 'rgba(10, 8, 16, .62)', shadow: 'rgba(0, 0, 0, .45)',
    },
    midnight: {
      name: 'Midnight Blue', dark: true, accent: '#3b82f6',
      bg: '#0d1220', panelBg: '#101827', surface: '#151f33', surface2: '#1c2a45',
      hover: '#24365a', hoverSoft: '#192540', line: '#35507a', lineSoft: '#20304d',
      text: '#eef2fb', muted: '#a9b8d4',
      startBg: '#0b101c', startSurface: '#121b2e', startSurface2: '#192640', startLine: '#253858', startMuted: '#8194b8',
      privateSurface: '#1c1a3d', privateStrong: '#322a66', privateBar: '#272155', privateBm: '#1d1a40',
      privateBadge: '#3a3278', privateText: '#e4dcff',
      warnBg: '#37301c', warnBorder: '#7a6a30', danger: '#ffb3c7', matchBg: '#1c3a33', busyBg: '#1f4468', gold: '#ffd166',
      scrim: 'rgba(4, 8, 18, .66)', shadow: 'rgba(0, 0, 0, .5)',
    },
    forest: {
      name: 'Forest', dark: true, accent: '#22c55e',
      bg: '#0f1713', panelBg: '#121d17', surface: '#17261e', surface2: '#1f3529',
      hover: '#294637', hoverSoft: '#1c2e24', line: '#3a5c49', lineSoft: '#22382c',
      text: '#eef5ef', muted: '#a9c2b0',
      startBg: '#0c1410', startSurface: '#132119', startSurface2: '#1a2d22', startLine: '#284334', startMuted: '#84a48f',
      privateSurface: '#242046', privateStrong: '#3a3170', privateBar: '#2d2758', privateBm: '#221e44',
      privateBadge: '#423787', privateText: '#e4dcff',
      warnBg: '#38311c', warnBorder: '#7a6930', danger: '#ffb3c7', matchBg: '#1d3b2a', busyBg: '#23455f', gold: '#ffd166',
      scrim: 'rgba(5, 12, 9, .64)', shadow: 'rgba(0, 0, 0, .48)',
    },
    ember: {
      name: 'Ember', dark: true, accent: '#f97316',
      bg: '#191210', panelBg: '#1f1512', surface: '#281b17', surface2: '#3a2820',
      hover: '#4a3429', hoverSoft: '#30201b', line: '#6b4a3a', lineSoft: '#3d2a23',
      text: '#f7efeb', muted: '#c9b1a5',
      startBg: '#140e0c', startSurface: '#211713', startSurface2: '#2d1f19', startLine: '#432e25', startMuted: '#b08f80',
      privateSurface: '#2a2044', privateStrong: '#443466', privateBar: '#362a58', privateBm: '#281f42',
      privateBadge: '#4c3c80', privateText: '#e4dcff',
      warnBg: '#3a2e1c', warnBorder: '#7a6330', danger: '#ffb3c7', matchBg: '#263a2a', busyBg: '#2e4763', gold: '#ffd166',
      scrim: 'rgba(16, 8, 6, .64)', shadow: 'rgba(0, 0, 0, .5)',
    },
    light: {
      name: 'Daylight', dark: false, accent: '#6366f1',
      bg: '#f5f3fa', panelBg: '#ece8f5', surface: '#ffffff', surface2: '#e6e0f2',
      hover: '#d9d0ee', hoverSoft: '#f0ecf8', line: '#c9bfe0', lineSoft: '#ddd5ec',
      text: '#1f1a2e', muted: '#5d5775',
      startBg: '#f7f5fc', startSurface: '#ffffff', startSurface2: '#eeeaf7', startLine: '#d6cfe6', startMuted: '#6e6887',
      privateSurface: '#e3d8fb', privateStrong: '#cdbcf5', privateBar: '#d8caf7', privateBm: '#ebe4fb',
      privateBadge: '#6366f1', privateText: '#ffffff',
      warnBg: '#fff4d6', warnBorder: '#d9a441', danger: '#b42345', matchBg: '#dff3e3', busyBg: '#dbeafe', gold: '#b45309',
      scrim: 'rgba(30, 22, 50, .35)', shadow: 'rgba(30, 22, 50, .18)',
    },
  };

  const BOOL_KEYS = ['bookmarksBar', 'ntClock', 'ntLinks', 'reduceMotion'];

  function appearanceDefaults() {
    return {
      theme: 'default',
      accent: DEFAULT_ACCENT,
      bookmarksBar: true,
      ntClock: true,
      ntLinks: true,
      reduceMotion: false,
    };
  }

  function validTheme(v) {
    return typeof v === 'string' && Object.prototype.hasOwnProperty.call(THEMES, v);
  }
  function validAccent(v) {
    return typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v);
  }

  function normalizeAppearance(input) {
    const d = appearanceDefaults();
    const o = input && typeof input === 'object' ? input : {};
    const out = {
      theme: validTheme(o.theme) ? o.theme : d.theme,
      accent: validAccent(o.accent) ? o.accent.toLowerCase() : d.accent,
      bookmarksBar: d.bookmarksBar,
      ntClock: d.ntClock,
      ntLinks: d.ntLinks,
      reduceMotion: d.reduceMotion,
    };
    for (const k of BOOL_KEYS) if (typeof o[k] === 'boolean') out[k] = o[k];
    return out;
  }

  function mergeAppearance(base, patch) {
    const cur = normalizeAppearance(base);
    const p = patch && typeof patch === 'object' ? patch : {};
    const out = { ...cur };
    if (validTheme(p.theme)) out.theme = p.theme;
    if (validAccent(p.accent)) out.accent = p.accent.toLowerCase();
    for (const k of BOOL_KEYS) if (typeof p[k] === 'boolean') out[k] = p[k];
    return out;
  }

  function parseHex(hex) {
    const h = String(hex || '').replace('#', '');
    return [parseInt(h.slice(0, 2), 16) || 0, parseInt(h.slice(2, 4), 16) || 0, parseInt(h.slice(4, 6), 16) || 0];
  }
  function toHex(rgb) {
    return '#' + rgb.map((n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0')).join('');
  }
  function mix(a, b, t) {
    const x = parseHex(a); const y = parseHex(b);
    const f = Math.max(0, Math.min(1, Number(t) || 0));
    return toHex([x[0] + (y[0] - x[0]) * f, x[1] + (y[1] - x[1]) * f, x[2] + (y[2] - x[2]) * f]);
  }
  function rgba(hex, alpha) {
    const [r, g, b] = parseHex(hex);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  function luminance(hex) {
    const [r, g, b] = parseHex(hex).map((n) => {
      const s = n / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  // Returns all CSS custom properties for any page (toolbar/panel, new tab, suggestions).
  function varsFor(input) {
    const a = normalizeAppearance(input);
    const p = THEMES[a.theme];
    const accent = a.accent;
    const dark = p.dark;
    const softTarget = dark ? '#ffffff' : '#000000';
    const accentSoft = mix(accent, softTarget, dark ? 0.55 : 0.30);
    const accentInk = luminance(accent) > 0.21 ? '#12101a' : '#ffffff';
    const accentBg = mix(p.surface, accent, dark ? 0.28 : 0.16);
    const accentBorder = mix(p.line, accent, dark ? 0.35 : 0.45);
    const accentGrad1 = mix(accent, '#ffffff', dark ? 0.25 : 0.15);
    const accentGrad2 = accent;
    return {
      '--bg': p.bg,
      '--panel-bg': p.panelBg,
      '--surface': p.surface,
      '--surface-2': p.surface2,
      '--hover': p.hover,
      '--hover-soft': p.hoverSoft,
      '--line': p.line,
      '--line-soft': p.lineSoft,
      '--text': p.text,
      '--muted': p.muted,
      '--start-bg': p.startBg,
      '--start-surface': p.startSurface,
      '--start-surface-2': p.startSurface2,
      '--start-line': p.startLine,
      '--start-muted': p.startMuted,
      '--private-surface': p.privateSurface,
      '--private-strong': p.privateStrong,
      '--private-bar': p.privateBar,
      '--private-bm': p.privateBm,
      '--private-badge': p.privateBadge,
      '--private-text': p.privateText,
      '--warn-bg': p.warnBg,
      '--warn-border': p.warnBorder,
      '--danger': p.danger,
      '--match-bg': p.matchBg,
      '--busy-bg': p.busyBg,
      '--gold': p.gold,
      '--scrim': p.scrim,
      '--shadow': p.shadow,
      '--accent': accent,
      '--accent-soft': accentSoft,
      '--accent-ink': accentInk,
      '--accent-bg': accentBg,
      '--accent-border': accentBorder,
      '--accent-grad-1': accentGrad1,
      '--accent-grad-2': accentGrad2,
      '--accent-glow': rgba(accent, dark ? 0.38 : 0.26),
      '--accent-glow-mid': rgba(accent, dark ? 0.14 : 0.10),
      '--accent-ring': rgba(accent, dark ? 0.30 : 0.22),
      '--accent-pill-bg': rgba(accent, dark ? 0.13 : 0.10),
      '--accent-pill-border': rgba(accent, dark ? 0.38 : 0.42),
      '--tile-grad-1': mix(p.startSurface, accent, dark ? 0.22 : 0.14),
      '--tile-grad-2': mix(p.startBg, accent, dark ? 0.10 : 0.06),
      '--tile-border': mix(p.startLine, accent, dark ? 0.25 : 0.30),
      '--add-border': mix(p.line, accent, 0.25),
      '--wrench-glow': rgba(accent, 0.7),
      '--title-top': dark ? '#ffffff' : p.text,
      '--title-end': accentSoft,
      '--icon-shadow': rgba('#000000', dark ? 0.45 : 0.18),
      '--code-color': mix(p.line, p.muted, 0.35),
      '--scheme': dark ? 'dark' : 'light',
    };
  }

  function apply(el, input) {
    if (!el || !el.style) return;
    const vars = varsFor(input);
    for (const k of Object.keys(vars)) el.style.setProperty(k, vars[k]);
  }

  return {
    DEFAULT_ACCENT,
    ACCENTS,
    THEME_ORDER,
    THEMES,
    appearanceDefaults,
    validTheme,
    validAccent,
    normalizeAppearance,
    mergeAppearance,
    varsFor,
    apply,
  };
});
