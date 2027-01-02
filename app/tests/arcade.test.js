'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const C = require('../arcade-core.js');

const appDir = path.join(__dirname, '..');
const repoDir = path.join(appDir, '..');
const read = (...parts) => fs.readFileSync(path.join(...parts), 'utf8');

function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

test('2048 merges equal tiles once per move and never mutates its input', () => {
  const start = C.new2048();
  start[0] = 2; start[1] = 2; start[2] = 2; start[3] = 2;
  const snapshot = start.slice();
  const left = C.move2048(start, 0);
  assert.deepEqual(start, snapshot, 'input grid must not be mutated');
  assert.ok(left.moved);
  assert.equal(left.gained, 8);
  assert.deepEqual(left.grid.slice(0, 4), [4, 4, 0, 0]);
  assert.deepEqual(left.merged, [0, 1]);

  // A second merge in the same move must not chain (4 + 4 stays 4, 8 instead of 16).
  const chain = C.new2048();
  chain[0] = 2; chain[1] = 2; chain[2] = 4; chain[3] = 0;
  const l2 = C.move2048(chain, 0);
  assert.deepEqual(l2.grid.slice(0, 4), [4, 4, 0, 0]);
  assert.equal(l2.gained, 4);

  const right = C.move2048(chain, 1);
  assert.deepEqual(right.grid.slice(0, 4), [0, 0, 4, 4]);
  assert.equal(right.gained, 4);

  // Vertical moves mirror horizontal ones.
  const vert = C.new2048();
  vert[0] = 2; vert[4] = 2; vert[8] = 4; vert[12] = 0;
  const down = C.move2048(vert, 3);
  assert.equal(down.grid[12], 4);
  assert.equal(down.grid[8], 4);
  assert.equal(down.grid[0], 0);
  assert.equal(down.gained, 4);
  const up = C.move2048(vert, 2);
  assert.equal(up.grid[0], 4);
  assert.equal(up.grid[4], 4);

  // A no-op move is reported as not moved.
  const still = C.new2048();
  still[0] = 2; still[1] = 4;
  assert.equal(C.move2048(still, 0).moved, false);
  assert.equal(C.move2048(still, 2).moved, false);
  assert.equal(C.canMove2048(still), true);

  // Full board with no adjacent equals is game over; one equal pair keeps it playable.
  const full = [2, 4, 2, 4, 4, 2, 4, 2, 2, 4, 2, 4, 4, 2, 4, 2];
  assert.equal(C.canMove2048(full), false);
  const almost = full.slice();
  almost[0] = 2; almost[1] = 2;
  assert.equal(C.canMove2048(almost), true);
  assert.equal(C.maxTile2048(full), 4);
});

test('2048 spawns two deterministic starter tiles', () => {
  const r = C.newGame2048(rng(7));
  assert.equal(r.grid.filter(Boolean).length, 2);
  assert.equal(r.spawned.length, 2);
  assert.ok(r.grid.every((v) => v === 0 || v === 2 || v === 4));
  for (const idx of r.spawned) assert.ok(r.grid[idx] === 2 || r.grid[idx] === 4);
  assert.equal(C.addTile2048(C.new2048().map(() => 2), rng(1)), -1);
});

test('Minesweeper keeps the first click and its neighbours safe and floods zeros', () => {
  const field = C.createMineField(9, 9, 10, 40, rng(5));
  assert.equal(field.mine.reduce((a, b) => a + b, 0), 10);
  assert.equal(field.mine[40], 0);
  for (const n of C.neighbors(9, 9, 40)) assert.equal(field.mine[n], 0);
  assert.equal(field.mines, 10);

  const opened = C.revealMineCell(field, 40);
  assert.equal(opened.hitMine, false);
  assert.ok(opened.opened.length > 0);
  assert.equal(field.revealed[40], 1);
  // Every opened cell must be safe and the opening must not leave a zero cell unopened.
  for (const i of opened.opened) {
    assert.equal(field.mine[i], 0);
    assert.equal(field.revealed[i], 1);
    if (field.adj[i] === 0) {
      for (const n of C.neighbors(9, 9, i)) {
        assert.equal(field.mine[n], 0);
        assert.equal(field.revealed[n], 1);
      }
    }
  }

  // Flags block reveals and count down the remaining mines.
  const before = C.minesRemaining(field);
  const hidden = field.revealed.findIndex((v, i) => !v);
  assert.equal(C.toggleMineFlag(field, hidden), true);
  assert.equal(C.minesRemaining(field), before - 1);
  assert.deepEqual(C.revealMineCell(field, hidden).opened, []);
  assert.equal(C.toggleMineFlag(field, hidden), true);
  assert.equal(C.minesRemaining(field), before);
  assert.equal(C.toggleMineFlag(field, 999), false);
});

test('Minesweeper ends on a mine and wins when every safe cell is revealed', () => {
  const boomField = C.createMineField(5, 5, 3, 12, rng(9));
  const mine = boomField.mine.findIndex((v) => v === 1);
  const boom = C.revealMineCell(boomField, mine);
  assert.equal(boom.hitMine, true);
  assert.equal(boomField.over, true);
  assert.equal(boomField.won, false);
  assert.deepEqual(C.revealMineCell(boomField, boomField.mine.findIndex((v) => !v)).opened, []);

  const winField = C.createMineField(4, 4, 2, 0, rng(11));
  for (let i = 0; i < 16; i++) {
    if (!winField.mine[i]) C.revealMineCell(winField, i);
  }
  assert.equal(winField.won, true);
  assert.equal(winField.over, true);
  assert.equal(C.minesWon(winField), true);
});

