'use strict';
const list = document.getElementById('list');
const GLYPH = { history: '🕘', bookmark: '★', search: '🔍', nav: '↗' };
const hint = new URLSearchParams(location.hash.slice(1));
function applyAppearance(a) {
  WBAppearance.apply(document.documentElement, WBAppearance.normalizeAppearance(a));
}
applyAppearance({ theme: hint.get('th') || undefined, accent: hint.get('ac') || undefined });
window.__wbApplyAppearance = applyAppearance;
let items = [];
let sel = 0;

function paint() {
  list.textContent = '';
  items.forEach((it, i) => {
    const row = document.createElement('div');
    row.className = 'row' + (i === sel ? ' on' : '');
    const ico = document.createElement('span');
    ico.className = 'ico';
    ico.textContent = GLYPH[it.type] || '•';
    const t = document.createElement('span');
    t.className = 't';
    t.textContent = it.type === 'history' || it.type === 'bookmark' ? it.title : it.title;
    row.append(ico, t);
    if (it.type === 'history' || it.type === 'bookmark') {
      const u = document.createElement('span');
      u.className = 'u';
      u.textContent = it.label;
      row.append(u);
    }
    // mousedown, not click: the toolbar input loses focus on press and would otherwise close us first.
    row.addEventListener('mousedown', (e) => { e.preventDefault(); window.sg.pick(i); });
    row.addEventListener('mouseenter', () => { sel = i; for (const [j, r] of [...list.children].entries()) r.classList.toggle('on', j === i); });
    list.append(row);
  });
}

window.sg.onItems((d) => { items = d.items; sel = d.sel || 0; paint(); });
window.sg.onSelect((i) => { sel = i; for (const [j, r] of [...list.children].entries()) r.classList.toggle('on', j === i); });
document.addEventListener('mouseenter', () => window.sg.hover(true));
document.addEventListener('mouseleave', () => window.sg.hover(false));
