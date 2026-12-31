'use strict';
// Pure helpers for Cookie & site-data controls. No Electron APIs so the matching rules
// can be unit tested without a browser.
const TWO_PART_SUFFIXES = new Set([
  'co.uk', 'org.uk', 'ac.uk', 'gov.uk', 'me.uk', 'net.uk', 'plc.uk',
  'com.au', 'net.au', 'org.au', 'edu.au', 'gov.au', 'id.au',
  'co.jp', 'ne.jp', 'or.jp', 'ac.jp', 'go.jp',
  'co.nz', 'net.nz', 'org.nz', 'govt.nz', 'ac.nz',
  'com.br', 'net.br', 'org.br', 'gov.br',
  'com.cn', 'net.cn', 'org.cn', 'gov.cn',
  'com.mx', 'org.mx', 'gob.mx', 'com.ar', 'com.tr', 'com.sg', 'com.hk', 'com.tw',
  'co.kr', 'or.kr', 'go.kr', 'co.in', 'net.in', 'org.in', 'gov.in',
  'co.za', 'org.za', 'com.ua', 'co.id', 'com.my', 'com.ph', 'com.vn', 'co.th',
  'com.pl', 'com.es', 'com.pt', 'com.gr', 'com.ro', 'com.ru', 'com.eg', 'com.sa',
  'co.il', 'com.pk', 'com.bd', 'com.ng', 'co.ke',
]);

const COOKIE_STORAGE_TYPES = [
  'cookies', 'localStorage', 'indexedDB', 'serviceWorkers', 'cacheStorage',
  'shaderCache', 'webSQL', 'fileSystems',
];

function cleanHost(host) {
  return String(host == null ? '' : host).trim().toLowerCase().replace(/^\.+/, '').replace(/\.+$/, '');
}

function siteOf(host) {
  const h = cleanHost(host);
  if (!h) return '';
  // IP addresses (IPv4, IPv6 in brackets or bare) have no registrable-domain hierarchy.
  if (h.includes(':') || /^\d{1,3}(?:\.\d{1,3}){3}$/.test(h)) return h.replace(/^\[|\]$/g, '');
  const parts = h.split('.').filter(Boolean);
  if (parts.length <= 2) return parts.join('.');
  const last2 = parts.slice(-2).join('.');
  if (TWO_PART_SUFFIXES.has(last2) && parts.length >= 3) return parts.slice(-3).join('.');
  return last2;
}

function parseHttpUrl(input) {
  try {
    const u = new URL(String(input));
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    return u;
  } catch { return null; }
}

// A request is third-party when its registrable domain differs from the top-level page's.
// Requests without a usable top-level http(s) URL are never treated as third-party.
function isThirdParty(requestUrl, topUrl) {
  const req = parseHttpUrl(requestUrl);
  const top = parseHttpUrl(topUrl);
  if (!req || !top) return false;
  const a = siteOf(req.hostname);
  const b = siteOf(top.hostname);
  return !!a && !!b && a !== b;
}

// Accepts "example.com", ".example.com", "https://example.com/login" or "sub.example.com".
function normalizeDomain(input) {
  let s = String(input == null ? '' : input).trim().toLowerCase();
  if (!s) return '';
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) {
    const u = parseHttpUrl(s);
    if (!u) return '';
    s = u.hostname;
  } else {
    s = s.split('/')[0].split('?')[0].split('#')[0];
    s = s.replace(/:\d+$/, '');
  }
  s = cleanHost(s);
  if (!s || s.length > 253) return '';
  if (s.includes(':')) return /^[0-9a-f:]+$/i.test(s) ? s : '';
  if (!/^[a-z0-9-]+(?:\.[a-z0-9-]+)*$/.test(s)) return '';
  if (s.split('.').some((label) => !label || label.length > 63 || label.startsWith('-') || label.endsWith('-'))) return '';
  return s;
}

// Allowlist entries keep cookies for that domain and every subdomain of it.
function domainAllowed(host, allowlist) {
  const h = cleanHost(host);
  if (!h) return false;
  const list = Array.isArray(allowlist) ? allowlist : [];
  for (const raw of list) {
    const a = normalizeDomain(raw);
    if (!a) continue;
    if (h === a || h.endsWith('.' + a)) return true;
  }
  return false;
}

function cookieHost(cookie) {
  return cleanHost(cookie && cookie.domain);
}

// Returns only cookies that are NOT covered by the allowlist (what should be cleared on exit).
function cookiesToClear(cookies, allowlist) {
  const list = Array.isArray(cookies) ? cookies : [];
  return list.filter((c) => !domainAllowed(cookieHost(c), allowlist));
}

function groupCookies(cookies) {
  const map = new Map();
  for (const c of Array.isArray(cookies) ? cookies : []) {
    const domain = cookieHost(c).replace(/^\./, '');
    if (!domain) continue;
    map.set(domain, (map.get(domain) || 0) + 1);
  }
  return [...map.entries()]
    .map(([domain, count]) => ({ domain, count }))
    .sort((a, b) => a.domain.localeCompare(b.domain));
}

function cookieRemovalUrl(cookie) {
  const domain = cookieHost(cookie).replace(/^\./, '');
  if (!domain) return '';
  const secure = !!(cookie && cookie.secure);
  const p = cookie && typeof cookie.path === 'string' && cookie.path.startsWith('/') ? cookie.path : '/';
  const host = domain.includes(':') ? `[${domain.replace(/^\[|\]$/g, '')}]` : domain;
  return `${secure ? 'https' : 'http'}://${host}${p}`;
}

module.exports = {
  TWO_PART_SUFFIXES, COOKIE_STORAGE_TYPES,
  cleanHost, siteOf, isThirdParty, normalizeDomain, domainAllowed,
  cookieHost, cookiesToClear, groupCookies, cookieRemovalUrl,
};
