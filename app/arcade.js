'use strict';
// DOM + interaction layer for Offline Arcade. All game rules live in arcade-core.js.
(function () {
  const Core = window.ArcadeCore;
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  // ---------- appearance (desktop passes theme/accent in the hash; Android injects CSS vars) ----------
  function applyAppearance(a) {
    if (!window.WBAppearance) return;
    const norm = window.WBAppearance.normalizeAppearance(a);
    const vars = window.WBAppearance.varsFor(norm);
    const root = document.documentElement;
    for (const k of Object.keys(vars)) root.style.setProperty(k, vars[k]);
    const theme = window.WBAppearance.THEMES[norm.theme];
    const dark = !(theme && !theme.dark);
    root.classList.toggle('light', !dark);
    root.style.colorScheme = dark ? 'dark' : 'light';
  }
  const hp = new URLSearchParams(String(location.hash || '').replace(/^#/, ''));
  const boot = window.__wbArcadeAppearance && typeof window.__wbArcadeAppearance === 'object' ? window.__wbArcadeAppearance : {};
  applyAppearance({
    theme: boot.theme || hp.get('th') || undefined,
    accent: boot.accent || hp.get('ac') || undefined,
  });
  window.__wbApplyAppearance = applyAppearance;

  // ---------- local high scores (per-device only; falls back to memory if storage is unavailable) ----------
  const memStore = {};
  const store = {
    get(key, fallback) {
      try {
        const raw = localStorage.getItem('wb.arcade.' + key);
        if (raw != null) return JSON.parse(raw);
      } catch (_) { /* storage may be unavailable */ }
      return Object.prototype.hasOwnProperty.call(memStore, key) ? memStore[key] : fallback;
    },
    set(key, value) {
      memStore[key] = value;
      try { localStorage.setItem('wb.arcade.' + key, JSON.stringify(value)); } catch (_) { /* ignore */ }
    },
    remove(key) {
      delete memStore[key];
      try { localStorage.removeItem('wb.arcade.' + key); } catch (_) { /* ignore */ }
    },
  };
  function records() {
    const mines = store.get('mines', {});
    const sudoku = store.get('sudoku', {});
    return {
      best2048: Number(store.get('best2048', 0)) || 0,
      mines: mines && typeof mines === 'object' ? mines : {},
      sudoku: sudoku && typeof sudoku === 'object' ? sudoku : {},
    };
  }
  function fmtClock(ms) {
    const total = Math.max(0, Math.floor(ms / 1000));
    const m = Math.floor(total / 60);
    const s = total % 60;
    return m + ':' + String(s).padStart(2, '0');
  }
  function fmtSecs(sec) {
    const s = Math.max(0, Math.round(sec));
    return s >= 60 ? fmtClock(s * 1000) : s + 's';
  }

  // ---------- view switching ----------
  const hubEl = $('#hub');
  const hubBtn = $('#hubBtn');
  const sections = { '2048': $('#game-2048'), mines: $('#game-mines'), sudoku: $('#game-sudoku') };
  let currentView = 'hub';

  function refreshHub() {
    const r = records();
    $('#hub2048').textContent = 'Best score: ' + (r.best2048 || 0);
    const mineVals = Object.values(r.mines).map(Number).filter((n) => n > 0);
    $('#hubMines').textContent = 'Best time: ' + (mineVals.length ? fmtSecs(Math.min.apply(null, mineVals)) : '—');
    const sudoVals = Object.values(r.sudoku).map(Number).filter((n) => n > 0);
    $('#hubSudoku').textContent = 'Best time: ' + (sudoVals.length ? fmtSecs(Math.min.apply(null, sudoVals)) : '—');
  }
  function showHub() {
    if (games[currentView] && games[currentView].leave) games[currentView].leave();
    currentView = 'hub';
    hubEl.hidden = false;
    hubBtn.hidden = true;
    for (const k of Object.keys(sections)) sections[k].hidden = true;
    refreshHub();
  }
  function openGame(name) {
    if (!sections[name]) return;
    if (games[currentView] && games[currentView].leave) games[currentView].leave();
    currentView = name;
    hubEl.hidden = true;
    hubBtn.hidden = false;
    for (const k of Object.keys(sections)) sections[k].hidden = (k !== name);
    if (games[name].enter) games[name].enter();
    window.scrollTo(0, 0);
  }
  hubBtn.onclick = showHub;
  for (const b of $$('[data-play]')) b.addEventListener('click', () => openGame(b.dataset.play));

  // =========================================================
  // 2048
  // =========================================================
  const g2048 = (function () {
    const boardEl = $('#s2048Board');
    const overEl = $('#s2048Over');
    const undoBtn = $('#s2048Undo');
    const overUndoBtn = $('#s2048OverUndo');
    let grid = Core.new2048();
    let score = 0;
    let best = records().best2048 || 0;
    let history = [];
    let over = false;
    let winShown = false;
    let started = false;
    let pointer = null;

    function tileClass(v) {
      if (v === 2 || v === 4 || v === 8 || v === 16 || v === 32 || v === 64 || v === 128 || v === 256 || v === 512 || v === 1024 || v === 2048) return 'v' + v;
      return 'vsuper';
    }
    function render(opts) {
      const o = opts || {};
      const pop = new Set([...(o.spawned || []), ...(o.merged || [])]);
      const frag = document.createDocumentFragment();
      for (let i = 0; i < 16; i++) {
        const v = grid[i] || 0;
        const d = document.createElement('div');
        d.className = 'tile2048 ' + (v ? tileClass(v) : 'empty') + (pop.has(i) ? ' pop' : '');
        d.textContent = v ? String(v) : '';
        d.setAttribute('aria-label', v ? String(v) : 'empty');
        frag.appendChild(d);
      }
      boardEl.replaceChildren(frag);
    }
    function updateScore() {
      if (score > best) {
        best = score;
        store.set('best2048', best);
      }
      $('#s2048Score').textContent = String(score);
      $('#s2048Best').textContent = String(best);
      undoBtn.disabled = history.length === 0;
      overUndoBtn.disabled = history.length === 0;
    }
    function showOverlay(title, text, canKeep) {
      $('#s2048OverTitle').textContent = title;
      $('#s2048OverText').textContent = text;
      $('#s2048OverKeep').hidden = !canKeep;
      overEl.hidden = false;
    }
    function hideOverlay() { overEl.hidden = true; }
    function newGame() {
      const r = Core.newGame2048(Math.random);
      grid = r.grid;
      score = 0;
      history = [];
      over = false;
      winShown = false;
      started = true;
      hideOverlay();
      render({ spawned: r.spawned });
      updateScore();
    }
    function undo() {
      if (!history.length) return;
      const h = history.pop();
      grid = h.grid.slice();
      score = h.score;
      over = false;
      winShown = false;
      hideOverlay();
      render();
      updateScore();
    }
    function move(dir) {
      if (over || !overEl.hidden) return;
      const res = Core.move2048(grid, dir);
      if (!res.moved) return;
      history.push({ grid: grid.slice(), score });
      if (history.length > 40) history.shift();
      grid = res.grid;
      score += res.gained;
      const spawned = Core.addTile2048(grid, Math.random);
      updateScore();
      if (!Core.canMove2048(grid)) {
        over = true;
        render({ merged: res.merged, spawned: spawned >= 0 ? [spawned] : [] });
        showOverlay('Game over', 'No moves left. Final score: ' + score + '.');
        return;
      }
      render({ merged: res.merged, spawned: spawned >= 0 ? [spawned] : [] });
      const maxTile = Core.maxTile2048(grid);
      if (maxTile >= 2048 && !winShown) {
        winShown = true;
        showOverlay('You reached 2048!', 'Keep going for a higher score, or start a new game.', true);
      }
    }
    function onKey(e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key;
      if (k === 'ArrowLeft' || k === 'a' || k === 'A') { e.preventDefault(); move(0); }
      else if (k === 'ArrowRight' || k === 'd' || k === 'D') { e.preventDefault(); move(1); }
      else if (k === 'ArrowUp' || k === 'w' || k === 'W') { e.preventDefault(); move(2); }
      else if (k === 'ArrowDown' || k === 's' || k === 'S') { e.preventDefault(); move(3); }
    }
    boardEl.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      pointer = { id: e.pointerId, x: e.clientX, y: e.clientY };
      try { boardEl.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
    });
    boardEl.addEventListener('pointerup', (e) => {
      if (!pointer || pointer.id !== e.pointerId) return;
      const dx = e.clientX - pointer.x;
      const dy = e.clientY - pointer.y;
      pointer = null;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
      if (Math.abs(dx) > Math.abs(dy)) move(dx > 0 ? 1 : 0);
      else move(dy > 0 ? 3 : 2);
    });
    boardEl.addEventListener('pointercancel', () => { pointer = null; });
    $('#s2048New').onclick = newGame;
    $('#s2048OverNew').onclick = newGame;
    $('#s2048OverKeep').onclick = hideOverlay;
    undoBtn.onclick = undo;
    overUndoBtn.onclick = undo;
    render();
    updateScore();
    return {
      enter() {
        if (!started) newGame();
        else { best = Math.max(best, records().best2048 || 0); updateScore(); }
        setTimeout(() => { try { boardEl.focus({ preventScroll: true }); } catch (_) { /* ignore */ } }, 0);
      },
      leave() { pointer = null; },
      onKey,
    };
  })();

  // =========================================================
  // Minesweeper
  // =========================================================
  const gMines = (function () {
    const DIFFS = {
      easy: { rows: 9, cols: 9, mines: 10, label: 'Easy' },
      medium: { rows: 12, cols: 12, mines: 24, label: 'Medium' },
      hard: { rows: 16, cols: 16, mines: 45, label: 'Hard' },
    };
    const boardEl = $('#sMinesBoard');
    const overEl = $('#sMinesOver');
    const flagBtn = $('#sMinesFlag');
    let diff = 'easy';
    let rows = 9, cols = 9, mineCount = 10;
    let field = null;
    let cells = [];
    let over = false;
    let flagMode = false;
    let exploded = -1;
    let timerId = 0;
    let elapsedMs = 0;
    let resumeAt = 0;
    let longTimer = 0;
    let longFired = false;
    let active = false;

    function config() { return DIFFS[diff]; }
    function elapsedNow() { return elapsedMs + (resumeAt ? Date.now() - resumeAt : 0); }
    function paintTime() { $('#sMinesTime').textContent = fmtSecs(elapsedNow() / 1000); }
    function startTimer() {
      if (timerId) return;
      resumeAt = Date.now();
      timerId = setInterval(paintTime, 250);
      paintTime();
    }
    function pauseTimer() {
      if (timerId) { clearInterval(timerId); timerId = 0; }
      if (resumeAt) { elapsedMs += Date.now() - resumeAt; resumeAt = 0; }
      paintTime();
    }
    function stopTimer() { pauseTimer(); }
    function bestFor(d) { const r = records(); return Number(r.mines[d]) || 0; }
    function paintBest() {
      const b = bestFor(diff);
      $('#sMinesBest').textContent = b > 0 ? fmtSecs(b) : '—';
    }
    function paintChips() {
      const left = field ? Core.minesRemaining(field) : mineCount;
      $('#sMinesLeft').textContent = String(left);
      paintBest();
      paintTime();
    }
    function paintCell(i) {
      const b = cells[i];
      const rev = field && field.revealed[i];
      const flag = field && field.flagged[i];
      b.className = 'mine-cell';
      b.textContent = '';
      b.setAttribute('aria-label', 'Cell ' + (Math.floor(i / cols) + 1) + ',' + (i % cols + 1));
      if (rev) {
        b.classList.add('revealed');
        if (field.mine[i]) {
          b.textContent = '✸';
          if (i === exploded) b.classList.add('exploded');
          else b.classList.add('mine');
          b.setAttribute('aria-label', 'Mine');
        } else if (field.adj[i] > 0) {
          b.textContent = String(field.adj[i]);
          b.classList.add('n' + field.adj[i]);
          b.setAttribute('aria-label', String(field.adj[i]) + ' adjacent mines');
        } else {
          b.setAttribute('aria-label', 'Empty');
        }
      } else if (flag) {
        b.classList.add('flag');
        b.textContent = '⚑';
        b.setAttribute('aria-label', 'Flagged');
      }
    }
    function paintAll() {
      for (let i = 0; i < cells.length; i++) paintCell(i);
      paintChips();
    }
    function showOverlay(title, text) {
      $('#sMinesOverTitle').textContent = title;
      $('#sMinesOverText').textContent = text;
      overEl.hidden = false;
    }
    function hideOverlay() { overEl.hidden = true; }
    function reveal(index) {
      if (over) return;
      if (!field) {
        field = Core.createMineField(rows, cols, mineCount, index, Math.random);
        startTimer();
      }
      if (field.flagged[index] || field.revealed[index]) return;
      const res = Core.revealMineCell(field, index);
      if (!res.opened.length) return;
      if (res.hitMine) {
        over = true;
        exploded = index;
        for (let i = 0; i < field.mine.length; i++) if (field.mine[i]) field.revealed[i] = 1;
        stopTimer();
        paintAll();
        showOverlay('Boom!', 'You hit a mine after ' + fmtSecs(elapsedNow() / 1000) + '. Try again?');
        return;
      }
      paintAll();
      if (field.won) {
        over = true;
        stopTimer();
        const secs = Math.max(1, Math.round(elapsedNow() / 1000));
        const rec = records();
        const prev = Number(rec.mines[diff]) || 0;
        if (!prev || secs < prev) {
          rec.mines[diff] = secs;
          store.set('mines', rec.mines);
        }
        paintBest();
        showOverlay('Cleared!', 'You cleared ' + config().label + ' in ' + fmtSecs(secs) + '.');
      }
    }
    function toggleFlag(index) {
      if (over || !field) return;
      if (Core.toggleMineFlag(field, index)) paintAll();
    }
    function newGame() {
      stopTimer();
      const c = config();
      rows = c.rows; cols = c.cols; mineCount = c.mines;
      field = null;
      over = false;
      exploded = -1;
      elapsedMs = 0; resumeAt = 0; timerId = 0;
      cells = [];
      boardEl.style.setProperty('--cols', String(cols));
      const frag = document.createDocumentFragment();
      for (let i = 0; i < rows * cols; i++) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'mine-cell';
        b.dataset.i = String(i);
        b.addEventListener('pointerdown', (e) => {
          if (e.pointerType === 'mouse') return;
          longFired = false;
          clearTimeout(longTimer);
          longTimer = setTimeout(() => {
            longFired = true;
            if (navigator.vibrate) { try { navigator.vibrate(12); } catch (_) { /* ignore */ } }
            toggleFlag(i);
          }, 420);
        });
        const cancelLong = () => { clearTimeout(longTimer); };
        b.addEventListener('pointerup', cancelLong);
        b.addEventListener('pointercancel', cancelLong);
        b.addEventListener('pointerleave', cancelLong);
        b.addEventListener('click', () => {
          if (longFired) { longFired = false; return; }
          if (flagMode) toggleFlag(i); else reveal(i);
        });
        b.addEventListener('contextmenu', (e) => {
          e.preventDefault();
          toggleFlag(i);
        });
        cells.push(b);
        frag.appendChild(b);
      }
      boardEl.replaceChildren(frag);
      hideOverlay();
      paintAll();
    }
    function setFlagMode(on) {
      flagMode = !!on;
      flagBtn.classList.toggle('on', flagMode);
      flagBtn.setAttribute('aria-pressed', flagMode ? 'true' : 'false');
      flagBtn.textContent = '🚩 Flag mode: ' + (flagMode ? 'On' : 'Off');
    }
    flagBtn.onclick = () => setFlagMode(!flagMode);
    $('#sMinesNew').onclick = newGame;
    $('#sMinesOverNew').onclick = newGame;
    for (const b of $$('#sMinesDiff [data-diff]')) {
      b.addEventListener('click', () => {
        diff = b.dataset.diff;
        for (const x of $$('#sMinesDiff [data-diff]')) x.classList.toggle('on', x === b);
        newGame();
      });
    }
    newGame();
    return {
      enter() {
        active = true;
        if (field && !over && !timerId) startTimer();
        paintAll();
      },
      leave() {
        active = false;
        clearTimeout(longTimer);
        if (!over) pauseTimer();
      },
      onKey() {},
    };
  })();

  // =========================================================
  // Sudoku
  // =========================================================
  const gSudoku = (function () {
    const boardEl = $('#sSudoBoard');
    const padEl = $('#sSudoPad');
    const overEl = $('#sSudoOver');
    let diff = 'medium';
    let puzzle = null, solution = null, values = null, notes = null;
    let selected = -1;
    let history = [];
    let notesMode = false;
    let mistakes = 0;
    let hintsUsed = 0;
    let over = false;
    let solvedOverlay = false;
    let started = false;
    let timerId = 0;
    let elapsedMs = 0;
    let resumeAt = 0;
    let active = false;
    let cells = [];

    function elapsedNow() { return elapsedMs + (resumeAt ? Date.now() - resumeAt : 0); }
    function paintTime() { $('#sSudoTime').textContent = fmtClock(elapsedNow()); }
    function startTimer() {
      if (timerId) return;
      resumeAt = Date.now();
      timerId = setInterval(paintTime, 500);
      paintTime();
    }
    function pauseTimer() {
      if (timerId) { clearInterval(timerId); timerId = 0; }
      if (resumeAt) { elapsedMs += Date.now() - resumeAt; resumeAt = 0; }
      paintTime();
    }
    function ensureTimer() {
      if (!started) { started = true; elapsedMs = 0; }
      if (!over && !timerId) startTimer();
    }
    function bestFor(d) { const r = records(); return Number(r.sudoku[d]) || 0; }
    function paintBest() {
      const b = bestFor(diff);
      $('#sSudoBest').textContent = b > 0 ? fmtClock(b * 1000) : '—';
    }
    function updateControls() {
      $('#sSudoMistakes').textContent = String(mistakes);
      $('#sSudoUndo').disabled = history.length === 0;
      const nb = $('#sSudoNotes');
      nb.classList.toggle('on', notesMode);
      nb.setAttribute('aria-pressed', notesMode ? 'true' : 'false');
      nb.textContent = 'Notes: ' + (notesMode ? 'On' : 'Off');
      paintBest();
      paintTime();
    }
    function buildBoard() {
      cells = [];
      const frag = document.createDocumentFragment();
      for (let i = 0; i < 81; i++) {
        const r = Math.floor(i / 9), c = i % 9;
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 's-cell' + ((c === 2 || c === 5) ? ' br' : '') + ((r === 2 || r === 5) ? ' bb' : '') + (c === 8 ? ' lastcol' : '') + (r === 8 ? ' lastrow' : '');
        b.dataset.i = String(i);
        b.addEventListener('click', () => selectCell(i));
        cells.push(b);
        frag.appendChild(b);
      }
      boardEl.replaceChildren(frag);
    }
    function render() {
      if (!values) return;
      const conflicts = new Set(Core.sudokuConflicts(values));
      const selVal = selected >= 0 ? values[selected] : 0;
      const sr = selected >= 0 ? Math.floor(selected / 9) : -1;
      const sc = selected >= 0 ? selected % 9 : -1;
      const sb = selected >= 0 ? Math.floor(sr / 3) * 3 + Math.floor(sc / 3) : -1;
      for (let i = 0; i < 81; i++) {
        const b = cells[i];
        const r = Math.floor(i / 9), c = i % 9;
        const bIdx = Math.floor(r / 3) * 3 + Math.floor(c / 3);
        const given = puzzle[i] !== 0;
        const v = values[i];
        b.className = 's-cell' + ((c === 2 || c === 5) ? ' br' : '') + ((r === 2 || r === 5) ? ' bb' : '') + (c === 8 ? ' lastcol' : '') + (r === 8 ? ' lastrow' : '');
        if (given) b.classList.add('given');
        if (selected >= 0 && i !== selected && (r === sr || c === sc || bIdx === sb)) b.classList.add('peer');
        if (v && selVal && v === selVal && i !== selected) b.classList.add('same');
        if (i === selected) b.classList.add('sel');
        if (v && (conflicts.has(i) || v !== solution[i])) b.classList.add('bad');
        b.textContent = '';
        if (v) {
          b.textContent = String(v);
          b.setAttribute('aria-label', 'Row ' + (r + 1) + ' column ' + (c + 1) + ': ' + v + (given ? ' given' : ''));
        } else if (notes[i]) {
          const note = document.createElement('div');
          note.className = 'notes';
          for (let d = 1; d <= 9; d++) {
            const sp = document.createElement('span');
            sp.textContent = (notes[i] & (1 << (d - 1))) ? String(d) : '';
            note.appendChild(sp);
          }
          b.appendChild(note);
          b.setAttribute('aria-label', 'Row ' + (r + 1) + ' column ' + (c + 1) + ': empty with notes');
        } else {
          b.setAttribute('aria-label', 'Row ' + (r + 1) + ' column ' + (c + 1) + ': empty');
        }
      }
    }
    function pushHistory() {
      history.push({ values: values.slice(), notes: notes.slice(), mistakes, hintsUsed });
      if (history.length > 120) history.shift();
    }
    function selectCell(i) {
      if (i < 0 || i > 80) return;
      selected = i;
      render();
    }
    function checkSolved() {
      if (!values) return false;
      for (let i = 0; i < 81; i++) if (values[i] !== solution[i]) return false;
      over = true;
      solvedOverlay = true;
      pauseTimer();
      const secs = Math.max(1, Math.round(elapsedNow() / 1000));
      const rec = records();
      const prev = Number(rec.sudoku[diff]) || 0;
      if (!prev || secs < prev) {
        rec.sudoku[diff] = secs;
        store.set('sudoku', rec.sudoku);
      }
      paintBest();
      updateControls();
      render();
      $('#sSudoOverTitle').textContent = 'Solved!';
      $('#sSudoOverText').textContent = diff[0].toUpperCase() + diff.slice(1) + ' puzzle finished in ' + fmtClock(secs * 1000) +
        (mistakes ? ' with ' + mistakes + (mistakes === 1 ? ' mistake' : ' mistakes') : '') + '.';
      overEl.hidden = false;
      return true;
    }
    function placeDigit(d) {
      if (over || selected < 0 || puzzle[selected] !== 0) return;
      ensureTimer();
      if (notesMode) {
        if (values[selected] !== 0) return;
        pushHistory();
        notes[selected] ^= (1 << (d - 1));
        render();
        updateControls();
        return;
      }
      if (values[selected] === d) return;
      pushHistory();
      values[selected] = d;
      notes[selected] = 0;
      if (d !== solution[selected]) mistakes++;
      const bit = ~(1 << (d - 1));
      for (const p of Core.sudokuPeers(selected)) notes[p] &= bit;
      render();
      updateControls();
      checkSolved();
    }
    function erase() {
      if (over || selected < 0 || puzzle[selected] !== 0) return;
      if (values[selected] === 0 && notes[selected] === 0) return;
      pushHistory();
      values[selected] = 0;
      notes[selected] = 0;
      render();
      updateControls();
    }
    function undo() {
      if (!history.length) return;
      const h = history.pop();
      values = h.values.slice();
      notes = h.notes.slice();
      mistakes = h.mistakes;
      hintsUsed = h.hintsUsed;
      over = false;
      solvedOverlay = false;
      overEl.hidden = true;
      if (started && !timerId) startTimer();
      render();
      updateControls();
    }
    function hint() {
      if (over || !values) return;
      ensureTimer();
      let idx = -1;
      if (selected >= 0 && values[selected] !== solution[selected]) idx = selected;
      if (idx < 0) {
        for (let i = 0; i < 81; i++) {
          if (values[i] !== solution[i]) { idx = i; break; }
        }
      }
      if (idx < 0) return;
      pushHistory();
      values[idx] = solution[idx];
      notes[idx] = 0;
      hintsUsed++;
      const bit = ~(1 << (solution[idx] - 1));
      for (const p of Core.sudokuPeers(idx)) notes[p] &= bit;
      selected = idx;
      render();
      updateControls();
      checkSolved();
    }
    function newPuzzle() {
      pauseTimer();
      timerId = 0; elapsedMs = 0; resumeAt = 0;
      history = [];
      mistakes = 0; hintsUsed = 0;
      over = false; solvedOverlay = false;
      started = false;
      selected = -1;
      overEl.hidden = true;
      const g = Core.generateSudoku(diff, Math.random);
      puzzle = g.puzzle;
      solution = g.solution;
      values = puzzle.slice();
      notes = new Array(81).fill(0);
      buildBoard();
      render();
      updateControls();
    }
    function setNotes(on) {
      notesMode = !!on;
      updateControls();
    }
    function moveSelection(dr, dc) {
      if (selected < 0) { selected = 0; render(); return; }
      let r = Math.floor(selected / 9) + dr;
      let c = selected % 9 + dc;
      r = Math.max(0, Math.min(8, r));
      c = Math.max(0, Math.min(8, c));
      selected = r * 9 + c;
      render();
    }
    function onKey(e) {
      if (e.ctrlKey || e.metaKey) {
        if ((e.key === 'z' || e.key === 'Z') && !e.shiftKey) { e.preventDefault(); undo(); }
        return;
      }
      if (e.altKey) return;
      if (e.key >= '1' && e.key <= '9') { e.preventDefault(); placeDigit(Number(e.key)); return; }
      if (e.key === 'Backspace' || e.key === 'Delete' || e.key === '0') { e.preventDefault(); erase(); return; }
      if (e.key === 'ArrowUp') { e.preventDefault(); moveSelection(-1, 0); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); moveSelection(1, 0); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); moveSelection(0, -1); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); moveSelection(0, 1); }
      else if (e.key === 'n' || e.key === 'N') { e.preventDefault(); setNotes(!notesMode); }
      else if (e.key === 'h' || e.key === 'H') { e.preventDefault(); hint(); }
      else if (e.key === 'u' || e.key === 'U') { e.preventDefault(); undo(); }
      else if (e.key === 'Escape') { e.preventDefault(); selected = -1; render(); }
    }
    // Number pad
    for (let d = 1; d <= 9; d++) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'num';
      b.textContent = String(d);
      b.setAttribute('aria-label', 'Enter ' + d);
      b.addEventListener('click', () => placeDigit(d));
      padEl.appendChild(b);
    }
    $('#sSudoNew').onclick = newPuzzle;
    $('#sSudoOverNew').onclick = newPuzzle;
    $('#sSudoOverClose').onclick = () => { overEl.hidden = true; };
    $('#sSudoUndo').onclick = undo;
    $('#sSudoErase').onclick = erase;
    $('#sSudoHint').onclick = hint;
    $('#sSudoNotes').onclick = () => setNotes(!notesMode);
    for (const b of $$('#sSudoDiff [data-diff]')) {
      b.addEventListener('click', () => {
        diff = b.dataset.diff;
        for (const x of $$('#sSudoDiff [data-diff]')) x.classList.toggle('on', x === b);
        newPuzzle();
      });
    }
    return {
      enter() {
        active = true;
        if (!puzzle) newPuzzle();
        else { paintBest(); render(); updateControls(); if (started && !over && !timerId) startTimer(); }
      },
      leave() { pauseTimer(); },
      onKey,
    };
  })();

  const games = { '2048': g2048, mines: gMines, sudoku: gSudoku };

  // Global keyboard routing for the visible game.
  document.addEventListener('keydown', (e) => {
    if (currentView === 'hub' || !games[currentView]) return;
    const tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (games[currentView].onKey) games[currentView].onKey(e);
  });

  // Reset local records (two-step so no browser confirm dialog is needed).
  let clearArmed = false;
  let clearTimer = 0;
  $('#clearRecords').addEventListener('click', () => {
    const btn = $('#clearRecords');
    if (!clearArmed) {
      clearArmed = true;
      btn.textContent = 'Tap again to clear records';
      clearTimeout(clearTimer);
      clearTimer = setTimeout(() => { clearArmed = false; btn.textContent = 'Reset local records'; }, 3500);
      return;
    }
    clearArmed = false;
    clearTimeout(clearTimer);
    btn.textContent = 'Records cleared';
    for (const k of ['best2048', 'mines', 'sudoku']) store.remove(k);
    refreshHub();
    setTimeout(() => { btn.textContent = 'Reset local records'; }, 1800);
  });

  refreshHub();
  showHub();
})();
