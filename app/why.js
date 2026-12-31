'use strict';
// Applies the toolbar appearance to the bundled Why WrenchBrowse page (no network, no IPC).
(function () {
  function applyAppearance(a) {
    if (!window.WBAppearance) return;
    const norm = window.WBAppearance.normalizeAppearance(a);
    const vars = window.WBAppearance.varsFor(norm);
    const root = document.documentElement;
    for (const k of Object.keys(vars)) root.style.setProperty(k, vars[k]);
    const dark = window.WBAppearance.THEMES[norm.theme] && window.WBAppearance.THEMES[norm.theme].dark;
    root.classList.toggle('light', !dark);
  }
  const p = new URLSearchParams(String(location.hash || '').replace(/^#/, ''));
  applyAppearance({ theme: p.get('th') || undefined, accent: p.get('ac') || undefined });
  window.__wbApplyAppearance = applyAppearance;
})();
