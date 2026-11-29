/*!
 * XP core: utilities, storage, event bus, sound synth, window manager, menus,
 * message boxes, balloon tips, secrets tracker and the app registry.
 *
 * Everything hangs off `window.XP`. Plain ES2020, no dependencies, no build step,
 * so the site works on any static host (and even opened straight from disk).
 */
(function () {
  'use strict';

  const XP = (window.XP = window.XP || {});

  /* ================================================================ util */

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function append(el, children) {
    for (const c of children.flat(Infinity)) {
      if (c == null || c === false) continue;
      el.append(c instanceof Node ? c : document.createTextNode(String(c)));
    }
    return el;
  }

  /**
   * Tiny element factory.
   * h('button', { class: 'x', onClick: fn, dataset: { id: 1 }, style: { left: '1px' } }, 'Label')
   */
  function h(tag, props, ...children) {
    const el = document.createElement(tag);
    if (props) {
      for (const [k, v] of Object.entries(props)) {
        if (v == null || v === false) continue;
        if (k === 'class' || k === 'className') el.className = v;
        else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
        else if (k === 'dataset') Object.assign(el.dataset, v);
        else if (k === 'html') el.innerHTML = v;
        else if (k === 'text') el.textContent = v;
        else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
        else if (k === 'value' && 'value' in el) el.value = v;
        else if (v === true) el.setAttribute(k, '');
        else el.setAttribute(k, v);
      }
    }
    return append(el, children);
  }

  /** Parse an HTML/SVG string into a single element. */
  function frag(markup) {
    const t = document.createElement('template');
    t.innerHTML = markup.trim();
    return t.content.firstElementChild;
  }

  const escapeHTML = (s) =>
    String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // Code is loaded at high fetch priority: the windows can't open without it,
  // while images and sounds can arrive a moment later.
  const loaded = new Map();
  function loadScript(src) {
    if (!loaded.has(src)) {
      loaded.set(
        src,
        new Promise((resolve, reject) => {
          const s = h('script', { src, fetchpriority: 'high' });
          s.onload = resolve;
          s.onerror = () => {
            loaded.delete(src);
            reject(new Error('Failed to load ' + src));
          };
          document.head.append(s);
        })
      );
    }
    return loaded.get(src);
  }
  function loadCSS(href) {
    if (!loaded.has(href)) {
      loaded.set(
        href,
        new Promise((resolve, reject) => {
          const l = h('link', { rel: 'stylesheet', href, fetchpriority: 'high' });
          l.onload = resolve;
          l.onerror = () => {
            loaded.delete(href);
            reject(new Error('Failed to load ' + href));
          };
          document.head.append(l);
        })
      );
    }
    return loaded.get(href);
  }

  const mqReduced = matchMedia('(prefers-reduced-motion: reduce)');
  const mqCoarse = matchMedia('(pointer: coarse)');
  const reducedMotion = () => mqReduced.matches;
  const isTouch = () => mqCoarse.matches;
  /** Phone-sized viewport: windows open maximized, desktop uses tap-to-open. */
  const isCompact = () => window.innerWidth < 720 || window.innerHeight < 460;

  function busy(ms = 350) {
    document.documentElement.classList.add('is-busy');
    clearTimeout(busy.t);
    busy.t = setTimeout(() => document.documentElement.classList.remove('is-busy'), ms);
  }

  // Formatted by hand: the first toLocale*String() call loads the browser's
  // locale data, which took ~190 ms on a mid-range phone just as the desktop
  // appeared. Output matches the en-US formats exactly.
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  /** "9:05 PM" */
  function formatTime(d = new Date()) {
    const hr = d.getHours();
    return `${hr % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')} ${hr < 12 ? 'AM' : 'PM'}`;
  }

  /** "Sunday, November 30, 2026" */
  function formatLongDate(d = new Date()) {
    return `${DAYS[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
  }

  /** True on Data Saver or 2G/3G connections: fetch less, and smaller files. */
  const slowConnection = () => {
    const c = navigator.connection;
    return !!(c && (c.saveData || /(^|-)(2g|3g)$/.test(c.effectiveType || '')));
  };

  /** Absolute URL, needed when a URL travels through a CSS custom property (masks). */
  const absUrl = (u) => new URL(u, document.baseURI).href;

  const util = { $, $$, h, frag, append, clamp, sleep, escapeHTML, absUrl, slowConnection, loadScript, loadCSS, reducedMotion, isTouch, isCompact, busy, formatTime, formatLongDate };

  /* ============================================================== storage */

  const store = {
    get(key, fallback) {
      try {
        const v = localStorage.getItem('xp:' + key);
        return v == null ? fallback : JSON.parse(v);
      } catch {
        return fallback;
      }
    },
    set(key, value) {
      try {
        localStorage.setItem('xp:' + key, JSON.stringify(value));
      } catch {
        /* private mode / quota: settings just won't persist */
      }
    },
    remove(key) {
      try {
        localStorage.removeItem('xp:' + key);
      } catch {
        /* ignore */
      }
    },
  };

  /* ============================================================ event bus */

  const bus = (() => {
    const map = new Map();
    return {
      on(type, fn) {
        if (!map.has(type)) map.set(type, new Set());
        map.get(type).add(fn);
        return () => map.get(type).delete(fn);
      },
      emit(type, data) {
        const set = map.get(type);
        if (!set) return;
        for (const fn of [...set]) {
          try {
            fn(data);
          } catch (err) {
            console.error(err);
          }
        }
      },
    };
  })();

  /* ================================================================ icons */

  /** Icon slug -> URL. Slugs come from tools/build_assets.py; paths pass through. */
  function icon(name, size = 32) {
    if (!name) return '';
    if (name.includes('/') || name.includes('.')) return name;
    return `assets/icons/${size <= 20 ? 32 : 96}/${name}.webp`;
  }
  function iconImg(name, size = 32, alt = '') {
    return h('img', {
      src: icon(name, size),
      width: size,
      height: size,
      alt,
      draggable: 'false',
      decoding: 'async',
      loading: 'lazy',
    });
  }

  /* ================================================================ sound */

  /**
   * The Windows XP sound scheme. Files live in assets/sounds/ (MP3s compressed
   * from the originals in sources/sounds/ by tools/build_sounds.py).
   *
   * Nothing is downloaded up front. Each sound is fetched when it's about to be
   * needed (see load / prefetchCommon), so slow connections only pay for what
   * actually plays. tone() / noise() are tiny synth helpers for in-game cues.
   */
  const SOUND_DIR = 'assets/sounds/';
  /** event -> file in assets/sounds/ */
  const SOUND_FILES = {
    startup: 'xp-startup.mp3',
    logon: 'xp-logon.mp3',
    logoff: 'xp-logoff.mp3',
    shutdown: 'xp-shutdown.mp3',
    error: 'xp-critical-stop.mp3',
    warning: 'xp-exclamation.mp3',
    info: 'xp-error.mp3',
    question: 'xp-ding.mp3',
    ding: 'xp-ding.mp3',
    notify: 'xp-balloon.mp3',
    egg: 'xp-tada.mp3',
    recycle: 'xp-recycle.mp3',
    click: 'xp-start.mp3',
    menu: 'xp-menu-command.mp3',
    open: 'xp-restore.mp3',
    close: 'xp-minimize.mp3',
    minimize: 'xp-minimize.mp3',
    restore: 'xp-restore.mp3',
    plugIn: 'xp-hardware-insert.mp3',
    unplug: 'xp-hardware-remove.mp3',
  };
  /**
   * Sound timing rule: a sound starts exactly with what it belongs to, or not
   * at all. Nothing plays late. So:
   *  - the small everyday sounds (≈34 KB) are fetched and decoded during boot,
   *    on every connection, and the rest once the desktop is idle;
   *  - log on, log off and shut down wait (briefly) for their sound with
   *    sound.ready() and start it in the same frame as the screen change;
   *  - a sound that still isn't ready gets PATIENCE ms at most, then is skipped.
   */
  const SOUND_COMMON = ['open', 'close', 'minimize', 'restore', 'click', 'menu', 'error', 'warning', 'info', 'ding', 'notify'];
  const SOUND_LATER = ['logon', 'logoff', 'shutdown', 'egg', 'recycle', 'plugIn', 'unplug'];
  const PATIENCE = 150;

  const sound = (() => {
    let ctx = null;
    let master = null;
    let decoder = null;
    let noiseBuf = null;
    let volume = store.get('volume', 0.7);
    let muted = store.get('muted', false);
    let scheme = store.get('soundScheme', 'default'); // 'default' | 'none'
    let forced = false; // true while the Sounds applet previews an event
    const pending = new Map(); // file -> Promise<{ buffer, offset } | HTMLAudioElement | null>
    const loaded = new Map(); // file -> { buffer, offset } | HTMLAudioElement

    /**
     * Browsers only allow audio after the visitor has clicked, tapped or pressed
     * a key on the page (or, in some browsers, when autoplay is allowed for the site).
     */
    let autoplayOK = false; // set by probeAutoplay() when the browser lets audio start on its own
    const allowed = () =>
      autoplayOK ||
      !navigator.userActivation ||
      navigator.userActivation.hasBeenActive ||
      (typeof navigator.getAutoplayPolicy === 'function' && navigator.getAutoplayPolicy('audiocontext') === 'allowed');

    /**
     * Some browsers allow sound before any click: Chrome and Edge after the
     * visitor has clicked on this site earlier in the same tab (a reload, or
     * coming back from another page of it) or on sites where they often play
     * sound; Firefox when the visitor allows autoplay. Starting the audio
     * device once during boot shows whether this browser allows it right now.
     * Resolves true if sounds can play without waiting for a click.
     */
    let probing = null;
    function probeAutoplay() {
      if (allowed()) return Promise.resolve(true);
      if (probing) return probing;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC || quiet()) return Promise.resolve(false);
      probing = (async () => {
        try {
          ctx = ctx || new AC();
          if (!master) {
            master = ctx.createGain();
            master.connect(ctx.destination);
            applyVolume();
          }
          if (ctx.state !== 'running') await Promise.race([ctx.resume(), sleep(300)]);
          autoplayOK = ctx.state === 'running';
        } catch {
          autoplayOK = false;
        }
        return autoplayOK;
      })();
      return probing;
    }

    /** The playback context, created on the first click, tap or key press. */
    let blipped = false;
    function ensure() {
      if (!allowed()) return null;
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        ctx = new AC();
      }
      if (!master) {
        master = ctx.createGain();
        master.connect(ctx.destination);
        applyVolume();
      }
      if (!blipped) {
        // A one-sample silent sound: older iPhones only unlock audio once something has played.
        blipped = true;
        const blip = ctx.createBufferSource();
        blip.buffer = ctx.createBuffer(1, 1, 22050);
        blip.connect(ctx.destination);
        blip.start(0);
      }
      if (ctx.state !== 'running' && ctx.state !== 'closed') ctx.resume().catch(() => {});
      return ctx;
    }
    function applyVolume() {
      if (master) master.gain.setTargetAtTime(muted ? 0 : volume, ctx.currentTime, 0.015);
    }

    // Open the audio device on the visitor's very first click, tap or key press,
    // so the first sound they trigger starts instantly instead of after the
    // device spins up. (Touch only counts as a gesture when the finger lifts.)
    const WARM_EVENTS = ['pointerdown', 'pointerup', 'touchend', 'keydown'];
    function warm() {
      const c = ensure();
      if (c && c.state === 'running') WARM_EVENTS.forEach((t) => removeEventListener(t, warm, true));
    }
    WARM_EVENTS.forEach((t) => addEventListener(t, warm, true));

    /** Decode without opening an audio device (no autoplay warnings before the first click). */
    function decode(data) {
      if (!decoder) {
        // The XP sounds are all 22,050 Hz, so decoding at that rate loses nothing.
        const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
        decoder = OAC ? new OAC(1, 1, 22050) : ensure();
      }
      return new Promise((resolve, reject) => decoder.decodeAudioData(data, resolve, reject));
    }

    /** Where the sound actually starts: skips MP3 encoder padding so clicks are instant. */
    function leadIn(buffer) {
      const chans = Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c));
      for (let i = 0; i < buffer.length; i++) {
        if (chans.some((d) => Math.abs(d[i]) > 0.002)) return Math.max(0, i - 32) / buffer.sampleRate;
      }
      return 0;
    }

    function fetchBuffer(url) {
      // Low priority: a sound must never hold up the code or icons on a slow connection.
      return fetch(url, { priority: 'low' })
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.status))))
        .then(decode)
        .then((buffer) => ({ buffer, offset: leadIn(buffer) }))
        .catch(() => null);
    }

    function fetchElement(url) {
      // fetch() is blocked on file:// pages; <audio> elements still work there.
      return new Promise((resolve) => {
        const a = new Audio();
        a.preload = 'auto';
        a.oncanplaythrough = () => {
          a.oncanplaythrough = null;
          resolve(a);
        };
        a.onerror = () => resolve(null);
        a.src = url;
      });
    }

    /** Fetch and decode one event's sound (once). Resolves to the decoded sound, or null. */
    function load(name) {
      const file = SOUND_FILES[name];
      if (!file) return Promise.resolve(null);
      if (!pending.has(file)) {
        const url = SOUND_DIR + file;
        const p = (location.protocol === 'file:' ? fetchElement(url) : fetchBuffer(url)).then((v) => {
          if (v) loaded.set(file, v);
          else pending.delete(file); // let a later attempt retry
          return v;
        });
        pending.set(file, p);
      }
      return pending.get(file);
    }

    const quiet = () => muted || scheme === 'none';

    /** Will a sound be heard if it's played right now? */
    const canPlay = () => !quiet() && allowed() && !!(window.AudioContext || window.webkitAudioContext || location.protocol === 'file:');

    /** Resolves true once `name` is decoded and can start instantly; false after `timeout` ms. */
    function ready(name, timeout = 1000) {
      const file = SOUND_FILES[name];
      if (!file) return Promise.resolve(false);
      if (loaded.has(file)) return Promise.resolve(true);
      return Promise.race([load(name).then(Boolean), new Promise((r) => setTimeout(() => r(false), timeout))]);
    }

    /** Length in seconds of a decoded sound's audible part (0 if not loaded). */
    function duration(name) {
      const v = loaded.get(SOUND_FILES[name]);
      if (!v) return 0;
      return v.buffer ? v.buffer.duration - v.offset : v.duration || 0;
    }

    /** Fetch a few sounds that are about to be needed (skipped when sound is off). */
    function prefetch(...names) {
      if (quiet()) return;
      names.forEach(load);
    }

    /** During boot: the small everyday sounds, so clicks and windows are never silent or late. */
    function prefetchCommon() {
      prefetch(...SOUND_COMMON);
    }

    /** Once the desktop is idle: log on/off, shut down and the rest. */
    function prefetchLater() {
      const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 1500));
      idle(() => prefetch(...SOUND_LATER), { timeout: 4000 });
    }

    function start(v) {
      if (v.buffer) {
        const c = ensure();
        if (!c) return;
        const node = c.createBufferSource();
        node.buffer = v.buffer;
        node.connect(master);
        node.start(0, v.offset);
      } else {
        const a = v.cloneNode();
        a.volume = muted ? 0 : volume;
        a.play().catch(() => {});
      }
    }

    function play(name, opts = {}) {
      if (muted || (scheme === 'none' && !opts.force)) return;
      const file = SOUND_FILES[name];
      if (!file || !ensure()) return; // also resumes audio inside the gesture that triggered it
      const ready = loaded.get(file);
      if (ready) return start(ready);
      // Not decoded yet: play only if it's ready almost at once; a late sound is worse than none.
      const asked = performance.now();
      const patience = opts.force ? 8000 : PATIENCE;
      load(name).then((v) => v && performance.now() - asked <= patience && start(v));
    }

    // ---- small synth helpers for in-game cues (Minefield, Snake) ----

    const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);

    function envelope(param, t, peak, attack, hold, dur) {
      param.setValueAtTime(0.0001, t);
      param.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + attack);
      if (hold) param.setValueAtTime(Math.max(peak, 0.0002), t + attack + hold);
      param.exponentialRampToValueAtTime(0.0001, t + attack + hold + dur);
      return attack + hold + dur;
    }

    function tone(o) {
      if (quiet() && !forced) return;
      const c = ensure();
      if (!c) return;
      const t = c.currentTime + (o.at || 0);
      const osc = c.createOscillator();
      osc.type = o.type || 'sine';
      osc.frequency.setValueAtTime(o.freq, t);
      if (o.slideTo) osc.frequency.exponentialRampToValueAtTime(o.slideTo, t + (o.slideTime || o.dur || 0.2));
      if (o.detune) osc.detune.value = o.detune;
      const g = c.createGain();
      const total = envelope(g.gain, t, o.gain ?? 0.2, o.attack ?? 0.005, o.hold || 0, o.dur ?? 0.2);
      let node = osc;
      if (o.filter) {
        const f = c.createBiquadFilter();
        f.type = o.filter.type || 'lowpass';
        f.frequency.setValueAtTime(o.filter.freq, t);
        if (o.filter.to) f.frequency.exponentialRampToValueAtTime(o.filter.to, t + (o.filter.time || total));
        f.Q.value = o.filter.q ?? 0.7;
        osc.connect(f);
        node = f;
      }
      node.connect(g);
      g.connect(master);
      osc.start(t);
      osc.stop(t + total + 0.05);
    }

    function noise(o) {
      if (quiet() && !forced) return;
      const c = ensure();
      if (!c) return;
      if (!noiseBuf) {
        noiseBuf = c.createBuffer(1, c.sampleRate, c.sampleRate);
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      const t = c.currentTime + (o.at || 0);
      const src = c.createBufferSource();
      src.buffer = noiseBuf;
      src.loop = true;
      const f = c.createBiquadFilter();
      f.type = o.filter || 'bandpass';
      f.frequency.setValueAtTime(o.freq || 2000, t);
      f.Q.value = o.q ?? 1;
      const g = c.createGain();
      const total = envelope(g.gain, t, o.gain ?? 0.15, o.attack ?? 0.002, o.hold || 0, o.dur ?? 0.1);
      if (o.freqTo) f.frequency.exponentialRampToValueAtTime(o.freqTo, t + total);
      src.connect(f);
      f.connect(g);
      g.connect(master);
      src.start(t, Math.random() * 0.5);
      src.stop(t + total + 0.05);
    }

    return {
      play,
      load,
      ready,
      duration,
      canPlay,
      probeAutoplay,
      prefetch,
      prefetchCommon,
      prefetchLater,
      tone,
      noise,
      midi,
      files: SOUND_FILES,
      fileFor: (name) => SOUND_FILES[name] || '',
      isLoaded: (name) => loaded.has(SOUND_FILES[name]),
      unlock: ensure,
      get volume() {
        return volume;
      },
      get muted() {
        return muted;
      },
      get schemeName() {
        return scheme;
      },
      setVolume(v) {
        volume = clamp(v, 0, 1);
        store.set('volume', volume);
        applyVolume();
        bus.emit('sound:change');
      },
      setMuted(m) {
        muted = !!m;
        store.set('muted', muted);
        if (!muted) ensure();
        applyVolume();
        bus.emit('sound:change');
      },
      setScheme(s) {
        scheme = s;
        store.set('soundScheme', s);
        bus.emit('sound:change');
      },
    };
  })();

  /* ======================================================= window manager */

  const GLYPHS = {
    min: '<svg viewBox="0 0 21 21" aria-hidden="true"><rect x="5" y="13" width="7" height="3" fill="currentColor"/></svg>',
    max: '<svg viewBox="0 0 21 21" aria-hidden="true"><path fill="currentColor" d="M4 4h13v13H4zm2 3v8h9V7z"/></svg>',
    restore:
      '<svg viewBox="0 0 21 21" aria-hidden="true"><path fill="currentColor" d="M7 3h11v11h-3v-2h1V6H9v1H7z"/><path fill="currentColor" d="M3 8h11v11H3zm2 3v6h7v-6z"/></svg>',
    close:
      '<svg viewBox="0 0 21 21" aria-hidden="true"><path stroke="currentColor" stroke-width="2.2" stroke-linecap="square" d="M6 6l9 9M15 6l-9 9"/></svg>',
    help: '<svg viewBox="0 0 21 21" aria-hidden="true"><text x="10.5" y="16" text-anchor="middle" fill="currentColor" font-family="Tahoma, sans-serif" font-weight="bold" font-size="14">?</text></svg>',
  };

  const wm = (() => {
    let layer = null;
    let z = 10;
    let seq = 0;
    let cascade = 0;
    const wins = new Set();
    let active = null;
    /** Set by the taskbar so minimize can animate toward the right button. */
    let taskRectFor = () => null;

    function mount(el) {
      layer = el;
      window.addEventListener('resize', onViewportResize);
      document.addEventListener('keydown', (e) => {
        if (!active || e.defaultPrevented) return;
        if (document.querySelector('.xp-menu')) return; // menus own the keyboard while open
        if (typeof active.onKey === 'function') active.onKey(e);
      });
    }

    const area = () => ({ w: layer.clientWidth, h: layer.clientHeight });

    function create(opts = {}) {
      if (!layer) throw new Error('XP.wm.mount(layer) has not been called');
      const id = 'w' + ++seq;
      const dialog = !!opts.dialog;
      const resizable = opts.resizable ?? !dialog;
      const maximizable = opts.maximizable ?? (!dialog && resizable);
      const minimizable = opts.minimizable ?? !dialog;

      const el = h('section', {
        class: ['xp-window', dialog && 'xp-window--dialog', opts.className].filter(Boolean).join(' '),
        role: dialog ? 'alertdialog' : 'dialog',
        'aria-labelledby': id + '-title',
        tabindex: '-1',
      });
      const titleText = h('span', { class: 'xp-titlebar__text', id: id + '-title' }, opts.title || '');
      const iconBtn = opts.icon
        ? h('button', { class: 'xp-titlebar__icon', type: 'button', tabindex: '-1', 'aria-label': 'Window menu' }, iconImg(opts.icon, 16))
        : null;
      const controls = h('div', { class: 'xp-titlebar__controls' });
      const mk = (kind, label, disabled) =>
        h('button', {
          class: `xp-tb-btn xp-tb-btn--${kind}`,
          type: 'button',
          'aria-label': label,
          title: label,
          disabled: disabled || null,
          html: GLYPHS[kind],
        });
      const btn = {};
      if (opts.help) controls.append((btn.help = mk('help', 'Help')));
      if (!dialog) {
        controls.append((btn.min = mk('min', 'Minimize', !minimizable)));
        controls.append((btn.max = mk('max', 'Maximize', !maximizable)));
      }
      controls.append((btn.close = mk('close', 'Close', opts.closable === false)));
      const titlebar = h('header', { class: 'xp-titlebar' }, iconBtn, titleText, controls);
      const body = h('div', { class: 'xp-window__body' });
      el.append(titlebar, body);
      if (resizable) {
        for (const dir of ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw']) {
          el.append(h('div', { class: `xp-resize xp-resize--${dir}`, dataset: { dir } }));
        }
      }

      const win = {
        id,
        el,
        body,
        titlebar,
        appId: opts.appId || null,
        key: opts.key || null,
        title: opts.title || '',
        icon: opts.icon || null,
        dialog,
        resizable,
        maximizable,
        minimizable,
        taskbar: opts.taskbar ?? !dialog,
        state: 'normal',
        closed: false,
        parent: opts.parent || null,
        children: new Set(),
        modalChild: null,
        normalRect: null,
        onKey: null,
        beforeClose: null,
        minWidth: opts.minWidth || 220,
        minHeight: opts.minHeight || 120,
        handlers: { close: [], resize: [], focus: [], blur: [], state: [] },
        on(ev, fn) {
          this.handlers[ev].push(fn);
          return this;
        },
        setTitle(t) {
          this.title = t;
          titleText.textContent = t;
          bus.emit('win:title', this);
        },
        setIcon(name) {
          this.icon = name;
          const img = iconBtn && iconBtn.querySelector('img');
          if (img) img.src = icon(name, 16);
          bus.emit('win:title', this);
        },
        close: (force) => close(win, force),
        focus: () => focus(win),
        minimize: () => minimize(win),
        maximize: () => maximize(win),
        restore: () => restore(win),
        toggleMaximize: () => (win.state === 'maximized' ? restore(win) : maximize(win)),
        moveTo: (x, y) => moveTo(win, x, y),
        resize: (w, hgt) => setSize(win, w, hgt),
        center: () => center(win),
        autoSize: () => autoSize(win),
        flash: () => flash(win),
      };
      el._win = win;

      // Size & placement.
      const a = area();
      const w = Math.min(typeof opts.width === 'number' ? opts.width : 640, a.w);
      const hgt = Math.min(typeof opts.height === 'number' ? opts.height : 440, a.h);
      el.style.width = w + 'px';
      el.style.height = hgt + 'px';
      if (opts.width === 'auto') el.style.width = 'auto';
      if (opts.height === 'auto') el.style.height = 'auto';
      layer.append(el);
      if (opts.x != null && opts.y != null) moveTo(win, opts.x, opts.y);
      else if (win.parent || opts.center || dialog) center(win);
      else {
        const step = 26;
        const x = 36 + (cascade % 8) * step;
        const y = 24 + (cascade % 8) * step;
        cascade++;
        moveTo(win, Math.min(x, Math.max(0, a.w - el.offsetWidth)), Math.min(y, Math.max(0, a.h - el.offsetHeight)));
      }

      // Modal ownership: block the parent until this window closes.
      if (win.parent) {
        win.parent.children.add(win);
        if (opts.modal) {
          win.parent.modalChild = win;
          const blocker = h('div', { class: 'xp-window__blocker' });
          blocker.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            e.stopPropagation();
            focus(win);
            flash(win);
            sound.play('ding');
          });
          win.parent.el.append(blocker);
          win._blocker = blocker;
        }
      }

      wireChrome(win, { iconBtn, btn });
      wins.add(win);
      focus(win);
      if (opts.maximized || (!dialog && maximizable && isCompact())) maximize(win, true);
      bus.emit('win:open', win);
      if (!dialog && !opts.silent) sound.play('open');
      return win;
    }

    function wireChrome(win, { iconBtn, btn }) {
      const { el, titlebar } = win;

      el.addEventListener('pointerdown', () => focus(win), true);

      btn.min && btn.min.addEventListener('click', () => minimize(win));
      btn.max && btn.max.addEventListener('click', () => win.toggleMaximize());
      btn.close.addEventListener('click', () => close(win));
      btn.help && btn.help.addEventListener('click', () => win.onHelp && win.onHelp());

      if (iconBtn) {
        iconBtn.addEventListener('click', (e) => {
          const r = iconBtn.getBoundingClientRect();
          openSystemMenu(win, r.left, r.bottom);
          e.stopPropagation();
        });
        iconBtn.addEventListener('dblclick', () => close(win));
      }
      titlebar.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        openSystemMenu(win, e.clientX, e.clientY);
      });
      titlebar.addEventListener('dblclick', (e) => {
        if (e.target.closest('button')) return;
        if (win.maximizable) win.toggleMaximize();
      });

      // Drag to move (pointer events cover mouse, pen and touch).
      titlebar.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 || e.target.closest('button') || win.state === 'maximized') return;
        const sx = e.clientX;
        const sy = e.clientY;
        const ox = el.offsetLeft;
        const oy = el.offsetTop;
        // Measure once per drag, then move the window with a GPU transform: no
        // layout work per frame, so dragging stays smooth even for heavy windows.
        // The final position is committed to left/top on release.
        const a = area();
        const w = el.offsetWidth;
        const minX = Math.min(0, -(w - 90));
        const maxX = Math.max(0, a.w - 90);
        const maxY = Math.max(0, a.h - 30);
        let x = ox;
        let y = oy;
        let frame = 0;
        titlebar.setPointerCapture(e.pointerId);
        el.classList.add('is-dragging');
        const paint = () => {
          frame = 0;
          el.style.transform = `translate3d(${x - ox}px, ${y - oy}px, 0)`;
        };
        const move = (ev) => {
          x = clamp(Math.round(ox + ev.clientX - sx), minX, maxX);
          y = clamp(Math.round(oy + ev.clientY - sy), 0, maxY);
          if (!frame) frame = requestAnimationFrame(paint);
        };
        const up = () => {
          titlebar.removeEventListener('pointermove', move);
          titlebar.removeEventListener('pointerup', up);
          titlebar.removeEventListener('pointercancel', up);
          cancelAnimationFrame(frame);
          frame = 0;
          el.style.transform = '';
          el.style.left = x + 'px';
          el.style.top = y + 'px';
          el.classList.remove('is-dragging');
        };
        titlebar.addEventListener('pointermove', move);
        titlebar.addEventListener('pointerup', up);
        titlebar.addEventListener('pointercancel', up);
      });

      // Resize from any edge or corner.
      el.querySelectorAll('.xp-resize').forEach((handle) => {
        handle.addEventListener('pointerdown', (e) => {
          if (e.button !== 0 || win.state !== 'normal') return;
          e.preventDefault();
          e.stopPropagation();
          focus(win);
          const dir = handle.dataset.dir;
          const sx = e.clientX;
          const sy = e.clientY;
          const r = { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight };
          const a = area();
          handle.setPointerCapture(e.pointerId);
          el.classList.add('is-resizing');
          // At most one relayout per frame, however fast the pointer reports.
          let last = null;
          let frame = 0;
          const move = (ev) => {
            last = ev;
            if (!frame) frame = requestAnimationFrame(apply);
          };
          const apply = () => {
            frame = 0;
            const dx = last.clientX - sx;
            const dy = last.clientY - sy;
            let { x, y, w, h: ht } = r;
            if (dir.includes('e')) w = clamp(r.w + dx, win.minWidth, a.w - r.x);
            if (dir.includes('s')) ht = clamp(r.h + dy, win.minHeight, a.h - r.y);
            if (dir.includes('w')) {
              w = clamp(r.w - dx, win.minWidth, r.x + r.w);
              x = r.x + r.w - w;
            }
            if (dir.includes('n')) {
              ht = clamp(r.h - dy, win.minHeight, r.y + r.h);
              y = r.y + r.h - ht;
            }
            Object.assign(el.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: ht + 'px' });
            win.handlers.resize.forEach((f) => f());
          };
          const up = () => {
            handle.removeEventListener('pointermove', move);
            handle.removeEventListener('pointerup', up);
            handle.removeEventListener('pointercancel', up);
            if (frame) {
              cancelAnimationFrame(frame);
              apply();
            }
            el.classList.remove('is-resizing');
          };
          handle.addEventListener('pointermove', move);
          handle.addEventListener('pointerup', up);
          handle.addEventListener('pointercancel', up);
        });
      });
    }

    function openSystemMenu(win, x, y) {
      menu.open(
        [
          { label: 'Restore', icon: null, disabled: win.state === 'normal', action: () => restore(win) },
          { label: 'Minimize', disabled: !win.minimizable || win.state === 'minimized', action: () => minimize(win) },
          { label: 'Maximize', disabled: !win.maximizable || win.state === 'maximized', action: () => maximize(win) },
          '-',
          { label: 'Close', bold: true, shortcut: 'Alt+F4', action: () => close(win) },
        ],
        { x, y }
      );
    }

    function moveTo(win, x, y) {
      const a = area();
      const w = win.el.offsetWidth;
      x = clamp(Math.round(x), Math.min(0, -(w - 90)), Math.max(0, a.w - 90));
      y = clamp(Math.round(y), 0, Math.max(0, a.h - 30));
      win.el.style.left = x + 'px';
      win.el.style.top = y + 'px';
    }

    function setSize(win, w, ht) {
      const a = area();
      win.el.style.width = Math.min(w, a.w) + 'px';
      win.el.style.height = Math.min(ht, a.h) + 'px';
      win.handlers.resize.forEach((f) => f());
    }

    function center(win) {
      const a = area();
      const ref = win.parent && !win.parent.closed && win.parent.state !== 'minimized' ? win.parent.el : null;
      const w = win.el.offsetWidth;
      const ht = win.el.offsetHeight;
      let x;
      let y;
      if (ref) {
        x = ref.offsetLeft + (ref.offsetWidth - w) / 2;
        y = ref.offsetTop + (ref.offsetHeight - ht) / 2;
      } else {
        x = (a.w - w) / 2;
        y = (a.h - ht) / 2.4;
      }
      win.el.style.left = clamp(Math.round(x), 0, Math.max(0, a.w - w)) + 'px';
      win.el.style.top = clamp(Math.round(y), 0, Math.max(0, a.h - ht)) + 'px';
    }

    /** Shrink-wrap the window around its content (fixed-size apps like games). */
    function autoSize(win) {
      if (win.state === 'maximized') return;
      const el = win.el;
      el.style.width = 'auto';
      el.style.height = 'auto';
      const a = area();
      if (el.offsetWidth > a.w) el.style.width = a.w + 'px';
      if (el.offsetHeight > a.h) el.style.height = a.h + 'px';
      moveTo(win, el.offsetLeft, el.offsetTop);
      if (el.offsetLeft + el.offsetWidth > a.w) el.style.left = Math.max(0, a.w - el.offsetWidth) + 'px';
      if (el.offsetTop + el.offsetHeight > a.h) el.style.top = Math.max(0, a.h - el.offsetHeight) + 'px';
      win.handlers.resize.forEach((f) => f());
    }

    function focus(win) {
      if (!win || win.closed) return;
      if (active !== win) {
        if (active && !active.closed) {
          active.el.classList.remove('is-active');
          active.handlers.blur.forEach((f) => f());
        }
        active = win;
        win.el.classList.add('is-active');
        win.handlers.focus.forEach((f) => f());
      }
      win.el.style.zIndex = ++z;
      for (const child of win.children) child.el.style.zIndex = ++z;
      if (win.modalChild && win.modalChild.state !== 'minimized') {
        // Keep the owned dialog on top and focused.
        win.modalChild.el.style.zIndex = ++z;
      }
      bus.emit('win:focus', win);
    }

    function blurAll() {
      if (active && !active.closed) {
        active.el.classList.remove('is-active');
        active.handlers.blur.forEach((f) => f());
      }
      active = null;
      bus.emit('win:focus', null);
    }

    function topmostVisible(except) {
      let best = null;
      for (const w of wins) {
        if (w === except || w.closed || w.state === 'minimized') continue;
        if (!best || +w.el.style.zIndex > +best.el.style.zIndex) best = w;
      }
      return best;
    }

    function animateBetween(win, from, to, reverse) {
      if (!from || !to || reducedMotion() || !win.el.animate) return Promise.resolve();
      const sx = to.width / from.width;
      const sy = to.height / from.height;
      const frames = [
        { transform: 'none', opacity: 1 },
        { transform: `translate(${to.left - from.left}px, ${to.top - from.top}px) scale(${sx}, ${sy})`, opacity: 0.2 },
      ];
      if (reverse) frames.reverse();
      win.el.style.transformOrigin = '0 0';
      return win.el.animate(frames, { duration: 170, easing: 'ease-in' }).finished.catch(() => {});
    }

    function minimize(win) {
      if (win.state === 'minimized' || !win.minimizable) return;
      win.prevState = win.state;
      const from = win.el.getBoundingClientRect();
      const to = taskRectFor(win);
      win.state = 'minimized';
      sound.play('minimize');
      animateBetween(win, from, to).then(() => {
        if (win.state === 'minimized') win.el.classList.add('is-minimized');
      });
      win.handlers.state.forEach((f) => f());
      if (active === win) {
        win.el.classList.remove('is-active');
        active = null;
        const next = topmostVisible(win);
        if (next) focus(next);
        else bus.emit('win:focus', null);
      }
      bus.emit('win:state', win);
    }

    function maximize(win, silent) {
      if (!win.maximizable) return;
      if (win.state === 'minimized') {
        restore(win);
        return;
      }
      if (win.state !== 'maximized') {
        win.normalRect = { left: win.el.style.left, top: win.el.style.top, width: win.el.style.width, height: win.el.style.height };
      }
      win.state = 'maximized';
      win.el.classList.add('is-maximized');
      const b = win.el.querySelector('.xp-tb-btn--max');
      if (b) {
        b.innerHTML = GLYPHS.restore;
        b.setAttribute('aria-label', 'Restore Down');
        b.title = 'Restore Down';
      }
      if (!silent) sound.play('restore');
      win.handlers.resize.forEach((f) => f());
      win.handlers.state.forEach((f) => f());
      focus(win);
      bus.emit('win:state', win);
    }

    function restore(win) {
      if (win.state === 'minimized') {
        sound.play('restore');
        win.state = win.prevState || 'normal';
        win.el.classList.remove('is-minimized');
        focus(win);
        const to = win.el.getBoundingClientRect();
        animateBetween(win, to, taskRectFor(win), true);
        win.handlers.state.forEach((f) => f());
        bus.emit('win:state', win);
        return;
      }
      if (win.state === 'maximized') {
        sound.play('restore');
        win.state = 'normal';
        win.el.classList.remove('is-maximized');
        if (win.normalRect) Object.assign(win.el.style, win.normalRect);
        const b = win.el.querySelector('.xp-tb-btn--max');
        if (b) {
          b.innerHTML = GLYPHS.max;
          b.setAttribute('aria-label', 'Maximize');
          b.title = 'Maximize';
        }
        moveTo(win, win.el.offsetLeft, win.el.offsetTop);
        win.handlers.resize.forEach((f) => f());
        win.handlers.state.forEach((f) => f());
        bus.emit('win:state', win);
      }
      focus(win);
    }

    function flash(win) {
      let n = 0;
      const tick = () => {
        win.el.classList.toggle('is-flash');
        if (++n < 6) setTimeout(tick, 70);
        else win.el.classList.remove('is-flash');
      };
      tick();
    }

    function close(win, force) {
      if (!win || win.closed) return;
      if (!force && win.modalChild) {
        focus(win.modalChild);
        flash(win.modalChild);
        sound.play('ding');
        return;
      }
      if (!force && typeof win.beforeClose === 'function' && win.beforeClose() === false) return;
      for (const child of [...win.children]) close(child, true);
      if (!force && !win.dialog) sound.play('close');
      win.closed = true;
      win.handlers.close.forEach((f) => {
        try {
          f();
        } catch (err) {
          console.error(err);
        }
      });
      if (win.parent) {
        win.parent.children.delete(win);
        if (win.parent.modalChild === win) {
          win.parent.modalChild = null;
          win._blocker && win._blocker.remove();
        }
      }
      wins.delete(win);
      win.el.remove();
      bus.emit('win:close', win);
      if (active === win) {
        active = null;
        const next = win.parent && !win.parent.closed ? win.parent : topmostVisible();
        if (next && next.state !== 'minimized') {
          focus(next);
          next.el.focus({ preventScroll: true });
        } else bus.emit('win:focus', null);
      }
    }

    function onViewportResize() {
      const a = area();
      for (const win of wins) {
        if (win.state !== 'normal') {
          win.handlers.resize.forEach((f) => f());
          continue;
        }
        const el = win.el;
        if (el.offsetWidth > a.w) el.style.width = a.w + 'px';
        if (el.offsetHeight > a.h) el.style.height = a.h + 'px';
        moveTo(win, el.offsetLeft, el.offsetTop);
        win.handlers.resize.forEach((f) => f());
      }
    }

    return {
      mount,
      create,
      focus,
      blurAll,
      close,
      closeAll: () => [...wins].forEach((w) => close(w, true)),
      minimizeAll: () => [...wins].forEach((w) => w.taskbar && minimize(w)),
      list: () => [...wins],
      get active() {
        return active;
      },
      setTaskRectResolver(fn) {
        taskRectFor = fn;
      },
      area,
    };
  })();

  /* ================================================================ menus */

  /**
   * Item model:
   *   { label, action, icon, disabled, checked, radio, bold, shortcut, items: [...] }
   *   '-' (or { separator: true }) for a separator.
   * `items` may also be a function returning the array (evaluated when opened).
   */
  const menu = (() => {
    const stack = []; // open menus, root first
    let rootOpts = null;
    let hoverTimer = null;

    const resolve = (items) => (typeof items === 'function' ? items() : items) || [];
    const isSep = (it) => it === '-' || (it && it.separator);

    function closeFrom(level) {
      while (stack.length > level) {
        const m = stack.pop();
        m.el.remove();
        if (m.opener) m.opener.classList.remove('is-open');
      }
      if (level === 0 && rootOpts) {
        const o = rootOpts;
        rootOpts = null;
        document.removeEventListener('pointerdown', onOutside, true);
        document.removeEventListener('keydown', onKey, true);
        window.removeEventListener('blur', closeAll);
        window.removeEventListener('resize', closeAll);
        o.onClose && o.onClose();
      }
    }
    const closeAll = () => closeFrom(0);

    function onOutside(e) {
      if (stack.some((m) => m.el.contains(e.target))) return;
      if (rootOpts && rootOpts.anchor && rootOpts.anchor.contains(e.target)) return;
      closeAll();
    }

    function activate(m, index, focusIt = true) {
      m.active = index;
      m.rows.forEach((r, i) => r && r.classList.toggle('is-active', i === index));
      if (focusIt && m.rows[index]) m.rows[index].focus({ preventScroll: true });
    }

    function step(m, dir) {
      const n = m.items.length;
      let i = m.active;
      for (let k = 0; k < n; k++) {
        i = (i + dir + n) % n;
        if (m.rows[i] && !isSep(m.items[i])) return activate(m, i);
      }
    }

    function run(item) {
      if (!item || item.disabled) return;
      if (item.items) return;
      closeAll();
      sound.play('menu');
      if (item.action) setTimeout(item.action, 0);
    }

    function openSub(m, index) {
      const item = m.items[index];
      const level = stack.indexOf(m) + 1;
      closeFrom(level);
      if (!item || !item.items || item.disabled) return;
      const row = m.rows[index];
      row.classList.add('is-open');
      const r = row.getBoundingClientRect();
      build(resolve(item.items), { x: r.right - 3, y: r.top - 3, side: 'right', parentRect: r, opener: row, level, variant: m.variant });
    }

    function onKey(e) {
      const m = stack[stack.length - 1];
      if (!m) return;
      const item = m.items[m.active];
      switch (e.key) {
        case 'ArrowDown':
          step(m, 1);
          break;
        case 'ArrowUp':
          step(m, -1);
          break;
        case 'ArrowRight':
          if (item && item.items) {
            openSub(m, m.active);
            const sub = stack[stack.length - 1];
            if (sub !== m) step(sub, 1);
          } else if (rootOpts && rootOpts.onLeftRight) rootOpts.onLeftRight(1);
          break;
        case 'ArrowLeft':
          if (stack.length > 1) {
            closeFrom(stack.length - 1);
            const parent = stack[stack.length - 1];
            activate(parent, parent.active);
          } else if (rootOpts && rootOpts.onLeftRight) rootOpts.onLeftRight(-1);
          break;
        case 'Enter':
        case ' ':
          if (item && item.items) {
            openSub(m, m.active);
            const sub = stack[stack.length - 1];
            if (sub !== m) step(sub, 1);
          } else run(item);
          break;
        case 'Escape':
          if (stack.length > 1) {
            closeFrom(stack.length - 1);
            const parent = stack[stack.length - 1];
            activate(parent, parent.active);
          } else {
            const anchor = rootOpts && rootOpts.anchor;
            closeAll();
            anchor && anchor.focus && anchor.focus();
          }
          break;
        case 'Tab':
          closeAll();
          return;
        default:
          return;
      }
      e.preventDefault();
      e.stopPropagation();
    }

    function build(items, o) {
      const el = h('div', { class: 'xp-menu' + (o.variant ? ' xp-menu--' + o.variant : ''), role: 'menu' });
      const m = { el, items, rows: [], active: -1, opener: o.opener || null, variant: o.variant };
      const hasIcons = items.some((it) => it && it.icon);
      if (hasIcons) el.classList.add('has-icons');
      items.forEach((item, i) => {
        if (isSep(item)) {
          el.append(h('div', { class: 'xp-menu__sep', role: 'separator' }));
          m.rows.push(null);
          return;
        }
        const role = item.radio ? 'menuitemradio' : item.checked != null ? 'menuitemcheckbox' : 'menuitem';
        const row = h(
          'div',
          {
            class: ['xp-menu__item', item.disabled && 'is-disabled', item.bold && 'is-bold'].filter(Boolean).join(' '),
            role,
            tabindex: '-1',
            'aria-disabled': item.disabled ? 'true' : null,
            'aria-checked': item.checked != null ? String(!!item.checked) : null,
            'aria-haspopup': item.items ? 'menu' : null,
          },
          h(
            'span',
            { class: 'xp-menu__gutter' },
            item.icon
              ? iconImg(item.icon, hasIcons && o.variant === 'start' ? 24 : 16)
              : item.checked
              ? h('span', { class: item.radio ? 'xp-menu__radio' : 'xp-menu__check', 'aria-hidden': 'true' })
              : null
          ),
          h('span', { class: 'xp-menu__label' }, item.label),
          item.shortcut ? h('span', { class: 'xp-menu__shortcut' }, item.shortcut) : null,
          item.items ? h('span', { class: 'xp-menu__arrow', 'aria-hidden': 'true' }) : null
        );
        row.addEventListener('pointerenter', () => {
          activate(m, i, false);
          clearTimeout(hoverTimer);
          const level = stack.indexOf(m) + 1;
          hoverTimer = setTimeout(() => {
            if (item.items) openSub(m, i);
            else closeFrom(level);
          }, item.items ? 180 : 260);
        });
        row.addEventListener('click', (e) => {
          e.stopPropagation();
          if (item.items) openSub(m, i);
          else run(item);
        });
        m.rows.push(row);
        el.append(row);
      });
      el.addEventListener('contextmenu', (e) => e.preventDefault());
      document.body.append(el);

      // Keep on screen: flip left of the parent / above the anchor if needed.
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const w = el.offsetWidth;
      const ht = el.offsetHeight;
      let x = o.x;
      let y = o.y;
      if (x + w > vw) x = o.side === 'right' && o.parentRect ? o.parentRect.left - w + 3 : vw - w - 2;
      if (y + ht > vh) y = o.anchorTop != null && o.anchorTop - ht >= 0 ? o.anchorTop - ht : Math.max(0, vh - ht - 2);
      el.style.left = Math.max(0, x) + 'px';
      el.style.top = Math.max(0, y) + 'px';
      stack.push(m);
      return m;
    }

    /** Open a root menu. Returns { close }. */
    function open(items, o = {}) {
      closeAll();
      const restoreFocus = document.activeElement;
      const userClose = o.onClose;
      rootOpts = {
        ...o,
        onClose: () => {
          // Hand focus back to whatever had it, unless the user clicked elsewhere.
          const ae = document.activeElement;
          if (restoreFocus && restoreFocus.focus && (!ae || ae === document.body || ae.closest('.xp-menu'))) {
            restoreFocus.focus({ preventScroll: true });
          }
          userClose && userClose();
        },
      };
      const m = build(resolve(items), { x: o.x || 0, y: o.y || 0, anchorTop: o.anchorTop, variant: o.variant });
      m.el.tabIndex = -1;
      document.addEventListener('pointerdown', onOutside, true);
      document.addEventListener('keydown', onKey, true);
      window.addEventListener('blur', closeAll);
      window.addEventListener('resize', closeAll);
      if (o.focusFirst) step(m, 1);
      else m.el.focus({ preventScroll: true });
      return { close: closeAll, el: m.el };
    }

    /** Build a window menu bar (File / Edit / View ...). */
    function bar(model) {
      const el = h('div', { class: 'xp-menubar', role: 'menubar' });
      const buttons = [];
      let openIndex = -1;
      const openAt = (i, viaKeyboard) => {
        const b = buttons[i];
        const r = b.getBoundingClientRect();
        closeAll();
        openIndex = i;
        b.classList.add('is-open');
        open(model[i].items, {
          x: r.left,
          y: r.bottom,
          anchor: b,
          anchorTop: r.top,
          focusFirst: !!viaKeyboard,
          onClose: () => {
            b.classList.remove('is-open');
            if (openIndex === i) openIndex = -1;
          },
          onLeftRight: (dir) => openAt((i + dir + model.length) % model.length, true),
        });
      };
      model.forEach((m, i) => {
        const b = h('button', { class: 'xp-menubar__item', type: 'button', role: 'menuitem', 'aria-haspopup': 'menu' }, m.label);
        b.addEventListener('pointerdown', (e) => {
          if (e.button !== 0) return;
          e.preventDefault();
          if (openIndex === i) closeAll();
          else openAt(i);
        });
        b.addEventListener('pointerenter', () => {
          if (openIndex !== -1 && openIndex !== i) openAt(i);
        });
        b.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown') {
            e.preventDefault();
            openAt(i, true);
          } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
            e.preventDefault();
            buttons[(i + (e.key === 'ArrowRight' ? 1 : -1) + buttons.length) % buttons.length].focus();
          }
        });
        buttons.push(b);
        el.append(b);
      });
      return el;
    }

    return { open, close: closeAll, bar, isOpen: () => stack.length > 0 };
  })();

  /* ============================================================== dialogs */

  const ICON_SOUND = { error: 'error', warning: 'warning', info: 'info', question: 'question' };

  /**
   * XP message box. Resolves with the clicked button's value
   * (or `cancelValue` when closed with Esc / the X button).
   */
  function message(o) {
    return new Promise((resolve) => {
      const buttons = (o.buttons || ['OK']).map((b) => (typeof b === 'string' ? { label: b, value: b } : b));
      const win = wm.create({
        title: o.title || 'Windows',
        dialog: true,
        modal: !!o.parent,
        parent: o.parent,
        width: 'auto',
        height: 'auto',
        className: 'xp-msgbox-window',
      });
      let done = false;
      const finish = (value) => {
        if (done) return;
        done = true;
        resolve(value);
        win.close(true);
      };
      const text = typeof o.text === 'string' ? o.text.split('\n').map((line) => h('p', null, line)) : o.text;
      const btnEls = buttons.map((b, i) =>
        h(
          'button',
          {
            class: 'xp-button' + (i === (o.defaultIndex || 0) ? ' is-default' : ''),
            type: 'button',
            onClick: () => finish(b.value),
          },
          b.label
        )
      );
      win.body.append(
        h(
          'div',
          { class: 'xp-msgbox' },
          h('div', { class: 'xp-msgbox__main' }, o.icon ? iconImg(o.icon, 32) : null, h('div', { class: 'xp-msgbox__text' }, text)),
          h('div', { class: 'xp-msgbox__buttons' }, btnEls)
        )
      );
      win.on('close', () => {
        if (!done) {
          done = true;
          resolve(o.cancelValue ?? (buttons.length === 1 ? buttons[0].value : 'cancel'));
        }
      });
      win.onKey = (e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          win.close();
        } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          const i = btnEls.indexOf(document.activeElement);
          if (i !== -1) {
            e.preventDefault();
            btnEls[(i + (e.key === 'ArrowRight' ? 1 : -1) + btnEls.length) % btnEls.length].focus();
          }
        }
      };
      win.autoSize();
      win.center();
      btnEls[o.defaultIndex || 0].focus();
      sound.play(o.sound || ICON_SOUND[o.icon] || 'ding');
    });
  }

  const dialog = {
    message,
    alert: (text, o = {}) => message({ ...o, text, icon: o.icon || 'info' }),
    error: (text, o = {}) => message({ ...o, text, icon: 'error' }),
    confirm: (text, o = {}) =>
      message({ ...o, text, icon: o.icon || 'question', buttons: [{ label: 'Yes', value: true }, { label: 'No', value: false }], cancelValue: false }),
  };

  /* ============================================================== balloon */

  let balloonEl = null;
  function balloon(o) {
    if (balloonEl) balloonEl.remove();
    let closed = false;
    const close = () => {
      if (closed) return;
      closed = true;
      el.remove();
      if (balloonEl === el) balloonEl = null;
      if (o.onClose) o.onClose();
    };
    const el = h(
      'div',
      { class: 'xp-balloon', role: 'status', 'aria-live': 'polite' },
      h(
        'div',
        { class: 'xp-balloon__head' },
        o.icon !== null ? iconImg(o.icon || 'info', 16) : null,
        h('strong', null, o.title || ''),
        h('button', { class: 'xp-balloon__close', type: 'button', 'aria-label': 'Close', onClick: (e) => (e.stopPropagation(), close()) })
      ),
      h('div', { class: 'xp-balloon__text' }, o.text || '')
    );
    if (o.onClick) {
      el.classList.add('is-clickable');
      el.addEventListener('click', () => {
        close();
        o.onClick();
      });
    }
    document.body.append(el);
    balloonEl = el;
    const anchor = o.anchor || $('#tray') || null;
    const ar = anchor ? anchor.getBoundingClientRect() : { left: window.innerWidth - 60, width: 40, top: window.innerHeight - 30 };
    const w = el.offsetWidth;
    const tipX = ar.left + Math.min(ar.width / 2, 24);
    const left = clamp(tipX - w + 36, 6, window.innerWidth - w - 6);
    el.style.left = left + 'px';
    el.style.top = Math.max(6, ar.top - el.offsetHeight - 12) + 'px';
    el.style.setProperty('--tail-x', clamp(tipX - left, 16, w - 16) + 'px');
    if (o.sound !== false) sound.play(o.sound || 'notify');
    if (o.timeout !== 0) {
      let t = setTimeout(close, o.timeout || 9000);
      el.addEventListener('pointerenter', () => clearTimeout(t));
      el.addEventListener('pointerleave', () => (t = setTimeout(close, 3000)));
    }
    return { close };
  }
  /** Dismiss whatever balloon is showing (used when leaving the desktop). */
  balloon.close = () => {
    if (balloonEl) balloonEl.remove();
    balloonEl = null;
  };

  /* ============================================================== secrets */

  const eggs = (() => {
    let defs = [];
    const found = new Set(store.get('eggs', []));
    const api = {
      define(list) {
        defs = list;
      },
      list: () => defs.map((d) => ({ ...d, found: found.has(d.id) })),
      has: (id) => found.has(id),
      count: () => defs.filter((d) => found.has(d.id)).length,
      total: () => defs.length,
      found(id) {
        if (found.has(id)) return false;
        const def = defs.find((d) => d.id === id);
        if (!def) return false;
        found.add(id);
        store.set('eggs', [...found]);
        // The "tada" and its balloon appear together: wait (briefly) for the sound if it will be heard.
        Promise.all([sleep(500), sound.canPlay() ? sound.ready('egg', 1200) : null]).then(() => {
          sound.play('egg');
          balloon({
            title: `Secret found! (${api.count()} of ${api.total()})`,
            text: def.name + (def.blurb ? ': ' + def.blurb : ''),
            icon: 'success',
            sound: false,
            onClick: () => apps.open('help', { page: 'secrets' }),
          });
        });
        bus.emit('egg', def);
        return true;
      },
      reset() {
        found.clear();
        store.remove('eggs');
        bus.emit('egg', null);
      },
    };
    return api;
  })();

  /* ========================================================= app registry */

  const apps = (() => {
    const defs = new Map();

    function register(def) {
      defs.set(def.id, Object.assign(defs.get(def.id) || {}, def));
    }

    async function load(def) {
      if (def.render) return def;
      busy(4000);
      try {
        await Promise.all([def.css && loadCSS(def.css), def.js && loadScript(def.js)].filter(Boolean));
      } finally {
        busy(200);
      }
      if (!def.render) throw new Error(`App "${def.id}" did not register a render function`);
      return def;
    }

    function open(id, args = {}) {
      const def = defs.get(id);
      if (!def) {
        console.warn('Unknown app', id);
        return null;
      }
      if (!def.render) {
        load(def)
          .then(() => open(id, args))
          .catch((err) => {
            console.error(err);
            dialog.error(`Windows cannot open "${def.title}".\nCheck your internet connection and try again.`, { title: def.title });
          });
        return null;
      }
      const key = args.key || (def.singleton ? id : null);
      if (key) {
        const existing = wm.list().find((w) => w.appId === id && w.key === key);
        if (existing) {
          if (existing.state === 'minimized') existing.restore();
          existing.focus();
          def.reopen && def.reopen(existing, args);
          return existing;
        }
      }
      busy();
      const win = wm.create({
        title: args.title || def.title,
        icon: args.icon || def.icon,
        width: def.width,
        height: def.height,
        minWidth: def.minWidth,
        minHeight: def.minHeight,
        resizable: def.resizable,
        maximizable: def.maximizable,
        minimizable: def.minimizable,
        dialog: def.dialog,
        taskbar: def.taskbar,
        help: def.help,
        center: def.center,
        className: def.className,
        parent: args.parent,
        modal: args.modal,
        silent: args.silent,
        appId: id,
        key,
      });
      try {
        def.render(win, args);
      } catch (err) {
        console.error(err);
        win.close(true);
        dialog.error(`"${def.title}" has encountered a problem and needs to close.\nWe are sorry for the inconvenience.`, { title: def.title });
        return null;
      }
      if (def.autoSize) {
        win.autoSize();
        if (def.center || win.parent) win.center();
      }
      if (!win.el.contains(document.activeElement)) win.el.focus({ preventScroll: true });
      bus.emit('app:open', { id, win });
      return win;
    }

    return {
      register,
      define: (id, impl) => register({ id, ...impl }),
      get: (id) => defs.get(id),
      all: () => [...defs.values()],
      open,
      preload: (id) => {
        const def = defs.get(id);
        return def ? load(def).catch(() => {}) : Promise.resolve();
      },
    };
  })();

  /* =================================================================== ui */

  const ui = {
    button(label, props = {}) {
      return h('button', { type: 'button', ...props, class: 'xp-button' + (props.class ? ' ' + props.class : '') }, label);
    },
    /** XP property-sheet tabs. tabs: [{ label, render(panel) }] */
    tabs(tabs, { selected = 0 } = {}) {
      const list = h('div', { class: 'xp-tabs__list', role: 'tablist' });
      const panel = h('div', { class: 'xp-tabs__panel', role: 'tabpanel' });
      const root = h('div', { class: 'xp-tabs' }, list, panel);
      const btns = tabs.map((t, i) =>
        h('button', { class: 'xp-tabs__tab', type: 'button', role: 'tab', onClick: () => select(i) }, t.label)
      );
      list.append(...btns);
      function select(i) {
        btns.forEach((b, j) => {
          b.classList.toggle('is-selected', i === j);
          b.setAttribute('aria-selected', String(i === j));
          b.tabIndex = i === j ? 0 : -1;
        });
        panel.replaceChildren();
        tabs[i].render(panel);
        root.dataset.selected = i;
      }
      list.addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        const i = (+root.dataset.selected + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
        select(i);
        btns[i].focus();
      });
      select(selected);
      return { el: root, select };
    },
  };

  Object.assign(XP, {
    util,
    store,
    bus,
    icon,
    iconImg,
    sound,
    wm,
    menu,
    dialog,
    balloon,
    eggs,
    apps,
    ui,
    open: (id, args) => apps.open(id, args),
  });
})();
