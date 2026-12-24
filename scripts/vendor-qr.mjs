#!/usr/bin/env node
// Refreshes app/vendor/qrcode.js from the installed qrcode-generator package (MIT).
// Usage: node scripts/vendor-qr.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(root, 'app', 'node_modules', 'qrcode-generator', 'dist', 'qrcode.js');
const dest = path.join(root, 'app', 'vendor', 'qrcode.js');
fs.copyFileSync(src, dest);
console.log(`Vendored ${path.relative(root, src)} -> ${path.relative(root, dest)}`);
