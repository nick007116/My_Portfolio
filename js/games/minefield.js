/*!
 * Minefield — a mine-clearing logic puzzle for the XP desktop.
 *
 * The rules, controls, board sizes and timers follow the classic game; the
 * name, artwork, sounds and code are original to this site.
 *
 *   1. Game logic — pure functions over a plain state object, no DOM. Runs
 *      under Node for unit tests (exported via module.exports).
 *   2. The app — window, menubar, header, board, dialogs, input and sound,
 *      registered with XP.apps when loaded in the browser.
 */
(function () {
  'use strict';

  /* ================================================================ logic */

  const HIDDEN = 0;
  const OPEN = 1;
  const FLAG = 2;
  const MARK = 3; // "?"

  const LEVELS = {
    beginner: { name: 'Beginner', rows: 9, cols: 9, mines: 10 },
    intermediate: { name: 'Intermediate', rows: 16, cols: 16, mines: 40 },
    expert: { name: 'Expert', rows: 16, cols: 30, mines: 99 },
  };
  const LIMITS = { minRows: 9, maxRows: 24, minCols: 9, maxCols: 30, minMines: 10 };
  const maxMines = (rows, cols) => (rows - 1) * (cols - 1);

  function toInt(v, fallback) {
    const n = typeof v === 'number' ? Math.trunc(v) : parseInt(String(v == null ? '' : v).trim(), 10);
    return Number.isFinite(n) ? n : fallback;
  }
  const clampNum = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

  /**
   * Custom field: height 9–24, width 9–30, mines 10 to (h−1)(w−1).
   * Out-of-range values are clamped; unparseable ones fall back to `prev`
   * (or the minimum).
   */
  function clampCustom(input = {}, prev = {}) {
    const rows = clampNum(toInt(input.rows, toInt(prev.rows, LIMITS.minRows)), LIMITS.minRows, LIMITS.maxRows);
    const cols = clampNum(toInt(input.cols, toInt(prev.cols, LIMITS.minCols)), LIMITS.minCols, LIMITS.maxCols);
    const mines = clampNum(toInt(input.mines, toInt(prev.mines, LIMITS.minMines)), LIMITS.minMines, maxMines(rows, cols));
    return { rows, cols, mines };
  }

  /**
   * New game state. Mines are laid immediately (uniformly at random, or from
   * `cfg.layout` — an array of cell indices — for tests); the first reveal
   * relocates a mine if necessary, so the first click is always safe.
   */
  function createGame(cfg, rng = Math.random) {
    const rows = cfg.rows;
    const cols = cfg.cols;
    const n = rows * cols;
    const g = {
      rows,
      cols,
      n,
      mines: 0,
      mine: new Uint8Array(n),
      adj: new Uint8Array(n),
      state: new Uint8Array(n),
      status: 'ready', // 'ready' | 'playing' | 'won' | 'lost'
      flags: 0,
      opened: 0,
      exploded: [],
    };
    if (cfg.layout) {
      for (const i of cfg.layout) g.mine[i] = 1;
    } else {
      const count = Math.max(0, Math.min(cfg.mines, n - 1));
      const idx = Array.from({ length: n }, (_, i) => i);
      for (let k = 0; k < count; k++) {
        const j = k + Math.floor(rng() * (n - k));
        const t = idx[k];
        idx[k] = idx[j];
        idx[j] = t;
        g.mine[idx[k]] = 1;
      }
    }
    for (let i = 0; i < n; i++) g.mines += g.mine[i];
    computeAdjacency(g);
    return g;
  }

  function neighbours(g, i) {
    const r = (i / g.cols) | 0;
    const c = i % g.cols;
    const out = [];
    for (let dr = -1; dr <= 1; dr++) {
      const rr = r + dr;
      if (rr < 0 || rr >= g.rows) continue;
      for (let dc = -1; dc <= 1; dc++) {
        const cc = c + dc;
        if ((dr || dc) && cc >= 0 && cc < g.cols) out.push(rr * g.cols + cc);
      }
    }
    return out;
  }

  function computeAdjacency(g) {
    for (let i = 0; i < g.n; i++) {
      let k = 0;
      for (const j of neighbours(g, i)) k += g.mine[j];
      g.adj[i] = k;
    }
  }

  /** First reveal: if it lands on a mine, move that mine to the first free cell from the top-left. */
  function begin(g, i) {
    if (g.mine[i]) {
      for (let k = 0; k < g.n; k++) {
        if (k !== i && !g.mine[k]) {
          g.mine[k] = 1;
          g.mine[i] = 0;
          break;
        }
      }
      computeAdjacency(g);
    }
    g.status = 'playing';
  }

  const isOver = (g) => g.status === 'won' || g.status === 'lost';

  /** Open `start` and flood outward through zero cells. Flags stop the flood; "?" marks do not. */
  function flood(g, start) {
    const out = [];
    const stack = [start];
    while (stack.length) {
      const i = stack.pop();
      const s = g.state[i];
      if (s === OPEN || s === FLAG || g.mine[i]) continue;
      g.state[i] = OPEN;
      g.opened++;
      out.push(i);
      if (g.adj[i] === 0) {
        for (const j of neighbours(g, i)) {
          if (g.state[j] !== OPEN && g.state[j] !== FLAG) stack.push(j);
        }
      }
    }
    return out;
  }

  function lose(g, hits) {
    g.status = 'lost';
    g.exploded = hits.slice();
    for (const i of hits) g.state[i] = OPEN;
  }

  function checkWin(g) {
    if (g.status !== 'playing' || g.opened !== g.n - g.mines) return false;
    g.status = 'won';
    for (let i = 0; i < g.n; i++) if (g.mine[i]) g.state[i] = FLAG;
    g.flags = g.mines;
    return true;
  }

  /** Reveal one cell. Returns the indices whose state changed. */
  function reveal(g, i) {
    if (isOver(g) || i < 0 || i >= g.n) return [];
    const s = g.state[i];
    if (s === OPEN || s === FLAG) return [];
    if (g.status === 'ready') begin(g, i);
    if (g.mine[i]) {
      lose(g, [i]);
      return [i];
    }
    const opened = flood(g, i);
    checkWin(g);
    return opened;
  }

  /** How many flags touch cell i. */
  function flagsAround(g, i) {
    let k = 0;
    for (const j of neighbours(g, i)) if (g.state[j] === FLAG) k++;
    return k;
  }

  /**
   * Chord: on an open number whose adjacent flag count equals the number,
   * open every other covered neighbour. Wrong flags mean a mine goes off.
   */
  function chord(g, i) {
    if (g.status !== 'playing' || i < 0 || i >= g.n) return [];
    if (g.state[i] !== OPEN || g.adj[i] === 0 || flagsAround(g, i) !== g.adj[i]) return [];
    const changed = [];
    const hits = [];
    for (const j of neighbours(g, i)) {
      const s = g.state[j];
      if (s === OPEN || s === FLAG) continue;
      if (g.mine[j]) hits.push(j);
      else changed.push(...flood(g, j));
    }
    if (hits.length) {
      lose(g, hits);
      changed.push(...hits);
    } else checkWin(g);
    return changed;
  }

  /** Right-click cycle: blank → flag → ? (only when marks are on) → blank. Returns the new state. */
  function cycleMark(g, i, marks = true) {
    if (isOver(g) || i < 0 || i >= g.n) return g.state[i];
    const s = g.state[i];
    if (s === OPEN) return s;
    const next = s === HIDDEN ? FLAG : s === FLAG && marks ? MARK : HIDDEN;
    if (s === FLAG) g.flags--;
    if (next === FLAG) g.flags++;
    g.state[i] = next;
    return next;
  }

  const minesLeft = (g) => g.mines - g.flags;

  /** Counter text: up to three characters, negatives as "-5" … "-99". */
  function formatCounter(n) {
    n = Math.trunc(n);
    return n < 0 ? '-' + Math.min(99, -n) : String(Math.min(999, n));
  }

  const logic = {
    HIDDEN,
    OPEN,
    FLAG,
    MARK,
    LEVELS,
    LIMITS,
    maxMines,
    clampCustom,
    createGame,
    neighbours,
    reveal,
    chord,
    cycleMark,
    flagsAround,
    minesLeft,
    formatCounter,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = logic;

  /* ================================================================== app */

  const ICON = 'assets/icons/minefield.svg';
  const STORE_SETTINGS = 'minefield:settings';
  const STORE_BEST = 'minefield:best';
  const RECORD_LEVELS = ['beginner', 'intermediate', 'expert'];
  const LONG_PRESS_MS = 400;
  const BTN_LEFT = 1;
  const BTN_RIGHT = 2;
  const BTN_MIDDLE = 4;
  let instances = 0;

  /* ---- reset-button glyphs: a glossy status orb per state (original art) */

  function starPath(cx, cy, ro, ri, points) {
    let d = '';
    for (let k = 0; k < points * 2; k++) {
      const r = k % 2 ? ri : ro;
      const a = (Math.PI * k) / points - Math.PI / 2;
      d += (k ? 'L' : 'M') + (cx + r * Math.cos(a)).toFixed(2) + ' ' + (cy + r * Math.sin(a)).toFixed(2);
    }
    return d + 'Z';
  }

  const FACES = {
    ready: {
      label: 'New game',
      stops: ['#a8d3ff', '#3584ec', '#0e45ad'],
      edge: '#0a3889',
      glyph:
        '<path d="M13.64 8.4A4.2 4.2 0 1 1 7.9 6.86" fill="none" stroke="#fff" stroke-width="1.9" stroke-linecap="round"/>' +
        '<path d="M10.2 5.5 6.5 5.1 8.4 8.6z" fill="#fff"/>',
    },
    pressing: {
      label: 'New game (steady…)',
      stops: ['#ffe39a', '#f6a623', '#c46a00'],
      edge: '#8f4f00',
      glyph:
        '<circle cx="10" cy="10.4" r="3.3" fill="none" stroke="#fff" stroke-width="1.8"/>' +
        '<circle cx="10" cy="10.4" r="1.05" fill="#fff"/>' +
        '<path d="M10 4.4v2M10 14.4v2M4 10.4h2M14 10.4h2" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/>',
    },
    won: {
      label: 'Field cleared! Start a new game',
      stops: ['#c2f7a6', '#43b934', '#167a19'],
      edge: '#0f5e13',
      glyph: '<path d="M6.1 10.5l2.7 2.8 5.1-5.6" fill="none" stroke="#fff" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>',
    },
    lost: {
      label: 'Mine hit. Start a new game',
      stops: ['#ffb7a1', '#e7472b', '#a91d0e'],
      edge: '#7d1507',
      glyph: `<path d="${starPath(10, 10.5, 5.3, 2.3, 8)}" fill="#fff"/>`,
    },
  };

  function faceSVG(state, id) {
    const f = FACES[state];
    return (
      '<svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">' +
      `<defs><radialGradient id="${id}" cx=".38" cy=".3" r=".85">` +
      `<stop offset="0" stop-color="${f.stops[0]}"/><stop offset=".55" stop-color="${f.stops[1]}"/><stop offset="1" stop-color="${f.stops[2]}"/>` +
      '</radialGradient></defs>' +
      `<circle cx="10" cy="10" r="8.6" fill="url(#${id})" stroke="${f.edge}"/>` +
      '<ellipse cx="10" cy="5.9" rx="5.5" ry="3.1" fill="#fff" opacity=".38"/>' +
      f.glyph +
      '</svg>'
    );
  }

  /* ---- sound cues (synthesised; XP.sound skips them when muted) */

  const sfx = {
    get s() {
      const s = typeof window !== 'undefined' && window.XP && window.XP.sound;
      return s && s.schemeName !== 'none' ? s : null;
    },
    tick(kind) {
      const s = this.s;
      if (!s) return;
      s.tone({ freq: kind === FLAG ? 1320 : kind === MARK ? 1040 : 820, type: 'triangle', gain: 0.05, attack: 0.002, dur: 0.045 });
      s.noise({ dur: 0.008, gain: 0.04, freq: 3200, q: 1.4 });
    },
    sweep(count) {
      const s = this.s;
      if (!s) return;
      s.noise({ dur: 0.2, attack: 0.05, gain: 0.025 + Math.min(count, 200) / 200 * 0.02, freq: 700, freqTo: 3800, q: 0.8 });
    },
    boom() {
      const s = this.s;
      if (!s) return;
      s.tone({ freq: 118, slideTo: 40, slideTime: 0.32, gain: 0.3, attack: 0.003, dur: 0.4 });
      s.noise({ dur: 0.34, gain: 0.13, filter: 'lowpass', freq: 2400, freqTo: 160, q: 0.6, attack: 0.002 });
    },
    win() {
      const s = this.s;
      if (!s) return;
      [76, 79, 83, 88].forEach((note, i) =>
        s.tone({ freq: s.midi(note), type: 'triangle', at: i * 0.085, gain: 0.07, attack: 0.004, dur: i === 3 ? 0.55 : 0.16 })
      );
      s.tone({ freq: s.midi(95), at: 0.255, gain: 0.02, attack: 0.004, dur: 0.6 });
    },
  };

  /* ---- persistence */

  const isRecordLevel = (k) => RECORD_LEVELS.includes(k);

  function loadSettings(XP) {
    const raw = XP.store.get(STORE_SETTINGS, {}) || {};
    const level = isRecordLevel(raw.level) || raw.level === 'custom' ? raw.level : 'beginner';
    return {
      level,
      custom: clampCustom(raw.custom || {}, LEVELS.beginner),
      marks: raw.marks !== false,
    };
  }

  function loadBest(XP) {
    const raw = XP.store.get(STORE_BEST, {}) || {};
    const out = {};
    for (const k of RECORD_LEVELS) {
      const v = raw[k] || {};
      const name = typeof v.name === 'string' && v.name.trim() ? v.name.trim().slice(0, 32) : 'Anonymous';
      out[k] = { time: clampNum(toInt(v.time, 999), 1, 999), name };
    }
    return out;
  }

  /* ---- the window */

  function render(win) {
    const XP = window.XP;
    const { h } = XP.util;
    const uid = 'mf' + ++instances;
    const touchUI = XP.util.isTouch();

    const settings = loadSettings(XP);
    let g = null;
    let cells = [];
    let dims = '';
    let pressed = new Set();
    let face = '';
    const cur = { r: 0, c: 0 };
    let kbd = false;
    let flagMode = false;
    let mounted = false;

    const ptr = { id: null, buttons: 0, chord: false, spent: false, cell: -1 };
    const touch = { id: null, x: 0, y: 0, cell: -1, timer: 0, fired: false };
    const clock = { started: false, running: false, frozen: false, paused: false, banked: 0, since: 0, iv: 0, shown: -1 };

    win.el.classList.add('mf-window');

    /* -------------------------------------------------------------- dom */

    const menubar = XP.menu.bar([
      {
        label: 'Game',
        items: () => [
          { label: 'New', shortcut: 'F2', action: () => newGame() },
          '-',
          ...RECORD_LEVELS.map((k) => ({ label: LEVELS[k].name, radio: true, checked: settings.level === k, action: () => setLevel(k) })),
          { label: 'Custom…', radio: true, checked: settings.level === 'custom', action: openCustom },
          '-',
          { label: 'Marks (?)', checked: !!settings.marks, action: toggleMarks },
          '-',
          { label: 'Best Times…', action: () => showBestTimes() },
          '-',
          { label: 'Exit', action: () => win.close() },
        ],
      },
      {
        label: 'Help',
        items: [{ label: 'How to Play', action: showHelp }, '-', { label: 'About Minefield', action: showAbout }],
      },
    ]);

    const mineValue = h('span', { class: 'mf-counter__value' }, '0');
    const mineBox = h(
      'div',
      { class: 'mf-counter mf-counter--mines', title: 'Mines left' },
      h('span', { class: 'mf-counter__icon mf-counter__icon--mine', 'aria-hidden': 'true' }),
      h('span', { class: 'sr-only' }, 'Mines left: '),
      mineValue
    );
    const timeValue = h('span', { class: 'mf-counter__value' }, '0');
    const timeBox = h(
      'div',
      { class: 'mf-counter mf-counter--time', title: 'Time (seconds)' },
      h('span', { class: 'mf-counter__icon mf-counter__icon--time', 'aria-hidden': 'true' }),
      h('span', { class: 'sr-only' }, 'Time: '),
      timeValue,
      h('span', { class: 'sr-only' }, ' seconds')
    );
    const resetBtn = h('button', { class: 'xp-button mf-reset', type: 'button', onClick: () => newGame() });
    const flagBtn = touchUI
      ? h(
          'button',
          { class: 'xp-button mf-flagmode', type: 'button', 'aria-pressed': 'false', title: 'Flag mode: tap places flags', onClick: toggleFlagMode },
          h('span', { class: 'mf-flagmode__icon', 'aria-hidden': 'true' }),
          h('span', { class: 'sr-only' }, 'Flag mode')
        )
      : null;
    const header = h('div', { class: 'mf-header' }, mineBox, h('div', { class: 'mf-header__center' }, resetBtn, flagBtn), timeBox);
    const board = h('div', { class: 'mf-board', role: 'grid', tabindex: '0' });
    const field = h('div', { class: 'mf-field' }, board);
    const status = h('div', { class: 'sr-only', role: 'status', 'aria-live': 'polite' });
    const root = h('div', { class: 'mf-root' + (touchUI ? ' is-touch' : '') }, header, field, status);
    win.body.append(menubar, root);

    /* ------------------------------------------------------------ board */

    function config() {
      return settings.level === 'custom' ? settings.custom : LEVELS[settings.level];
    }

    function buildBoard(cfg) {
      const frag = document.createDocumentFragment();
      cells = new Array(cfg.rows * cfg.cols);
      for (let r = 0; r < cfg.rows; r++) {
        const row = document.createElement('div');
        row.className = 'mf-row';
        row.setAttribute('role', 'row');
        for (let c = 0; c < cfg.cols; c++) {
          const i = r * cfg.cols + c;
          const el = document.createElement('div');
          el.className = 'mf-cell';
          el.id = `${uid}-c${i}`;
          el.dataset.i = i;
          el.setAttribute('role', 'gridcell');
          row.append(el);
          cells[i] = el;
        }
        frag.append(row);
      }
      board.replaceChildren(frag);
      dims = cfg.rows + 'x' + cfg.cols;
    }

    const cursorIndex = () => cur.r * g.cols + cur.c;

    function describe(i) {
      const s = g.state[i];
      if (g.status === 'lost') {
        if (g.exploded.includes(i)) return 'exploded mine';
        if (g.mine[i] && s !== FLAG) return 'mine';
        if (s === FLAG && !g.mine[i]) return 'wrong flag';
      }
      if (s === FLAG) return 'flagged';
      if (s === MARK) return 'question mark';
      if (s === OPEN) return g.adj[i] ? `${g.adj[i]} ${g.adj[i] === 1 ? 'mine' : 'mines'} nearby` : 'empty';
      return 'covered';
    }

    function paint(i) {
      const el = cells[i];
      const s = g.state[i];
      const lost = g.status === 'lost';
      let cls = 'mf-cell';
      let text = '';
      if (lost && g.mine[i] && s !== FLAG) cls += g.exploded.includes(i) ? ' is-open is-mine is-exploded' : ' is-open is-mine';
      else if (lost && s === FLAG && !g.mine[i]) cls += ' is-open is-wrong';
      else if (s === OPEN) {
        cls += ' is-open';
        if (g.adj[i]) {
          cls += ' mf-n' + g.adj[i];
          text = String(g.adj[i]);
        }
      } else if (s === FLAG) cls += ' is-flag';
      else {
        if (s === MARK) {
          cls += ' is-mark';
          text = '?';
        }
        if (pressed.has(i)) cls += ' is-pressed';
      }
      if (i === cursorIndex()) cls += ' is-cursor';
      if (el.className !== cls) el.className = cls;
      if (el.textContent !== text) el.textContent = text;
      const label = `Row ${((i / g.cols) | 0) + 1}, column ${(i % g.cols) + 1}, ${describe(i)}`;
      if (el.getAttribute('aria-label') !== label) el.setAttribute('aria-label', label);
    }

    function paintAll() {
      for (let i = 0; i < g.n; i++) paint(i);
    }

    function setPressed(next) {
      const old = pressed;
      pressed = next;
      for (const i of old) if (!next.has(i)) paint(i);
      for (const i of next) if (!old.has(i)) paint(i);
    }

    function setFace(state) {
      if (face === state) return;
      face = state;
      resetBtn.innerHTML = faceSVG(state, `${uid}-orb-${state}`);
      resetBtn.setAttribute('aria-label', FACES[state].label);
      resetBtn.title = FACES[state].label;
      resetBtn.dataset.face = state;
    }

    function renderCounter() {
      const left = minesLeft(g);
      mineValue.textContent = formatCounter(left);
      mineBox.classList.toggle('is-negative', left < 0);
    }

    function announce(msg) {
      status.textContent = '';
      setTimeout(() => (status.textContent = msg), 30);
    }

    /* ------------------------------------------------------------ clock */

    const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
    const elapsed = () => clock.banked + (clock.running ? now() - clock.since : 0);
    const seconds = () => (clock.started ? Math.min(999, 1 + Math.floor(elapsed() / 1000)) : 0);

    function renderTime() {
      const s = seconds();
      if (s === clock.shown) return;
      clock.shown = s;
      timeValue.textContent = String(s);
    }
    function clockStart() {
      clock.started = true;
      clock.frozen = false;
      clock.banked = 0;
      clock.since = now();
      clock.running = win.state !== 'minimized';
      clock.paused = !clock.running;
      clearInterval(clock.iv);
      clock.iv = setInterval(renderTime, 200);
      renderTime();
    }
    function clockStop() {
      clock.banked = elapsed();
      clock.running = false;
      clock.frozen = true;
      clearInterval(clock.iv);
      renderTime();
    }
    function clockReset() {
      clearInterval(clock.iv);
      Object.assign(clock, { started: false, running: false, frozen: false, paused: false, banked: 0, since: 0, shown: -1 });
      renderTime();
    }
    function clockPause() {
      if (!clock.running) return;
      clock.banked = elapsed();
      clock.running = false;
      clock.paused = true;
    }
    function clockResume() {
      if (!clock.paused || clock.frozen) return;
      clock.paused = false;
      clock.running = true;
      clock.since = now();
    }

    /* ------------------------------------------------------------- game */

    const isLive = () => g.status === 'ready' || g.status === 'playing';

    function newGame() {
      const cfg = config();
      const resized = cfg.rows + 'x' + cfg.cols !== dims;
      g = createGame(cfg);
      if (resized) buildBoard(cfg);
      cur.r = Math.min(cur.r, g.rows - 1);
      cur.c = Math.min(cur.c, g.cols - 1);
      ptr.id = null;
      ptr.buttons = 0;
      ptr.chord = ptr.spent = false;
      cancelTouch(true);
      pressed = new Set();
      clockReset();
      root.classList.remove('is-over', 'is-won', 'is-lost');
      board.setAttribute('aria-label', `Minefield, ${g.rows} rows by ${g.cols} columns, ${g.mines} mines`);
      board.setAttribute('aria-activedescendant', cells[cursorIndex()].id);
      paintAll();
      renderCounter();
      setFace('ready');
      if (resized && mounted) win.autoSize();
    }

    function setLevel(k) {
      settings.level = k;
      saveSettings();
      newGame();
    }

    function toggleMarks() {
      settings.marks = !settings.marks;
      saveSettings();
    }

    function saveSettings() {
      XP.store.set(STORE_SETTINGS, settings);
    }

    /** Primary action on a cell: reveal it, or chord when it's an open number. */
    function activate(i) {
      if (i < 0 || !isLive()) return;
      const wasReady = g.status === 'ready';
      const changed = g.state[i] === OPEN ? chord(g, i) : reveal(g, i);
      if (wasReady && g.status !== 'ready') clockStart();
      settle(changed);
    }

    function chordAt(i) {
      if (i < 0 || g.status !== 'playing') return;
      settle(chord(g, i));
    }

    function markAt(i) {
      if (i < 0 || !isLive()) return;
      const before = g.state[i];
      const after = cycleMark(g, i, settings.marks);
      if (after === before) return;
      paint(i);
      renderCounter();
      sfx.tick(after);
    }

    function settle(changed) {
      if (g.status === 'lost') return onLose();
      if (g.status === 'won') return onWin();
      for (const i of changed) paint(i);
      if (changed.length >= 12) sfx.sweep(changed.length);
    }

    function onLose() {
      clockStop();
      pressed = new Set();
      root.classList.add('is-over', 'is-lost');
      paintAll();
      setFace('lost');
      sfx.boom();
      announce('You hit a mine. Game over. Press F2 to play again.');
    }

    function onWin() {
      clockStop();
      const time = seconds();
      pressed = new Set();
      root.classList.add('is-over', 'is-won');
      paintAll();
      renderCounter();
      setFace('won');
      sfx.win();
      if (XP.eggs && XP.eggs.found) XP.eggs.found('minefield-win');
      announce(`Field cleared in ${time} ${time === 1 ? 'second' : 'seconds'}!`);
      const level = settings.level;
      if (isRecordLevel(level) && time < loadBest(XP)[level].time) {
        setTimeout(() => {
          if (win.closed) return;
          askName(level).then((name) => {
            const best = loadBest(XP);
            best[level] = { time, name };
            XP.store.set(STORE_BEST, best);
            if (!win.closed) showBestTimes();
          });
        }, 450);
      }
    }

    /* ----------------------------------------------------- mouse input */

    function cellAt(x, y) {
      const el = document.elementFromPoint(x, y);
      const cell = el && el.closest ? el.closest('.mf-cell') : null;
      return cell && board.contains(cell) ? +cell.dataset.i : -1;
    }

    function pressSet(i, area) {
      const set = new Set();
      if (i < 0) return set;
      const covered = (j) => g.state[j] === HIDDEN || g.state[j] === MARK;
      if (area || g.state[i] === OPEN) {
        for (const j of [i, ...neighbours(g, i)]) if (covered(j)) set.add(j);
      } else if (covered(i)) set.add(i);
      return set;
    }

    /** Pressed tiles and the reset button's "tense" look follow whatever is held down. */
    function updatePress() {
      let set = new Set();
      let tense = false;
      if (isLive()) {
        if (touch.id !== null && !touch.fired) {
          const open = touch.cell >= 0 && g.state[touch.cell] === OPEN;
          if (open || !flagMode) set = pressSet(touch.cell, false);
          tense = true;
        } else if (ptr.buttons && !ptr.spent && (ptr.chord || ptr.buttons & BTN_LEFT)) {
          set = pressSet(ptr.cell, ptr.chord);
          tense = true;
        }
      }
      setPressed(set);
      setFace(isLive() ? (tense ? 'pressing' : 'ready') : g.status);
    }

    function resetPointer() {
      ptr.id = null;
      ptr.buttons = 0;
      ptr.chord = false;
      ptr.spent = false;
      ptr.cell = -1;
      updatePress();
    }

    /**
     * Mouse/pen: track the button bitmask across pointerdown/move/up so a
     * second button pressed mid-click (left+right chord) is seen as well.
     */
    function onMouse(e) {
      if (e.type === 'pointerdown') {
        if (ptr.id !== null && ptr.id !== e.pointerId) return;
        // pointerdown always means "first button from none" — drop any stale state.
        ptr.id = e.pointerId;
        ptr.buttons = 0;
        ptr.chord = ptr.spent = false;
        try {
          board.setPointerCapture(e.pointerId);
        } catch {
          /* ignore */
        }
        board.focus({ preventScroll: true });
        setKbd(false);
      } else if (ptr.id !== e.pointerId) return;
      else if (e.type === 'pointermove' && !e.buttons) {
        // Every button was released without a pointerup reaching us: cancel, don't act.
        resetPointer();
        return;
      }

      const prev = ptr.buttons;
      const nowB = e.type === 'pointerup' ? 0 : e.buttons;
      const down = nowB & ~prev;
      const up = prev & ~nowB;
      ptr.buttons = nowB;
      ptr.cell = cellAt(e.clientX, e.clientY);

      if (isLive() && !ptr.spent) {
        if (down & BTN_MIDDLE) ptr.chord = true;
        if (down & BTN_LEFT && nowB & BTN_RIGHT) ptr.chord = true;
        if (down & BTN_RIGHT) {
          if (nowB & BTN_LEFT) ptr.chord = true;
          else if (!ptr.chord) markAt(ptr.cell);
        }
        if (up) {
          if (ptr.chord) {
            ptr.chord = false;
            ptr.spent = true; // ignore the other button's release
            chordAt(ptr.cell);
          } else if (up & BTN_LEFT) activate(ptr.cell);
        }
      }
      if (!nowB) {
        ptr.id = null;
        ptr.chord = false;
        ptr.spent = false;
      }
      updatePress();
    }

    /* ----------------------------------------------------- touch input */

    function cancelTouch(silent) {
      clearTimeout(touch.timer);
      touch.id = null;
      touch.fired = false;
      touch.cell = -1;
      if (!silent) updatePress();
    }

    function onLongPress() {
      if (touch.id === null) return;
      touch.fired = true;
      const i = touch.cell;
      if (i >= 0 && g.state[i] !== OPEN) {
        if (flagMode) activate(i);
        else markAt(i);
        if (navigator.vibrate) navigator.vibrate(12);
      }
      updatePress();
    }

    function onTouch(e) {
      switch (e.type) {
        case 'pointerdown':
          if (touch.id !== null || !e.isPrimary) return cancelTouch(); // second finger: probably a pinch
          if (!isLive()) return;
          touch.id = e.pointerId;
          touch.x = e.clientX;
          touch.y = e.clientY;
          touch.cell = cellAt(e.clientX, e.clientY);
          touch.fired = false;
          touch.timer = setTimeout(onLongPress, LONG_PRESS_MS);
          setKbd(false);
          updatePress();
          break;
        case 'pointermove':
          if (touch.id === e.pointerId && Math.hypot(e.clientX - touch.x, e.clientY - touch.y) > 10) cancelTouch();
          break;
        case 'pointerup': {
          if (touch.id !== e.pointerId) return;
          clearTimeout(touch.timer);
          const i = touch.cell;
          const fired = touch.fired;
          touch.id = null;
          touch.fired = false;
          if (!fired && i >= 0) {
            if (g.state[i] === OPEN || !flagMode) activate(i);
            else markAt(i);
          }
          updatePress();
          break;
        }
        default:
          if (touch.id === e.pointerId) cancelTouch();
      }
    }

    function onPointer(e) {
      if (e.pointerType === 'touch') onTouch(e);
      else if (e.type === 'pointercancel') {
        if (ptr.id === e.pointerId) resetPointer();
      } else onMouse(e);
    }

    ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'].forEach((t) => board.addEventListener(t, onPointer));
    board.addEventListener('lostpointercapture', (e) => {
      if (ptr.id === e.pointerId) resetPointer();
    });
    // No text selection, focus theft or middle-button autoscroll; focus is managed above.
    board.addEventListener('mousedown', (e) => e.preventDefault());
    board.addEventListener('auxclick', (e) => e.preventDefault());
    root.addEventListener('contextmenu', (e) => e.preventDefault());

    function toggleFlagMode() {
      flagMode = !flagMode;
      root.classList.toggle('is-flagmode', flagMode);
      if (flagBtn) flagBtn.setAttribute('aria-pressed', String(flagMode));
      announce(flagMode ? 'Flag mode on: tap places flags.' : 'Flag mode off: tap reveals.');
    }

    /* -------------------------------------------------- keyboard input */

    function setKbd(on) {
      if (kbd === on) return;
      kbd = on;
      root.classList.toggle('is-kbd', on);
    }

    function keepCursorVisible() {
      const el = cells[cursorIndex()];
      const fr = field.getBoundingClientRect();
      const cr = el.getBoundingClientRect();
      const left = fr.left + field.clientLeft;
      const top = fr.top + field.clientTop;
      if (cr.left < left) field.scrollLeft -= left - cr.left;
      else if (cr.right > left + field.clientWidth) field.scrollLeft += cr.right - (left + field.clientWidth);
      if (cr.top < top) field.scrollTop -= top - cr.top;
      else if (cr.bottom > top + field.clientHeight) field.scrollTop += cr.bottom - (top + field.clientHeight);
    }

    function moveCursor(r, c) {
      const old = cursorIndex();
      cur.r = clampNum(r, 0, g.rows - 1);
      cur.c = clampNum(c, 0, g.cols - 1);
      const i = cursorIndex();
      if (i !== old) paint(old);
      paint(i);
      board.setAttribute('aria-activedescendant', cells[i].id);
      keepCursorVisible();
    }

    win.onKey = (e) => {
      if (e.key === 'F2') {
        e.preventDefault();
        newGame();
        return;
      }
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      const ae = document.activeElement;
      if (ae && ae.matches && ae.matches('input, textarea, select, [contenteditable="true"]')) return;
      const onButton = !!(ae && ae.closest && ae.closest('button'));
      const k = e.key;
      const moves = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
      const isAction = k === 'Enter' || k === ' ' || k === 'f' || k === 'F';
      if (!(k in moves) && k !== 'Home' && k !== 'End' && !(isAction && !onButton)) return;
      e.preventDefault();
      if (document.activeElement !== board) board.focus({ preventScroll: true });
      if (!kbd) {
        // First key only reveals where the cursor is — never act on an unseen tile.
        setKbd(true);
        moveCursor(cur.r, cur.c);
        return;
      }
      if (k in moves) moveCursor(cur.r + moves[k][0], cur.c + moves[k][1]);
      else if (k === 'Home') moveCursor(cur.r, 0);
      else if (k === 'End') moveCursor(cur.r, g.cols - 1);
      else {
        const i = cursorIndex();
        if (k === 'f' || k === 'F') markAt(i);
        else activate(i);
        if (isLive()) announce(cells[i].getAttribute('aria-label'));
      }
    };

    board.addEventListener('blur', () => setKbd(false));
    board.addEventListener('focus', () => {
      // Tabbing in shows the cursor straight away; pointer focus keeps it hidden.
      try {
        if (board.matches(':focus-visible')) setKbd(true);
      } catch {
        /* :focus-visible unsupported */
      }
    });

    /* ---------------------------------------------------------- dialogs */

    function openDialog(title, content, onEscape) {
      const dlg = XP.wm.create({ title, dialog: true, modal: true, parent: win, width: 'auto', height: 'auto', className: 'mf-dialog' });
      dlg.body.append(content);
      dlg.onKey = (e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          if (onEscape) onEscape();
          else dlg.close();
        }
      };
      dlg.autoSize();
      dlg.center();
      return dlg;
    }

    function openCustom() {
      const base = { rows: g.rows, cols: g.cols, mines: g.mines };
      const mk = (key, label, value) => {
        const id = `${uid}-custom-${key}`;
        const input = h('input', {
          class: 'xp-input mf-custom__input',
          id,
          type: 'text',
          inputmode: 'numeric',
          maxlength: '3',
          autocomplete: 'off',
          spellcheck: 'false',
          value: String(value),
        });
        return { input, row: [h('label', { class: 'mf-custom__label', for: id }, label), input] };
      };
      const fh = mk('h', 'Height:', base.rows);
      const fw = mk('w', 'Width:', base.cols);
      const fm = mk('m', 'Mines:', base.mines);
      const hint = h('p', { class: 'mf-custom__hint', id: `${uid}-custom-hint` });
      const updateHint = () => {
        const r = clampNum(toInt(fh.input.value, base.rows), LIMITS.minRows, LIMITS.maxRows);
        const c = clampNum(toInt(fw.input.value, base.cols), LIMITS.minCols, LIMITS.maxCols);
        hint.textContent = `Height 9–24 · Width 9–30 · Mines 10–${maxMines(r, c)}`;
      };
      [fh, fw, fm].forEach((f) => {
        f.input.setAttribute('aria-describedby', hint.id);
        f.input.addEventListener('input', updateHint);
        f.input.addEventListener('focus', () => f.input.select());
      });
      updateHint();
      const form = h(
        'form',
        {
          class: 'mf-dlg mf-custom',
          onSubmit: (e) => {
            e.preventDefault();
            const v = clampCustom({ rows: fh.input.value, cols: fw.input.value, mines: fm.input.value }, base);
            dlg.close();
            settings.custom = v;
            settings.level = 'custom';
            saveSettings();
            newGame();
          },
        },
        h('div', { class: 'mf-custom__fields' }, fh.row, fw.row, fm.row),
        h(
          'div',
          { class: 'mf-custom__buttons' },
          h('button', { class: 'xp-button is-default', type: 'submit' }, 'OK'),
          h('button', { class: 'xp-button', type: 'button', onClick: () => dlg.close() }, 'Cancel')
        ),
        hint
      );
      const dlg = openDialog('Custom Field', form);
      fh.input.focus();
      fh.input.select();
    }

    function askName(level) {
      return new Promise((resolve) => {
        let done = false;
        const textId = `${uid}-name-text`;
        const input = h('input', {
          class: 'xp-input mf-name__input',
          type: 'text',
          value: 'Anonymous',
          maxlength: '32',
          autocomplete: 'off',
          spellcheck: 'false',
          'aria-labelledby': textId,
        });
        const finish = () => {
          if (done) return;
          done = true;
          resolve(input.value.trim().slice(0, 32) || 'Anonymous');
          dlg.close(true);
        };
        const form = h(
          'form',
          { class: 'mf-dlg mf-name', onSubmit: (e) => (e.preventDefault(), finish()) },
          h(
            'div',
            { class: 'mf-name__main' },
            h('img', { src: ICON, width: 32, height: 32, alt: '', draggable: 'false' }),
            h('p', { class: 'mf-name__text', id: textId }, `You have the fastest time for ${LEVELS[level].name.toLowerCase()} level. Please type your name:`)
          ),
          input,
          h('div', { class: 'mf-dlg__buttons mf-dlg__buttons--center' }, h('button', { class: 'xp-button is-default', type: 'submit' }, 'OK'))
        );
        const dlg = openDialog('New Best Time', form, finish);
        dlg.on('close', finish);
        input.focus();
        input.select();
        if (XP.sound) XP.sound.play('notify');
      });
    }

    function showBestTimes() {
      const tbody = h('tbody');
      const fill = () => {
        const best = loadBest(XP);
        tbody.replaceChildren(
          ...RECORD_LEVELS.map((k) =>
            h(
              'tr',
              null,
              h('th', { scope: 'row' }, LEVELS[k].name + ':'),
              h('td', { class: 'mf-best__time' }, `${best[k].time} ${best[k].time === 1 ? 'second' : 'seconds'}`),
              h('td', { class: 'mf-best__name' }, best[k].name)
            )
          )
        );
      };
      fill();
      const ok = h('button', { class: 'xp-button is-default', type: 'button', onClick: () => dlg.close() }, 'OK');
      const content = h(
        'div',
        { class: 'mf-dlg mf-best' },
        h('fieldset', { class: 'xp-group mf-best__group' }, h('legend', null, 'Fastest times'), h('table', { class: 'mf-best__table' }, tbody)),
        h(
          'div',
          { class: 'mf-dlg__buttons mf-dlg__buttons--split' },
          h(
            'button',
            {
              class: 'xp-button',
              type: 'button',
              onClick: () => {
                XP.store.remove(STORE_BEST);
                fill();
                ok.focus();
              },
            },
            'Reset Scores'
          ),
          ok
        )
      );
      const dlg = openDialog('Best Times', content);
      ok.focus();
    }

    function showHelp() {
      XP.dialog.message({
        title: 'How to Play',
        icon: 'help',
        sound: 'info',
        parent: win,
        text: [
          h('p', null, h('b', null, 'Goal: '), 'uncover every tile that isn’t hiding a mine. Your first click is always safe.'),
          h('p', null, 'A number tells you how many mines touch that tile, diagonals included.'),
          h(
            'ul',
            { class: 'mf-help' },
            h('li', null, h('b', null, 'Click'), ' a tile to uncover it.'),
            h('li', null, h('b', null, 'Right-click'), ' to plant a flag, again for a ? mark (when Marks are on), again to clear.'),
            h('li', null, h('b', null, 'Click a number'), ' once all its flags are placed to uncover the rest of its neighbours. Middle-click or both buttons work too.'),
            h('li', null, h('b', null, 'Keyboard:'), ' arrow keys move, Enter or Space uncovers, F flags, F2 starts a new game.'),
            h('li', null, h('b', null, 'Touch:'), ' tap to uncover, press and hold to flag, or switch on Flag mode next to the new-game button.')
          ),
        ],
      });
    }

    function showAbout() {
      XP.dialog.message({
        title: 'About Minefield',
        icon: ICON,
        sound: 'info',
        parent: win,
        text: [
          h('p', null, h('b', null, 'Minefield'), ' · version 1.0'),
          h('p', null, 'A mine-clearing logic puzzle written for this desktop in plain JavaScript.'),
          h('p', null, 'The rules follow the classic game; the artwork, sounds and code are original.'),
        ],
      });
    }

    /* ------------------------------------------------------ window life */

    win.on('state', () => (win.state === 'minimized' ? clockPause() : clockResume()));
    win.on('blur', () => {
      if (ptr.id !== null) resetPointer();
      if (touch.id !== null) cancelTouch();
    });
    win.on('close', () => {
      clearInterval(clock.iv);
      clearTimeout(touch.timer);
    });

    newGame();
    mounted = true;
    board.focus({ preventScroll: true });
  }

  if (typeof window !== 'undefined' && window.XP && window.XP.apps) window.XP.apps.define('minefield', { render });
})();
