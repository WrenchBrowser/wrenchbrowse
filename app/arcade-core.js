'use strict';
// Pure logic for WrenchBrowse's offline Arcade games (2048, Minesweeper, Sudoku).
// No DOM, no network, no Node APIs: shared by desktop, Android and Node unit tests.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ArcadeCore = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const SIZE4 = 4;

  function shuffle(list, rng) {
    const a = Array.from(list);
    const rand = typeof rng === 'function' ? rng : Math.random;
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      const t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  // ---------------- 2048 ----------------

  function new2048() {
    return new Array(SIZE4 * SIZE4).fill(0);
  }

  function addTile2048(grid, rng) {
    const empty = [];
    for (let i = 0; i < grid.length; i++) if (!grid[i]) empty.push(i);
    if (!empty.length) return -1;
    const rand = typeof rng === 'function' ? rng : Math.random;
    const idx = empty[Math.min(empty.length - 1, Math.floor(rand() * empty.length))];
    grid[idx] = rand() < 0.9 ? 2 : 4;
    return idx;
  }

  function newGame2048(rng) {
    const grid = new2048();
    const spawned = [];
    const a = addTile2048(grid, rng);
    const b = addTile2048(grid, rng);
    if (a >= 0) spawned.push(a);
    if (b >= 0) spawned.push(b);
    return { grid, spawned };
  }

  function slideLine(line) {
    const vals = line.filter((v) => v);
    const out = [];
    const merged = [];
    let gained = 0;
    for (let i = 0; i < vals.length; i++) {
      if (i + 1 < vals.length && vals[i] === vals[i + 1]) {
        const v = vals[i] * 2;
        out.push(v);
        gained += v;
        merged.push(out.length - 1);
        i++;
      } else {
        out.push(vals[i]);
      }
    }
    while (out.length < SIZE4) out.push(0);
    return { line: out, gained, merged };
  }

  // dir: 0 = left, 1 = right, 2 = up, 3 = down.
  // Returns a new grid; the input grid is never mutated.
  function move2048(grid, dir) {
    const out = new Array(SIZE4 * SIZE4).fill(0);
    const merged = [];
    let gained = 0;
    for (let i = 0; i < SIZE4; i++) {
      let cells;
      if (dir === 0) cells = [i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 3];
      else if (dir === 1) cells = [i * 4 + 3, i * 4 + 2, i * 4 + 1, i * 4];
      else if (dir === 2) cells = [i, i + 4, i + 8, i + 12];
      else cells = [i + 12, i + 8, i + 4, i];
      const line = cells.map((idx) => grid[idx] || 0);
      const res = slideLine(line);
      gained += res.gained;
      for (let k = 0; k < SIZE4; k++) out[cells[k]] = res.line[k];
      for (const pos of res.merged) merged.push(cells[pos]);
    }
    let moved = false;
    for (let i = 0; i < out.length; i++) if (out[i] !== (grid[i] || 0)) { moved = true; break; }
    return { grid: out, gained, moved, merged };
  }

  function canMove2048(grid) {
    for (let i = 0; i < 16; i++) {
      const v = grid[i] || 0;
      if (!v) return true;
      const r = Math.floor(i / 4), c = i % 4;
      if (c < 3 && grid[i + 1] === v) return true;
      if (r < 3 && grid[i + 4] === v) return true;
    }
    return false;
  }

  function maxTile2048(grid) {
    let m = 0;
    for (const v of grid) if (v > m) m = v;
    return m;
  }

  // ---------------- Minesweeper ----------------

  function neighbors(rows, cols, index) {
    const r = Math.floor(index / cols), c = index % cols;
    const out = [];
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (!dr && !dc) continue;
        const nr = r + dr, nc = c + dc;
        if (nr >= 0 && nr < rows && nc >= 0 && nc < cols) out.push(nr * cols + nc);
      }
    }
    return out;
  }

  function createMineField(rows, cols, mines, safeIndex, rng) {
    const total = rows * cols;
    const count = Math.max(0, Math.min(total, Math.floor(mines) || 0));
    let safe = new Set();
    if (typeof safeIndex === 'number' && safeIndex >= 0 && safeIndex < total) {
      const withNeighbors = new Set([safeIndex, ...neighbors(rows, cols, safeIndex)]);
      safe = (total - withNeighbors.size >= count) ? withNeighbors : new Set([safeIndex]);
      if (total - safe.size < count) safe = new Set();
    }
    const eligible = [];
    for (let i = 0; i < total; i++) if (!safe.has(i)) eligible.push(i);
    const picked = shuffle(eligible, rng).slice(0, count);
    const mine = new Array(total).fill(0);
    for (const i of picked) mine[i] = 1;
    const adj = new Array(total).fill(0);
    for (let i = 0; i < total; i++) {
      if (mine[i]) continue;
      let n = 0;
      for (const j of neighbors(rows, cols, i)) if (mine[j]) n++;
      adj[i] = n;
    }
    return {
      rows, cols, mines: count, safeIndex: typeof safeIndex === 'number' ? safeIndex : -1,
      mine, adj,
      revealed: new Array(total).fill(0),
      flagged: new Array(total).fill(0),
      started: true, over: false, won: false,
    };
  }

  function toggleMineFlag(field, index) {
    if (index < 0 || index >= field.rows * field.cols) return false;
    if (field.over || field.revealed[index]) return false;
    field.flagged[index] = field.flagged[index] ? 0 : 1;
    return true;
  }

  function minesRemaining(field) {
    let flags = 0;
    for (const f of field.flagged) flags += f ? 1 : 0;
    return field.mines - flags;
  }

  function minesWon(field) {
    for (let i = 0; i < field.mine.length; i++) {
      if (!field.mine[i] && !field.revealed[i]) return false;
    }
    return true;
  }

  // Reveals a cell, flooding open zero-adjacency cells. Returns which cells changed and whether a mine was hit.
  function revealMineCell(field, index) {
    const total = field.rows * field.cols;
    if (index < 0 || index >= total || field.over || field.revealed[index] || field.flagged[index]) {
      return { opened: [], hitMine: false };
    }
    if (field.mine[index]) {
      field.revealed[index] = 1;
      field.over = true;
      field.won = false;
      return { opened: [index], hitMine: true };
    }
    const opened = [];
    const stack = [index];
    while (stack.length) {
      const cur = stack.pop();
      if (field.revealed[cur] || field.flagged[cur] || field.mine[cur]) continue;
      field.revealed[cur] = 1;
      opened.push(cur);
      if (field.adj[cur] === 0) {
        for (const n of neighbors(field.rows, field.cols, cur)) {
          if (!field.revealed[n] && !field.flagged[n] && !field.mine[n]) stack.push(n);
        }
      }
    }
    if (minesWon(field)) {
      field.won = true;
      field.over = true;
    }
    return { opened, hitMine: false };
  }

  // ---------------- Sudoku ----------------

  const ROW_OF = new Array(81), COL_OF = new Array(81), BOX_OF = new Array(81), PEERS = new Array(81);
  for (let i = 0; i < 81; i++) {
    const r = Math.floor(i / 9), c = i % 9;
    ROW_OF[i] = r;
    COL_OF[i] = c;
    BOX_OF[i] = Math.floor(r / 3) * 3 + Math.floor(c / 3);
  }
  for (let i = 0; i < 81; i++) {
    const set = new Set();
    for (let j = 0; j < 81; j++) {
      if (j === i) continue;
      if (ROW_OF[j] === ROW_OF[i] || COL_OF[j] === COL_OF[i] || BOX_OF[j] === BOX_OF[i]) set.add(j);
    }
    PEERS[i] = Array.from(set);
  }

  function sudokuPeers(index) { return PEERS[index] ? PEERS[index].slice() : []; }

  function sudokuConflicts(values) {
    const out = new Set();
    for (let i = 0; i < 81; i++) {
      const v = values[i] | 0;
      if (!v) continue;
      for (const j of PEERS[i]) {
        if (j > i && (values[j] | 0) === v) { out.add(i); out.add(j); }
      }
    }
    return Array.from(out).sort((a, b) => a - b);
  }

  function buildMasks(values) {
    const rowMask = new Int32Array(9), colMask = new Int32Array(9), boxMask = new Int32Array(9);
    for (let i = 0; i < 81; i++) {
      const v = values[i] | 0;
      if (!v) continue;
      if (v < 1 || v > 9) return null;
      const bit = 1 << (v - 1);
      const r = ROW_OF[i], c = COL_OF[i], b = BOX_OF[i];
      if ((rowMask[r] & bit) || (colMask[c] & bit) || (boxMask[b] & bit)) return null;
      rowMask[r] |= bit; colMask[c] |= bit; boxMask[b] |= bit;
    }
    return { rowMask, colMask, boxMask };
  }

  function popcount(x) {
    let n = 0;
    while (x) { x &= x - 1; n++; }
    return n;
  }

  function digitsFromMask(mask) {
    const out = [];
    for (let d = 1; d <= 9; d++) if (mask & (1 << (d - 1))) out.push(d);
    return out;
  }

  // Counts solutions up to `limit`; also returns the first solution found.
  function solveSudokuInternal(values, limit, rng) {
    const starts = buildMasks(values);
    if (!starts) return { count: 0, solution: null };
    const vals = Array.from(values, (v) => v | 0);
    const { rowMask, colMask, boxMask } = starts;
    let count = 0;
    let solution = null;
    const rand = typeof rng === 'function' ? rng : null;
    function search() {
      if (count >= limit) return;
      let best = -1, bestMask = 0, bestCount = 10;
      for (let i = 0; i < 81; i++) {
        if (vals[i]) continue;
        const r = ROW_OF[i], c = COL_OF[i], b = BOX_OF[i];
        const mask = (~(rowMask[r] | colMask[c] | boxMask[b])) & 0x1ff;
        if (!mask) return;
        const n = popcount(mask);
        if (n < bestCount) {
          best = i; bestMask = mask; bestCount = n;
          if (n === 1) break;
        }
      }
      if (best < 0) {
        count++;
        if (!solution) solution = vals.slice();
        return;
      }
      let digits = digitsFromMask(bestMask);
      if (rand) digits = shuffle(digits, rand);
      const r = ROW_OF[best], c = COL_OF[best], b = BOX_OF[best];
      for (const d of digits) {
        const bit = 1 << (d - 1);
        vals[best] = d;
        rowMask[r] |= bit; colMask[c] |= bit; boxMask[b] |= bit;
        search();
        vals[best] = 0;
        rowMask[r] &= ~bit; colMask[c] &= ~bit; boxMask[b] &= ~bit;
        if (count >= limit) return;
      }
    }
    search();
    return { count, solution };
  }

  function countSudokuSolutions(grid, limit) {
    const lim = limit == null ? 2 : Math.max(1, limit | 0);
    return solveSudokuInternal(grid, lim, null).count;
  }

  function solveSudoku(grid) {
    const r = solveSudokuInternal(grid, 1, null);
    return r.solution;
  }

  function isSudokuComplete(values) {
    if (!values || values.length !== 81) return false;
    for (let i = 0; i < 81; i++) {
      const v = values[i] | 0;
      if (v < 1 || v > 9) return false;
    }
    return sudokuConflicts(values).length === 0;
  }

  const SUDOKU_CLUES = { easy: 40, medium: 32, hard: 26 };

  function normalizeSudokuDifficulty(d) {
    const key = String(d || '').toLowerCase();
    return Object.prototype.hasOwnProperty.call(SUDOKU_CLUES, key) ? key : 'medium';
  }

  function generateSudoku(difficulty, rng) {
    const diff = normalizeSudokuDifficulty(difficulty);
    const target = SUDOKU_CLUES[diff];
    const rand = typeof rng === 'function' ? rng : Math.random;
    const empty = new Array(81).fill(0);
    const solved = solveSudokuInternal(empty, 1, rand).solution;
    if (!solved) throw new Error('Could not generate a Sudoku grid');
    const puzzle = solved.slice();
    let clues = 81;
    const order = shuffle(Array.from({ length: 81 }, (_, i) => i), rand);
    for (const i of order) {
      if (clues <= target) break;
      const j = 80 - i;
      const cells = i === j ? [i] : [i, j];
      if (cells.some((idx) => puzzle[idx] === 0)) continue;
      if (clues - cells.length < Math.max(17, target - 2)) continue;
      const kept = cells.map((idx) => puzzle[idx]);
      for (const idx of cells) puzzle[idx] = 0;
      if (countSudokuSolutions(puzzle, 2) === 1) {
        clues -= cells.length;
      } else {
        cells.forEach((idx, k) => { puzzle[idx] = kept[k]; });
      }
    }
    return { difficulty: diff, puzzle, solution: solved, clues };
  }

  return {
    // helpers
    shuffle,
    // 2048
    new2048, addTile2048, newGame2048, move2048, canMove2048, maxTile2048,
    // Minesweeper
    neighbors, createMineField, toggleMineFlag, minesRemaining, minesWon, revealMineCell,
    // Sudoku
    sudokuPeers, sudokuConflicts, countSudokuSolutions, solveSudoku, isSudokuComplete, generateSudoku,
    SUDOKU_CLUES, normalizeSudokuDifficulty,
  };
});
