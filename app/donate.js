'use strict';
(() => {
  const $ = (s) => document.querySelector(s);
  const SYMBOL = { btc: '₿', ltc: 'Ł', eth: 'Ξ' };
  const TITLES = { btc: 'Bitcoin (BTC)', ltc: 'Litecoin (LTC)', eth: 'Ethereum (ETH)' };

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }

  function makeQr(uri) {
    try {
      const qr = window.qrcode(0, 'M');
      qr.addData(uri);
      qr.make();
      const svg = qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
      const box = el('div', 'qr');
      box.innerHTML = svg; // generated locally by qrcode-generator from our own config
      const svgEl = box.querySelector('svg');
      if (svgEl) {
        // qrcode-generator paints light modules white by default; keep it transparent so
        // the white rounded card behind it provides the quiet zone.
        svgEl.querySelectorAll('path[fill="white"], path[fill="#ffffff"]').forEach((p) => p.remove());
      }
      return box;
    } catch {
      return null;
    }
  }

  function coinCard(c) {
    const card = el('article', 'coin');
    const head = el('div', 'coin__head');
    const id = String(c.id || '').toLowerCase();
    head.append(el('span', 'sym sym--' + id, SYMBOL[id] || String(c.ticker || '?').charAt(0)));
    const meta = el('div');
    meta.append(el('div', 'coin__name', c.name), el('div', 'coin__net', c.network || ''));
    head.append(meta, el('span', 'coin__ticker', c.ticker));
    card.append(head);

    const box = el('div', 'addrbox');
    const addr = el('div', 'addr');
    addr.tabIndex = -1;
    addr.textContent = c.address;
    const copy = el('button', 'copy', 'Copy');
    copy.type = 'button';
    copy.setAttribute('aria-label', 'Copy ' + c.name + ' address');
    let timer = null;
    copy.onclick = async () => {
      let copied = false;
      try {
        const r = await window.wbDonate.copy(c.address);
        copied = !!(r && r.ok !== false);
      } catch { copied = false; }
      if (!copied) {
        try { await navigator.clipboard.writeText(c.address); copied = true; } catch { copied = false; }
      }
      copy.textContent = copied ? 'Copied ✓' : 'Press Ctrl+C';
      copy.classList.toggle('done', copied);
      if (!copied) {
        // Clipboard unavailable: select the address so the user can copy it with the keyboard.
        try {
          addr.focus();
          const range = document.createRange();
          range.selectNodeContents(addr);
          const sel = window.getSelection();
          sel.removeAllRanges();
          sel.addRange(range);
        } catch { /* ignore */ }
      }
      clearTimeout(timer);
      timer = setTimeout(() => { copy.textContent = 'Copy'; copy.classList.remove('done'); }, 2200);
    };
    box.append(addr, copy);
    card.append(box);

    const uri = (c.uri || '') + c.address;
    const qrwrap = el('div', 'qrwrap');
    const qr = makeQr(uri);
    if (qr) qrwrap.append(qr);
    const note = el('div', 'qrnote');
    note.append(el('b', '', 'Scan to donate'), el('br'), 'Send only ' + c.ticker + ' on the ' + (c.network || c.name + ' network') + '. Double-check the first and last characters before sending.');
    qrwrap.append(note);
    card.append(qrwrap);
    return card;
  }

  async function boot() {
    let info = { ok: false, coins: [] };
    try { info = await window.wbDonate.info(); } catch { /* keep defaults */ }
    const coins = (info && Array.isArray(info.coins)) ? info.coins : [];
    const ver = $('#ver');
    if (ver && info && info.version) ver.textContent = 'v' + info.version + ' · MIT license';
    const wrap = $('#coins');
    if (!coins.length) { $('#empty').hidden = false; return; }
    for (const c of coins) wrap.append(coinCard(c));
  }

  $('#start').onclick = () => { window.wbDonate.startBrowsing(); };
  boot();
})();
