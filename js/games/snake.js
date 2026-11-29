/*!
 * Snake — a classic-genre arcade game for the portfolio desktop.
 * Eat apples, grow, don't hit the walls or yourself. The snake speeds up as it
 * grows; golden apples are worth 5 points but only stay for a few seconds.
 *
 * Pure game logic lives in createGame() (no DOM) so it can be unit-tested.
 */
(function () {
  'use strict';

  const COLS = 20;
  const ROWS = 15;
  const SPEEDS = { slow: 190, normal: 140, fast: 95 }; // ms per step at length 3
  const MIN_STEP = { slow: 110, normal: 75, fast: 55 };
  const BONUS_EVERY = 6; // apples between golden apples
  const BONUS_STEPS = 40; // how long a golden apple stays
  const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
  const OPPOSITE = { up: 'down', down: 'up', left: 'right', right: 'left' };

  /* ======================================================= pure logic */

  function createGame({ cols = COLS, rows = ROWS, walls = 'solid', speed = 'normal', rand = Math.random } = {}) {
    const g = {
      cols,
      rows,
      walls,
      speed,
      snake: [],
      dir: 'right',
      queue: [],
      apple: null,
      bonus: null, // { x, y, ttl }
      eaten: 0,
      score: 0,
      over: false,
      grew: false,
    };

    const key = (x, y) => y * cols + x;
    const occupied = () => new Set(g.snake.map((s) => key(s.x, s.y)));

    function freeCell(extra) {
      const taken = occupied();
      if (extra) taken.add(key(extra.x, extra.y));
      const free = [];
      for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) if (!taken.has(key(x, y))) free.push({ x, y });
      return free.length ? free[Math.floor(rand() * free.length)] : null;
    }

    function reset() {
      const y = Math.floor(rows / 2);
      g.snake = [
        { x: 4, y },
        { x: 3, y },
        { x: 2, y },
      ];
      g.dir = 'right';
      g.queue = [];
      g.eaten = 0;
      g.score = 0;
      g.over = false;
      g.bonus = null;
      g.apple = freeCell();
    }

    /** Queue a turn; ignores reversals and duplicates (max two buffered turns). */
    function turn(dir) {
      if (!DIRS[dir] || g.over) return false;
      const last = g.queue.length ? g.queue[g.queue.length - 1] : g.dir;
      if (dir === last || dir === OPPOSITE[last] || g.queue.length >= 2) return false;
      g.queue.push(dir);
      return true;
    }

    /** Milliseconds between steps: faster as the snake grows. */
    function stepMs() {
      return Math.max(MIN_STEP[g.speed], SPEEDS[g.speed] - g.eaten * 3);
    }

    /** Advance one cell. Returns the events that happened. */
    function step() {
      if (g.over) return { over: true };
      if (g.queue.length) g.dir = g.queue.shift();
      const [dx, dy] = DIRS[g.dir];
      let x = g.snake[0].x + dx;
      let y = g.snake[0].y + dy;
      if (g.walls === 'wrap') {
        x = (x + cols) % cols;
        y = (y + rows) % rows;
      } else if (x < 0 || y < 0 || x >= cols || y >= rows) {
        g.over = true;
        return { over: true, crash: 'wall' };
      }
      const ate = g.apple && g.apple.x === x && g.apple.y === y;
      const gotBonus = g.bonus && g.bonus.x === x && g.bonus.y === y;
      // The tail moves out of the way unless we're growing this step.
      const body = ate ? g.snake : g.snake.slice(0, -1);
      if (body.some((s) => s.x === x && s.y === y)) {
        g.over = true;
        return { over: true, crash: 'self' };
      }
      g.snake.unshift({ x, y });
      if (!ate) g.snake.pop();
      const ev = {};
      if (ate) {
        g.eaten++;
        g.score += 1;
        ev.ate = true;
        g.apple = freeCell(g.bonus);
        if (!g.bonus && g.eaten % BONUS_EVERY === 0) {
          const spot = freeCell(g.apple);
          if (spot) {
            g.bonus = { ...spot, ttl: BONUS_STEPS };
            ev.bonusSpawned = true;
          }
        }
        if (!g.apple) {
          g.over = true; // board full — a perfect game
          ev.won = true;
          ev.over = true;
        }
      }
      if (gotBonus) {
        g.score += 5;
        g.bonus = null;
        ev.bonus = true;
      } else if (g.bonus && --g.bonus.ttl <= 0) {
        g.bonus = null;
        ev.bonusExpired = true;
      }
      return ev;
    }

    reset();
    return Object.assign(g, { reset, turn, step, stepMs });
  }

  /* ========================================================= rendering */

  function render(win) {
    const { util, store, sound, eggs, dialog, menu } = XP;
    const { h } = util;

    const settings = Object.assign({ speed: 'normal', walls: 'solid' }, store.get('snake:settings', {}));
    const saveSettings = () => store.set('snake:settings', settings);
    let scores = store.get('snake:scores', []);
    const best = () => (scores[0] ? scores[0].score : 0);

    let game = createGame(settings);
    let state = 'ready'; // ready | playing | paused | over
    let raf = 0;
    let last = 0;
    let acc = 0;
    let flash = 0;
    let newBest = false;
    const touch = util.isTouch();

    // ---------- DOM ----------
    const scoreEl = h('span', { class: 'sn-field__value' }, '0');
    const bestEl = h('span', { class: 'sn-field__value' }, String(best()));
    const stateBtn = h('button', { class: 'sn-state', type: 'button' });
    const canvas = h('canvas', { class: 'sn-canvas', role: 'img', 'aria-label': 'Snake board' });
    const overlay = h('div', { class: 'sn-overlay' });
    const live = h('div', { class: 'sr-only', 'aria-live': 'polite' });
    const board = h('div', { class: 'sn-board' }, canvas, overlay);
    const pad = touch
      ? h(
          'div',
          { class: 'sn-pad', 'aria-label': 'Direction pad' },
          ['up', 'left', 'right', 'down'].map((d) =>
            h('button', { class: `sn-pad__btn sn-pad__btn--${d}`, type: 'button', 'aria-label': d, onPointerDown: (e) => (e.preventDefault(), steer(d)) })
          )
        )
      : null;

    const menubar = menu.bar([
      {
        label: 'Game',
        items: () => [
          { label: 'New Game', shortcut: 'F2', action: newGame },
          { label: 'Pause', shortcut: 'P', checked: state === 'paused', disabled: state !== 'playing' && state !== 'paused', action: togglePause },
          '-',
          {
            label: 'Speed',
            items: [
              ['slow', 'Slow'],
              ['normal', 'Normal'],
              ['fast', 'Fast'],
            ].map(([v, l]) => ({ label: l, radio: true, checked: settings.speed === v, action: () => ((settings.speed = v), saveSettings(), newGame()) })),
          },
          {
            label: 'Walls',
            items: [
              ['solid', 'Solid'],
              ['wrap', 'Wrap Around'],
            ].map(([v, l]) => ({ label: l, radio: true, checked: settings.walls === v, action: () => ((settings.walls = v), saveSettings(), newGame()) })),
          },
          '-',
          { label: 'High Scores...', action: showScores },
          '-',
          { label: 'Exit', action: () => win.close() },
        ],
      },
      {
        label: 'Help',
        items: [
          { label: 'How to Play', action: howTo },
          '-',
          { label: 'About Snake', action: () => dialog.message({ title: 'About Snake', icon: 'assets/icons/snake.svg', parent: win, text: 'Snake\nVersion 1.0\n\nWritten for this portfolio by Urranki Nikhil.' }) },
        ],
      },
    ]);

    win.body.append(
      menubar,
      h(
        'div',
        { class: 'sn' },
        h(
          'div',
          { class: 'sn-header' },
          h('div', { class: 'sn-field', title: 'Score' }, h('span', { class: 'sn-field__label' }, 'Score'), scoreEl),
          stateBtn,
          h('div', { class: 'sn-field', title: 'Best score' }, h('span', { class: 'sn-field__label' }, 'Best'), bestEl)
        ),
        board,
        pad,
        live
      )
    );

    // ---------- sizing ----------
    let cell = 20;
    function size() {
      const area = XP.wm.area();
      const maxW = Math.min(area.w - 40, 560);
      const maxH = area.h - (touch ? 300 : 150);
      cell = Math.max(12, Math.min(26, Math.floor(Math.min(maxW / COLS, maxH / ROWS))));
      if (!touch && cell > 22) cell = 22;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = COLS * cell * dpr;
      canvas.height = ROWS * cell * dpr;
      canvas.style.width = COLS * cell + 'px';
      canvas.style.height = ROWS * cell + 'px';
      canvas.getContext('2d').setTransform(dpr, 0, 0, dpr, 0, 0);
      draw();
    }

    // ---------- drawing ----------
    const ctx = canvas.getContext('2d');
    function roundRect(x, y, w, ht, r) {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + w, y, x + w, y + ht, r);
      ctx.arcTo(x + w, y + ht, x, y + ht, r);
      ctx.arcTo(x, y + ht, x, y, r);
      ctx.arcTo(x, y, x + w, y, r);
      ctx.closePath();
    }

    function draw() {
      const W = COLS * cell;
      const H = ROWS * cell;
      // grass checkerboard
      for (let y = 0; y < ROWS; y++) {
        for (let x = 0; x < COLS; x++) {
          ctx.fillStyle = (x + y) % 2 ? '#a9d46f' : '#b3da7b';
          ctx.fillRect(x * cell, y * cell, cell, cell);
        }
      }
      if (game.walls === 'wrap') {
        ctx.strokeStyle = 'rgba(255,255,255,0.55)';
        ctx.setLineDash([4, 4]);
        ctx.strokeRect(0.5, 0.5, W - 1, H - 1);
        ctx.setLineDash([]);
      }

      // apple
      if (game.apple) drawApple(game.apple.x, game.apple.y, '#e0312c', '#ff8a7a');
      if (game.bonus) {
        const blink = game.bonus.ttl < 12 && Math.floor(performance.now() / 150) % 2;
        if (!blink) drawApple(game.bonus.x, game.bonus.y, '#e8a400', '#ffe27a', true);
      }

      // snake (tail first so the head is on top)
      const n = game.snake.length;
      for (let i = n - 1; i >= 0; i--) {
        const s = game.snake[i];
        const t = i / Math.max(1, n - 1);
        const pad = i === 0 ? 1 : 2;
        const grd = ctx.createLinearGradient(s.x * cell, s.y * cell, s.x * cell, (s.y + 1) * cell);
        const hot = state === 'over' && flash % 2;
        grd.addColorStop(0, hot ? '#ff8f7a' : `hsl(${218 - t * 8}, 85%, ${62 - t * 6}%)`);
        grd.addColorStop(1, hot ? '#c8331f' : `hsl(${222 - t * 6}, 80%, ${44 - t * 6}%)`);
        ctx.fillStyle = grd;
        roundRect(s.x * cell + pad, s.y * cell + pad, cell - pad * 2, cell - pad * 2, Math.max(3, cell / 3.2));
        ctx.fill();
        ctx.strokeStyle = 'rgba(10, 36, 106, 0.55)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      if (n) drawEyes(game.snake[0], game.dir);
    }

    function drawApple(x, y, body, shine, bonus) {
      const cx = x * cell + cell / 2;
      const cy = y * cell + cell / 2 + 1;
      const r = cell * 0.36;
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.25)';
      ctx.stroke();
      ctx.fillStyle = shine;
      ctx.beginPath();
      ctx.arc(cx - r * 0.35, cy - r * 0.35, r * 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#3f8f2a';
      ctx.beginPath();
      ctx.ellipse(cx + r * 0.35, cy - r * 1.05, r * 0.45, r * 0.22, -0.5, 0, Math.PI * 2);
      ctx.fill();
      if (bonus) {
        ctx.strokeStyle = 'rgba(255, 220, 90, 0.9)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(cx, cy, r + 3, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * game.bonus.ttl) / BONUS_STEPS);
        ctx.stroke();
        ctx.lineWidth = 1;
      }
    }

    function drawEyes(head, dir) {
      const [dx, dy] = DIRS[dir];
      const cx = head.x * cell + cell / 2;
      const cy = head.y * cell + cell / 2;
      const off = cell * 0.2;
      const fwd = cell * 0.12;
      const eyes = dx ? [[cx + dx * fwd, cy - off], [cx + dx * fwd, cy + off]] : [[cx - off, cy + dy * fwd], [cx + off, cy + dy * fwd]];
      for (const [ex, ey] of eyes) {
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(ex, ey, cell * 0.13, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#0a1f5c';
        ctx.beginPath();
        ctx.arc(ex + dx * cell * 0.04, ey + dy * cell * 0.04, cell * 0.065, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // ---------- state & UI ----------
    const GLYPH = {
      ready: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M7 5l8 5-8 5z" fill="currentColor"/></svg>',
      playing: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6 5h3v10H6zM11 5h3v10h-3z" fill="currentColor"/></svg>',
      paused: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M7 5l8 5-8 5z" fill="currentColor"/></svg>',
      over: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M15 9a5 5 0 1 1-1.6-3.7" fill="none" stroke="currentColor" stroke-width="2"/><path d="M15 3v4h-4" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
    };
    const LABEL = { ready: 'Start', playing: 'Pause', paused: 'Resume', over: 'New game' };

    function setState(s) {
      state = s;
      stateBtn.innerHTML = GLYPH[s];
      stateBtn.className = 'sn-state sn-state--' + s;
      stateBtn.setAttribute('aria-label', LABEL[s]);
      stateBtn.title = LABEL[s] + (s === 'over' ? ' (F2)' : s === 'playing' ? ' (P)' : '');
      const move = touch ? 'Swipe or use the arrows below' : 'Use the arrow keys (or W A S D)';
      overlay.replaceChildren();
      overlay.hidden = s === 'playing';
      if (s === 'ready') overlay.append(h('strong', null, 'Snake'), h('span', null, `${move} to start.`), h('small', null, 'Eat apples to grow. Golden apples are worth 5.'));
      if (s === 'paused') overlay.append(h('strong', null, 'Paused'), h('span', null, touch ? 'Tap to resume.' : 'Press P or click to resume.'));
      if (s === 'over') {
        overlay.append(
          h('strong', null, 'Game Over'),
          h('span', null, `Score: ${game.score}`),
          newBest ? h('span', { class: 'sn-overlay__best' }, 'New high score!') : h('span', null, `Best: ${best()}`),
          h('small', null, touch ? 'Tap to play again.' : 'Press F2 or click to play again.')
        );
      }
    }

    function updateScore() {
      scoreEl.textContent = String(game.score);
      bestEl.textContent = String(Math.max(best(), game.score));
    }

    function newGame() {
      game = createGame(settings);
      newBest = false;
      acc = 0;
      updateScore();
      setState('ready');
      draw();
    }

    function start() {
      if (state === 'over') newGame();
      setState('playing');
      last = performance.now();
      acc = 0;
      loop();
    }

    function togglePause() {
      if (state === 'playing') {
        setState('paused');
        cancelAnimationFrame(raf);
      } else if (state === 'paused') start();
    }

    function steer(dir) {
      if (state === 'over') return;
      if (state === 'ready') {
        game.turn(dir);
        start();
      } else if (state === 'paused') {
        game.turn(dir);
        start();
      } else game.turn(dir);
    }

    function loop() {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame((now) => {
        if (state !== 'playing' || win.closed) return;
        acc += Math.min(250, now - last);
        last = now;
        let ms = game.stepMs();
        while (acc >= ms && state === 'playing') {
          acc -= ms;
          const ev = game.step();
          onEvents(ev);
          ms = game.stepMs();
        }
        draw();
        if (state === 'playing') loop();
      });
    }

    function onEvents(ev) {
      if (ev.ate) {
        sound.tone({ freq: 620, slideTo: 930, slideTime: 0.05, gain: 0.08, dur: 0.08 });
        updateScore();
        if (game.score >= 25) eggs.found('snake');
      }
      if (ev.bonusSpawned) sound.tone({ freq: 1320, gain: 0.05, dur: 0.12 });
      if (ev.bonus) {
        [880, 1108, 1318].forEach((f, i) => sound.tone({ freq: f, at: i * 0.05, gain: 0.07, dur: 0.12 }));
        updateScore();
        if (game.score >= 25) eggs.found('snake');
      }
      if (ev.over) gameOver(ev.won);
    }

    function gameOver(won) {
      cancelAnimationFrame(raf);
      if (!won) {
        sound.noise({ dur: 0.22, gain: 0.2, filter: 'lowpass', freq: 700 });
        sound.tone({ freq: 220, slideTo: 70, dur: 0.4, gain: 0.16, type: 'triangle' });
      }
      if (game.score > 0) {
        newBest = game.score > best();
        scores.push({ score: game.score, speed: settings.speed, walls: settings.walls, date: new Date().toLocaleDateString() });
        scores.sort((a, b) => b.score - a.score);
        scores = scores.slice(0, 5);
        store.set('snake:scores', scores);
      }
      updateScore();
      live.textContent = `Game over. Score ${game.score}.`;
      flash = 0;
      setState('over');
      const blink = () => {
        if (state !== 'over' || win.closed || flash >= 6) return draw();
        flash++;
        draw();
        setTimeout(blink, 110);
      };
      blink();
    }

    function showScores() {
      const wasPlaying = state === 'playing';
      if (wasPlaying) togglePause();
      const rows = scores.length
        ? scores.map((s, i) => h('tr', null, h('td', null, `${i + 1}.`), h('td', { style: { fontWeight: 'bold', textAlign: 'right' } }, String(s.score)), h('td', null, `${s.speed[0].toUpperCase() + s.speed.slice(1)}, ${s.walls === 'wrap' ? 'wrap' : 'walls'}`), h('td', null, s.date)))
        : [h('tr', null, h('td', { colspan: '4' }, 'No scores yet.'))];
      dialog
        .message({
          title: 'High Scores',
          parent: win,
          icon: 'assets/icons/snake.svg',
          text: h('table', { class: 'sn-scores' }, rows),
          buttons: [
            { label: 'Reset Scores', value: 'reset' },
            { label: 'OK', value: 'ok' },
          ],
          defaultIndex: 1,
          cancelValue: 'ok',
        })
        .then((v) => {
          if (v === 'reset') {
            scores = [];
            store.set('snake:scores', scores);
            updateScore();
          }
        });
    }

    function howTo() {
      dialog.message({
        title: 'How to Play Snake',
        icon: 'info',
        parent: win,
        text: [
          'Steer the snake to eat apples. Each apple adds 1 point and makes the snake longer — and a little faster.',
          'Every 6th apple, a golden apple appears for a few seconds. It is worth 5 points.',
          "Don't run into the walls or into yourself. Choose Game → Walls → Wrap Around to pass through the edges instead.",
          'Keys: arrow keys or W A S D to steer, P or Space to pause, F2 for a new game.',
        ].join('\n'),
      });
    }

    // ---------- input ----------
    const KEYS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', w: 'up', s: 'down', a: 'left', d: 'right', W: 'up', S: 'down', A: 'left', D: 'right' };
    win.onKey = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (KEYS[e.key]) {
        e.preventDefault();
        steer(KEYS[e.key]);
      } else if (e.key === 'F2') {
        e.preventDefault();
        newGame();
      } else if (e.key === 'p' || e.key === 'P' || e.key === ' ') {
        e.preventDefault();
        if (state === 'over') start();
        else if (state === 'ready') start();
        else togglePause();
      } else if (e.key === 'Enter' && (state === 'over' || state === 'ready')) {
        e.preventDefault();
        start();
      }
    };

    stateBtn.addEventListener('click', () => {
      if (state === 'playing') togglePause();
      else start();
    });
    overlay.addEventListener('click', () => (state === 'paused' || state === 'over' ? start() : null));

    // Swipe to steer on touch screens.
    let swipe = null;
    board.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') return;
      swipe = { x: e.clientX, y: e.clientY };
    });
    board.addEventListener('pointerup', (e) => {
      if (!swipe) return;
      const dx = e.clientX - swipe.x;
      const dy = e.clientY - swipe.y;
      swipe = null;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 18) {
        if (state !== 'playing') start();
        return;
      }
      steer(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up');
    });
    board.addEventListener('contextmenu', (e) => e.preventDefault());

    // Pause when the window loses focus or is minimized.
    win.on('blur', () => state === 'playing' && togglePause());
    win.on('state', () => win.state === 'minimized' && state === 'playing' && togglePause());
    win.on('close', () => cancelAnimationFrame(raf));
    const onResize = () => {
      size();
      win.autoSize();
    };
    window.addEventListener('resize', onResize);
    win.on('close', () => window.removeEventListener('resize', onResize));

    size();
    newGame();
  }

  if (typeof window !== 'undefined' && window.XP && window.XP.apps) window.XP.apps.define('snake', { render });
  if (typeof module !== 'undefined') module.exports = { createGame, COLS, ROWS };
})();