test('Sudoku generator produces unique puzzles with a valid solution', () => {
  for (const diff of ['easy', 'medium', 'hard']) {
    const g = C.generateSudoku(diff, rng(100 + diff.length));
    assert.equal(g.difficulty, diff);
    assert.equal(g.puzzle.length, 81);
    assert.equal(g.solution.length, 81);
    assert.equal(g.puzzle.filter(Boolean).length, g.clues);
    assert.ok(g.clues >= 24 && g.clues <= 45, `${diff} clue count ${g.clues}`);
    assert.equal(C.countSudokuSolutions(g.puzzle, 2), 1, `${diff} puzzle must have one solution`);
    assert.equal(C.isSudokuComplete(g.solution), true);
    for (let i = 0; i < 81; i++) {
      if (g.puzzle[i]) assert.equal(g.puzzle[i], g.solution[i]);
    }
    const solved = C.solveSudoku(g.puzzle);
    assert.deepEqual(solved, g.solution);
  }
  assert.equal(C.normalizeSudokuDifficulty('nope'), 'medium');
  assert.equal(C.normalizeSudokuDifficulty('HARD'), 'hard');
});

test('Sudoku conflicts, peers and completion checks catch mistakes', () => {
  const peers = C.sudokuPeers(40);
  assert.equal(peers.length, 20);
  assert.ok(peers.includes(36) && peers.includes(4) && peers.includes(30) && !peers.includes(40));

  const g = C.generateSudoku('easy', rng(42));
  const values = g.puzzle.slice();
  const empty = values.findIndex((v) => v === 0);
  const wrong = (g.solution[empty] % 9) + 1;
  values[empty] = wrong;
  const conflicts = C.sudokuConflicts(values);
  assert.ok(conflicts.includes(empty));
  assert.equal(C.isSudokuComplete(values), false);
  values[empty] = g.solution[empty];
  assert.equal(C.isSudokuComplete(values), false, 'puzzle still has empty cells');
  assert.equal(C.sudokuConflicts(values).length, 0);
  assert.equal(C.isSudokuComplete(g.solution.slice()), true);
  assert.equal(C.countSudokuSolutions(new Array(81).fill(0), 2), 2);
  const duplicates = new Array(81).fill(0);
  duplicates[0] = 1; duplicates[1] = 1;
  assert.equal(C.countSudokuSolutions(duplicates, 2), 0);
});

test('Arcade page stays self-contained and every scripted control exists', () => {
  const html = read(appDir, 'arcade.html');
  const js = read(appDir, 'arcade.js');
  const core = read(appDir, 'arcade-core.js');
  const pkg = JSON.parse(read(appDir, 'package.json'));

  assert.ok(html.includes("default-src 'none'"));
  assert.ok(html.includes("script-src 'self' 'unsafe-inline'"));
  assert.ok(html.includes("img-src data:"));
  assert.ok(!/https?:\/\//i.test(html), 'arcade page must not reference remote URLs');
  assert.ok(!/https?:\/\//i.test(js), 'arcade script must not reference remote URLs');
  assert.ok(!/https?:\/\//i.test(core), 'arcade core must not reference remote URLs');
  assert.ok(!/\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon/i.test(js + core), 'arcade must not make network requests');

  const ids = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
  const referenced = new Set([...js.matchAll(/\$\('#([A-Za-z][\w-]*)'\)/g)].map((m) => m[1]));
  for (const id of referenced) assert.ok(ids.has(id), `arcade.js references missing element #${id}`);

  for (const file of ['arcade.html', 'arcade.js', 'arcade-core.js']) {
    assert.ok(pkg.build.files.includes(file), `${file} must be packaged with the desktop app`);
  }
  for (const file of ['arcade.js', 'arcade-core.js', 'appearance.js']) {
    assert.ok(html.includes(file), `arcade.html must load ${file}`);
  }
  // Owner credit stays visible inside the arcade too.
  assert.ok(read(appDir, 'arcade.html').includes('slightlycrazyforyou on Discord (Owner)'));
});

test('Arcade is wired into desktop and Android without new permissions', () => {
  const main = read(appDir, 'main.js');
  const preload = read(appDir, 'preload.js');
  const index = read(appDir, 'index.html');
  const renderer = read(appDir, 'renderer.js');
  assert.ok(main.includes("ARCADE_PAGE"));
  assert.ok(main.includes("app:open-arcade"));
  assert.ok(main.includes("internal === 'arcade'"));
  assert.ok(preload.includes('openArcade'));
  assert.ok(index.includes('arcadeBtn'));
  assert.ok(renderer.includes('openArcade'));

  const manifest = read(repoDir, 'android', 'app', 'src', 'main', 'AndroidManifest.xml');
  assert.ok(manifest.includes('.ArcadeActivity'));
  assert.equal((manifest.match(/<uses-permission/g) || []).length, 1, 'Android keeps only the INTERNET permission');
  const gradle = read(repoDir, 'android', 'app', 'build.gradle.kts');
  for (const file of ['arcade.html', 'arcade.js', 'arcade-core.js', 'appearance.js']) {
    assert.ok(gradle.includes(file), `Android asset sync must copy ${file}`);
  }
  const home = read(repoDir, 'android', 'app', 'src', 'main', 'java', 'com', 'wrenchbrowse', 'app', 'HomePage.kt');
  assert.ok(home.includes('wrenchbrowse://arcade'));
  assert.ok(home.includes('nt-aurora'));
});
