'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..', '..');

test('Android appearance resources are in sync with app/appearance.js', async () => {
  const { buildAndroidAppearance } = await import('../../scripts/sync-appearance.mjs');
  const generated = buildAndroidAppearance();
  assert.deepEqual(Object.keys(generated).sort(), [
    'android/app/src/main/java/com/wrenchbrowse/app/AppearanceData.kt',
    'android/app/src/main/res/values/attrs.xml',
    'android/app/src/main/res/values/themes.xml',
  ]);
  for (const [rel, content] of Object.entries(generated)) {
    const onDisk = fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
    assert.equal(onDisk, content, `${rel} is stale; run: node scripts/sync-appearance.mjs`);
  }
});
