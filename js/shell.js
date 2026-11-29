/*!
 * Shell: boot, welcome / log on, desktop icons, taskbar, start menu, tray,
 * power (stand by / turn off / restart / log off), blue screen, screen saver,
 * and the "shell execute" logic that opens files, folders, apps and links.
 *
 * URL options (handy for sharing a direct link):
 *   ?boot=0          skip the boot + welcome screens
 *   ?open=about      open an app id or a folder path (e.g. /My Computer) after log on
 */
(function () {
  'use strict';

  const { util, store, sound, wm, menu, dialog, eggs, apps, bus, balloon, vfs, data } = XP;
  const { $, h, sleep, clamp, isTouch, reducedMotion } = util;
  const ME = data.ME;

  const els = {
    boot: $('#boot'),
    power: $('#power'),
    welcome: $('#welcome'),
    desktop: $('#desktop'),
    wallpaper: $('#wallpaper'),
    wallpaperPreview: $('#wallpaper-preview'),
    icons: $('#icons'),
    windows: $('#windows'),
    taskbar: $('#taskbar'),
    tasks: $('#tasks'),
    tray: $('#tray'),
    trayIcons: $('#tray .tray__icons'),
    clock: $('#clock'),
    startBtn: $('#start-button'),
    startMenu: $('#start-menu'),
  };

  const params = new URLSearchParams(location.search);
  const session = { user: null, booted: false, desktopReady: false, pendingEgg: null, loggedOnBefore: false };

  wm.mount(els.windows);

  /* =========================================================== launching */

  function openUrl(url) {
    if (/^(mailto|tel):/i.test(url)) {
      location.href = url;
    } else {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  }

  function downloadResume() {
    const a = h('a', { href: ME.resume, download: 'Urranki-Nikhil-Resume.pdf' });
    document.body.append(a);
    a.click();
    a.remove();
  }

  /** Open a VFS node the way Explorer would (double-click). */
  function openNode(node, ctx = {}) {
    if (!node) return null;
    if (node.recycled) eggs.found('recycle');
    if (typeof node.open === 'function') return node.open(node, ctx);
    switch (node.type) {
      case 'folder':
        return apps.open('explorer', { path: vfs.pathOf(node), key: ctx.key });
      case 'link':
        if (node.url) return openUrl(node.url);
        if (node.app) return apps.open(node.app, node.args || {});
        if (node.target != null) return launch(node.target);
        return null;
      case 'project':
        return apps.open('project', { project: node.project, key: 'project:' + node.project.id });
      case 'applet':
        return apps.open(node.app);
      default:
        if (node.app) return apps.open(node.app, { node, ...(node.args || {}) });
        if (node.image) return apps.open('viewer', { node, key: 'viewer' });
        if (node.text != null) return apps.open('notepad', { node, key: 'notepad:' + vfs.pathOf(node) });
        return dialog.message({ title: node.name, text: `Windows cannot open this file:\n\nFile: ${node.name}`, icon: 'warning' });
    }
  }

  /** Open anything: app id, VFS path ("/My Computer"), URL, or node. */
  function launch(target, args = {}) {
    if (target == null) return null;
    if (typeof target === 'object') return openNode(target, args);
    const t = String(target);
    if (/^(https?:|mailto:|tel:)/i.test(t)) return openUrl(t);
    if (t === '' || t.startsWith('/')) {
      const node = vfs.resolve(t);
      if (node) return node.children ? apps.open('explorer', { path: t || '/', key: args.key || 'path:' + (t || '/') }) : openNode(node, args);
      return null;
    }
    return apps.open(t, args);
  }

  /* ========================================================== wallpaper */

  const PORTRAIT = new Set(['bliss', 'autumn', 'azul', 'ascent']);
  const mqPortrait = matchMedia('(orientation: portrait)');

  /**
   * AVIF wallpapers are about a third smaller than the WebPs and look sharper.
   * Whether this browser decodes AVIF is checked once with a 1×1 image and
   * remembered, so later visits know straight away.
   */
  const AVIF_TEST =
    'data:image/avif;base64,AAAAIGZ0eXBhdmlmAAAAAGF2aWZtaWYxbWlhZk1BMUIAAADrbWV0YQAAAAAAAAAhaGRscgAAAAAAAAAAcGljdAAAAAAAAAAAAAAAAAAAAAAOcGl0bQAAAAAAAQAAAB5pbG9jAAAAAEQAAAEAAQAAAAEAAAETAAAAIQAAAChpaW5mAAAAAAABAAAAGmluZmUCAAAAAAEAAGF2MDFDb2xvcgAAAABqaXBycAAAAEtpcGNvAAAAFGlzcGUAAAAAAAAAAQAAAAEAAAAQcGl4aQAAAAADCAgIAAAADGF2MUOBAAwAAAAAE2NvbHJuY2x4AAEADQAGgAAAABdpcG1hAAAAAAAAAAEAAQQBAoMEAAAAKW1kYXQSAAoIGAAGiAhoNCAyExlHh4Yhh5555oAAAJBAyRxgimo=';
  let avif = store.get('avif', null);
  const avifReady =
    avif !== null
      ? Promise.resolve()
      : new Promise((resolve) => {
          const img = new Image();
          const done = (ok, remember = true) => {
            if (avif !== null) return;
            avif = ok;
            if (remember) store.set('avif', ok);
            resolve();
          };
          img.onload = () => done(img.naturalWidth === 1);
          img.onerror = () => done(false);
          setTimeout(() => done(false, false), 600);
          img.src = AVIF_TEST;
        });

  const isPortrait = (id, forcePortrait) => (forcePortrait ?? mqPortrait.matches) && PORTRAIT.has(id);

  /**
   * Smallest wallpaper file that still looks sharp on this screen, and always
   * the small one on slow connections (1280px landscape / 720px portrait).
   */
  function wallpaperUrl(id, forcePortrait) {
    const portrait = isPortrait(id, forcePortrait);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const long = Math.max(screen.width, screen.height) * dpr;
    const short = Math.min(screen.width, screen.height) * dpr;
    const small = util.slowConnection() || (portrait ? short <= 900 : long <= 1440);
    const ext = avif ? 'avif' : 'webp';
    if (portrait) return `assets/wallpapers/${id}-portrait${small ? '-720' : ''}.${ext}`;
    return `assets/wallpapers/${id}${small ? '-1280' : ''}.${ext}`;
  }

  /**
   * Shows the wallpaper without a blank or a sudden pop: a tiny inline preview
   * of the photo (js/lqip.js, no download) appears blurred at once, and the
   * real photo fades in over it as soon as it has downloaded and decoded.
   */
  function applyWallpaper() {
    if (avif === null) return void avifReady.then(applyWallpaper);
    const id = store.get('wallpaper', 'bliss');
    const pos = store.get('wallpaperPos', 'stretch');
    const color = store.get('desktopColor', '#3a6ea5');
    const photo = els.wallpaper;
    const s = photo.style;
    const preview = els.wallpaperPreview.style;
    s.backgroundSize = pos === 'stretch' ? 'cover' : pos === 'tile' ? '240px auto' : 'min(640px, 60%) auto';
    s.backgroundRepeat = pos === 'tile' ? 'repeat' : 'no-repeat';
    s.backgroundPosition = 'center';
    if (!id || id === 'none') {
      s.backgroundImage = 'none';
      s.backgroundColor = color;
      preview.backgroundImage = 'none';
      photo.classList.remove('is-loading');
      return;
    }
    s.backgroundColor = 'transparent';
    const url = wallpaperUrl(id);
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    if (img.complete && img.naturalWidth) {
      s.backgroundImage = `url("${url}")`;
      preview.backgroundImage = 'none';
      photo.classList.remove('is-loading');
      return;
    }
    const tiny = pos === 'stretch' && XP.lqip && XP.lqip[isPortrait(id) ? id + '-portrait' : id];
    preview.backgroundImage = tiny ? `url("${tiny}")` : 'none';
    photo.classList.add('is-loading');
    s.backgroundImage = 'none';
    img.onload = async () => {
      if (store.get('wallpaper', 'bliss') !== id || wallpaperUrl(id) !== url) return; // changed meanwhile
      await img.decode().catch(() => {}); // decode off the main thread before it's painted
      s.backgroundImage = `url("${url}")`;
      requestAnimationFrame(() => photo.classList.remove('is-loading'));
      setTimeout(() => (preview.backgroundImage = 'none'), 600); // after the fade
    };
  }
  mqPortrait.addEventListener?.('change', applyWallpaper);

  function setScheme(scheme) {
    document.documentElement.dataset.scheme = scheme;
    store.set('scheme', scheme);
  }

  /* ============================================================== boot */

  function preload(urls) {
    return Promise.all(
      urls.map(
        (src) =>
          new Promise((resolve) => {
            const img = new Image();
            img.onload = img.onerror = () => resolve();
            img.src = src;
          })
      )
    );
  }

  async function boot() {
    session.booted = false;
    hideAllScreens();
    els.boot.hidden = false;
    els.boot.classList.remove('is-done');
    const quick = sessionStorage.getItem('xp:booted') === '1';
    // On the first boot after the page loads, time already spent downloading
    // counts toward the boot screen, so slow connections don't wait twice.
    const target = reducedMotion() ? 300 : quick ? 900 : 1900;
    const min = session.firstBootDone ? target : Math.max(0, target - performance.now());
    session.firstBootDone = true;

    let skip;
    let interacted = false;
    const skipped = new Promise((r) => (skip = r));
    const onSkip = (e) => {
      if (e.type === 'keydown' && ['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return;
      interacted = true;
      skip();
    };
    addEventListener('keydown', onSkip);
    els.boot.addEventListener('pointerdown', onSkip);

    // Images the desktop needs download in the background while the boot and
    // Welcome screens are up; the boot screen itself never waits for them.
    preload([ME.avatar, 'assets/img/logo-48.webp', ...DESKTOP_ITEMS.map((d) => XP.icon(iconOf(d), 32))]);
    avifReady.then(() => preload([wallpaperUrl(store.get('wallpaper', 'bliss'))]));
    sound.prefetch(session.loggedOnBefore ? 'logon' : 'startup');

    // Browsers only allow sound after the visitor clicks, taps or presses a key.
    // While that hasn't happened, the boot screen says so; a click skips the
    // rest of the boot and the startup sound plays with "welcome".
    const hint = $('.boot__hint', els.boot);
    const soundOn = !sound.muted && sound.schemeName !== 'none';
    const needsClick = soundOn && !(await Promise.race([sound.probeAutoplay(), sleep(350).then(() => false)])) && !sound.canPlay();
    if (needsClick && !interacted) {
      $('span', hint).textContent = `${isTouch() ? 'Tap' : 'Click'} anywhere to turn on sound`;
      hint.hidden = false;
      els.boot.classList.add('has-hint');
    }
    await Promise.race([sleep(min), skipped]);
    // Not clicked yet: give the visitor a moment longer to read it and click.
    if (needsClick && !interacted) await Promise.race([sleep(1500), skipped]);
    hint.hidden = true;
    els.boot.classList.remove('has-hint');

    // The startup sound starts with "welcome", never after it: if it will be
    // heard and hasn't finished downloading yet, the boot screen stays a moment
    // longer (at most 2.5 s; after that "welcome" goes ahead without it).
    if (sound.canPlay()) await sound.ready(session.loggedOnBefore ? 'logon' : 'startup', 2500);

    removeEventListener('keydown', onSkip);
    els.boot.removeEventListener('pointerdown', onSkip);
    sessionStorage.setItem('xp:booted', '1');
    els.boot.classList.add('is-done');
    await sleep(reducedMotion() ? 0 : 300);
    els.boot.hidden = true;
    session.booted = true;
    autoLogon();
  }

  /**
   * Like Windows XP with a single account and no password: after booting it
   * logs straight on ("welcome" → desktop). Visitors never have to work out
   * that they need to click a name first.
   */
  function autoLogon() {
    els.desktop.hidden = true;
    welcomeMessage('welcome');
    els.welcome.hidden = false;
    logon('nikhil', null);
  }

  function hideAllScreens(keepWelcome = false) {
    els.power.hidden = true;
    els.boot.hidden = true;
    if (!keepWelcome) els.welcome.hidden = true;
    document.querySelectorAll('.power-off, .standby, .bsod, .power-overlay').forEach((n) => n.remove());
  }

  /* ============================================================ welcome */

  const welcome = {
    msg: $('.welcome__message', els.welcome),
    tiles: [...els.welcome.querySelectorAll('.user-tile')],
  };

  function welcomeMessage(text, small) {
    els.welcome.classList.toggle('is-busy', !!text);
    welcome.msg.hidden = !text;
    welcome.msg.classList.toggle('is-small', !!small);
    $('span', welcome.msg).textContent = text || '';
  }

  function showWelcome() {
    els.desktop.hidden = true;
    els.welcome.hidden = false;
    welcomeMessage(null);
    welcome.tiles.forEach((t) => {
      t.classList.remove('is-selected');
      t.classList.add('is-ready');
      $('.user-tile__status', t).textContent = '';
      t.disabled = false;
    });
    welcome.tiles[0].focus({ preventScroll: true });
    sound.prefetch(session.loggedOnBefore ? 'logon' : 'startup');
  }

  welcome.tiles.forEach((tile) => {
    tile.addEventListener('click', () => {
      sound.unlock();
      welcome.tiles.forEach((t) => t.classList.toggle('is-selected', t === tile));
      logon(tile.dataset.user, tile);
    });
  });

  $('#welcome-power').addEventListener('click', () => {
    sound.unlock();
    turnOff({ fromWelcome: true });
  });

  async function logon(user, tile) {
    sound.unlock();
    const quick = reducedMotion();
    welcome.tiles.forEach((t) => (t.disabled = true));
    if (tile) {
      $('.user-tile__status', tile).textContent = 'Loading your personal settings...';
      await sleep(quick ? 150 : 650);
    }

    const resume = session.user === user && session.desktopReady;
    if (!resume) {
      wm.closeAll();
      session.user = user;
    }
    // The log-on sound starts together with "welcome" (same frame), never after
    // it. Boot already waited for it; after Log Off the wait (at most 2.5 s)
    // happens while the tile says "Loading your personal settings...".
    const chime = session.loggedOnBefore ? 'logon' : 'startup';
    const withChime = sound.canPlay() && (await sound.ready(chime, 2500));
    welcomeMessage('welcome');
    if (withChime) sound.play(chime);
    // Not allowed yet (no click so far): a click, tap or key press while
    // "welcome" is still on screen starts it right then.
    const chimeOnInput = () => {
      stopListening();
      if (!els.welcome.hidden && sound.canPlay()) sound.play(chime);
    };
    const stopListening = () => ['pointerup', 'keydown'].forEach((t) => removeEventListener(t, chimeOnInput, true));
    if (!withChime) ['pointerup', 'keydown'].forEach((t) => addEventListener(t, chimeOnInput, true));
    session.loggedOnBefore = true;
    const pause = sleep(quick ? 200 : 800);
    const loaded = await desktopApps().then(() => true, () => false);
    if (!loaded) {
      stopListening();
      welcomeMessage('Windows could not load your settings. Check your Internet connection, then click your user name to try again.', true);
      await sleep(3500);
      showWelcome();
      return;
    }

    // Build the desktop (and a first visit's About Me) behind the "welcome"
    // screen while it's up anyway: the first layout of fonts and windows is the
    // slowest work on a phone, and this way it's done before anything is shown.
    els.welcome.classList.add('is-curtain');
    showDesktop(!resume, true);
    await pause;
    await new Promise((r) => requestAnimationFrame(() => r()));
    stopListening();
    els.welcome.hidden = true;
    els.welcome.classList.remove('is-curtain');
    welcomeMessage(null);
    revealDesktop(!resume);
  }

  /* ============================================================ desktop */

  const DESKTOP_ITEMS = [
    { id: 'my-computer', label: 'My Computer', icon: 'my-computer', path: '/My Computer' },
    { id: 'about', label: 'About Me', icon: 'speech', app: 'about' },
    { id: 'projects', label: 'My Projects', icon: 'folder', path: '/My Projects' },
    { id: 'skills', label: 'My Skills', icon: 'change-programs', app: 'programs' },
    { id: 'resume', label: 'Resume.pdf', icon: 'assets/icons/pdf.svg', app: 'resume' },
    { id: 'contact', label: 'Contact Me', icon: 'outlook', app: 'mail' },
    { id: 'snake', label: 'Snake', icon: 'assets/icons/snake.svg', app: 'snake' },
    { id: 'recycle', label: 'Recycle Bin', icon: () => vfs.resolve('/Recycle Bin').icon, path: '/Recycle Bin', pin: 'br', system: true },
  ];
  const iconOf = (def) => (typeof def.icon === 'function' ? def.icon() : def.icon);

  const desktop = (() => {
    const layer = els.icons;
    let items = [];
    const selected = new Set();
    let pos = store.get('desktop:pos', {});

    const metrics = () => (isTouch() ? { W: 84, H: 92, ox: 4, oy: 8 } : { W: 76, H: 80, ox: 4, oy: 6 });
    const key = (c, r) => c + ',' + r;

    function grid() {
      const { W, H, ox, oy } = metrics();
      return {
        cols: Math.max(1, Math.floor((layer.clientWidth - ox) / W)),
        rows: Math.max(1, Math.floor((layer.clientHeight - oy) / H)),
      };
    }

    function makeIcon(def) {
      const src = XP.icon(iconOf(def), 32);
      const el = h(
        'div',
        { class: 'desk-icon', role: 'option', tabindex: '-1', 'aria-selected': 'false', dataset: { id: def.id } },
        h(
          'span',
          { class: 'desk-icon__img', style: `--src: url("${util.absUrl(src)}")` },
          h('img', { src, alt: '', draggable: 'false' }),
          def.shortcut ? h('img', { class: 'desk-icon__shortcut', src: 'assets/icons/shortcut.svg', alt: '', draggable: 'false' }) : null
        ),
        h('span', { class: 'desk-icon__label' }, def.label)
      );
      el.setAttribute('aria-label', def.label + (def.shortcut ? ' (shortcut)' : ''));
      return el;
    }

    /** The portfolio shortcuts plus text files the visitor saved to the Desktop (kept in their browser only). */
    function desktopDefs() {
      const files = vfs.root.children
        .filter((c) => c.userFile)
        .map((node) => ({ id: 'file:' + node.name.toLowerCase(), label: node.name, icon: node.icon, node }));
      return [...DESKTOP_ITEMS, ...files];
    }

    function render() {
      layer.replaceChildren();
      selected.clear();
      items = desktopDefs().map((def) => {
        const it = { def, el: makeIcon(def), col: -1, row: -1 };
        wireIcon(it);
        layer.append(it.el);
        return it;
      });
      layout();
      if (items[0]) items[0].el.tabIndex = 0;
    }

    function refreshIcon(id) {
      const it = items.find((x) => x.def.id === id);
      if (!it) return;
      const src = XP.icon(iconOf(it.def), 32);
      const wrap = $('.desk-icon__img', it.el);
      wrap.style.setProperty("--src", `url("${util.absUrl(src)}")`);
      $('img', wrap).src = src;
    }

    function layout() {
      const { W, H, ox, oy } = metrics();
      const { cols, rows } = grid();
      const taken = new Set();
      const place = (it, c, r) => {
        it.col = c;
        it.row = r;
        taken.add(key(c, r));
      };
      items.forEach((it) => (it.col = -1));
      for (const it of items) {
        const p = pos[it.def.id];
        if (p && p[0] < cols && p[1] < rows && !taken.has(key(p[0], p[1]))) place(it, p[0], p[1]);
      }
      for (const it of items) {
        if (it.col >= 0 || it.def.pin !== 'br') continue;
        const [c, r] = nearestFree(cols - 1, rows - 1, taken, cols, rows);
        place(it, c, r);
      }
      let c = 0;
      let r = 0;
      for (const it of items) {
        if (it.col >= 0) continue;
        while (taken.has(key(c, r))) {
          r++;
          if (r >= rows) {
            r = 0;
            c++;
          }
        }
        place(it, c, r);
      }
      for (const it of items) {
        it.el.style.left = ox + it.col * W + 'px';
        it.el.style.top = oy + it.row * H + 'px';
      }
    }

    function nearestFree(c0, r0, taken, cols, rows) {
      if (!taken.has(key(c0, r0))) return [c0, r0];
      for (let d = 1; d < Math.max(cols, rows) + 2; d++) {
        for (let dc = -d; dc <= d; dc++) {
          for (let dr = -d; dr <= d; dr++) {
            if (Math.max(Math.abs(dc), Math.abs(dr)) !== d) continue;
            const c = c0 + dc;
            const r = r0 + dr;
            if (c >= 0 && r >= 0 && c < cols && r < rows && !taken.has(key(c, r))) return [c, r];
          }
        }
      }
      return [c0, r0];
    }

    function clearSel() {
      selected.forEach((it) => {
        it.el.classList.remove('is-selected');
        it.el.setAttribute('aria-selected', 'false');
      });
      selected.clear();
    }

    function setSel(it, on) {
      it.el.classList.toggle('is-selected', on);
      it.el.setAttribute('aria-selected', String(on));
      on ? selected.add(it) : selected.delete(it);
    }

    function focusItem(it, dom = true) {
      items.forEach((x) => (x.el.tabIndex = -1));
      it.el.tabIndex = 0;
      if (dom) it.el.focus({ preventScroll: true });
    }

    function select(it, toggle) {
      if (toggle) setSel(it, !selected.has(it));
      else {
        clearSel();
        setSel(it, true);
      }
      focusItem(it);
    }

    function open(it) {
      // A touch double-tap fires tap-open and dblclick; only honour the first.
      const now = Date.now();
      if (now - (it.lastOpen || 0) < 700) return;
      it.lastOpen = now;
      util.busy(300);
      const d = it.def;
      if (d.node) openNode(d.node);
      else if (d.app) apps.open(d.app);
      else if (d.path) launch(d.path);
    }

    function wireIcon(it) {
      const el = it.el;
      let longPress = null;
      let longFired = false;

      el.addEventListener('pointerdown', (e) => {
        closeStartMenu();
        if (e.button === 2) {
          if (!selected.has(it)) select(it);
          return;
        }
        if (e.button !== 0) return;
        wm.blurAll();
        if (e.ctrlKey || e.metaKey) {
          select(it, true);
          return;
        }
        if (!selected.has(it)) select(it);
        else focusItem(it);

        const sx = e.clientX;
        const sy = e.clientY;
        let dragging = false;
        longFired = false;
        const group = [...selected].map((x) => ({ x, left: x.el.offsetLeft, top: x.el.offsetTop }));
        el.setPointerCapture(e.pointerId);

        if (e.pointerType !== 'mouse') {
          longPress = setTimeout(() => {
            longFired = true;
            const r = el.getBoundingClientRect();
            iconMenu(it, r.left + r.width / 2, r.top + r.height / 2);
          }, 550);
        }

        const move = (ev) => {
          const dx = ev.clientX - sx;
          const dy = ev.clientY - sy;
          if (!dragging && Math.hypot(dx, dy) < 6) return;
          clearTimeout(longPress);
          if (!dragging) {
            dragging = true;
            group.forEach((g) => g.x.el.classList.add('is-dragging'));
          }
          group.forEach((g) => {
            g.x.el.style.left = g.left + dx + 'px';
            g.x.el.style.top = g.top + dy + 'px';
          });
        };
        const up = (ev) => {
          clearTimeout(longPress);
          el.removeEventListener('pointermove', move);
          el.removeEventListener('pointerup', up);
          el.removeEventListener('pointercancel', up);
          if (dragging) {
            group.forEach((g) => g.x.el.classList.remove('is-dragging'));
            drop(group, ev);
          } else if (e.pointerType !== 'mouse' && !longFired && ev.type === 'pointerup') {
            open(it); // touch: single tap opens
          }
        };
        el.addEventListener('pointermove', move);
        el.addEventListener('pointerup', up);
        el.addEventListener('pointercancel', up);
      });

      el.addEventListener('dblclick', (e) => {
        if (e.pointerType && e.pointerType !== 'mouse') return;
        open(it);
      });

      el.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (longFired) return;
        if (!selected.has(it)) select(it);
        iconMenu(it, e.clientX, e.clientY);
      });
    }

    function drop(group, ev) {
      const { W, H, ox, oy } = metrics();
      const { cols, rows } = grid();
      const moving = new Set(group.map((g) => g.x));
      const bin = items.find((x) => x.def.id === 'recycle');
      if (bin && !moving.has(bin)) {
        const r = bin.el.getBoundingClientRect();
        if (ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom) {
          layout();
          deleteItems([...moving]);
          return;
        }
      }
      const taken = new Set(items.filter((x) => !moving.has(x)).map((x) => key(x.col, x.row)));
      for (const g of group) {
        let c = clamp(Math.round((g.x.el.offsetLeft - ox) / W), 0, cols - 1);
        let r = clamp(Math.round((g.x.el.offsetTop - oy) / H), 0, rows - 1);
        [c, r] = nearestFree(c, r, taken, cols, rows);
        taken.add(key(c, r));
        pos[g.x.def.id] = [c, r];
      }
      store.set('desktop:pos', pos);
      layout();
    }

    async function deleteItems(list) {
      if (!list.length) return;
      // The portfolio is locked; only files the visitor saved can be deleted.
      const locked = list.find((it) => !it.def.node);
      if (locked) {
        return dialog.message({ title: 'Error Deleting File or Folder', text: `Cannot delete ${locked.def.label}: Access is denied.`, icon: 'error' });
      }
      const ok = await dialog.confirm(
        list.length === 1 ? `Are you sure you want to send '${list[0].def.label}' to the Recycle Bin?` : `Are you sure you want to send these ${list.length} items to the Recycle Bin?`,
        { title: list.length === 1 ? 'Confirm File Delete' : 'Confirm Multiple File Delete', icon: 'question' }
      );
      if (!ok) return;
      list.forEach((it) => vfs.recycle(it.def.node));
    }

    /** Desktop ▸ New ▸ Text Document: an empty file where the visitor right-clicked, opened in Notepad. */
    function newTextDocument(x, y) {
      const name = vfs.uniqueName(vfs.root, 'New Text Document.txt');
      const { W, H, ox, oy } = metrics();
      const { cols, rows } = grid();
      const r = layer.getBoundingClientRect();
      const c = clamp(Math.floor((x - r.left - ox) / W), 0, cols - 1);
      const row = clamp(Math.floor((y - r.top - oy) / H), 0, rows - 1);
      pos['file:' + name.toLowerCase()] = nearestFree(c, row, new Set(items.map((it) => key(it.col, it.row))), cols, rows);
      store.set('desktop:pos', pos);
      const node = vfs.saveFile(vfs.root, name, '');
      if (node) openNode(node);
    }

    function iconMenu(it, x, y) {
      const d = it.def;
      const isFolder = !!d.path;
      menu.open(
        [
          { label: 'Open', bold: true, action: () => open(it) },
          isFolder ? { label: 'Explore', action: () => launch(d.path) } : null,
          d.id === 'recycle' ? { label: 'Empty Recycle Bin', disabled: !vfs.resolve('/Recycle Bin').children.length, action: emptyBin } : null,
          '-',
          d.id === 'resume' ? { label: 'Download', action: downloadResume } : null,
          { label: 'Delete', disabled: !d.node, action: () => deleteItems([...selected]) },
          { label: 'Rename', disabled: true },
          '-',
          {
            label: 'Properties',
            disabled: !d.node && !['my-computer', 'skills'].includes(d.id),
            action: () => (d.node ? apps.open('props', { node: d.node, key: 'props:' + vfs.pathOf(d.node) }) : apps.open(d.id === 'my-computer' ? 'system' : 'programs')),
          },
        ].filter(Boolean),
        { x, y }
      );
    }

    function desktopMenu(x, y) {
      menu.open(
        [
          {
            label: 'Arrange Icons By',
            items: [
              { label: 'Name', action: () => arrange('name') },
              { label: 'Type', action: () => arrange('type') },
              '-',
              { label: 'Auto Arrange', checked: false, action: () => arrange() },
              { label: 'Align to Grid', checked: true, disabled: true },
            ],
          },
          { label: 'Refresh', action: refresh },
          '-',
          { label: 'Paste', disabled: true },
          { label: 'Paste Shortcut', disabled: true },
          '-',
          { label: 'New', items: [{ label: 'Text Document', icon: 'txt', action: () => newTextDocument(x, y) }] },
          '-',
          { label: 'Properties', action: () => apps.open('display') },
        ],
        { x, y }
      );
    }

    function arrange(by) {
      pos = {};
      store.remove('desktop:pos');
      if (by === 'name') items.sort((a, b) => (a.def.pin ? 1 : b.def.pin ? -1 : a.def.label.localeCompare(b.def.label)));
      if (by === 'type') items.sort((a, b) => (a.def.shortcut === b.def.shortcut ? 0 : a.def.shortcut ? 1 : -1));
      layout();
    }

    function refresh() {
      layer.style.visibility = 'hidden';
      items.forEach((it) => {
        it.el.classList.remove('is-falling');
        it.el.style.transform = '';
      });
      setTimeout(() => (layer.style.visibility = ''), 120);
    }

    function fall() {
      const ah = layer.clientHeight;
      items.forEach((it, i) => {
        const el = it.el;
        const dy = ah - el.offsetTop - el.offsetHeight - 2 - Math.random() * 6;
        const dx = (Math.random() - 0.5) * 50;
        const rot = (Math.random() - 0.5) * 70;
        el.classList.add('is-falling');
        el.style.transitionDelay = i * 40 + 'ms';
        el.style.transform = `translate(${dx}px, ${dy}px) rotate(${rot}deg)`;
      });
      sound.noise({ dur: 0.5, attack: 0.3, gain: 0.05, freq: 300, freqTo: 120 });
      setTimeout(() => {
        sound.noise({ dur: 0.18, gain: 0.25, filter: 'lowpass', freq: 400 });
        sound.tone({ freq: 90, slideTo: 40, dur: 0.3, gain: 0.25 });
      }, 1000);
    }

    // Empty-desktop interactions: deselect, marquee select, context menu.
    layer.addEventListener('pointerdown', (e) => {
      if (e.target !== layer) return;
      closeStartMenu();
      wm.blurAll();
      if (e.button !== 0) return;
      clearSel();
      layer.focus({ preventScroll: true });
      if (e.pointerType !== 'mouse') return;
      const lr = layer.getBoundingClientRect();
      const sx = e.clientX - lr.left;
      const sy = e.clientY - lr.top;
      let box = null;
      layer.setPointerCapture(e.pointerId);
      const move = (ev) => {
        const x = ev.clientX - lr.left;
        const y = ev.clientY - lr.top;
        if (!box) {
          if (Math.hypot(x - sx, y - sy) < 4) return;
          box = h('div', { class: 'marquee' });
          layer.append(box);
        }
        const l = Math.min(sx, x);
        const t = Math.min(sy, y);
        const w = Math.abs(x - sx);
        const ht = Math.abs(y - sy);
        Object.assign(box.style, { left: l + 'px', top: t + 'px', width: w + 'px', height: ht + 'px' });
        items.forEach((it) => {
          const el = it.el;
          const hit = el.offsetLeft < l + w && el.offsetLeft + el.offsetWidth > l && el.offsetTop < t + ht && el.offsetTop + el.offsetHeight > t;
          setSel(it, hit);
        });
      };
      const up = () => {
        layer.removeEventListener('pointermove', move);
        layer.removeEventListener('pointerup', up);
        layer.removeEventListener('pointercancel', up);
        if (box) box.remove();
        const first = [...selected][0];
        if (first) focusItem(first);
      };
      layer.addEventListener('pointermove', move);
      layer.addEventListener('pointerup', up);
      layer.addEventListener('pointercancel', up);
    });

    layer.addEventListener('contextmenu', (e) => {
      if (e.target !== layer) return;
      e.preventDefault();
      clearSel();
      desktopMenu(e.clientX, e.clientY);
    });

    // Long-press on empty desktop for touch users.
    let lp = null;
    layer.addEventListener('pointerdown', (e) => {
      if (e.target !== layer || e.pointerType === 'mouse') return;
      const x = e.clientX;
      const y = e.clientY;
      lp = setTimeout(() => desktopMenu(x, y), 600);
    });
    ['pointerup', 'pointercancel', 'pointermove'].forEach((t) => layer.addEventListener(t, (e) => (t !== 'pointermove' || e.pointerType !== 'mouse') && clearTimeout(lp)));

    // Keyboard: arrows move, Enter opens, Delete, type-ahead by first letter.
    layer.addEventListener('keydown', (e) => {
      if (!items.length) return;
      const cur = items.find((it) => it.el === document.activeElement) || [...selected][0] || items[0];
      const dirs = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
      if (dirs[e.key]) {
        e.preventDefault();
        const [dc, dr] = dirs[e.key];
        let best = null;
        let bestScore = Infinity;
        for (const it of items) {
          if (it === cur) continue;
          const c = it.col - cur.col;
          const r = it.row - cur.row;
          if ((dc && Math.sign(c) !== dc) || (dr && Math.sign(r) !== dr)) continue;
          const score = dc ? Math.abs(c) * 10 + Math.abs(r) * 100 : Math.abs(r) * 10 + Math.abs(c) * 100;
          if (score < bestScore) {
            best = it;
            bestScore = score;
          }
        }
        if (best) select(best, false);
        else if (!selected.has(cur)) select(cur);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        (selected.size ? [...selected] : [cur]).forEach(open);
      } else if (e.key === 'Delete') {
        deleteItems([...selected]);
      } else if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
        e.preventDefault();
        const r = cur.el.getBoundingClientRect();
        if (!selected.has(cur)) select(cur);
        iconMenu(cur, r.left + 20, r.top + 20);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        items.forEach((it) => setSel(it, true));
      } else if (e.key.length === 1 && /[a-z]/i.test(e.key) && !e.ctrlKey && !e.altKey) {
        const start = items.indexOf(cur);
        for (let i = 1; i <= items.length; i++) {
          const it = items[(start + i) % items.length];
          if (it.def.label.toLowerCase().startsWith(e.key.toLowerCase())) {
            select(it);
            break;
          }
        }
      }
    });

    addEventListener('resize', () => session.desktopReady && layout());

    return { render, layout, refresh, fall, refreshIcon, clearSel, focusFirst: () => items[0] && focusItem(items[0]) };
  })();

  function emptyBin() {
    const bin = vfs.resolve('/Recycle Bin');
    if (!bin.children.length) return;
    sound.prefetch('recycle');
    dialog
      .confirm(`Are you sure you want to delete these ${bin.children.length} items?`, { title: 'Confirm Multiple File Delete', icon: 'question' })
      .then((ok) => {
        if (!ok) return;
        vfs.emptyRecycleBin();
        sound.play('recycle');
      });
  }

  bus.on('vfs:change', (node) => {
    if (node === vfs.resolve('/Recycle Bin')) desktop.refreshIcon('recycle');
    if (node === vfs.root && session.desktopReady) desktop.render();
  });

  /* ============================================================ taskbar */

  const taskButtons = new Map();

  function initTaskbar() {
    els.tasks.replaceChildren();
    taskButtons.clear();

    wm.setTaskRectResolver((win) => {
      const b = taskButtons.get(win);
      return b ? b.getBoundingClientRect() : null;
    });

    initTray();
  }

  let shownBeforeDesktop = null;
  function toggleShowDesktop() {
    const visible = wm.list().filter((w) => w.taskbar && w.state !== 'minimized');
    if (visible.length) {
      shownBeforeDesktop = visible;
      visible.forEach((w) => w.minimize());
    } else if (shownBeforeDesktop) {
      shownBeforeDesktop.filter((w) => !w.closed).forEach((w) => w.restore());
      shownBeforeDesktop = null;
    }
  }

  bus.on('win:open', (win) => {
    if (!win.taskbar) return;
    const btn = h(
      'button',
      { class: 'task-btn', type: 'button', title: win.title },
      XP.iconImg(win.icon || 'app-window', 16),
      h('span', null, win.title)
    );
    btn.addEventListener('click', () => {
      if (win.state === 'minimized') win.restore();
      else if (wm.active === win) win.minimize();
      else win.focus();
    });
    btn.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      menu.open(
        [
          { label: 'Restore', disabled: win.state === 'normal', action: () => win.restore() },
          { label: 'Minimize', disabled: win.state === 'minimized' || !win.minimizable, action: () => win.minimize() },
          { label: 'Maximize', disabled: win.state === 'maximized' || !win.maximizable, action: () => win.maximize() },
          '-',
          { label: 'Close', bold: true, action: () => win.close() },
        ],
        { x: e.clientX, y: e.clientY, anchorTop: e.clientY }
      );
    });
    taskButtons.set(win, btn);
    els.tasks.append(btn);
  });

  bus.on('win:title', (win) => {
    const btn = taskButtons.get(win);
    if (!btn) return;
    $('span', btn).textContent = win.title;
    btn.title = win.title;
    $('img', btn).src = XP.icon(win.icon || 'app-window', 16);
  });

  bus.on('win:close', (win) => {
    const btn = taskButtons.get(win);
    if (btn) btn.remove();
    taskButtons.delete(win);
  });

  bus.on('win:focus', (active) => {
    taskButtons.forEach((btn, win) => btn.classList.toggle('is-active', win === active && win.state !== 'minimized'));
  });
  bus.on('win:state', () => bus.emit('win:focus', wm.active));

  // Taskbar background context menu.
  els.taskbar.addEventListener('contextmenu', (e) => {
    if (e.target.closest('.task-btn, .start-button, .tray')) return;
    e.preventDefault();
    menu.open(
      [
        { label: 'Show the Desktop', action: toggleShowDesktop },
        { label: 'Close All Windows', action: () => wm.closeAll() },
        '-',
        { label: 'Lock the Taskbar', checked: true, disabled: true },
        { label: 'Properties', action: () => apps.open('display') },
      ],
      { x: e.clientX, y: e.clientY, anchorTop: e.clientY }
    );
  });

  /* --------------------------------------------------------------- tray */

  let trayReady = false;
  /* ======================================================== full screen */

  /**
   * Full screen, like Internet Explorer's View > Full Screen (F11) on XP: the
   * browser's tabs and address bar go away and the desktop fills the screen.
   * Offered by a tray icon and the welcome balloon; Esc leaves it. Hidden where
   * the browser doesn't allow it (Safari on iPhone).
   */
  const fullscreen = (() => {
    const root = document.documentElement;
    const supported = !!(document.fullscreenEnabled || document.webkitFullscreenEnabled);
    const active = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
    const call = (fn, ctx, ...args) => {
      try {
        const p = fn && fn.apply(ctx, args);
        if (p && p.catch) p.catch(() => {});
      } catch {
        /* refused (no click to allow it, or blocked by the browser) */
      }
    };
    const enter = () => call(root.requestFullscreen || root.webkitRequestFullscreen, root, { navigationUI: 'hide' });
    const exit = () => call(document.exitFullscreen || document.webkitExitFullscreen, document);
    for (const type of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(type, () => bus.emit('fullscreen', active()));
    return { supported, active, enter, toggle: () => (active() ? exit() : enter()) };
  })();

  const trayButtons = {};

  function initTray() {
    if (trayReady) return; // the tray survives log off / log on
    trayReady = true;

    if (fullscreen.supported) {
      const fsBtn = (trayButtons.fullscreen = h('button', { class: 'tray__icon', type: 'button' }, h('img', { alt: '' })));
      const updateFs = () => {
        const on = fullscreen.active();
        $('img', fsBtn).src = XP.icon(on ? 'assets/icons/fullscreen-exit.svg' : 'assets/icons/fullscreen.svg', 16);
        fsBtn.title = on ? 'Exit Full Screen (Esc)' : 'Full Screen (F11)';
        fsBtn.setAttribute('aria-label', fsBtn.title);
        fsBtn.setAttribute('aria-pressed', String(on));
      };
      updateFs();
      bus.on('fullscreen', updateFs);
      fsBtn.addEventListener('click', fullscreen.toggle);
    }

    const volBtn = h('button', { class: 'tray__icon', type: 'button' }, h('img', { alt: '' }));
    const updateVol = () => {
      $('img', volBtn).src = XP.icon(sound.muted ? 'mute' : 'volume', 16);
      volBtn.title = sound.muted ? 'Volume (muted)' : `Volume: ${Math.round(sound.volume * 100)}%`;
      volBtn.setAttribute('aria-label', volBtn.title);
    };
    updateVol();
    bus.on('sound:change', updateVol);
    volBtn.addEventListener('click', () => volumePopup(volBtn));
    volBtn.addEventListener('dblclick', () => apps.open('sounds'));

    const eggBtn = (trayButtons.secrets = h('button', { class: 'tray__icon', type: 'button' }, XP.iconImg('tip', 16)));
    const updateEggs = () => {
      eggBtn.title = `Secrets found: ${eggs.count()} of ${eggs.total()}`;
      eggBtn.setAttribute('aria-label', eggBtn.title);
    };
    updateEggs();
    bus.on('egg', updateEggs);
    eggBtn.addEventListener('click', () => apps.open('help', { page: 'secrets' }));

    els.trayIcons.replaceChildren(...[trayButtons.fullscreen, eggBtn, volBtn].filter(Boolean));
    els.clock.addEventListener('dblclick', () => apps.open('datetime'));
    tickClock();
  }

  function tickClock() {
    const now = new Date();
    els.clock.textContent = util.formatTime(now);
    els.clock.title = util.formatLongDate(now);
    clearTimeout(tickClock.t);
    tickClock.t = setTimeout(tickClock, 60000 - (now.getSeconds() * 1000 + now.getMilliseconds()) + 50);
  }

  let volPop = null;
  function volumePopup(anchor) {
    if (volPop) {
      volPop.remove();
      volPop = null;
      return;
    }
    const range = h('input', { class: 'xp-range', type: 'range', min: '0', max: '100', value: String(Math.round(sound.volume * 100)), 'aria-label': 'Volume' });
    const mute = h('input', { class: 'xp-check', type: 'checkbox', id: 'vol-mute' });
    mute.checked = sound.muted;
    range.addEventListener('input', () => sound.setVolume(range.value / 100));
    range.addEventListener('change', () => sound.play('ding'));
    mute.addEventListener('change', () => sound.setMuted(mute.checked));
    volPop = h('div', { class: 'volume-pop', role: 'dialog', 'aria-label': 'Volume' }, h('span', null, 'Volume'), range, h('label', { class: 'xp-field', for: 'vol-mute' }, mute, 'Mute'));
    document.body.append(volPop);
    const r = anchor.getBoundingClientRect();
    volPop.style.left = clamp(r.left + r.width / 2 - volPop.offsetWidth / 2, 4, innerWidth - volPop.offsetWidth - 4) + 'px';
    volPop.style.top = r.top - volPop.offsetHeight - 4 + 'px';
    range.focus();
    const close = (e) => {
      if (volPop && (volPop.contains(e.target) || anchor.contains(e.target))) return;
      if (volPop) volPop.remove();
      volPop = null;
      document.removeEventListener('pointerdown', close, true);
    };
    document.addEventListener('pointerdown', close, true);
    volPop.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        volPop.remove();
        volPop = null;
        anchor.focus();
      }
    });
  }

  /* ========================================================= start menu */

  const ALL_PROGRAMS = () => [
    {
      label: 'Accessories',
      icon: 'program-group',
      items: [
        { label: 'Calculator', icon: 'calculator', action: () => apps.open('calc') },
        { label: 'Command Prompt', icon: 'cmd', action: () => apps.open('cmd') },
        { label: 'Notepad', icon: 'notepad', action: () => apps.open('notepad') },
        { label: 'Windows Explorer', icon: 'explorer', action: () => launch('/My Computer') },
      ],
    },
    {
      label: 'Games',
      icon: 'program-group',
      items: [
        { label: 'Minefield', icon: 'assets/icons/minefield.svg', action: () => apps.open('minefield') },
        { label: 'Snake', icon: 'assets/icons/snake.svg', action: () => apps.open('snake') },
      ],
    },
    {
      label: 'Portfolio',
      icon: 'program-group',
      items: [
        { label: 'About Me', icon: 'speech', action: () => apps.open('about') },
        { label: 'My Projects', icon: 'folder', action: () => launch('/My Projects') },
        { label: 'My Skills', icon: 'change-programs', action: () => apps.open('programs') },
        { label: 'Resume.pdf', icon: 'assets/icons/pdf.svg', action: () => apps.open('resume') },
        { label: 'Contact Me', icon: 'outlook', action: () => apps.open('mail') },
      ],
    },
    { label: 'Startup', icon: 'program-group', items: [{ label: '(Empty)', disabled: true }] },
  ];

  function startModel() {
    return {
      pinned: [
        { title: 'About Me', sub: ME.name, icon: 'speech', run: () => apps.open('about') },
        { title: 'Contact Me', sub: 'E-mail, phone and profiles', icon: 'outlook', run: () => apps.open('mail') },
      ],
      recent: [
        { title: 'My Projects', icon: 'folder', run: () => launch('/My Projects') },
        { title: 'My Skills', icon: 'change-programs', run: () => apps.open('programs') },
        { title: 'Resume.pdf', icon: 'assets/icons/pdf.svg', run: () => apps.open('resume') },
        { title: 'Snake', icon: 'assets/icons/snake.svg', run: () => apps.open('snake') },
        { title: 'Minefield', icon: 'assets/icons/minefield.svg', run: () => apps.open('minefield') },
        { title: 'Command Prompt', icon: 'cmd', run: () => apps.open('cmd') },
      ],
      right: [
        { title: 'My Computer', icon: 'my-computer', bold: true, run: () => launch('/My Computer') },
        { title: 'My Projects', icon: 'folder', bold: true, run: () => launch('/My Projects') },
        '-',
        { title: 'Control Panel', icon: 'control-panel', run: () => launch('/My Computer/Control Panel') },
        '-',
        { title: 'Help and Support', icon: 'help', run: () => apps.open('help') },
        { title: 'Run...', icon: 'run', run: () => apps.open('run') },
      ],
    };
  }

  function avatarSrc() {
    return store.get('avatarAlt', false) ? ME.avatarAlt : ME.avatar;
  }

  function buildStartMenu() {
    const m = startModel();
    const sm = els.startMenu;
    sm.replaceChildren();

    const item = (it, extraClass = '') => {
      if (it === '-') return h('div', { class: 'sm-sep', role: 'separator' });
      const btn = h(
        'button',
        { class: `sm-item ${extraClass} ${it.bold ? 'is-bold' : ''}`.trim(), type: 'button', role: 'menuitem', 'aria-haspopup': it.sub ? 'menu' : null },
        XP.iconImg(it.icon, 32),
        h('span', { class: 'sm-item__text' }, h('span', { class: 'sm-item__title' }, it.title), it.sub && typeof it.sub === 'string' ? h('span', { class: 'sm-item__sub' }, it.sub) : null),
        typeof it.sub === 'function' ? h('span', { class: 'sm-item__arrow' }) : null
      );
      if (typeof it.sub === 'function') {
        const openSub = () => {
          const r = btn.getBoundingClientRect();
          btn.classList.add('is-open');
          menu.open(it.sub(), { x: r.right - 2, y: r.top, anchor: btn, variant: 'start', focusFirst: true, onClose: () => btn.classList.remove('is-open') });
        };
        btn.addEventListener('click', openSub);
        btn.addEventListener('pointerenter', () => {
          clearTimeout(btn._t);
          btn._t = setTimeout(openSub, 350);
        });
        btn.addEventListener('pointerleave', () => clearTimeout(btn._t));
        btn.addEventListener('keydown', (e) => e.key === 'ArrowRight' && (e.preventDefault(), openSub()));
      } else {
        btn.addEventListener('click', () => {
          closeStartMenu();
          util.busy(300);
          it.run();
        });
      }
      return btn;
    };

    const avatar = h('button', { class: 'sm-avatar', type: 'button', title: 'Change picture', 'aria-label': 'Account picture' }, h('img', { src: avatarSrc(), alt: '' }));
    avatar.addEventListener('click', () => {
      const alt = !store.get('avatarAlt', false);
      store.set('avatarAlt', alt);
      $('img', avatar).src = avatarSrc();
      sound.play(alt ? 'warning' : 'ding');
      eggs.found('cat');
    });

    const allBtn = h('button', { class: 'sm-item sm-all', type: 'button', role: 'menuitem', 'aria-haspopup': 'menu' }, 'All Programs');
    const openAll = () => {
      const r = allBtn.getBoundingClientRect();
      allBtn.classList.add('is-open');
      menu.open(ALL_PROGRAMS(), { x: r.right - 4, y: Math.max(0, r.bottom - 30), anchor: allBtn, anchorTop: r.bottom, variant: 'start', focusFirst: true, onClose: () => allBtn.classList.remove('is-open') });
    };
    allBtn.addEventListener('click', openAll);
    allBtn.addEventListener('pointerenter', () => {
      clearTimeout(allBtn._t);
      allBtn._t = setTimeout(openAll, 350);
    });
    allBtn.addEventListener('pointerleave', () => clearTimeout(allBtn._t));
    allBtn.addEventListener('keydown', (e) => e.key === 'ArrowRight' && (e.preventDefault(), openAll()));

    const footBtn = (icon, label, action) =>
      h('button', { class: 'sm-foot__btn', type: 'button', onClick: () => (closeStartMenu(), action()) }, XP.iconImg(icon, 24), h('span', null, label));

    sm.append(
      h('div', { class: 'sm-head' }, avatar, h('span', { class: 'sm-name' }, ME.name)),
      h(
        'div',
        { class: 'sm-body' },
        h('div', { class: 'sm-col sm-col--left' }, m.pinned.map((it) => item(it, 'is-pinned')), h('div', { class: 'sm-sep' }), m.recent.map((it) => item(it)), h('div', { class: 'sm-spacer' }), h('div', { class: 'sm-sep' }), allBtn),
        h('div', { class: 'sm-col sm-col--right' }, m.right.map((it) => item(it)))
      ),
      h('div', { class: 'sm-foot' }, footBtn('logoff', 'Log Off', logoffDialog), footBtn('power', 'Turn Off Computer', shutdownDialog))
    );
  }

  function openStartMenu(viaKeyboard) {
    buildStartMenu();
    els.startMenu.hidden = false;
    els.startBtn.setAttribute('aria-expanded', 'true');
    const first = els.startMenu.querySelector('.sm-item');
    if (viaKeyboard && first) first.focus();
    else els.startMenu.querySelector('.sm-head').setAttribute('tabindex', '-1');
  }

  function closeStartMenu() {
    if (els.startMenu.hidden) return;
    els.startMenu.hidden = true;
    els.startBtn.setAttribute('aria-expanded', 'false');
    menu.close();
  }

  els.startBtn.addEventListener('click', (e) => {
    if (els.startMenu.hidden) openStartMenu(e.detail === 0);
    else closeStartMenu();
  });

  document.addEventListener(
    'pointerdown',
    (e) => {
      if (els.startMenu.hidden) return;
      if (els.startMenu.contains(e.target) || els.startBtn.contains(e.target) || e.target.closest('.xp-menu')) return;
      closeStartMenu();
    },
    true
  );

  els.startMenu.addEventListener('keydown', (e) => {
    const all = [...els.startMenu.querySelectorAll('.sm-item, .sm-foot__btn')];
    const i = all.indexOf(document.activeElement);
    if (e.key === 'Escape') {
      e.preventDefault();
      closeStartMenu();
      els.startBtn.focus();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const next = all[(i + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length];
      next && next.focus();
    } else if (e.key === 'ArrowLeft' || (e.key === 'ArrowRight' && !document.activeElement.getAttribute('aria-haspopup'))) {
      const leftCol = els.startMenu.querySelector('.sm-col--left');
      const target = leftCol.contains(document.activeElement)
        ? els.startMenu.querySelector('.sm-col--right .sm-item')
        : leftCol.querySelector('.sm-item');
      if (target) {
        e.preventDefault();
        target.focus();
      }
    }
  });

  /* ============================================================== power */

  function powerDialog(title, choices) {
    balloon.close();
    closeStartMenu();
    menu.close();
    els.desktop.classList.add('is-grayscale');
    const close = () => {
      overlay.remove();
      els.desktop.classList.remove('is-grayscale');
      document.removeEventListener('keydown', onKey, true);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        close();
      }
    };
    const btns = choices.map((c) =>
      h(
        'button',
        {
          class: 'power-choice',
          type: 'button',
          onClick: () => {
            close();
            if (c.keepGray) els.desktop.classList.add('is-grayscale');
            c.action();
          },
        },
        XP.iconImg(c.icon, 34),
        h('span', null, c.label)
      )
    );
    const cancel = h('button', { class: 'xp-button', type: 'button', onClick: close }, 'Cancel');
    const overlay = h(
      'div',
      { class: 'power-overlay' },
      h(
        'div',
        { class: 'power-dialog', role: 'dialog', 'aria-label': title },
        h('div', { class: 'power-dialog__head' }, h('h2', null, title), h('img', { src: 'assets/img/logo-48.webp', alt: '' })),
        h('div', { class: 'power-dialog__body' }, btns),
        h('div', { class: 'power-dialog__foot' }, cancel)
      )
    );
    document.body.append(overlay);
    document.addEventListener('keydown', onKey, true);
    overlay.addEventListener('pointerdown', (e) => e.target === overlay && close());
    (btns[choices.findIndex((c) => c.primary)] || btns[0]).focus();
  }

  function shutdownDialog() {
    sound.prefetch('shutdown');
    powerDialog('Turn off computer', [
      { label: 'Stand By', icon: 'standby', action: standBy },
      { label: 'Turn Off', icon: 'power', primary: true, keepGray: true, action: () => turnOff() },
      { label: 'Restart', icon: 'restart', keepGray: true, action: () => turnOff({ restart: true }) },
    ]);
  }

  function logoffDialog() {
    sound.prefetch('logoff');
    powerDialog('Log Off Windows', [
      { label: 'Switch User', icon: 'switch-user', keepGray: true, action: switchUser },
      { label: 'Log Off', icon: 'logoff', primary: true, keepGray: true, action: logOff },
    ]);
  }

  function leaveDesktop() {
    balloon.close();
    els.desktop.hidden = true;
    els.desktop.classList.remove('is-grayscale');
    closeStartMenu();
    stopScreensaver();
  }

  async function switchUser() {
    await sleep(300);
    leaveDesktop();
    showWelcome();
  }

  /**
   * An exit sound, prepared so it can start in the same frame as its screen
   * change. It was fetched when the dialog opened, so this normally doesn't
   * wait at all; if it isn't ready within a second, the exit goes ahead
   * silently rather than out of sync. start() returns when the sound will
   * have finished (ms timestamp, 0 if silent).
   */
  async function exitSound(name) {
    const ok = sound.canPlay() && (await sound.ready(name, 1000));
    return {
      start() {
        if (!ok) return 0;
        sound.play(name);
        return performance.now() + sound.duration(name) * 1000;
      },
    };
  }
  const untilAtLeast = (ms, end) => sleep(Math.max(ms, end + 150 - performance.now()));

  async function logOff() {
    const exit = await exitSound('logoff');
    await sleep(500);
    const soundEnds = exit.start();
    leaveDesktop();
    els.welcome.hidden = false;
    welcomeMessage('Logging off...', true);
    await sleep(900);
    welcomeMessage('Saving your settings...', true);
    wm.closeAll();
    session.desktopReady = false;
    session.user = null;
    await untilAtLeast(900, soundEnds); // the Welcome screen returns once the sound has finished
    showWelcome();
  }

  async function turnOff({ restart = false, fromWelcome = false } = {}) {
    const exit = await exitSound('shutdown');
    await sleep(fromWelcome ? 100 : 600);
    const soundEnds = exit.start();
    leaveDesktop();
    els.welcome.hidden = false;
    welcomeMessage('Saving your settings...', true);
    wm.closeAll();
    session.desktopReady = false;
    session.user = null;
    await sleep(1100);
    welcomeMessage('Windows is shutting down...', true);
    await untilAtLeast(1300, soundEnds); // like XP, the screen goes dark once the sound has finished
    els.welcome.hidden = true;
    welcomeMessage(null);
    if (restart) {
      await sleep(600);
      sessionStorage.removeItem('xp:booted');
      session.loggedOnBefore = false;
      boot();
    } else showPowerOff();
  }

  /** After Turn Off: the same power button as at the start. */
  async function showPowerOff() {
    await powerOn();
    sessionStorage.removeItem('xp:booted');
    session.loggedOnBefore = false;
    boot();
  }

  function standBy() {
    sound.prefetch('plugIn');
    els.desktop.classList.remove('is-grayscale');
    const screen = h('div', { class: 'standby', 'aria-label': 'Stand by. Press any key to wake.' });
    document.body.append(screen);
    const wake = () => {
      screen.remove();
      removeEventListener('keydown', wake, true);
      sound.play('plugIn');
    };
    setTimeout(() => {
      screen.addEventListener('pointerdown', wake);
      addEventListener('keydown', wake, true);
    }, 700);
  }

  /* ================================================================ BSOD */

  function bsod() {
    balloon.close();
    sound.play('error');
    menu.close();
    closeStartMenu();
    stopScreensaver();
    const code = '0x000000F4';
    const text = [
      'A problem has been detected and Windows has been shut down to prevent damage',
      'to your computer.',
      '',
      'CRITICAL_OBJECT_TERMINATION',
      '',
      "If this is the first time you've seen this Stop error screen,",
      "restart your computer. If this screen appears again, follow",
      'these steps:',
      '',
      'Check to make sure any new hardware or software is properly installed.',
      'If this is a new installation, ask your hardware or software manufacturer',
      'for any Windows updates you might need.',
      '',
      'If problems continue, disable or remove any newly installed hardware',
      'or software. Disable BIOS memory options such as caching or shadowing.',
      'If you need to use Safe Mode to remove or disable components, restart',
      'your computer, press F8 to select Advanced Startup Options, and then',
      'select Safe Mode.',
      '',
      'Technical information:',
      '',
      `*** STOP: ${code} (0x84B8D020, 0x00000002, 0x00000000, 0x00000000)`,
      '',
      '',
      'Beginning dump of physical memory',
      'Physical memory dump complete.',
      'Contact your system administrator or technical support group for further',
      'assistance.',
    ].join('\n');
    const screen = h('div', { class: 'bsod', role: 'alert' }, text);
    document.body.append(screen);
    session.pendingEgg = 'bsod';
    const restart = () => {
      screen.remove();
      removeEventListener('keydown', restart, true);
      wm.closeAll();
      session.desktopReady = false;
      session.user = null;
      els.desktop.hidden = true;
      sessionStorage.removeItem('xp:booted');
      session.loggedOnBefore = false;
      boot();
    };
    setTimeout(() => {
      addEventListener('keydown', restart, true);
      screen.addEventListener('pointerdown', restart);
    }, 1200);
  }

  function regedit() {
    eggs.found('regedit');
    return dialog.message({ title: 'Registry Editor', text: 'Registry editing has been disabled by your administrator.', icon: 'error' });
  }

  /* ========================================================= screensaver */

  const SAVERS = {
    logo: 'Windows XP',
    starfield: 'Starfield',
    mystify: 'Mystify',
    marquee: 'Marquee',
  };

  /** Draw a screen saver into a canvas. Returns a stop function. */
  function renderSaver(canvas, mode) {
    const ctx = canvas.getContext('2d');
    let raf = 0;
    let running = true;
    const fit = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.max(1, canvas.clientWidth * dpr);
      canvas.height = Math.max(1, canvas.clientHeight * dpr);
    };
    fit();
    const W = () => canvas.width;
    const H = () => canvas.height;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W(), H());
    let step;

    if (mode === 'starfield') {
      const stars = Array.from({ length: 260 }, () => ({ x: (Math.random() - 0.5) * 2, y: (Math.random() - 0.5) * 2, z: Math.random() }));
      step = () => {
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, W(), H());
        const cx = W() / 2;
        const cy = H() / 2;
        for (const s of stars) {
          s.z -= 0.006;
          if (s.z <= 0.01) {
            s.x = (Math.random() - 0.5) * 2;
            s.y = (Math.random() - 0.5) * 2;
            s.z = 1;
          }
          const k = 0.5 / s.z;
          const x = cx + s.x * k * cx;
          const y = cy + s.y * k * cy;
          const r = Math.max(0.4, (1 - s.z) * 2.6) * (W() / 1400 + 0.5);
          const c = Math.floor(155 + (1 - s.z) * 100);
          ctx.fillStyle = `rgb(${c},${c},${c})`;
          ctx.fillRect(x, y, r, r);
        }
      };
    } else if (mode === 'mystify') {
      const mk = () => Array.from({ length: 4 }, () => ({ x: Math.random() * W(), y: Math.random() * H(), vx: (Math.random() * 2 + 1) * (Math.random() < 0.5 ? -1 : 1), vy: (Math.random() * 2 + 1) * (Math.random() < 0.5 ? -1 : 1) }));
      const shapes = [mk(), mk()];
      let hue = 200;
      step = () => {
        ctx.fillStyle = 'rgba(0,0,0,0.07)';
        ctx.fillRect(0, 0, W(), H());
        hue = (hue + 0.4) % 360;
        const sp = W() / 500;
        shapes.forEach((pts, si) => {
          pts.forEach((p) => {
            p.x += p.vx * sp;
            p.y += p.vy * sp;
            if (p.x < 0 || p.x > W()) p.vx *= -1;
            if (p.y < 0 || p.y > H()) p.vy *= -1;
          });
          ctx.strokeStyle = `hsl(${(hue + si * 140) % 360}, 90%, 60%)`;
          ctx.lineWidth = Math.max(1, W() / 900);
          ctx.beginPath();
          pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
          ctx.closePath();
          ctx.stroke();
        });
      };
    } else if (mode === 'marquee') {
      const text = `${ME.fullName} · ${ME.role} · ${ME.status} · ${ME.email}`;
      let x = W();
      let y = H() / 2;
      step = () => {
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, W(), H());
        const size = Math.max(14, H() / 9);
        ctx.font = `bold ${size}px Tahoma, Verdana, sans-serif`;
        ctx.fillStyle = '#7ab4ff';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, x, y);
        x -= W() / 380;
        if (x < -ctx.measureText(text).width) {
          x = W();
          y = size + Math.random() * (H() - size * 2);
        }
      };
    } else {
      const logo = new Image();
      logo.src = 'assets/img/logo.webp';
      let t = 0;
      let px = Math.random();
      let py = Math.random();
      step = () => {
        t += 1 / 60;
        const cycle = 7;
        const phase = t % cycle;
        if (phase < 1 / 60) {
          px = 0.1 + Math.random() * 0.6;
          py = 0.1 + Math.random() * 0.6;
        }
        const alpha = phase < 1 ? phase : phase > cycle - 1 ? cycle - phase : 1;
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, W(), H());
        const s = Math.max(30, Math.min(W(), H()) / 7);
        const x = px * W();
        const y = py * H();
        ctx.globalAlpha = Math.max(0, alpha);
        if (logo.complete) ctx.drawImage(logo, x, y, s, s);
        ctx.font = `bold ${s * 0.55}px Arial, sans-serif`;
        ctx.fillStyle = '#fff';
        ctx.textBaseline = 'middle';
        ctx.fillText('Windows', x + s * 1.1, y + s * 0.55);
        const w = ctx.measureText('Windows').width;
        ctx.font = `italic bold ${s * 0.3}px Arial, sans-serif`;
        ctx.fillStyle = '#f7931e';
        ctx.fillText('xp', x + s * 1.15 + w, y + s * 0.3);
        ctx.globalAlpha = 1;
      };
    }

    const loop = () => {
      if (!running) return;
      step();
      raf = requestAnimationFrame(loop);
    };
    loop();
    const onResize = () => fit();
    addEventListener('resize', onResize);
    return () => {
      running = false;
      cancelAnimationFrame(raf);
      removeEventListener('resize', onResize);
    };
  }

  let saver = null;
  let lastInput = Date.now();

  function startScreensaver(mode, { preview = false } = {}) {
    balloon.close();
    if (saver) return;
    const cfg = store.get('screensaver', { mode: 'logo', wait: 2 });
    mode = mode || cfg.mode;
    if (mode === 'none') return;
    const canvas = h('canvas');
    const el = h('div', { class: 'screensaver', 'aria-hidden': 'true' }, canvas);
    document.body.append(el);
    const stop = renderSaver(canvas, mode);
    const started = Date.now();
    let origin = null;
    const end = (e) => {
      if (Date.now() - started < 400) return;
      if (e && e.type === 'pointermove') {
        if (!origin) origin = [e.clientX, e.clientY];
        if (Math.hypot(e.clientX - origin[0], e.clientY - origin[1]) < 8) return;
      }
      stopScreensaver();
    };
    saver = { el, stop, end };
    ['pointermove', 'pointerdown', 'keydown', 'wheel'].forEach((t) => addEventListener(t, end, true));
    if (!preview) eggs.found('screensaver');
  }

  function stopScreensaver() {
    if (!saver) return;
    saver.stop();
    saver.el.remove();
    ['pointermove', 'pointerdown', 'keydown', 'wheel'].forEach((t) => removeEventListener(t, saver.end, true));
    saver = null;
    lastInput = Date.now();
  }

  ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart'].forEach((t) => addEventListener(t, () => (lastInput = Date.now()), { passive: true, capture: true }));
  setInterval(() => {
    if (saver || !session.desktopReady || els.desktop.hidden || document.hidden) return;
    const cfg = store.get('screensaver', { mode: 'logo', wait: 2 });
    if (cfg.mode !== 'none' && Date.now() - lastInput > cfg.wait * 60000) startScreensaver(cfg.mode);
  }, 5000);

  /* ==================================================== global keyboard */

  const KONAMI = ['arrowup', 'arrowup', 'arrowdown', 'arrowdown', 'arrowleft', 'arrowright', 'arrowleft', 'arrowright', 'b', 'a'];
  let keyTrail = [];
  let typed = '';

  document.addEventListener('keydown', (e) => {
    if (!session.desktopReady || els.desktop.hidden) return;
    const t = e.target;
    if (t instanceof Element && (t.matches('input, textarea, [contenteditable="true"]') || t.closest('.cmd'))) return;
    const k = e.key.toLowerCase();
    keyTrail = keyTrail.concat(k).slice(-KONAMI.length);
    if (keyTrail.join() === KONAMI.join()) {
      keyTrail = [];
      desktop.fall();
      eggs.found('konami');
    }
    if (!wm.active && k.length === 1) {
      typed = (typed + k).slice(-8);
      if (typed.endsWith('hire')) {
        typed = '';
        eggs.found('hire');
        apps.open('mail', { subject: "Let's work together", body: `Hi ${ME.firstName},\n\nI came across your portfolio and would love to talk about an opportunity.\n\n` });
      }
    }
    if (e.key === 'F5' && !wm.active) {
      e.preventDefault();
      desktop.refresh();
    }
  });

  // Keep the browser's own context menu out of the way, except where it helps (text, links).
  document.addEventListener('contextmenu', (e) => {
    if (!e.target.closest('input, textarea, [contenteditable="true"], .selectable, a[href]')) e.preventDefault();
  });

  /* ======================================================= show desktop */

  /**
   * Draw the desktop. With `curtain`, the "welcome" screen stays on top while it
   * renders, and revealDesktop() shows it once it's ready.
   */
  function showDesktop(fresh, curtain = false) {
    hideAllScreens(curtain);
    applyWallpaper();
    els.desktop.hidden = false;
    els.desktop.classList.remove('is-grayscale');
    if (fresh || !session.desktopReady) {
      initTaskbar();
      desktop.render();
    } else {
      desktop.layout();
    }
    session.desktopReady = true;
    desktop.focusFirst();
    lastInput = Date.now();
    // A first visit opens About Me. Behind the curtain it opens straight away
    // (silently, since the log-on chime is playing); otherwise once the desktop has
    // faded in and the browser is idle, so it never stutters.
    if (fresh && !params.get('open') && !store.get('visited', false)) {
      store.set('visited', true);
      if (curtain) apps.open('about', { silent: true });
      else {
        const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 1));
        setTimeout(() => idle(() => apps.open('about'), { timeout: 600 }), 500);
      }
    }
    if (!curtain) revealDesktop(fresh);
  }

  function revealDesktop(fresh) {
    if (!reducedMotion()) {
      els.desktop.classList.add('is-entering');
      setTimeout(() => els.desktop.classList.remove('is-entering'), 500);
    }
    sound.prefetchLater();
    if (fresh) afterLogon();
  }

  function afterLogon() {
    // ?open= only opens this portfolio's own windows and folders, never a web
    // address, so nobody can craft a link that uses this site to send visitors elsewhere.
    const open = params.get('open');
    if (open) {
      params.delete('open');
      if (!/^[a-z][a-z0-9+.-]*:/i.test(open)) setTimeout(() => launch(open), 300);
    }

    const egg = session.pendingEgg;
    session.pendingEgg = null;
    setTimeout(() => {
      if (egg) eggs.found(egg);
      else if (!sessionStorage.getItem('xp:welcomed')) {
        sessionStorage.setItem('xp:welcomed', '1');
        welcomeBalloons();
      }
    }, 1600);
  }

  /**
   * The first balloons of a visit, each pointing at the tray icon it belongs
   * to: the welcome (with full screen, where the browser allows it), then the
   * hidden secrets.
   */
  function welcomeBalloons() {
    const verb = isTouch() ? 'Tap' : 'Click';
    const howTo = isTouch() ? 'Tap an icon on the desktop to open it, or tap start.' : 'Double-click an icon on the desktop to open it, or click start.';
    const title = `Welcome to ${ME.fullName}'s portfolio`;
    const secretsText = `${eggs.total()} secrets are hidden on this computer. ${verb} here to see them.`;
    const showSecrets = () => apps.open('help', { page: 'secrets' });

    if (!fullscreen.supported || fullscreen.active()) {
      balloon({ title, text: `${howTo} ${secretsText}`, icon: 'info', timeout: 12000, anchor: trayButtons.secrets, onClick: showSecrets });
      return;
    }
    let off = () => {};
    const offer = balloon({
      title,
      text: `${howTo} ${verb} here to view it in full screen.`,
      icon: 'info',
      timeout: 12000,
      anchor: trayButtons.fullscreen,
      onClick: fullscreen.enter,
      onClose: () => {
        off();
        // After the screen has settled (entering full screen resizes everything).
        setTimeout(() => {
          if (session.desktopReady && !els.desktop.hidden) balloon({ title: 'Hidden secrets', text: secretsText, icon: 'tip', timeout: 10000, anchor: trayButtons.secrets, onClick: showSecrets });
        }, 1200);
      },
    });
    off = bus.on('fullscreen', () => offer.close()); // entered from the tray icon instead
  }

  /* ====================================================== back / forward */

  /**
   * Browser Back (the mouse back button, a touchpad swipe, Alt+← or the
   * browser's own button) steps back through the portfolio instead of leaving
   * it. Every window the visitor opens and every folder they move to in
   * Explorer adds one history entry; Back undoes the latest one (Explorer goes
   * to the previous folder, other windows close in reverse order). Once there
   * is nothing left to go back from, Back leaves the site as usual.
   */
  const backNav = (() => {
    const SID = Math.random().toString(36).slice(2); // entries from an earlier page load are stale
    const steps = []; // steps[i] created history entry i + 1
    let index = 0;
    history.replaceState({ xp: 0, sid: SID }, '');

    /** Record a step. Only user-initiated steps count: browsers skip entries pushed without a click. */
    function push(step) {
      if (navigator.userActivation && !navigator.userActivation.isActive) return;
      steps.length = index;
      steps.push(step);
      index++;
      history.pushState({ xp: index, sid: SID }, '');
    }

    /** Undo one step. Returns true if something visibly changed. */
    function undo(step) {
      if (!step || step.win.closed) return false;
      if (step.type === 'open') {
        step.win.close();
        return true;
      }
      if (step.type === 'nav' && step.win.explorer) return step.win.explorer.backTo(step.from);
      return false;
    }

    addEventListener('popstate', (e) => {
      const st = e.state;
      if (!st || st.sid !== SID) {
        // An entry from before this page load: nothing of ours to undo here.
        if (st && typeof st.xp === 'number' && st.xp > 0) history.back();
        return;
      }
      if (st.xp > index) {
        index = st.xp; // Forward: keep in sync, don't reopen anything.
        return;
      }
      menu.close();
      closeStartMenu();
      let acted = false;
      while (index > st.xp) acted = undo(steps[--index]) || acted;
      // Nothing visible happened (that window was already closed): take the next step back.
      if (!acted) history.back();
    });

    // App windows the visitor opens are steps; dialogs and message boxes aren't.
    bus.on('win:open', (win) => win.taskbar && push({ type: 'open', win }));

    return { push };
  })();

  /* ================================================================ API */

  XP.shell = {
    launch,
    openNode,
    openUrl,
    downloadResume,
    bsod,
    regedit,
    emptyBin,
    logoffDialog,
    shutdownDialog,
    applyWallpaper,
    wallpaperUrl,
    setScheme,
    screensaver: { modes: SAVERS, start: startScreensaver, stop: stopScreensaver, render: renderSaver },
    refreshDesktop: () => desktop.refresh(),
    user: () => session.user,
    avatarSrc,
    closeStartMenu,
    backNav,
  };
  XP.open = launch;

  /* ============================================================== start */

  /**
   * The windows and their styles (apps.js / apps.css) are only needed after log
   * on, so they download in the background while the boot and Welcome screens
   * are showing instead of delaying them.
   */
  let appsLoading = null;
  function desktopApps() {
    if (!appsLoading) {
      appsLoading = Promise.all([util.loadCSS('css/apps.css'), util.loadScript('js/apps.js')]).catch((err) => {
        appsLoading = null; // allow a retry on the next log on
        throw err;
      });
    }
    return appsLoading;
  }

  /**
   * The built site (npm run build) ships a service worker that keeps the desktop
   * in the visitor's own cache, so repeat visits start instantly and work
   * offline. It's registered once the page has loaded and the browser is idle,
   * so it never slows down the first visit.
   */
  function registerServiceWorker() {
    if (!self.XP_BUILD || !('serviceWorker' in navigator) || !window.isSecureContext) return;
    const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 1000));
    const go = () =>
      idle(
        async () => {
          try {
            const first = !navigator.serviceWorker.controller;
            await navigator.serviceWorker.register('sw.js');
            if (!first) return;
            // Keep what this first visit already downloaded (copied from the HTTP cache, not downloaded again).
            const reg = await navigator.serviceWorker.ready;
            const urls = performance.getEntriesByType('resource').map((r) => r.name);
            if (reg.active) reg.active.postMessage({ type: 'keep', urls });
          } catch {
            /* unavailable (e.g. some private modes): the site works the same without it */
          }
        },
        { timeout: 4000 }
      );
    if (document.readyState === 'complete') go();
    else addEventListener('load', go, { once: true });
  }

  /**
   * The power button shown after Turn Off. A click or tap anywhere, Enter or
   * Space starts the computer again (Escape doesn't count as a click for
   * browsers' sound rules, so it's ignored).
   */
  function powerOn() {
    return new Promise((resolve) => {
      const screen = els.power;
      const btn = $('#power-btn');
      screen.hidden = false;
      const go = (e) => {
        if (e.type === 'keydown' && (e.repeat || ['Shift', 'Control', 'Alt', 'Meta', 'Tab', 'Escape', 'CapsLock'].includes(e.key))) return;
        e.preventDefault();
        screen.removeEventListener('click', go);
        removeEventListener('keydown', go);
        sound.unlock(); // inside the click itself: audio is allowed from here on
        screen.hidden = true;
        resolve();
      };
      screen.addEventListener('click', go);
      addEventListener('keydown', go);
      btn.focus({ preventScroll: true });
    });
  }

  async function start() {
    sound.probeAutoplay(); // may the startup sound play without a click? (answer ready long before "welcome")
    registerServiceWorker();
    desktopApps().catch(() => {});
    sound.prefetchCommon(); // low priority, behind the code: ready long before the first click
    if (params.get('boot') === '0') {
      hideAllScreens();
      els.power.hidden = true;
      session.user = 'nikhil';
      await desktopApps().catch(() => {});
      showDesktop(true);
      return;
    }
    boot();
  }

  // Deferred scripts (core, data, shell) have all run by DOMContentLoaded.
  if (document.readyState === 'complete') setTimeout(start, 0);
  else document.addEventListener('DOMContentLoaded', start, { once: true });
})();
