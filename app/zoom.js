'use strict';
// Per-site zoom levels. Pure helpers: the main process owns the page and the stored map.

const LEVELS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5];
const MIN = LEVELS[0];
const MAX = LEVELS[LEVELS.length - 1];
const MAX_ORIGINS = 500;
const EPS = 0.001;

function clamp(factor) {
  const f = Number(factor);
  if (!Number.isFinite(f)) return 1;
  return Math.min(MAX, Math.max(MIN, f));
}

// Step to the next/previous preset level relative to the current zoom factor.
function step(factor, direction) {
  const cur = clamp(factor);
  if (direction > 0) return LEVELS.find((l) => l > cur + EPS) || MAX;
  return [...LEVELS].reverse().find((l) => l < cur - EPS) || MIN;
}

// Only real websites get a saved zoom level; internal pages and error pages do not.
function originKey(url) {
  try {
    const u = new URL(String(url));
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.origin : '';
  } catch { return ''; }
}

function format(factor) {
  return Math.round(clamp(factor) * 100) + '%';
}

// Accept only a bounded map of http(s) origins to zoom factors.
function sanitize(map) {
  const out = {};
  if (!map || typeof map !== 'object' || Array.isArray(map)) return out;
  for (const key of Object.keys(map)) {
    const origin = originKey(key);
    if (!origin || origin !== key) continue;
    const factor = Number(map[key]);
    if (!Number.isFinite(factor) || factor < MIN || factor > MAX) continue;
    if (Math.abs(factor - 1) < EPS) continue;
    out[key] = factor;
    if (Object.keys(out).length >= MAX_ORIGINS) break;
  }
  return out;
}

module.exports = { LEVELS, MIN, MAX, clamp, step, originKey, format, sanitize };
