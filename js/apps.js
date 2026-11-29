/*!
 * Apps: Explorer, About Me, Project / file Properties, Add or Remove Programs
 * (skills), Notepad, Command Prompt, New Message, Résumé and picture viewers,
 * Control Panel applets, Run, Help and Support, Calculator, Search, and the
 * lazy-loaded game stubs.
 */
(function () {
  'use strict';

  const { util, store, sound, wm, menu, dialog, eggs, apps, bus, ui, vfs, data, shell } = XP;
  const { $, h, clamp, isTouch, sleep } = util;
  const ME = data.ME;
  const social = (id) => ME.socials.find((s) => s.id === id);

  /* ============================================================ helpers */

  function tbBtn(icon, label, onClick, { showLabel = true, caret = false, disabled = false, small = false } = {}) {
    return h(
      'button',
      { class: 'tb-btn' + (small ? ' tb-btn--small' : ''), type: 'button', title: label, 'aria-label': label, disabled: disabled || null, onClick },
      icon ? XP.iconImg(icon, small ? 20 : 24) : null,
      showLabel ? h('span', { class: 'tb-btn__label' }, label) : null,
      caret ? h('span', { class: 'tb-btn__caret', 'aria-hidden': 'true' }) : null
    );
  }

  const tbSep = () => h('span', { class: 'tb-sep', 'aria-hidden': 'true' });

  function statusbar(cells) {
    const els = cells.map((c) => h('div', { class: 'statusbar__cell' + (c.grow ? ' statusbar__cell--grow' : '') }, c.icon ? XP.iconImg(c.icon, 16) : null, h('span', null, c.text || '')));
    return {
      el: h('div', { class: 'statusbar', role: 'status' }, els),
      set(i, text) {
        $('span', els[i]).textContent = text;
      },
    };
  }

  const collapsedSections = new Set();
  function paneSection({ title, special, links, body }) {
    const sec = h('section', { class: 'pane-section' + (special ? ' pane-section--special' : '') + (collapsedSections.has(title) ? ' is-collapsed' : '') });
    const head = h(
      'button',
      { class: 'pane-section__head', type: 'button', 'aria-expanded': String(!collapsedSections.has(title)) },
      h('span', null, title),
      h('span', { class: 'pane-section__toggle', 'aria-hidden': 'true' })
    );
    head.addEventListener('click', () => {
      const collapsed = sec.classList.toggle('is-collapsed');
      collapsed ? collapsedSections.add(title) : collapsedSections.delete(title);
      head.setAttribute('aria-expanded', String(!collapsed));
    });
    const content = h('div', { class: 'pane-section__body' });
    (links || []).filter(Boolean).forEach((l) =>
      content.append(
        h(
          'button',
          {
            class: 'pane-link',
            type: 'button',
            disabled: l.disabled || null,
            onClick: () => {
              l.action();
            },
          },
          XP.iconImg(l.icon, 16),
          h('span', null, l.label)
        )
      )
    );
    if (body) content.append(body);
    sec.append(head, content);
    return sec;
  }

  const pane = (sections) => h('aside', { class: 'pane' }, sections.filter(Boolean).map(paneSection));

  const dialogButtons = (win, { onOk, onCancel, apply } = {}) => {
    const applyBtn = ui.button('Apply', { disabled: true, onClick: () => (apply && apply(), (applyBtn.disabled = true)) });
    const el = h(
      'div',
      { class: 'dialog-buttons' },
      ui.button('OK', { class: 'is-default', onClick: () => (onOk && onOk(), win.close(true)) }),
      ui.button('Cancel', { onClick: () => (onCancel && onCancel(), win.close(true)) }),
      applyBtn
    );
    return { el, dirty: () => (applyBtn.disabled = !apply) };
  };

  /**
   * Load <img data-src> images only when they scroll into view inside `scroller`
   * (the browser's own lazy loading measures against the page, not a window's
   * scroll area, so it would fetch them all at once).
   */
  function lazyImages(root, scroller) {
    const imgs = [...root.querySelectorAll('img[data-src]')];
    const reveal = (img) => {
      img.src = img.dataset.src;
      img.removeAttribute('data-src');
    };
    if (!('IntersectionObserver' in window)) return imgs.forEach(reveal);
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.isIntersecting && (reveal(e.target), io.unobserve(e.target))),
      { root: scroller, rootMargin: '120px' }
    );
    imgs.forEach((img) => io.observe(img));
  }

  const timeDate = (d = new Date()) => `${util.formatTime(d)} ${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()}`;

  function setWallpaper(id) {
    store.set('wallpaper', id);
    shell.applyWallpaper();
  }

  /** Programs the Run box, address bar and `start` command understand. */
  const RUN = {
    cmd: () => apps.open('cmd'),
    command: () => apps.open('cmd'),
    notepad: () => apps.open('notepad'),
    calc: () => apps.open('calc'),
    explorer: () => shell.launch('/My Computer'),
    control: () => shell.launch('/My Computer/Control Panel'),
    'desk.cpl': () => apps.open('display'),
    'mmsys.cpl': () => apps.open('sounds'),
    'sysdm.cpl': () => apps.open('system'),
    'appwiz.cpl': () => apps.open('programs'),
    'timedate.cpl': () => apps.open('datetime'),
    'nusrmgr.cpl': () => apps.open('accounts'),
    winver: () => apps.open('winver'),
    regedit: () => shell.regedit(),
    regedt32: () => shell.regedit(),
    taskmgr: () => dialog.message({ title: 'Windows Task Manager', text: 'Task Manager has been disabled by your administrator.', icon: 'error' }),
    minefield: () => apps.open('minefield'),
    snake: () => apps.open('snake'),
    about: () => apps.open('about'),
    resume: () => apps.open('resume'),
    projects: () => shell.launch('/My Projects'),
    skills: () => apps.open('programs'),
    contact: () => apps.open('mail'),
    mail: () => apps.open('mail'),
    msimn: () => apps.open('mail'),
    hire: () => {
      eggs.found('hire');
      apps.open('mail', { subject: "Let's work together" });
    },
    help: () => apps.open('help'),
    github: () => shell.openUrl(social('github').url),
    linkedin: () => shell.openUrl(social('linkedin').url),
  };

  /** Shared "ShellExecute" for typed commands. Returns false if nothing matched. */
  function runCommand(text) {
    const t = String(text).trim();
    if (!t) return false;
    const key = t.toLowerCase().replace(/\.exe$/, '');
    if (RUN[key]) {
      RUN[key]();
      return true;
    }
    if (/^(https?:\/\/|www\.)/i.test(t)) {
      shell.openUrl(t.toLowerCase().startsWith('www.') ? 'https://' + t : t);
      return true;
    }
    if (/^mailto:/i.test(t)) {
      shell.openUrl(t);
      return true;
    }
    const node = vfs.find(t);
    if (node) {
      shell.openNode(node, { key: 'path:' + vfs.pathOf(node) });
      return true;
    }
    return false;
  }

  function cannotFind(text, parent) {
    return dialog.message({
      title: text,
      text: `Windows cannot find '${text}'. Make sure you typed the name correctly, and then try again. To search for a file, click the Start button, and then click Search.`,
      icon: 'error',
      parent,
    });
  }

  /* ============================================================ Explorer */

  apps.register({
    id: 'explorer',
    title: 'My Computer',
    icon: 'my-computer',
    width: 760,
    height: 500,
    minWidth: 340,
    minHeight: 240,
    render(win, args) {
      let node = vfs.resolve(args.path || '/My Computer') || vfs.resolve('/My Computer');
      const history = [];
      let hIndex = -1;
      let view = store.get('explorer:view', 'tiles');
      let sortBy = null;
      let selection = new Set();
      let focused = null;
      let showSystem = false;
      let treeMode = false;
      let lastPointer = 'mouse';
      const itemEls = new Map();
      const expanded = new Set();

      /* --- chrome --- */
      const menubar = menu.bar([
        {
          label: 'File',
          items: () => [
            { label: 'Open', bold: true, disabled: !selection.size, action: openSelection },
            { label: 'Delete', disabled: !selection.size, action: deleteSelection },
            '-',
            { label: 'Properties', action: () => properties([...selection][0] || node) },
            '-',
            { label: 'Close', action: () => win.close() },
          ],
        },
        {
          label: 'Edit',
          items: () => [
            { label: 'Undo', disabled: true, shortcut: 'Ctrl+Z' },
            '-',
            { label: 'Cut', disabled: true, shortcut: 'Ctrl+X' },
            { label: 'Copy', disabled: true, shortcut: 'Ctrl+C' },
            { label: 'Paste', disabled: true, shortcut: 'Ctrl+V' },
            '-',
            { label: 'Select All', shortcut: 'Ctrl+A', action: selectAll },
            { label: 'Invert Selection', action: invertSelection },
          ],
        },
        {
          label: 'View',
          items: () => [
            { label: 'Tiles', radio: true, checked: view === 'tiles', action: () => setView('tiles') },
            { label: 'Icons', radio: true, checked: view === 'icons', action: () => setView('icons') },
            { label: 'Details', radio: true, checked: view === 'details', action: () => setView('details') },
            '-',
            { label: 'Explorer Bar', items: [{ label: 'Folders', checked: treeMode, action: toggleTree }] },
            { label: 'Arrange Icons by', items: arrangeItems },
            '-',
            { label: 'Refresh', shortcut: 'F5', action: render },
          ],
        },
        {
          label: 'Favorites',
          items: () => [
            { label: 'About Me', icon: 'speech', action: () => apps.open('about') },
            { label: 'My Projects', icon: 'folder', action: () => navigate(vfs.resolve('/My Projects')) },
            { label: 'GitHub', icon: social('github').icon, action: () => shell.openUrl(social('github').url) },
            { label: 'LinkedIn', icon: social('linkedin').icon, action: () => shell.openUrl(social('linkedin').url) },
          ],
        },
        {
          label: 'Tools',
          items: () => [
            { label: 'Open Command Prompt Here', icon: 'cmd', action: () => apps.open('cmd', { cwd: vfs.pathOf(node) }) },
            { label: 'Folder Options...', disabled: true },
          ],
        },
        {
          label: 'Help',
          items: () => [
            { label: 'Help and Support Center', icon: 'help', action: () => apps.open('help') },
            '-',
            { label: 'About Windows', action: () => apps.open('winver') },
          ],
        },
      ]);

      const backBtn = tbBtn('back', 'Back', goBack);
      const fwdBtn = tbBtn('forward', 'Forward', goForward, { showLabel: false });
      const upBtn = tbBtn('up', 'Up', goUp, { showLabel: false });
      const foldersBtn = tbBtn('folder-view', 'Folders', toggleTree);
      const viewsBtn = tbBtn('icons-view', 'Views', () => {
        const r = viewsBtn.getBoundingClientRect();
        menu.open(
          [
            { label: 'Tiles', radio: true, checked: view === 'tiles', action: () => setView('tiles') },
            { label: 'Icons', radio: true, checked: view === 'icons', action: () => setView('icons') },
            { label: 'Details', radio: true, checked: view === 'details', action: () => setView('details') },
          ],
          { x: r.left, y: r.bottom, anchor: viewsBtn, anchorTop: r.top }
        );
      }, { showLabel: false, caret: true });
      const toolbar = h('div', { class: 'app-toolbar', role: 'toolbar', 'aria-label': 'Standard Buttons' }, backBtn, fwdBtn, upBtn, tbSep(), foldersBtn, tbSep(), viewsBtn);

      const addrIcon = h('img', { alt: '' });
      const addrInput = h('input', { type: 'text', 'aria-label': 'Address', spellcheck: 'false', autocomplete: 'off' });
      addrInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') go(addrInput.value);
        if (e.key === 'Escape') {
          addrInput.value = vfs.addressOf(node);
          content.focus();
        }
      });
      addrInput.addEventListener('focus', () => addrInput.select());
      const addressbar = h(
        'div',
        { class: 'addressbar' },
        h('span', { class: 'addressbar__label' }, 'Address'),
        h('div', { class: 'addressbar__field' }, addrIcon, addrInput),
        h('button', { class: 'addressbar__go', type: 'button', onClick: () => go(addrInput.value) }, XP.iconImg('go', 20), 'Go')
      );

      const paneEl = h('aside', { class: 'pane' });
      const content = h('div', { class: 'ex-content', tabindex: '0', role: 'listbox', 'aria-label': 'Folder contents', 'aria-multiselectable': 'true' });
      const status = statusbar([{ text: '', grow: true }, { text: 'My Computer', icon: 'my-computer' }]);

      win.body.append(
        h('div', { class: 'ex-menurow' }, menubar, h('div', { class: 'ex-menurow__logo' }, h('img', { src: 'assets/img/logo-48.webp', alt: '' }))),
        toolbar,
        addressbar,
        h('div', { class: 'ex-main' }, paneEl, content),
        status.el
      );

      /* --- navigation --- */
      function navigate(target, push = true) {
        if (!target || !target.children) return;
        // A folder change the visitor made is a browser-history step, so Back returns here.
        if (push && target !== node) shell.backNav.push({ type: 'nav', win, from: node });
        if (push) {
          history.splice(hIndex + 1);
          history.push(target);
          hIndex = history.length - 1;
          if (history.length > 1) sound.play('click');
        }
        node = target;
        selection = new Set();
        focused = null;
        showSystem = false;
        sortBy = null;
        render();
        content.scrollTop = 0;
      }
      function goBack() {
        if (hIndex > 0) navigate(history[--hIndex], false), sound.play('click');
      }
      function goForward() {
        if (hIndex < history.length - 1) navigate(history[++hIndex], false), sound.play('click');
      }
      function goUp() {
        const p = vfs.parentOf(node);
        if (p) navigate(p);
      }
      function go(text) {
        const t = text.trim();
        if (!t) return;
        const target = vfs.find(t);
        if (target) {
          if (target.children) navigate(target);
          else shell.openNode(target);
          return;
        }
        if (!runCommand(t)) cannotFind(t, win);
      }

      /* --- rendering --- */
      const visibleChildren = () => {
        const kids = (node.children || []).filter((c) => !c.hiddenInParent);
        if (sortBy === 'name') return [...kids].sort((a, b) => a.name.localeCompare(b.name));
        if (sortBy === 'type') return [...kids].sort((a, b) => (a.typeLabel || '').localeCompare(b.typeLabel || '') || a.name.localeCompare(b.name));
        return kids;
      };

      function render() {
        win.setTitle(node.name);
        win.setIcon(node.icon);
        addrIcon.src = XP.icon(node.icon, 16);
        addrInput.value = vfs.addressOf(node);
        backBtn.disabled = hIndex <= 0;
        fwdBtn.disabled = hIndex >= history.length - 1;
        upBtn.disabled = !vfs.parentOf(node);
        renderItems();
        renderPane();
        renderStatus();
      }

      function renderItems() {
        itemEls.clear();
        content.replaceChildren();
        if (node.system && !showSystem) {
          content.append(
            h(
              'div',
              { class: 'ex-warning' },
              XP.iconImg('warning', 48),
              h('strong', null, 'These files are hidden.'),
              h('p', null, 'This folder contains files that keep your system working properly. You should not modify its contents.'),
              h('button', { class: 'xp-link', type: 'button', onClick: () => ((showSystem = true), renderItems(), renderStatus()) }, 'Show the contents of this folder')
            )
          );
          return;
        }
        const kids = visibleChildren();
        if (!kids.length) {
          content.append(h('div', { class: 'ex-empty' }, node === vfs.resolve('/Recycle Bin') ? 'The Recycle Bin is empty.' : 'This folder is empty.'));
          return;
        }
        if (view === 'details') {
          content.append(detailsTable(kids));
          return;
        }
        const groups = node.groups && !sortBy ? node.groups.map((g) => [g, kids.filter((k) => k.group === g)]).concat([[null, kids.filter((k) => !node.groups.includes(k.group))]]) : [[null, kids]];
        for (const [name, list] of groups) {
          if (!list.length) continue;
          const ul = h('ul', { class: 'ex-items ex-items--' + view, role: 'group', 'aria-label': name || node.name });
          list.forEach((k) => ul.append(itemEl(k)));
          content.append(h('section', { class: 'ex-group' }, name ? h('h3', { class: 'ex-group__head' }, name) : null, ul));
        }
      }

      function iconBox(k, size) {
        const src = XP.icon(k.icon, size);
        return h(
          'span',
          { class: 'ex-item__icon', style: `--src: url("${util.absUrl(src)}")` },
          h('img', { src, alt: '', loading: 'lazy', draggable: 'false' }),
          k.type === 'link' && !k.noArrow ? h('img', { class: 'ex-shortcut', src: 'assets/icons/shortcut.svg', alt: '', draggable: 'false' }) : null
        );
      }

      const typeOf = (k) => k.typeLabel || (k.children ? 'File Folder' : 'File');

      function itemEl(k) {
        const meta = view === 'tiles' ? [typeOf(k), k.info || k.size].filter(Boolean) : [];
        const el = h(
          'li',
          { class: 'ex-item', role: 'option', 'aria-selected': 'false', tabindex: '-1', title: k.project ? k.project.summary : k.name },
          iconBox(k, view === 'tiles' ? 48 : 32),
          h('span', { class: 'ex-item__text' }, h('span', { class: 'ex-item__name' }, k.name), meta.map((m) => h('span', { class: 'ex-item__meta' }, m)))
        );
        wireItem(el, k);
        itemEls.set(k, el);
        return el;
      }

      function detailsTable(kids) {
        const table = h(
          'div',
          { class: 'ex-items ex-items--details', role: 'group' },
          h('div', { class: 'ex-row ex-row--head', role: 'presentation' }, ['Name', 'Size', 'Type', 'Comments'].map((t) => h('div', null, t)))
        );
        kids.forEach((k) => {
          const row = h(
            'div',
            { class: 'ex-row', role: 'option', tabindex: '-1', 'aria-selected': 'false' },
            h('div', { class: 'ex-item' }, iconBox(k, 16), h('span', { class: 'ex-item__name' }, k.name)),
            h('div', { class: 'ex-row__muted' }, k.size || ''),
            h('div', { class: 'ex-row__muted' }, typeOf(k)),
            h('div', { class: 'ex-row__muted' }, k.project ? k.project.summary.split('.')[0] : k.info || '')
          );
          wireItem(row, k);
          itemEls.set(k, row);
          table.append(row);
        });
        return table;
      }

      function wireItem(el, k) {
        el.addEventListener('pointerdown', (e) => {
          lastPointer = e.pointerType || 'mouse';
          if (e.button === 2) {
            if (!selection.has(k)) select(k);
            return;
          }
          if (e.button !== 0) return;
          if (e.ctrlKey || e.metaKey) toggle(k);
          else if (e.shiftKey && focused) selectRange(focused, k);
          else select(k);
        });
        el.addEventListener('click', () => {
          if (lastPointer !== 'mouse') open(k);
        });
        el.addEventListener('dblclick', () => {
          if (lastPointer === 'mouse') open(k);
        });
        el.addEventListener('contextmenu', (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (!selection.has(k)) select(k);
          itemMenu(k, e.clientX, e.clientY);
        });
      }

      /* --- selection --- */
      function paintSelection() {
        itemEls.forEach((el, k) => {
          const on = selection.has(k);
          el.classList.toggle('is-selected', on);
          el.classList.toggle('is-focused', k === focused);
          el.setAttribute('aria-selected', String(on));
          el.tabIndex = k === focused ? 0 : -1;
        });
        renderPane();
        renderStatus();
      }
      /** `reveal` scrolls the item into view, for keyboard moves only (scrolling
          under the mouse between the two clicks of a double-click would break it). */
      function select(k, reveal = false) {
        selection = new Set([k]);
        focused = k;
        paintSelection();
        const el = itemEls.get(k);
        if (el) {
          el.focus({ preventScroll: true });
          if (reveal) el.scrollIntoView({ block: 'nearest' });
        }
      }
      function toggle(k) {
        selection.has(k) ? selection.delete(k) : selection.add(k);
        focused = k;
        paintSelection();
      }
      function selectRange(a, b) {
        const list = [...itemEls.keys()];
        const [i, j] = [list.indexOf(a), list.indexOf(b)].sort((x, y) => x - y);
        selection = new Set(list.slice(i, j + 1));
        focused = b;
        paintSelection();
      }
      function selectAll() {
        selection = new Set(itemEls.keys());
        paintSelection();
      }
      function invertSelection() {
        selection = new Set([...itemEls.keys()].filter((k) => !selection.has(k)));
        paintSelection();
      }
      function clearSelection() {
        if (!selection.size) return;
        selection = new Set();
        paintSelection();
      }

      /* --- actions --- */
      function open(k) {
        if (k.children && !k.open) return navigate(k);
        if (k.type === 'link' && k.target != null && !k.app && !k.url) {
          const t = vfs.resolve(k.target);
          if (t && t.children) return navigate(t);
        }
        util.busy(250);
        shell.openNode(k);
      }
      const openSelection = () => [...selection].forEach(open);
      const deleteSelection = () => deleteNodes(selection.size ? [...selection] : node.deletable ? [node] : []);

      async function deleteNodes(list) {
        if (!list.length) return;
        const k = list[0];
        if (list.length === 1 && k.onDelete) {
          const ok = await dialog.confirm(`Are you sure you want to remove the folder '${k.name}' and move all its contents to the Recycle Bin?`, { title: 'Confirm Folder Delete', icon: 'warning', parent: win });
          if (ok) k.onDelete();
          return;
        }
        // Recycle Bin items are deleted for good; the visitor's own files go to the Recycle Bin.
        // Either way the change is stored in this visitor's browser only (js/data.js).
        if (list.every((x) => x.recycled)) {
          sound.prefetch('recycle');
          const ok = await dialog.confirm(list.length === 1 ? `Are you sure you want to delete '${k.name}'?` : `Are you sure you want to delete these ${list.length} items?`, { title: list.length === 1 ? 'Confirm File Delete' : 'Confirm Multiple File Delete', parent: win });
          if (!ok) return;
          list.forEach((x) => vfs.remove(x));
          sound.play('recycle');
          return;
        }
        if (list.every((x) => x.userFile)) {
          const ok = await dialog.confirm(list.length === 1 ? `Are you sure you want to send '${k.name}' to the Recycle Bin?` : `Are you sure you want to send these ${list.length} items to the Recycle Bin?`, { title: list.length === 1 ? 'Confirm File Delete' : 'Confirm Multiple File Delete', parent: win });
          if (ok) list.forEach((x) => vfs.recycle(x));
          return;
        }
        dialog.message({
          title: 'Error Deleting File or Folder',
          text: `Cannot delete ${k.name}: Access is denied.\n\nMake sure the disk is not full or write-protected and that the file is not currently in use.`,
          icon: 'error',
          parent: win,
        });
      }

      function properties(k) {
        if (k.project) return apps.open('project', { project: k.project, key: 'project:' + k.project.id });
        if (k === vfs.resolve('/My Computer')) return apps.open('system');
        apps.open('props', { node: k, key: 'props:' + vfs.pathOf(k) });
      }

      function setView(v) {
        view = v;
        store.set('explorer:view', v);
        renderItems();
        paintSelection();
      }

      function arrangeItems() {
        return [
          { label: 'Name', radio: true, checked: sortBy === 'name', action: () => ((sortBy = 'name'), renderItems(), paintSelection()) },
          { label: 'Type', radio: true, checked: sortBy === 'type', action: () => ((sortBy = 'type'), renderItems(), paintSelection()) },
          { label: 'Show in Groups', checked: !sortBy && !!node.groups, disabled: !node.groups, action: () => ((sortBy = null), renderItems(), paintSelection()) },
        ];
      }

      function itemMenu(k, x, y) {
        menu.open(
          [
            { label: k.project ? 'Properties' : 'Open', bold: true, action: () => open(k) },
            k.children ? { label: 'Explore', action: () => apps.open('explorer', { path: vfs.pathOf(k) }) } : null,
            k.text != null ? { label: 'Edit', action: () => shell.openNode(k) } : null,
            k.wallpaper ? { label: 'Set as Desktop Background', action: () => setWallpaper(k.wallpaper) } : null,
            k.app === 'resume' ? { label: 'Download', action: shell.downloadResume } : null,
            vfs.restorable(k) ? { label: 'Restore', action: () => [...selection].filter(vfs.restorable).forEach(vfs.restore) } : null,
            '-',
            { label: 'Cut', disabled: true },
            { label: 'Copy', disabled: true },
            '-',
            { label: 'Delete', action: deleteSelection },
            { label: 'Rename', disabled: true },
            '-',
            { label: 'Properties', action: () => properties(k) },
          ].filter(Boolean),
          { x, y }
        );
      }

      content.addEventListener('pointerdown', (e) => {
        if (e.target === content || e.target.classList.contains('ex-group') || e.target.classList.contains('ex-items')) {
          clearSelection();
          content.focus({ preventScroll: true });
        }
      });
      content.addEventListener('contextmenu', (e) => {
        if (e.target.closest('.ex-item, .ex-row')) return;
        e.preventDefault();
        clearSelection();
        menu.open(
          [
            {
              label: 'View',
              items: () => [
                { label: 'Tiles', radio: true, checked: view === 'tiles', action: () => setView('tiles') },
                { label: 'Icons', radio: true, checked: view === 'icons', action: () => setView('icons') },
                { label: 'Details', radio: true, checked: view === 'details', action: () => setView('details') },
              ],
            },
            { label: 'Arrange Icons by', items: arrangeItems },
            { label: 'Refresh', action: render },
            '-',
            { label: 'Paste', disabled: true },
            '-',
            { label: 'Properties', action: () => properties(node) },
          ],
          { x: e.clientX, y: e.clientY }
        );
      });

      content.addEventListener('keydown', (e) => {
        const list = [...itemEls.keys()];
        if (!list.length) return;
        const i = focused ? list.indexOf(focused) : -1;
        const cols = columns();
        const moves = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: cols, ArrowUp: -cols };
        if (e.key in moves) {
          e.preventDefault();
          select(list[i < 0 ? 0 : clamp(i + moves[e.key], 0, list.length - 1)], true);
        } else if (e.key === 'Home' || e.key === 'End') {
          e.preventDefault();
          select(list[e.key === 'Home' ? 0 : list.length - 1], true);
        } else if (e.key === 'Enter') {
          e.preventDefault();
          openSelection();
        } else if (e.key === 'Delete') {
          deleteSelection();
        } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
          e.preventDefault();
          selectAll();
        } else if (e.key.length === 1 && /\S/.test(e.key) && !e.ctrlKey && !e.altKey) {
          const start = i;
          for (let n = 1; n <= list.length; n++) {
            const k = list[(start + n + list.length) % list.length];
            if (k.name.toLowerCase().startsWith(e.key.toLowerCase())) {
              select(k, true);
              break;
            }
          }
        }
      });

      function columns() {
        if (view === 'details') return 1;
        const first = itemEls.values().next().value;
        if (!first) return 1;
        const ul = first.parentElement;
        return Math.max(1, getComputedStyle(ul).gridTemplateColumns.split(' ').length);
      }

      win.onKey = (e) => {
        if (e.target.closest('input, textarea')) return;
        if (e.key === 'Backspace') {
          e.preventDefault();
          goUp();
        } else if (e.key === 'F5') {
          e.preventDefault();
          render();
        } else if (e.altKey && e.key === 'ArrowLeft') {
          e.preventDefault();
          goBack();
        } else if (e.altKey && e.key === 'ArrowRight') {
          e.preventDefault();
          goForward();
        }
      };
      // Mouse back / forward buttons over Explorer move through this window's
      // folders (like XP) instead of making the browser leave the page.
      win.el.addEventListener('mouseup', (e) => {
        if (e.button !== 3 && e.button !== 4) return;
        e.preventDefault();
        e.button === 3 ? goBack() : goForward();
      });

      /** Used by Back (browser history): return to the folder shown before a step. */
      win.explorer = {
        backTo(from) {
          if (!from || from === node || win.closed) return false;
          if (hIndex > 0 && history[hIndex - 1] === from) hIndex--;
          else {
            history.splice(hIndex + 1);
            history.push(from);
            hIndex = history.length - 1;
          }
          navigate(from, false);
          sound.play('click');
          win.focus();
          return true;
        },
      };

      /* --- task pane / folder tree --- */
      function toggleTree() {
        treeMode = !treeMode;
        foldersBtn.classList.toggle('is-pressed', treeMode);
        renderPane();
      }

      function renderTree() {
        for (let n = vfs.parentOf(node); n; n = vfs.parentOf(n)) expanded.add(n);
        const row = (n, depth) => {
          const kids = (n.children || []).filter((c) => c.children);
          const isOpen = expanded.has(n);
          const toggleBtn = kids.length
            ? h('button', { class: 'tree__toggle', type: 'button', 'aria-label': isOpen ? 'Collapse' : 'Expand', onClick: (e) => (e.stopPropagation(), isOpen ? expanded.delete(n) : expanded.add(n), renderPane()) }, isOpen ? '−' : '+')
            : h('span', { class: 'tree__toggle tree__toggle--none' });
          const li = h(
            'li',
            null,
            h(
              'div',
              { class: 'tree__row' + (n === node ? ' is-current' : ''), style: { paddingLeft: depth * 14 + 2 + 'px' }, onClick: () => navigate(n) },
              toggleBtn,
              XP.iconImg(n.icon, 16),
              h('span', null, n.name)
            )
          );
          if (isOpen && kids.length) li.append(h('ul', null, kids.map((k) => row(k, depth + 1))));
          return li;
        };
        expanded.add(vfs.root);
        return h(
          'div',
          { class: 'tree' },
          h('div', { class: 'tree__head' }, 'Folders', h('button', { class: 'tree__close', type: 'button', 'aria-label': 'Close Folders', onClick: toggleTree }, '×')),
          h('ul', { class: 'tree__list' }, row(vfs.root, 0))
        );
      }

      function renderPane() {
        paneEl.classList.toggle('is-tree', treeMode);
        if (treeMode) {
          paneEl.replaceChildren(renderTree());
          return;
        }
        const P = (p) => vfs.resolve(p);
        const sel = [...selection];
        const one = sel.length === 1 ? sel[0] : null;
        const place = (p) => {
          const n = P(p);
          return n && n !== node ? { label: n === vfs.root ? 'Desktop' : n.name, icon: n.icon, action: () => navigate(n) } : null;
        };
        const other = (paths) => ({ title: 'Other Places', links: paths.map(place) });
        const resumeLink = { label: 'View my résumé', icon: 'assets/icons/pdf.svg', action: () => apps.open('resume') };
        const sections = [];

        switch (node.tasks) {
          case 'computer':
            sections.push({
              title: 'System Tasks',
              special: true,
              links: [
                { label: 'View system information', icon: 'system-info', action: () => apps.open('system') },
                { label: 'Add or remove programs', icon: 'change-programs', action: () => apps.open('programs') },
                { label: 'Change a setting', icon: 'control-panel', action: () => navigate(P('/My Computer/Control Panel')) },
              ],
            });
            sections.push(other(['/My Projects', '/My Computer/Control Panel']));
            break;
          case 'projects':
            sections.push({
              title: 'Project Tasks',
              special: true,
              links: [
                one && one.project ? { label: 'View project details', icon: 'properties', action: () => properties(one) } : null,
                { label: 'See my code on GitHub', icon: social('github').icon, action: () => shell.openUrl(social('github').url) },
                resumeLink,
              ],
            });
            sections.push(other(['/My Computer', '/']));
            break;
          case 'pictures':
            sections.push({
              title: 'Picture Tasks',
              special: true,
              links: [
                { label: 'View as a slide show', icon: 'jpg', action: () => {
                  const first = visibleChildren().find((c) => c.image);
                  if (first) apps.open('viewer', { node: first, key: 'viewer', slideshow: true });
                } },
                one && one.wallpaper ? { label: 'Set as desktop background', icon: 'display', action: () => setWallpaper(one.wallpaper) } : null,
              ],
            });
            sections.push(other(['/My Computer']));
            break;
          case 'recycle': {
            const back = one ? (vfs.restorable(one) ? [one] : []) : node.children.filter(vfs.restorable);
            sections.push({
              title: 'Recycle Bin Tasks',
              special: true,
              links: [
                { label: 'Empty the Recycle Bin', icon: 'recycle-empty', disabled: !node.children.length, action: shell.emptyBin },
                back.length ? { label: one ? 'Restore this item' : 'Restore all items', icon: 'undo', action: () => back.forEach(vfs.restore) } : null,
              ],
            });
            sections.push(other(['/', '/My Computer']));
            break;
          }
          case 'control':
            sections.push({
              title: 'See Also',
              links: [
                { label: 'Windows Update', icon: 'windows-update', action: () => dialog.message({ title: 'Windows Update', text: 'Your computer is up to date.\n\nThere are no new updates available for your computer.', icon: 'info', parent: win }) },
                { label: 'Help and Support', icon: 'help', action: () => apps.open('help') },
              ],
            });
            sections.push(other(['/My Computer']));
            break;
          default: {
            const parent = vfs.parentOf(node);
            const links = [];
            if (one) links.push({ label: one.children ? 'Open this folder' : 'Open this file', icon: one.icon, action: () => open(one) });
            if (one && (one.deletable || one.recycled || one.userFile)) links.push({ label: `Delete this ${one.children ? 'folder' : 'file'}`, icon: 'delete', action: deleteSelection });
            if (!one && node.deletable) links.push({ label: 'Delete this folder', icon: 'delete', action: () => deleteNodes([node]) });
            if (links.length) sections.push({ title: 'File and Folder Tasks', special: true, links });
            sections.push(other([parent ? vfs.pathOf(parent) : null, '/My Computer', '/My Projects'].filter((p) => p != null)));
          }
        }

        const n = one || node;
        const details = [h('strong', null, n === vfs.root ? 'Desktop' : n.name), h('div', null, typeOf(n))];
        if (sel.length > 1) details.splice(0, 2, h('strong', null, `${sel.length} items selected.`));
        else if (n.project) details.push(h('p', null, n.project.summary), h('div', { class: 'tags' }, n.project.tech.map((t) => h('span', { class: 'tag' }, t))));
        else if (n.info) details.push(h('p', null, n.info));
        else if (n.size) details.push(h('p', null, 'Size: ' + n.size));
        sections.push({ title: 'Details', body: h('div', { class: 'pane-details' }, details) });
        paneEl.replaceChildren(...sections.map(paneSection));
      }

      function renderStatus() {
        const count = node.system && !showSystem ? 0 : visibleChildren().length;
        status.set(0, selection.size ? `${selection.size} object${selection.size > 1 ? 's' : ''} selected` : `${count} object${count === 1 ? '' : 's'}`);
      }

      const off = bus.on('vfs:change', (changed) => {
        if (changed === node) {
          selection = new Set([...selection].filter((k) => node.children.includes(k)));
          render();
        }
      });
      win.on('close', off);

      history.push(node);
      hIndex = 0;
      render();
      content.focus({ preventScroll: true });
    },
  });

  /* ============================================================ About Me */

  apps.register({
    id: 'about',
    title: 'About Me',
    icon: 'speech',
    width: 820,
    height: 580,
    minWidth: 340,
    minHeight: 280,
    singleton: true,
    center: true,
    render(win) {
      const online = ME.socials.filter((s) => s.url.startsWith('http'));
      const openProject = (p) => apps.open('project', { project: p, key: 'project:' + p.id });

      const side = pane([
        {
          title: 'Quick Actions',
          special: true,
          links: [
            { label: 'View my résumé', icon: 'assets/icons/pdf.svg', action: () => apps.open('resume') },
            { label: 'Contact me', icon: 'new-mail', action: () => apps.open('mail') },
            { label: 'Browse my projects', icon: 'folder', action: () => shell.launch('/My Projects') },
            { label: 'See my skills', icon: 'change-programs', action: () => apps.open('programs') },
          ],
        },
        { title: 'Find Me Online', links: online.map((s) => ({ label: s.label, icon: s.icon, action: () => shell.openUrl(s.url) })) },
        {
          title: 'Details',
          body: h('div', { class: 'pane-details' }, h('strong', null, ME.fullName), h('div', null, ME.role), h('p', null, h('a', { href: 'mailto:' + ME.email }, ME.email)), h('p', null, ME.phone)),
        },
      ]);

      const section = (sec) => [
        h('h2', null, sec.title),
        (sec.paragraphs || []).map((p) => h('p', null, p)),
        sec.list ? h('ul', { class: 'about__values' }, sec.list.map(([t, d]) => h('li', null, h('strong', null, t + ': '), d))) : null,
      ];
      const stat = (value, label) => h('div', { class: 'about__stat' }, h('dt', null, label), h('dd', null, String(value)));
      const featured = ME.projects.filter((p) => p.featured);

      const doc = h(
        'article',
        { class: 'about__doc selectable' },
        h(
          'header',
          { class: 'about__hero' },
          h('span', { class: 'about__pic' }, h('img', { src: shell.avatarSrc(), alt: `${ME.firstName}'s account picture` })),
          h(
            'div',
            { class: 'about__intro' },
            h('h1', null, ME.fullName),
            h('p', { class: 'about__role' }, `${ME.role} · ${ME.tagline}`),
            h('span', { class: 'about__status' }, ME.status),
            h(
              'div',
              { class: 'about__cta' },
              ui.button('View résumé', { class: 'is-default', onClick: () => apps.open('resume') }),
              ui.button('Contact me', { onClick: () => apps.open('mail') }),
              online.slice(0, 2).map((s) => ui.button(s.label, { onClick: () => shell.openUrl(s.url) }))
            )
          )
        ),
        h('dl', { class: 'about__stats' }, stat(ME.projects.length, 'Projects'), stat(ME.skills.length, 'Technologies'), stat('Web · AI · Mobile', 'Focus')),
        h(
          'div',
          { class: 'about__body' },
          section(ME.about[0]),
          section(ME.about[1]),
          h('h2', null, 'Featured Projects'),
          h(
            'div',
            { class: 'about__projects' },
            featured.map((p) =>
              h(
                'button',
                { class: 'about__project', type: 'button', onClick: () => openProject(p), title: `Open details for ${p.name}` },
                h('span', { class: 'about__project-head' }, XP.iconImg(p.icon, 32), h('span', null, h('strong', null, p.name), h('small', null, p.category.replace(/s$/, '')))),
                h('span', { class: 'about__project-text' }, p.summary),
                h('span', { class: 'tags' }, p.tech.map((t) => h('span', { class: 'tag' }, t)))
              )
            )
          ),
          h('p', null, h('button', { class: 'xp-link', type: 'button', onClick: () => shell.launch('/My Projects') }, `See all ${ME.projects.length} projects`)),
          h('h2', null, 'Toolbox'),
          h(
            'dl',
            { class: 'about__toolbox' },
            ME.skillCategories.flatMap((c) => [
              h('dt', null, c),
              h('dd', null, ME.skills.filter((s) => s.category === c).map((s) => h('span', { class: 'tag tag--tech' }, h('img', { 'data-src': s.iconUrl, alt: '', width: '14', height: '14' }), s.name))),
            ])
          ),
          ME.about.slice(2).map(section)
        )
      );
      lazyImages(doc, doc);

      win.body.append(
        menu.bar([
          { label: 'File', items: [{ label: 'Download Résumé', action: shell.downloadResume }, '-', { label: 'Close', action: () => win.close() }] },
          {
            label: 'Go',
            items: [
              { label: 'My Projects', icon: 'folder', action: () => shell.launch('/My Projects') },
              { label: 'My Skills', icon: 'change-programs', action: () => apps.open('programs') },
              { label: 'Contact Me', icon: 'outlook', action: () => apps.open('mail') },
            ],
          },
          { label: 'Help', items: [{ label: 'Help and Support Center', icon: 'help', action: () => apps.open('help') }] },
        ]),
        h('div', { class: 'about' }, side, doc),
        statusbar([{ text: `${ME.fullName}, ${ME.role}`, grow: true }, { text: ME.status }]).el
      );
    },
  });

  /* ======================================================= Properties */

  const dl = (rows) => h('dl', { class: 'props__grid' }, rows.filter(Boolean).flatMap(([k, v]) => [h('dt', null, k), h('dd', null, v)]));

  apps.register({
    id: 'project',
    title: 'Properties',
    icon: 'properties',
    width: 390,
    height: 470,
    dialog: true,
    taskbar: true,
    help: true,
    render(win, { project: p }) {
      win.setTitle(`${p.name} Properties`);
      win.setIcon(p.icon);
      // One simple page: what it is, what it does, what it's built with, and its links.
      const tabs = ui.tabs([
        {
          label: 'General',
          render(panel) {
            panel.append(
              h('div', { class: 'props__head' }, XP.iconImg(p.icon, 32), h('input', { class: 'xp-input', value: p.name, readonly: true, 'aria-label': 'Project name' })),
              h('div', { class: 'hr' }),
              dl([
                ['Type:', p.category.replace(/s$/, '')],
                ['Description:', p.summary],
                ['Built with:', p.tech.join(', ')],
              ]),
              ...(p.links.length
                ? [h('div', { class: 'hr' }), dl([['Links:', h('div', { class: 'props__links' }, p.links.map((l) => ui.button(l.label, { onClick: () => shell.openUrl(l.url) })))]])]
                : [])
            );
          },
        },
      ]);
      win.body.append(h('div', { class: 'props' }, tabs.el), dialogButtons(win).el);
      // As tall as its content (it's short), unless the screen is smaller.
      if (win.state !== 'maximized') {
        win.el.style.height = 'auto';
        if (win.el.offsetHeight > wm.area().h) win.el.style.height = wm.area().h + 'px';
        win.center();
      }
      win.onKey = (e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          win.close();
        }
      };
      win.onHelp = () => apps.open('help');
    },
  });

  apps.register({
    id: 'props',
    title: 'Properties',
    icon: 'properties',
    width: 370,
    height: 480,
    dialog: true,
    taskbar: true,
    help: true,
    render(win, { node: n }) {
      win.setTitle(`${n === vfs.root ? 'Desktop' : n.name} Properties`);
      const parent = vfs.parentOf(n);
      const where = (d) => (d === vfs.root ? 'Desktop' : vfs.dosPath(d) || vfs.addressOf(d));
      const origin = n.recycled && n.from != null ? vfs.resolve(n.from) : null;
      const location = origin ? where(origin) : parent ? where(parent) : '';
      const files = (n.children || []).filter((c) => !c.children).length;
      const folders = (n.children || []).filter((c) => c.children).length;
      const capacity = n.letter && /([\d.]+) GB free of ([\d.]+) GB/.exec(n.info || '');
      const tabs = ui.tabs([
        {
          label: 'General',
          render(panel) {
            panel.append(
              h('div', { class: 'props__head' }, XP.iconImg(n.icon, 32), h('input', { class: 'xp-input', value: n.name, readonly: true, 'aria-label': 'Name' })),
              h('div', { class: 'hr' }),
              dl([['Type:', n.typeLabel || (n.children ? 'File Folder' : 'File')], location ? [origin ? 'Origin:' : 'Location:', location] : null, n.size ? ['Size:', n.size] : null, n.children ? ['Contains:', `${files} Files, ${folders} Folders`] : null])
            );
            if (capacity) {
              const free = +capacity[1];
              const total = +capacity[2];
              const usedPct = Math.round(((total - free) / total) * 100);
              panel.append(
                h('div', { class: 'hr' }),
                dl([['Used space:', `${(total - free).toFixed(1)} GB`], ['Free space:', `${free.toFixed(1)} GB`], ['Capacity:', `${total.toFixed(1)} GB`]]),
                h('div', {
                  class: 'drive-pie',
                  role: 'img',
                  'aria-label': `${usedPct}% used`,
                  style: { background: `conic-gradient(#2b37d6 0 ${usedPct}%, #f0f 0 100%)` },
                }),
                h('p', { style: { textAlign: 'center', margin: '6px 0 0' } }, `Drive ${n.letter}`)
              );
            } else {
              panel.append(
                h('div', { class: 'hr' }),
                dl([['Attributes:', h('span', { class: 'xp-field' }, h('input', { class: 'xp-check', type: 'checkbox', disabled: true, checked: !!n.system }), 'Read-only', h('input', { class: 'xp-check', type: 'checkbox', disabled: true, checked: !!n.system }), 'Hidden')]])
              );
            }
          },
        },
      ]);
      win.body.append(h('div', { class: 'props' }, tabs.el), dialogButtons(win).el);
      win.onKey = (e) => e.key === 'Escape' && (e.preventDefault(), win.close());
    },
  });

  /* ============================================ Add or Remove Programs */

  apps.register({
    id: 'programs',
    title: 'Add or Remove Programs',
    icon: 'change-programs',
    width: 660,
    height: 500,
    minWidth: 340,
    minHeight: 300,
    singleton: true,
    render(win) {
      let tab = 'change';
      let sort = store.get('arp:sort', 'category');
      let selected = null;
      const navBtns = {};
      const nav = h(
        'nav',
        { class: 'arp__nav', 'aria-label': 'Add or Remove Programs' },
        [
          ['change', 'change-programs', 'Change or Remove Programs'],
          ['add', 'add-programs', 'Add New Programs'],
          ['components', 'windows-components', 'Add/Remove Windows Components'],
        ].map(([id, icon, label]) =>
          (navBtns[id] = h('button', { class: 'arp__navbtn', type: 'button', onClick: () => ((tab = id), renderMain()) }, XP.iconImg(icon, 32), label))
        )
      );
      const main = h('div', { class: 'arp__main' });
      win.body.append(h('div', { class: 'arp' }, nav, main));

      const usage = (s) => (s.projects.length ? `Used in ${s.projects.length} project${s.projects.length > 1 ? 's' : ''}` : 'In toolkit');

      function renderMain() {
        Object.entries(navBtns).forEach(([id, b]) => b.classList.toggle('is-selected', id === tab));
        main.replaceChildren();
        if (tab === 'add') {
          main.append(
            h(
              'div',
              { class: 'arp__note' },
              h('p', null, h('strong', null, 'Add a program from CD-ROM or floppy disk')),
              h('div', { class: 'field-row', style: { justifyContent: 'space-between' } }, h('span', null, 'To add a program from a CD-ROM or floppy disk, click CD or Floppy.'), ui.button('CD or Floppy', { disabled: true })),
              h('div', { class: 'hr' }),
              h('p', null, h('strong', null, 'Add programs from Microsoft')),
              h(
                'div',
                { class: 'field-row', style: { justifyContent: 'space-between' } },
                h('span', null, 'To add new Windows features, device drivers, and system updates over the Internet, click Windows Update.'),
                ui.button('Windows Update', { onClick: () => dialog.message({ title: 'Windows Update', text: 'Your computer is up to date.\n\nThere are no new updates available for your computer.', icon: 'info', parent: win }) })
              )
            )
          );
          return;
        }
        if (tab === 'components') {
          const comps = ['Accessories and Utilities', 'Fax Services', 'Indexing Service', 'Internet Explorer', 'Management and Monitoring Tools', 'Networking Services', 'Outlook Express', 'Windows Messenger'];
          main.append(
            h(
              'div',
              { class: 'arp__note' },
              h('p', null, h('strong', null, 'Windows Components')),
              h('p', null, 'To add or remove a component, click the checkbox. A shaded box means that only part of the component will be installed.'),
              h('div', { class: 'listbox', style: { height: '170px' } }, comps.map((c, i) => h('label', { class: 'listbox__item' }, h('input', { class: 'xp-check', type: 'checkbox', checked: i !== 1 && i !== 2, disabled: true }), XP.iconImg('windows-components', 16), c)))
            )
          );
          return;
        }

        const select = h(
          'select',
          { class: 'xp-select', 'aria-label': 'Sort by' },
          [
            ['category', 'Category'],
            ['name', 'Name'],
            ['usage', 'Usage'],
          ].map(([v, l]) => h('option', { value: v }, l))
        );
        select.value = sort;
        select.addEventListener('change', () => {
          sort = select.value;
          store.set('arp:sort', sort);
          renderList();
        });
        const list = h('div', { class: 'arp__list', role: 'listbox', 'aria-label': 'Currently installed programs', tabindex: '0' });
        main.append(
          h('div', { class: 'arp__bar' }, h('span', null, 'Currently installed programs:'), h('label', { class: 'xp-field' }, 'Sort by:', select)),
          list,
          h('div', { class: 'arp__foot' }, `${ME.skills.length} programs installed. Select a program to see where Nikhil has used it.`)
        );

        function renderList() {
          list.replaceChildren();
          let skills = [...ME.skills];
          if (sort === 'name') skills.sort((a, b) => a.name.localeCompare(b.name));
          if (sort === 'usage') skills.sort((a, b) => b.projects.length - a.projects.length || a.name.localeCompare(b.name));
          const groups = sort === 'category' ? ME.skillCategories.map((c) => [c, skills.filter((s) => s.category === c)]) : [[null, skills]];
          for (const [g, items] of groups) {
            if (g) list.append(h('div', { class: 'arp__group' }, g));
            items.forEach((s) => list.append(row(s)));
          }
          lazyImages(list, list);
        }

        function row(s) {
          const isSel = selected === s;
          const el = h(
            'div',
            { class: 'arp__row' + (isSel ? ' is-selected' : ''), role: 'option', 'aria-selected': String(isSel), tabindex: '-1' },
            h('img', { 'data-src': s.iconUrl, alt: '', width: '28', height: '28', onError: (e) => (e.target.src = XP.icon('app-window', 32)) }),
            h('span', { class: 'arp__row-name' }, s.name),
            h('span', { class: 'arp__row-meta' }, sort === 'category' ? usage(s) : `${s.category} · ${usage(s)}`)
          );
          if (isSel) {
            el.append(
              h(
                'div',
                { class: 'arp__more' },
                h('span', null, s.projects.length ? `Used in: ${s.projects.join(', ')}.` : `Part of Nikhil’s ${s.category.toLowerCase()} toolkit.`),
                ui.button('Remove', { onClick: (e) => (e.stopPropagation(), remove(s)) })
              )
            );
          }
          el.addEventListener('click', () => {
            selected = s;
            renderList();
            list.querySelector('.is-selected')?.focus({ preventScroll: true });
          });
          return el;
        }

        list.addEventListener('keydown', (e) => {
          if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
          e.preventDefault();
          const ordered = [...list.querySelectorAll('.arp__row')].map((r) => ME.skills.find((s) => s.name === $('.arp__row-name', r).textContent));
          const i = ordered.indexOf(selected);
          selected = ordered[clamp(i + (e.key === 'ArrowDown' ? 1 : -1), 0, ordered.length - 1)];
          renderList();
          const cur = list.querySelector('.is-selected');
          cur && (cur.focus({ preventScroll: true }), cur.scrollIntoView({ block: 'nearest' }));
        });

        renderList();
      }

      async function remove(skill) {
        const ok = await dialog.confirm(`Are you sure you want to remove ${skill.name} and all of its components?`, { title: 'Add or Remove Programs', parent: win });
        if (!ok) return;
        const dlg = wm.create({ title: `${skill.name} Uninstall`, dialog: true, modal: true, parent: win, width: 'auto', height: 'auto', closable: false });
        const bar = h('div', { class: 'progress__bar' });
        dlg.body.append(h('div', { style: { padding: '14px 14px 16px', width: '320px' } }, h('p', { style: { margin: '0 0 10px' } }, `Removing ${skill.name}...`), h('div', { class: 'progress' }, bar)));
        dlg.autoSize();
        dlg.center();
        for (let p = 0; p <= 92; p += 4) {
          bar.style.width = p + '%';
          await sleep(45);
        }
        await sleep(350);
        dlg.close(true);
        await dialog.message({ title: 'Add or Remove Programs', text: `${skill.name} could not be removed.\n\nIt is required by other programs on this computer.`, icon: 'error', parent: win });
        eggs.found('uninstall');
      }

      renderMain();
    },
  });

  /* ===================================================== Save As dialog */

  /**
   * XP's common "Save As" dialog. Visitors can save into the Desktop or
   * Local Disk (C:); the files live in their own browser (js/data.js).
   * Resolves { dir, name }, or null when cancelled.
   */
  function saveAsDialog(owner, { name, dir }) {
    return new Promise((resolve) => {
      const dirs = vfs.saveDirs();
      let current = dirs.includes(dir) ? dir : dirs[0];
      const dlg = wm.create({ title: 'Save As', dialog: true, modal: true, parent: owner, width: 'auto', height: 'auto', className: 'saveas-window' });
      const labelOf = (d) => (d === vfs.root ? 'Desktop' : d.name);
      const iconOf = (d) => (d === vfs.root ? 'show-desktop' : d.icon || 'folder');

      const saveIn = h('select', { class: 'xp-select saveas__in', id: dlg.id + '-in' }, dirs.map((d, i) => h('option', { value: String(i) }, labelOf(d))));
      const places = dirs.map((d) =>
        h('button', { class: 'saveas__place', type: 'button', onClick: () => go(d) }, XP.iconImg(iconOf(d), 32), h('span', null, labelOf(d)))
      );
      const list = h('div', { class: 'listbox saveas__list', role: 'listbox', 'aria-label': 'Files' });
      const nameIn = h('input', { class: 'xp-input', id: dlg.id + '-name', value: name, autocomplete: 'off', spellcheck: 'false' });

      let done = false;
      const finish = (v) => {
        if (done) return;
        done = true;
        resolve(v);
        dlg.close(true);
      };

      function go(d) {
        current = d;
        saveIn.value = String(dirs.indexOf(d));
        places.forEach((p, i) => p.classList.toggle('is-selected', dirs[i] === d));
        const files = d.children.filter((c) => c.text != null && !c.children);
        list.replaceChildren(
          ...files.map((c) => {
            const item = h('button', { class: 'listbox__item', type: 'button', role: 'option', title: c.name }, XP.iconImg(c.icon || 'txt', 16), h('span', null, c.name));
            item.addEventListener('click', () => {
              list.querySelectorAll('.is-selected').forEach((x) => x.classList.remove('is-selected'));
              item.classList.add('is-selected');
              nameIn.value = c.name;
            });
            item.addEventListener('dblclick', () => ((nameIn.value = c.name), submit()));
            return item;
          })
        );
      }
      saveIn.addEventListener('change', () => go(dirs[+saveIn.value]));

      async function submit() {
        let n = nameIn.value.trim().replace(/[. ]+$/, '');
        if (!n) return nameIn.focus();
        const problem = (text) => dialog.message({ title: 'Save As', text, icon: 'warning', parent: dlg }).then(() => (nameIn.focus(), nameIn.select()));
        if (/[\\/:*?"<>|]/.test(n)) return problem(`${n}\nThe above file name is invalid.`);
        if (!/\.[a-z0-9]+$/i.test(n)) n += '.txt';
        const existing = vfs.fileIn(current, n);
        if (existing && !existing.userFile) return problem(`${n}\nThis file is set to read-only.\nTry again with a different file name.`);
        if (existing && !(await dialog.confirm(`${n} already exists.\nDo you want to replace it?`, { title: 'Save As', icon: 'warning', parent: dlg }))) return nameIn.focus();
        finish({ dir: current, name: n });
      }

      const row = (label, control, button) => [h('label', { for: control.id || null }, label), control, button || h('span')];
      dlg.body.append(
        h(
          'div',
          { class: 'saveas' },
          h('div', { class: 'saveas__top' }, h('label', { for: saveIn.id }, 'Save in:'), saveIn),
          h('nav', { class: 'saveas__places', 'aria-label': 'Places' }, places),
          list,
          h(
            'div',
            { class: 'saveas__fields' },
            ...row('File name:', nameIn, ui.button('Save', { class: 'is-default', onClick: submit })),
            ...row('Save as type:', h('select', { class: 'xp-select', disabled: true }, h('option', null, 'Text Documents (*.txt)')), ui.button('Cancel', { onClick: () => finish(null) })),
            ...row('Encoding:', h('select', { class: 'xp-select', disabled: true }, h('option', null, 'ANSI')))
          )
        )
      );
      dlg.on('close', () => {
        if (!done) {
          done = true;
          resolve(null);
        }
      });
      dlg.onKey = (e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          finish(null);
        } else if (e.key === 'Enter' && e.target === nameIn) {
          e.preventDefault();
          submit();
        }
      };
      go(current);
      dlg.autoSize();
      dlg.center();
      nameIn.focus();
      nameIn.setSelectionRange(0, name.replace(/\.[a-z0-9]+$/i, '').length);
    });
  }

  /* ============================================================ Notepad */

  apps.register({
    id: 'notepad',
    title: 'Notepad',
    icon: 'notepad',
    width: 600,
    height: 440,
    minWidth: 240,
    minHeight: 160,
    render(win, args) {
      let node = args.node || null;
      let name = node ? node.name : args.title || 'Untitled';
      let text = (node ? node.text : args.text || '').replace(/\r\n/g, '\n');
      if (/^\.LOG/.test(text)) text += `\n${timeDate()}\n`;
      let saved = text;
      let wrap = store.get('notepad:wrap', true);
      let showStatus = store.get('notepad:status', false);

      const ta = h('textarea', { class: 'np__text', spellcheck: 'false', 'aria-label': 'Document' });
      ta.value = text;
      ta.wrap = wrap ? 'soft' : 'off';
      const status = statusbar([{ text: '', grow: true }, { text: 'Ln 1, Col 1' }]);
      status.el.hidden = !showStatus;

      const setTitle = () => win.setTitle(`${name} - Notepad`);
      setTitle();

      const exec = (cmd) => {
        ta.focus();
        document.execCommand(cmd);
      };
      const insertTimeDate = () => {
        ta.setRangeText(timeDate(), ta.selectionStart, ta.selectionEnd, 'end');
        ta.dispatchEvent(new Event('input'));
      };

      const contents = () => ta.value.replace(/\n/g, '\r\n');

      /**
       * Saving never downloads anything: files go into this portfolio's own
       * Desktop / C: drive and are kept in the visitor's browser (js/data.js).
       * Resolves true once the text is saved.
       */
      async function save() {
        if (node && node.userFile) {
          vfs.writeText(node, contents());
          saved = ta.value;
          return true;
        }
        return saveAs();
      }
      async function saveAs() {
        const suggested = /\.[a-z0-9]+$/i.test(name) ? name : name + '.txt';
        const choice = await saveAsDialog(win, { name: suggested, dir: node && node.userFile ? vfs.parentOf(node) : vfs.root });
        if (!choice) return false;
        node = vfs.saveFile(choice.dir, choice.name, contents());
        name = node.name;
        win.key = 'notepad:' + vfs.pathOf(node);
        saved = ta.value;
        setTitle();
        return true;
      }

      win.body.append(
        menu.bar([
          {
            label: 'File',
            items: () => [
              { label: 'New', shortcut: 'Ctrl+N', action: () => apps.open('notepad') },
              { label: 'Open...', shortcut: 'Ctrl+O', action: () => shell.launch('/My Computer') },
              { label: 'Save', shortcut: 'Ctrl+S', action: save },
              { label: 'Save As...', action: saveAs },
              '-',
              { label: 'Exit', action: () => win.close() },
            ],
          },
          {
            label: 'Edit',
            items: () => [
              { label: 'Undo', shortcut: 'Ctrl+Z', action: () => exec('undo') },
              '-',
              { label: 'Cut', shortcut: 'Ctrl+X', action: () => exec('cut') },
              { label: 'Copy', shortcut: 'Ctrl+C', action: () => exec('copy') },
              { label: 'Paste', shortcut: 'Ctrl+V', action: async () => {
                try {
                  const t = await navigator.clipboard.readText();
                  ta.setRangeText(t, ta.selectionStart, ta.selectionEnd, 'end');
                } catch {
                  exec('paste');
                }
              } },
              { label: 'Delete', shortcut: 'Del', action: () => exec('delete') },
              '-',
              { label: 'Select All', shortcut: 'Ctrl+A', action: () => (ta.focus(), ta.select()) },
              { label: 'Time/Date', shortcut: 'F5', action: insertTimeDate },
            ],
          },
          {
            label: 'Format',
            items: () => [
              { label: 'Word Wrap', checked: wrap, action: () => ((wrap = !wrap), (ta.wrap = wrap ? 'soft' : 'off'), store.set('notepad:wrap', wrap)) },
              { label: 'Font...', disabled: true },
            ],
          },
          { label: 'View', items: () => [{ label: 'Status Bar', checked: showStatus, action: () => ((showStatus = !showStatus), (status.el.hidden = !showStatus), store.set('notepad:status', showStatus)) }] },
          { label: 'Help', items: () => [{ label: 'Help Topics', action: () => apps.open('help') }, '-', { label: 'About Notepad', action: () => apps.open('winver', { program: 'Notepad', icon: 'notepad' }) }] },
        ]),
        ta,
        status.el
      );

      const updateCaret = () => {
        const before = ta.value.slice(0, ta.selectionStart).split('\n');
        status.set(1, `Ln ${before.length}, Col ${before[before.length - 1].length + 1}`);
      };
      ['keyup', 'click', 'input', 'select'].forEach((t) => ta.addEventListener(t, updateCaret));

      win.onKey = (e) => {
        const k = e.key.toLowerCase();
        if (e.key === 'F5') {
          e.preventDefault();
          insertTimeDate();
        } else if ((e.ctrlKey || e.metaKey) && k === 's') {
          e.preventDefault();
          save();
        } else if ((e.ctrlKey || e.metaKey) && k === 'n') {
          e.preventDefault();
          apps.open('notepad');
        } else if ((e.ctrlKey || e.metaKey) && k === 'o') {
          e.preventDefault();
          shell.launch('/My Computer');
        }
      };

      win.beforeClose = () => {
        if (ta.value === saved) return true;
        dialog
          .message({
            title: 'Notepad',
            text: `The text in the ${name} file has changed.\n\nDo you want to save the changes?`,
            icon: 'warning',
            parent: win,
            buttons: [
              { label: 'Yes', value: 'yes' },
              { label: 'No', value: 'no' },
              { label: 'Cancel', value: 'cancel' },
            ],
            cancelValue: 'cancel',
          })
          .then(async (v) => {
            if (v === 'yes' && (await save())) win.close(true);
            else if (v === 'no') win.close(true);
          });
        return false;
      };

      ta.focus();
      ta.setSelectionRange(ta.value.length, ta.value.length);
      ta.scrollTop = 0;
    },
  });

  /* ===================================================== Command Prompt */

  const CMD_HOME = '/My Computer/Local Disk (C:)';
  const DOS_DATE = '08/24/2001  12:00 PM';
  const CMD_COLORS = ['#000', '#000080', '#008000', '#008080', '#800000', '#800080', '#808000', '#c0c0c0', '#808080', '#00f', '#0f0', '#0ff', '#f00', '#f0f', '#ff0', '#fff'];

  apps.register({
    id: 'cmd',
    title: 'C:\\WINDOWS\\system32\\cmd.exe',
    icon: 'cmd',
    width: 680,
    height: 420,
    minWidth: 300,
    minHeight: 160,
    render(win, args) {
      const startNode = args.cwd ? vfs.resolve(args.cwd) : null;
      let cwd = startNode && startNode.children && vfs.dosPath(startNode) ? startNode : vfs.resolve(CMD_HOME);
      const historyList = store.get('cmd:history', []);
      let hpos = historyList.length;
      let pending = null; // awaiting Y/N
      let busyRun = false;

      const out = h('div', { class: 'cmd', role: 'log', 'aria-label': 'Command Prompt output' });
      const promptEl = h('span', { class: 'cmd__prompt' });
      const input = h('input', { class: 'cmd__input', type: 'text', spellcheck: 'false', autocomplete: 'off', 'aria-label': 'Command' });
      const line = h('div', { class: 'cmd__line' }, promptEl, input);
      win.body.append(out);

      const dos = (n) => vfs.dosPath(n) || 'C:';
      const prompt = () => (pending ? '' : `${dos(cwd)}${/^[A-Z]:$/i.test(dos(cwd)) ? '\\' : ''}>`);
      const print = (text = '') => {
        out.insertBefore(document.createTextNode(text + '\n'), line);
      };
      const echoCommand = (text) => print(prompt() + text);
      const refreshPrompt = () => {
        promptEl.textContent = pending ? pending.question : prompt();
        out.scrollTop = out.scrollHeight;
      };

      out.append(line);
      print('Microsoft Windows XP [Version 5.1.2600]');
      print('');
      refreshPrompt();

      out.addEventListener('pointerup', () => {
        if (!window.getSelection().toString()) input.focus({ preventScroll: true });
      });

      function resolvePath(arg) {
        let p = arg.replace(/^"|"$/g, '').trim();
        if (!p || p === '.') return cwd;
        let node = cwd;
        const drive = /^([a-z]):\\?/i.exec(p);
        if (drive) {
          node = vfs.resolve('/My Computer').children.find((c) => c.letter && c.letter[0].toLowerCase() === drive[1].toLowerCase());
          if (!node) return null;
          p = p.slice(drive[0].length);
        } else if (p.startsWith('\\')) {
          for (let n = cwd; n; n = vfs.parentOf(n)) if (n.letter) node = n;
          p = p.slice(1);
        }
        for (const part of p.split('\\').filter(Boolean)) {
          if (part === '..') {
            if (!node.letter) node = vfs.parentOf(node) || node;
            continue;
          }
          if (part === '.') continue;
          let next = (node.children || []).find((c) => c.name.toLowerCase() === part.toLowerCase());
          if (next && next.type === 'link' && next.target != null) next = vfs.resolve(next.target);
          if (!next) return null;
          node = next;
        }
        return node;
      }

      const pad = (s, n) => String(s).padStart(n);
      const fakeSize = (n) => (n.text ? n.text.length : n.size ? parseInt(n.size, 10) * 1024 || 512 : 4096);

      function dir(arg) {
        const target = arg ? resolvePath(arg) : cwd;
        if (!target || !target.children) return print('File Not Found');
        const drive = dos(target)[0];
        print(` Volume in drive ${drive} has no label.`);
        print(' Volume Serial Number is 1337-2001');
        print('');
        print(` Directory of ${dos(target)}${target.letter ? '\\' : ''}`);
        print('');
        let files = 0;
        let dirs = 0;
        let bytes = 0;
        if (!target.letter) {
          print(`${DOS_DATE}    <DIR>          .`);
          print(`${DOS_DATE}    <DIR>          ..`);
          dirs += 2;
        }
        for (const c of target.children.filter((x) => !x.hiddenInParent)) {
          if (c.children) {
            dirs++;
            print(`${DOS_DATE}    <DIR>          ${c.name}`);
          } else {
            files++;
            const size = fakeSize(c);
            bytes += size;
            print(`${DOS_DATE}    ${pad(size.toLocaleString('en-US'), 14)} ${c.name}${c.type === 'link' ? '.lnk' : ''}`);
          }
        }
        print(`${pad(files, 16)} File(s) ${pad(bytes.toLocaleString('en-US'), 14)} bytes`);
        print(`${pad(dirs, 16)} Dir(s)  78,643,200,000 bytes free`);
      }

      function tree(node, prefix = '', depth = 0) {
        const kids = (node.children || []).filter((c) => c.children && !c.hiddenInParent);
        kids.forEach((k, i) => {
          const last = i === kids.length - 1;
          print(prefix + (last ? '└───' : '├───') + k.name);
          if (depth < 2) tree(k, prefix + (last ? '    ' : '│   '), depth + 1);
        });
      }

      function typeFile(arg) {
        const n = resolvePath(arg);
        if (!n) return print('The system cannot find the file specified.');
        if (n.children) return print('Access is denied.');
        if (n.project) {
          const p = n.project;
          return [p.name, '='.repeat(p.name.length), p.summary, '', 'Built with: ' + p.tech.join(', '), 'Category:   ' + p.category].forEach((l) => print(l));
        }
        if (n.text != null) return n.text.split(/\r?\n/).forEach((l) => print(l));
        if (n.recycled) eggs.found('recycle');
        print('Access is denied.');
      }

      async function ping(host) {
        if (!host) return print('Usage: ping target_name');
        const clean = host.replace(/^https?:\/\//, '').split('/')[0];
        let hash = 0;
        for (const ch of clean) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
        const ip = `${(hash >>> 24) % 223 + 1}.${(hash >>> 16) & 255}.${(hash >>> 8) & 255}.${hash & 255}`;
        print('');
        print(`Pinging ${clean} [${ip}] with 32 bytes of data:`);
        print('');
        const times = [];
        for (let i = 0; i < 4; i++) {
          await sleep(450);
          if (win.closed) return;
          const t = 12 + ((hash >> (i * 3)) & 31);
          times.push(t);
          print(`Reply from ${ip}: bytes=32 time=${t}ms TTL=54`);
          refreshPrompt();
        }
        print('');
        print(`Ping statistics for ${ip}:`);
        print('    Packets: Sent = 4, Received = 4, Lost = 0 (0% loss),');
        print('Approximate round trip times in milli-seconds:');
        print(`    Minimum = ${Math.min(...times)}ms, Maximum = ${Math.max(...times)}ms, Average = ${Math.round(times.reduce((a, b) => a + b) / 4)}ms`);
      }

      function matrix() {
        const canvas = h('canvas', { class: 'cmd-matrix' });
        canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;background:#000';
        win.body.append(canvas);
        const ctx = canvas.getContext('2d');
        canvas.width = canvas.clientWidth;
        canvas.height = canvas.clientHeight;
        const size = 14;
        const cols = Math.ceil(canvas.width / size);
        const drops = Array.from({ length: cols }, () => Math.random() * -40);
        const glyphs = 'アイウエオカキクケコサシスセソタチツテトナニヌネノ0123456789NIKHIL';
        let raf;
        const started = Date.now();
        const draw = () => {
          ctx.fillStyle = 'rgba(0,0,0,0.08)';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.font = `${size}px monospace`;
          drops.forEach((y, i) => {
            ctx.fillStyle = Math.random() < 0.05 ? '#cfc' : '#0f0';
            ctx.fillText(glyphs[(Math.random() * glyphs.length) | 0], i * size, y * size);
            drops[i] = y * size > canvas.height && Math.random() > 0.97 ? 0 : y + 1;
          });
          if (Date.now() - started > 8000) return stop();
          raf = requestAnimationFrame(draw);
        };
        const stop = () => {
          cancelAnimationFrame(raf);
          canvas.remove();
          removeEventListener('keydown', stop, true);
          print('Wake up, Neo... The Matrix has you.');
          print('');
          refreshPrompt();
          input.focus();
          eggs.found('matrix');
        };
        setTimeout(() => addEventListener('keydown', stop, { capture: true, once: true }), 300);
        canvas.addEventListener('pointerdown', stop);
        draw();
      }

      const HELP = [
        ['ABOUT', `Displays information about ${ME.firstName}.`],
        ['CD', 'Displays the name of or changes the current directory.'],
        ['CLS', 'Clears the screen.'],
        ['COLOR', 'Sets the default console foreground and background colors.'],
        ['CONTACT', `Opens a new e-mail to ${ME.firstName}.`],
        ['DATE', 'Displays the date.'],
        ['DIR', 'Displays a list of files and subdirectories in a directory.'],
        ['ECHO', 'Displays messages.'],
        ['EXIT', 'Quits the CMD.EXE program (command interpreter).'],
        ['HELP', 'Provides Help information for Windows commands.'],
        ['IPCONFIG', 'Displays network configuration.'],
        ['PING', 'Sends packets to a network host.'],
        ['PROJECTS', `Lists ${ME.firstName}'s projects.`],
        ['RESUME', `Opens ${ME.firstName}'s résumé.`],
        ['SHUTDOWN', 'Shuts down (/s), restarts (/r) or logs off (/l) the computer.'],
        ['SKILLS', `Lists ${ME.firstName}'s skills.`],
        ['SOCIAL', `Lists where to find ${ME.firstName} online.`],
        ['START', 'Starts a program, folder or web address.'],
        ['SYSTEMINFO', 'Displays machine specific properties and configuration.'],
        ['TASKLIST', 'Displays all currently open windows.'],
        ['TIME', 'Displays the system time.'],
        ['TITLE', 'Sets the window title for a CMD.EXE session.'],
        ['TREE', 'Graphically displays the directory structure of a drive or path.'],
        ['TYPE', 'Displays the contents of a text file.'],
        ['VER', 'Displays the Windows version.'],
        ['WHOAMI', 'Displays the current user.'],
      ];

      const notRecognized = (c) => {
        print(`'${c}' is not recognized as an internal or external command,`);
        print('operable program or batch file.');
      };

      const commands = {
        help: () => {
          print('For more information on a specific command, type HELP command-name');
          HELP.forEach(([c, d]) => print(c.padEnd(11) + d));
        },
        cls: () => {
          [...out.childNodes].forEach((n) => n !== line && n.remove());
        },
        ver: () => {
          print('');
          print('Microsoft Windows XP [Version 5.1.2600]');
        },
        echo: (a) => print(a || 'ECHO is on.'),
        cd: (a) => {
          if (!a) return print(dos(cwd) + (cwd.letter ? '\\' : ''));
          const n = resolvePath(a.replace(/^\/d\s+/i, ''));
          if (!n || !n.children) return print('The system cannot find the path specified.');
          cwd = n;
        },
        chdir: (a) => commands.cd(a),
        dir: (a) => dir(a),
        type: (a) => (a ? typeFile(a) : print('The syntax of the command is incorrect.')),
        tree: (a) => {
          const n = a ? resolvePath(a) : cwd;
          if (!n || !n.children) return print('Invalid path - ' + a);
          print('Folder PATH listing');
          print('Volume serial number is 1337-2001');
          print(dos(n) + (n.letter ? '\\' : ''));
          tree(n);
        },
        date: () => print('The current date is: ' + new Date().toLocaleDateString('en-US', { weekday: 'short', month: '2-digit', day: '2-digit', year: 'numeric' }).replace(',', '')),
        time: () => print('The current time is: ' + new Date().toLocaleTimeString('en-GB')),
        whoami: () => print('nikhil-pc\\nikhil'),
        hostname: () => print('NIKHIL-PC'),
        ipconfig: () =>
          [
            '',
            'Windows IP Configuration',
            '',
            '',
            'Ethernet adapter Local Area Connection:',
            '',
            '        Connection-specific DNS Suffix  . : portfolio',
            '        IP Address. . . . . . . . . . . . : 192.168.1.7',
            '        Subnet Mask . . . . . . . . . . . : 255.255.255.0',
            '        Default Gateway . . . . . . . . . : 192.168.1.1',
          ].forEach((l) => print(l)),
        ping: (a) => ping(a),
        title: (a) => win.setTitle(a || 'C:\\WINDOWS\\system32\\cmd.exe'),
        color: (a) => {
          const m = /^([0-9a-f])([0-9a-f])$/i.exec(a || '');
          if (!a) {
            out.style.background = '';
            out.style.color = '';
            return;
          }
          if (!m || m[1].toLowerCase() === m[2].toLowerCase()) return print('Sets the default console foreground and background colors. Example: COLOR 0A');
          out.style.background = CMD_COLORS[parseInt(m[1], 16)];
          out.style.color = CMD_COLORS[parseInt(m[2], 16)];
        },
        systeminfo: () =>
          [
            '',
            'Host Name:                 NIKHIL-PC',
            'OS Name:                   Microsoft Windows XP Professional',
            'OS Version:                5.1.2600 Service Pack 3 Build 2600',
            `Registered Owner:          ${ME.name}`,
            `System Up Time:            ${Math.floor(performance.now() / 60000)} Minutes, ${Math.floor((performance.now() / 1000) % 60)} Seconds`,
            'Processor(s):              1 Processor(s) Installed.',
            '                           [01]: x86 Family 15 Model 4 Stepping 1 GenuineIntel ~2992 Mhz',
            'Total Physical Memory:     1,023 MB',
            'Network Card(s):           1 NIC(s) Installed.',
          ].forEach((l) => print(l)),
        tasklist: () => {
          print('');
          print('Image Name                     Window Title');
          print('========================= ========================================');
          wm.list().forEach((w) => print(`${((w.appId || 'window') + '.exe').padEnd(25)} ${w.title}`));
        },
        start: (a) => {
          if (!a) return apps.open('cmd');
          if (!runCommand(a)) print(`The system cannot find the file ${a}.`);
        },
        exit: () => win.close(),
        about: () => {
          print('');
          print(ME.fullName.toUpperCase());
          print(`${ME.role} · ${ME.tagline}`);
          print('');
          ME.about[0].paragraphs.forEach((p) => print(p));
          print('');
          print('Type PROJECTS, SKILLS, SOCIAL or CONTACT for more.');
        },
        projects: () => {
          ME.projectCategories.forEach((c) => {
            print('');
            print(c);
            print('-'.repeat(c.length));
            ME.projects.filter((p) => p.category === c).forEach((p) => print(`  ${p.name.padEnd(15)} ${p.tech.join(', ')}`));
          });
          print('');
          print('Double-click My Projects on the desktop for details.');
        },
        skills: () => {
          ME.skillCategories.forEach((c) => print(`${(c + ':').padEnd(27)} ${ME.skills.filter((s) => s.category === c).map((s) => s.name).join(', ')}`));
        },
        social: () => ME.socials.forEach((s) => print(`${s.label.padEnd(13)} ${s.url.replace(/^mailto:|^tel:/, '')}`)),
        contact: () => {
          print(`Opening a new message to ${ME.email}...`);
          apps.open('mail');
        },
        resume: () => {
          print('Opening Resume.pdf...');
          apps.open('resume');
        },
        shutdown: (a) => {
          const f = (a || '').toLowerCase();
          if (/[-/]l/.test(f)) shell.logoffDialog();
          else if (/[-/][sr]/.test(f)) shell.shutdownDialog();
          else print('Usage: shutdown [-s | -r | -l]');
        },
        matrix,
        hire: () => {
          print(`Opening a new message to ${ME.email}...`);
          eggs.found('hire');
          apps.open('mail', { subject: "Let's work together" });
        },
        format: () => print('Cannot lock current drive.'),
        del: (a) => deleteCmd(a),
        erase: (a) => deleteCmd(a),
        rd: (a) => deleteCmd(a),
        rmdir: (a) => deleteCmd(a),
        rm: (a) => deleteCmd(a),
        regedit: () => shell.regedit(),
      };

      function deleteCmd(a) {
        const arg = (a || '').replace(/\/[sq]\s*/gi, '').trim();
        const n = arg ? resolvePath(arg) : null;
        if (!arg) return print('The syntax of the command is incorrect.');
        if (!n) return print('Could Not Find ' + arg);
        if (n.onDelete) {
          pending = {
            question: `${dos(n)}, Are you sure (Y/N)? `,
            answer: (yes) => (yes ? n.onDelete() : null),
          };
          return;
        }
        // Like the real DEL, the visitor's own files are deleted outright (not to the Recycle Bin).
        if (n.userFile) return vfs.remove(n);
        print('Access is denied.');
      }

      async function execute(raw) {
        const text = raw.trim();
        if (!text) return;
        if (/^[a-z]:$/i.test(text)) {
          const n = resolvePath(text + '\\');
          if (n) cwd = n;
          else print('The system cannot find the drive specified.');
          return;
        }
        const [, cmd, rest = ''] = /^(\S+)\s*(.*)$/.exec(text);
        const c = cmd.toLowerCase();
        if (commands[c]) return commands[c](rest.trim());
        if (c === 'cd..' || c === 'cd\\') return commands.cd(c.slice(2));
        if (RUN[c.replace(/\.exe$/, '')]) return RUN[c.replace(/\.exe$/, '')]();
        notRecognized(cmd);
      }

      input.addEventListener('keydown', async (e) => {
        if (busyRun) {
          e.preventDefault();
          return;
        }
        if (e.key === 'Enter') {
          e.preventDefault();
          const value = input.value;
          input.value = '';
          if (pending) {
            const p = pending;
            pending = null;
            print(p.question + value);
            p.answer(/^y/i.test(value.trim()));
            refreshPrompt();
            return;
          }
          echoCommand(value);
          if (value.trim()) {
            historyList.push(value);
            if (historyList.length > 50) historyList.shift();
            store.set('cmd:history', historyList);
          }
          hpos = historyList.length;
          busyRun = true;
          try {
            await execute(value);
          } catch (err) {
            console.error(err);
            print('The system cannot execute the specified program.');
          }
          busyRun = false;
          if (!win.closed) {
            print('');
            refreshPrompt();
          }
        } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault();
          hpos = clamp(hpos + (e.key === 'ArrowUp' ? -1 : 1), 0, historyList.length);
          input.value = historyList[hpos] || '';
        } else if (e.key === 'Tab') {
          e.preventDefault();
          const m = /^(.*?)(\S*)$/.exec(input.value);
          const partial = m[2].replace(/^"/, '').toLowerCase();
          const hit = (cwd.children || []).find((c) => c.name.toLowerCase().startsWith(partial));
          if (hit) input.value = m[1] + (/\s/.test(hit.name) ? `"${hit.name}"` : hit.name);
        } else if (e.key === 'Escape') {
          input.value = '';
        } else if (e.ctrlKey && e.key.toLowerCase() === 'c' && !input.selectionStart === input.selectionEnd) {
          print(prompt() + input.value + '^C');
          input.value = '';
        }
      });

      win.on('focus', () => setTimeout(() => input.focus({ preventScroll: true }), 0));
      input.focus();
    },
  });

  /* ======================================================= Contact Me */

  /**
   * A real contact form: messages go to /api/contact (api/contact.js), which
   * e-mails them to me. The checks here match the server's, so visitors get
   * clear messages before anything is sent.
   */
  const CONTACT_LIMITS = { name: 80, email: 254, subject: 150, message: 5000 };
  const CONTACT_EMAIL = /^[^\s@<>()[\]\\,;:"]{1,64}@[a-z0-9.-]{1,253}\.[a-z]{2,24}$/i;

  // Original artwork in the XP style (no Microsoft animation files are used).
  const ENVELOPE_SVG =
    '<svg viewBox="0 0 28 20" aria-hidden="true"><rect x=".5" y=".5" width="27" height="19" rx="1.5" fill="#fbf8ea" stroke="#857852"/><path d="M1.5 18.5l10-7.5M26.5 18.5l-10-7.5" fill="none" stroke="#cfc6a3"/><path d="M1 1.5l13 10 13-10" fill="none" stroke="#857852"/><rect x="20.5" y="3" width="4.5" height="5" fill="#d9463b" stroke="#9e2a20" stroke-width=".6"/></svg>';
  const BADGE_SVG = {
    sent: '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="9" fill="#2ea52a" stroke="#fff" stroke-width="1.5"/><path d="M5.5 10.5l3 3 6-6.5" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    failed: '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="9" fill="#d8322a" stroke="#fff" stroke-width="1.5"/><path d="M6.5 6.5l7 7M13.5 6.5l-7 7" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/></svg>',
  };

  /**
   * Outlook Express-style "Sending Message" dialog: envelopes fly from the
   * outbox to the inbox while the message is on its way, then the same dialog
   * shows the result: a green tick and OK, or a red cross with Try Again / Close.
   * Returns { cancelled: Promise, finish({ ok, title, text }) -> Promise<'ok' | 'retry' | 'close'> }.
   */
  function sendingDialog(owner, recipient) {
    const started = performance.now();
    const dlg = wm.create({ title: 'Sending Message', dialog: true, modal: true, parent: owner, width: 'auto', height: 'auto', className: 'sending-window' });
    const env = (cls) => h('span', { class: 'sending__env ' + cls, html: ENVELOPE_SVG });
    const badge = h('span', { class: 'sending__badge' });
    const path = h('span', { class: 'sending__path', html: '<svg aria-hidden="true"><path/></svg>' });
    const stuck = env('sending__env--stuck');
    stuck.append(h('span', { class: 'sending__badge', html: BADGE_SVG.failed }));
    const flight = h(
      'div',
      { class: 'sending__flight', 'aria-hidden': 'true' },
      path,
      h('span', { class: 'sending__end' }, XP.iconImg('outlook', 48)),
      h('span', { class: 'sending__end' }, XP.iconImg('email', 48), badge),
      env('sending__env--fly'),
      env('sending__env--fly sending__env--late'),
      stuck
    );
    /**
     * One curve, shared by the dots and the envelopes: from the outbox's right
     * edge to the inbox's left edge, both at the icons' middle, arcing above.
     * The envelopes fly along exactly this path (CSS offset-path), so the
     * dotted line and the flight always match, at any dialog width.
     */
    function layoutFlight() {
      const w = flight.clientWidth;
      const h2 = flight.clientHeight / 2;
      const d = `M ${54} ${h2} Q ${w / 2} ${h2 - 44} ${w - 54} ${h2}`;
      path.querySelector('path').setAttribute('d', d);
      flight.style.setProperty('--flight', `path('${d}')`);
    }
    const title = h('strong', { class: 'sending__title' }, 'Sending message...');
    const text = h('p', { class: 'sending__text' }, `To: ${recipient}`);
    const bar = h('div', { class: 'progress sending__progress', role: 'progressbar', 'aria-label': 'Sending' }, h('div', { class: 'progress__bar' }));
    const box = h('div', { class: 'sending is-busy', role: 'status', 'aria-live': 'polite' }, flight, title, text, bar);
    const buttons = h('div', { class: 'dialog-buttons' });
    dlg.body.append(box, buttons);

    let phase = 'busy';
    let cancel;
    let choose;
    const cancelled = new Promise((r) => (cancel = r));
    const setButtons = (list) => {
      buttons.replaceChildren(...list.map(([label, value, isDefault]) => ui.button(label, { class: isDefault ? 'is-default' : '', onClick: () => pick(value) })));
      const def = buttons.querySelector('.is-default') || buttons.firstChild;
      if (def) def.focus();
    };
    function pick(value) {
      if (phase === 'busy') {
        phase = 'cancelled';
        cancel();
      } else if (choose) choose(value);
      dlg.close(true);
    }
    setButtons([['Cancel', 'cancel', false]]);
    dlg.on('close', () => {
      if (phase === 'busy') {
        phase = 'cancelled';
        cancel();
      } else if (choose) choose(phase === 'sent' ? 'ok' : 'close');
    });
    dlg.onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        pick(phase === 'sent' ? 'ok' : 'close');
      }
    };
    dlg.autoSize();
    dlg.center();
    layoutFlight();
    buttons.firstChild.focus();

    async function finish(result) {
      if (phase !== 'busy') return 'close';
      // Let at least one envelope complete its flight, so a fast reply doesn't just flash by.
      await sleep(Math.max(0, 1300 - (performance.now() - started)));
      if (phase !== 'busy') return 'close';
      phase = result.ok ? 'sent' : 'failed';
      box.className = `sending is-${phase}`;
      dlg.setTitle(result.ok ? 'Message Sent' : 'Message Not Sent');
      title.textContent = result.title;
      text.textContent = result.text;
      if (result.ok) {
        badge.innerHTML = BADGE_SVG.sent;
        bar.setAttribute('aria-valuenow', '100');
        setButtons([['OK', 'ok', true]]);
      } else setButtons([['Try Again', 'retry', true], ['Close', 'close', false]]);
      sound.play(result.ok ? 'info' : 'error'); // in the same frame as the new state
      dlg.autoSize();
      return new Promise((r) => (choose = r));
    }
    return { cancelled, finish };
  }
  apps.register({
    id: 'mail',
    title: 'Contact Me',
    icon: 'outlook',
    width: 780,
    height: 520,
    minWidth: 320,
    minHeight: 320,
    singleton: true,
    center: true,
    render(win, args) {
      const online = ME.socials.filter((s) => s.url.startsWith('http'));
      const phone = social('phone');
      const openedAt = performance.now();
      const field = (id, props) => h('input', { class: 'xp-input', id: `${win.id}-${id}`, autocomplete: 'off', ...props });
      const to = field('to', { value: `${ME.fullName} <${ME.email}>`, readonly: true });
      const name = field('name', { autocomplete: 'name', maxlength: CONTACT_LIMITS.name, placeholder: 'Your name', 'aria-required': 'true' });
      const email = field('email', { type: 'email', autocomplete: 'email', maxlength: CONTACT_LIMITS.email, placeholder: 'you@example.com', spellcheck: 'false', 'aria-required': 'true' });
      const subject = field('subject', { maxlength: CONTACT_LIMITS.subject, value: args.subject || '' });
      const body = h('textarea', { class: 'mail__body', 'aria-label': 'Message', 'aria-required': 'true', maxlength: CONTACT_LIMITS.message, placeholder: 'Write your message here.' });
      body.value = args.body || '';
      // Hidden from people; spam bots fill it in, and the server then quietly drops the message.
      const trap = h('input', { class: 'mail__trap', name: 'website', tabindex: '-1', autocomplete: 'off', 'aria-hidden': 'true' });

      const exec = (cmd) => {
        const t = document.activeElement && document.activeElement.matches('input, textarea') ? document.activeElement : body;
        t.focus();
        document.execCommand(cmd);
      };

      async function copyAddress(anchor) {
        try {
          await navigator.clipboard.writeText(ME.email);
          XP.balloon({ title: 'E-mail address copied', text: ME.email, icon: 'info', anchor, timeout: 3500 });
        } catch {
          dialog.message({ title: 'E-mail address', text: ME.email, icon: 'info', parent: win });
        }
      }

      /** The first problem with the form, as { field, text }, or null. */
      function check(d) {
        if (!d.name) return { field: name, text: 'Please type your name.' };
        if (d.email.length > CONTACT_LIMITS.email || !CONTACT_EMAIL.test(d.email)) return { field: email, text: 'Please type a valid e-mail address, so I can reply to you.' };
        if (!d.message) return { field: body, text: 'Please type a message.' };
        return null;
      }

      const inputs = [name, email, subject, body];
      let sending = false;
      function setSending(on) {
        sending = on;
        sendBtn.disabled = on;
        inputs.forEach((i) => (i.readOnly = on));
      }

      async function send() {
        if (sending) return;
        const d = {
          name: name.value.trim(),
          email: email.value.trim(),
          subject: subject.value.trim(),
          message: body.value.trim(),
          website: trap.value,
          elapsed: Math.round(performance.now() - openedAt),
        };
        const problem = check(d);
        if (problem) {
          await dialog.message({ title: 'Contact Me', text: problem.text, icon: 'warning', parent: win });
          problem.field.focus();
          return;
        }

        setSending(true);
        const progress = sendingDialog(win, ME.fullName);
        const ctrl = new AbortController();
        let timedOut = false;
        let userCancelled = false;
        progress.cancelled.then(() => {
          userCancelled = true;
          ctrl.abort();
        });
        const timer = setTimeout(() => ((timedOut = true), ctrl.abort()), 20000);
        let result;
        try {
          const r = await fetch('api/contact', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d), signal: ctrl.signal });
          const json = await r.json().catch(() => ({}));
          result = r.ok && json.ok ? { ok: true } : { ok: false, status: r.status, error: json.error };
        } catch {
          result = { ok: false, offline: navigator.onLine === false };
        }
        clearTimeout(timer);
        if (userCancelled) {
          setSending(false);
          body.focus();
          return; // nothing more to say: the draft is still here
        }

        let outcome;
        if (result.ok) {
          outcome = { ok: true, title: 'Your message has been sent.', text: `Thank you, ${d.name.split(' ')[0]}! I'll reply to ${d.email} as soon as I can.` };
        } else {
          let why;
          if (result.offline) why = "This computer isn't connected to the Internet. Check your connection and try again.";
          else if (timedOut) why = 'The server took too long to answer. Please try again.';
          else if ((result.status === 400 || result.status === 429) && result.error) why = result.error;
          else why = `Please try again in a few minutes, or write to me at ${ME.email}.`;
          outcome = { ok: false, title: "Your message couldn't be sent.", text: why };
        }
        const choice = await progress.finish(outcome);
        setSending(false);
        if (result.ok) return win.close(true);
        if (choice === 'retry') return send();
        (result.status === 400 ? inputs.find((i) => !i.value.trim()) || body : body).focus();
      }
      const sendBtn = tbBtn('send-mail', 'Send', send);
      sendBtn.classList.add('tb-btn--primary');
      const copyBtn = tbBtn('copy', 'Copy E-mail Address', () => copyAddress(copyBtn), { small: true });
      const side = pane([
        {
          title: 'Reach Me Directly',
          special: true,
          links: [
            { label: ME.email, icon: 'email', action: () => copyAddress(win.el) },
            { label: phone.handle, icon: 'phone', action: () => shell.openUrl(phone.url) },
          ],
        },
        { title: 'Find Me Online', links: online.map((s) => ({ label: `${s.label}: ${s.handle}`, icon: s.icon, action: () => shell.openUrl(s.url) })) },
      ]);

      const row = (label, input, icon) => [h('label', { for: input.id }, icon ? XP.iconImg(icon, 16) : null, label), input];
      win.body.append(
        menu.bar([
          { label: 'File', items: [{ label: 'Send Message', shortcut: 'Ctrl+Enter', action: send }, '-', { label: 'Close', action: () => win.close() }] },
          {
            label: 'Edit',
            items: [
              { label: 'Undo', shortcut: 'Ctrl+Z', action: () => exec('undo') },
              '-',
              { label: 'Cut', shortcut: 'Ctrl+X', action: () => exec('cut') },
              { label: 'Copy', shortcut: 'Ctrl+C', action: () => exec('copy') },
              { label: 'Paste', shortcut: 'Ctrl+V', action: () => exec('paste') },
            ],
          },
          { label: 'Help', items: [{ label: 'Help and Support Center', icon: 'help', action: () => apps.open('help') }] },
        ]),
        h('div', { class: 'app-toolbar', role: 'toolbar', 'aria-label': 'Message toolbar' }, sendBtn, tbSep(), copyBtn),
        h(
          'div',
          { class: 'ex-main' },
          side,
          h(
            'div',
            { class: 'mail__main' },
            h('div', { class: 'mail__fields' }, row('To:', to, 'email'), row('Your name:', name), row('Your e-mail:', email), row('Subject:', subject), trap),
            body,
            h(
              'div',
              { class: 'mail__links' },
              h('a', { href: 'mailto:' + ME.email }, ME.email),
              h('a', { href: phone.url }, phone.handle),
              online.map((s) => h('a', { href: s.url, target: '_blank', rel: 'noopener noreferrer' }, s.label))
            )
          )
        )
      );
      win.onKey = (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
          e.preventDefault();
          send();
        }
      };
      name.focus();
      if (body.value) body.setSelectionRange(body.value.length, body.value.length);
    },
    reopen(win, args) {
      if (args.subject) {
        const s = win.body.querySelector('input[id$="-subject"]');
        if (s && !s.value) s.value = args.subject;
      }
    },
  });

  /* ===================================================== Résumé viewer */

  apps.register({
    id: 'resume',
    title: 'Resume.pdf',
    icon: 'assets/icons/pdf.svg',
    width: 780,
    height: 580,
    minWidth: 320,
    minHeight: 260,
    singleton: true,
    render(win) {
      const embed = !isTouch() && !/Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
      const openTab = () => shell.openUrl(ME.resume);
      win.body.append(
        h('div', { class: 'app-toolbar', role: 'toolbar', 'aria-label': 'Résumé toolbar' }, tbBtn('floppy', 'Download', shell.downloadResume, { small: true }), tbBtn('ie', 'Open in New Tab', openTab, { small: true }), tbSep(), tbBtn('new-mail', 'Contact Me', () => apps.open('mail'), { small: true })),
        embed
          ? h('iframe', { class: 'pdf__frame', src: ME.resume + '#view=FitH', title: `${ME.fullName}'s résumé` })
          : h(
              'div',
              { class: 'pdf__fallback' },
              h('img', { src: 'assets/icons/pdf.svg', alt: '' }),
              h('strong', null, `${ME.fullName}'s Résumé`),
              h('p', null, 'This device opens PDFs in its own viewer.'),
              h('div', { class: 'props__links' }, ui.button('Open résumé', { class: 'is-default', onClick: openTab }), ui.button('Download', { onClick: shell.downloadResume }))
            )
      );
    },
  });

  /* ================================================== Picture viewer */

  const GLYPH = {
    prev: '<svg class="glyph" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="8.5" fill="#4a8af0" stroke="#1c4fb8"/><path d="M11.5 5.5L7 10l4.5 4.5" fill="none" stroke="#fff" stroke-width="2.2"/></svg>',
    next: '<svg class="glyph" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="8.5" fill="#4a8af0" stroke="#1c4fb8"/><path d="M8.5 5.5L13 10l-4.5 4.5" fill="none" stroke="#fff" stroke-width="2.2"/></svg>',
    fit: '<svg class="glyph" viewBox="0 0 20 20" aria-hidden="true"><rect x="2.5" y="3.5" width="15" height="13" fill="#fff" stroke="#3b5ea8"/><path d="M5 9V6h3M15 11v3h-3" fill="none" stroke="#3b5ea8" stroke-width="1.6"/></svg>',
    actual: '<svg class="glyph" viewBox="0 0 20 20" aria-hidden="true"><rect x="2.5" y="3.5" width="15" height="13" fill="#fff" stroke="#3b5ea8"/><text x="10" y="13.5" text-anchor="middle" font-size="8" font-family="Tahoma" fill="#3b5ea8">1:1</text></svg>',
    cw: '<svg class="glyph" viewBox="0 0 20 20" aria-hidden="true"><path d="M15 9a5 5 0 1 1-2-4" fill="none" stroke="#2c8a2c" stroke-width="2"/><path d="M11 2.5l3.5 2.5L11 8" fill="#2c8a2c"/></svg>',
    ccw: '<svg class="glyph" viewBox="0 0 20 20" aria-hidden="true"><path d="M5 9a5 5 0 1 0 2-4" fill="none" stroke="#2c8a2c" stroke-width="2"/><path d="M9 2.5L5.5 5 9 8" fill="#2c8a2c"/></svg>',
  };
  const glyphBtn = (glyph, label, onClick) => h('button', { class: 'tb-btn', type: 'button', title: label, 'aria-label': label, onClick, html: GLYPH[glyph] });

  apps.register({
    id: 'viewer',
    title: 'Windows Picture and Fax Viewer',
    icon: 'jpg',
    width: 660,
    height: 520,
    minWidth: 300,
    minHeight: 240,
    render(win, args) {
      let node = args.node;
      let rotation = 0;
      let slideTimer = null;
      const img = h('img', { alt: '' });
      const stage = h('div', { class: 'iv__stage' }, img);
      const bgBtn = tbBtn('display', 'Set as Desktop Background', () => node.wallpaper && store.set('wallpaper', node.wallpaper) || shell.applyWallpaper(), { small: true, showLabel: false });
      const siblings = () => (vfs.parentOf(node).children || []).filter((c) => c.image);
      const step = (d) => {
        const list = siblings();
        show(list[(list.indexOf(node) + d + list.length) % list.length]);
      };
      const stopSlides = () => clearInterval(slideTimer);

      function show(n) {
        node = n;
        rotation = 0;
        img.style.transform = '';
        img.src = n.image;
        img.alt = n.name;
        win.setTitle(`${n.name} - Windows Picture and Fax Viewer`);
        bgBtn.hidden = !n.wallpaper;
      }

      win.body.append(
        stage,
        h(
          'div',
          { class: 'iv__bar', role: 'toolbar', 'aria-label': 'Picture tools' },
          glyphBtn('prev', 'Previous Image', () => (stopSlides(), step(-1))),
          glyphBtn('next', 'Next Image', () => (stopSlides(), step(1))),
          tbSep(),
          glyphBtn('fit', 'Best Fit', () => stage.classList.remove('is-actual')),
          glyphBtn('actual', 'Actual Size', () => stage.classList.add('is-actual')),
          tbSep(),
          glyphBtn('cw', 'Rotate Clockwise', () => (img.style.transform = `rotate(${(rotation += 90)}deg)`)),
          glyphBtn('ccw', 'Rotate Counterclockwise', () => (img.style.transform = `rotate(${(rotation -= 90)}deg)`)),
          tbSep(),
          bgBtn
        )
      );
      win.onKey = (e) => {
        if (e.key === 'ArrowRight') step(1);
        if (e.key === 'ArrowLeft') step(-1);
      };
      win._show = (n, slideshow) => {
        stopSlides();
        show(n);
        if (slideshow) slideTimer = setInterval(() => step(1), 3500);
      };
      win.on('close', stopSlides);
      win._show(node, args.slideshow);
    },
    reopen(win, args) {
      if (args.node) win._show(args.node, args.slideshow);
    },
  });

  /* ================================================ Display Properties */

  const SCHEMES = [
    ['blue', 'Default (blue)'],
    ['olive', 'Olive Green'],
    ['silver', 'Silver'],
  ];

  apps.register({
    id: 'display',
    title: 'Display Properties',
    icon: 'display',
    width: 412,
    height: 500,
    dialog: true,
    taskbar: true,
    help: true,
    singleton: true,
    render(win) {
      const initial = {
        wallpaper: store.get('wallpaper', 'bliss'),
        pos: store.get('wallpaperPos', 'stretch'),
        color: store.get('desktopColor', '#3a6ea5'),
        saver: store.get('screensaver', { mode: 'logo', wait: 2 }),
        scheme: document.documentElement.dataset.scheme || 'blue',
      };
      const draft = JSON.parse(JSON.stringify(initial));
      let stopPreview = null;
      const stop = () => {
        if (stopPreview) stopPreview();
        stopPreview = null;
      };

      const monitor = (screen) => h('div', { class: 'monitor', 'aria-hidden': 'true' }, h('div', { class: 'monitor__bezel' }, screen), h('div', { class: 'monitor__stand' }));

      function apply() {
        store.set('wallpaper', draft.wallpaper);
        store.set('wallpaperPos', draft.pos);
        store.set('desktopColor', draft.color);
        store.set('screensaver', draft.saver);
        shell.setScheme(draft.scheme);
        shell.applyWallpaper();
        Object.assign(initial, JSON.parse(JSON.stringify(draft)));
      }

      const buttons = dialogButtons(win, {
        onOk: apply,
        onCancel: () => (document.documentElement.dataset.scheme = initial.scheme),
        apply,
      });
      const dirty = () => buttons.dirty();

      const tabs = ui.tabs([
        {
          label: 'Desktop',
          render(panel) {
            stop();
            const screen = h('div', { class: 'monitor__screen' });
            const paint = () => {
              screen.style.backgroundColor = draft.color;
              screen.style.backgroundImage = draft.wallpaper === 'none' ? 'none' : `url("assets/wallpapers/thumbs/${draft.wallpaper}.webp")`;
              screen.style.backgroundSize = draft.pos === 'stretch' ? 'cover' : draft.pos === 'tile' ? '40px auto' : '50% auto';
              screen.style.backgroundRepeat = draft.pos === 'tile' ? 'repeat' : 'no-repeat';
            };
            const list = h('div', { class: 'listbox wp-list', role: 'listbox', 'aria-label': 'Background', tabindex: '0' });
            const options = [{ id: 'none', name: '(None)' }, ...data.WALLPAPERS];
            const renderList = () => {
              list.replaceChildren(
                ...options.map((w) =>
                  h(
                    'button',
                    {
                      class: 'listbox__item' + (draft.wallpaper === w.id ? ' is-selected' : ''),
                      type: 'button',
                      role: 'option',
                      'aria-selected': String(draft.wallpaper === w.id),
                      onClick: () => ((draft.wallpaper = w.id), renderList(), paint(), dirty()),
                    },
                    XP.iconImg(w.id === 'none' ? 'prohibited' : 'jpg', 16),
                    w.name
                  )
                )
              );
            };
            list.addEventListener('keydown', (e) => {
              if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
              e.preventDefault();
              const i = options.findIndex((o) => o.id === draft.wallpaper);
              draft.wallpaper = options[clamp(i + (e.key === 'ArrowDown' ? 1 : -1), 0, options.length - 1)].id;
              renderList();
              paint();
              dirty();
            });
            const posSel = h('select', { class: 'xp-select', id: win.id + '-pos' }, [
              h('option', { value: 'center' }, 'Center'),
              h('option', { value: 'tile' }, 'Tile'),
              h('option', { value: 'stretch' }, 'Stretch'),
            ]);
            posSel.value = draft.pos;
            posSel.addEventListener('change', () => ((draft.pos = posSel.value), paint(), dirty()));
            const color = h('input', { type: 'color', id: win.id + '-color', value: draft.color, style: { width: '64px', height: '22px', padding: '0' } });
            color.addEventListener('input', () => ((draft.color = color.value), paint(), dirty()));
            renderList();
            paint();
            panel.append(
              monitor(screen),
              h(
                'div',
                { class: 'dp-row' },
                h('div', { style: { flex: '1' } }, h('div', null, 'Background:'), list),
                h('div', { style: { width: '110px' } }, h('label', { for: posSel.id }, 'Position:'), posSel, h('div', { style: { height: '8px' } }), h('label', { for: color.id }, 'Color:'), h('div', null, color))
              )
            );
          },
        },
        {
          label: 'Screen Saver',
          render(panel) {
            stop();
            const canvas = h('canvas');
            const screen = h('div', { class: 'monitor__screen', style: { background: '#000' } }, canvas);
            const sel = h('select', { class: 'xp-select', id: win.id + '-saver', style: { flex: '1' } }, [
              h('option', { value: 'none' }, '(None)'),
              ...Object.entries(shell.screensaver.modes).map(([v, l]) => h('option', { value: v }, l)),
            ]);
            sel.value = draft.saver.mode;
            const wait = h('input', { class: 'xp-input', type: 'number', min: '1', max: '60', value: String(draft.saver.wait), id: win.id + '-wait', style: { width: '52px' } });
            const preview = () => {
              stop();
              if (draft.saver.mode !== 'none') requestAnimationFrame(() => (stopPreview = shell.screensaver.render(canvas, draft.saver.mode)));
              else canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
            };
            sel.addEventListener('change', () => ((draft.saver.mode = sel.value), preview(), dirty()));
            wait.addEventListener('input', () => ((draft.saver.wait = clamp(parseInt(wait.value, 10) || 1, 1, 60)), dirty()));
            panel.append(
              monitor(screen),
              h(
                'fieldset',
                { class: 'xp-group' },
                h('legend', null, 'Screen saver'),
                h('div', { class: 'field-row' }, sel, ui.button('Preview', { onClick: () => draft.saver.mode !== 'none' && shell.screensaver.start(draft.saver.mode, { preview: true }) })),
                h('div', { class: 'field-row' }, h('label', { for: wait.id }, 'Wait:'), wait, 'minutes')
              )
            );
            preview();
          },
        },
        {
          label: 'Appearance',
          render(panel) {
            stop();
            const miniWin = (title, active, x, y) => {
              const w = h(
                'div',
                { class: 'xp-window' + (active ? ' is-active' : ''), style: { left: x + 'px', top: y + 'px', width: '230px', height: '92px' } },
                h('div', { class: 'xp-titlebar' }, h('span', { class: 'xp-titlebar__text' }, title), h('div', { class: 'xp-titlebar__controls' }, h('span', { class: 'xp-tb-btn xp-tb-btn--close' }))),
                h('div', { class: 'xp-window__body' }, active ? 'Window Text' : '')
              );
              return w;
            };
            const sel = h('select', { class: 'xp-select', id: win.id + '-scheme', style: { width: '100%' } }, SCHEMES.map(([v, l]) => h('option', { value: v }, l)));
            sel.value = draft.scheme;
            sel.addEventListener('change', () => {
              draft.scheme = sel.value;
              document.documentElement.dataset.scheme = sel.value; // live preview; Cancel reverts
              dirty();
            });
            panel.append(
              h('div', { class: 'scheme-preview', 'aria-hidden': 'true' }, miniWin('Inactive Window', false, 12, 10), miniWin('Active Window', true, 40, 46)),
              h('label', { for: win.id + '-style' }, 'Windows and buttons:'),
              h('select', { class: 'xp-select', id: win.id + '-style', disabled: true, style: { width: '100%', marginBottom: '8px' } }, h('option', null, 'Windows XP style')),
              h('label', { for: sel.id }, 'Color scheme:'),
              sel,
              h('div', { style: { height: '8px' } }),
              h('label', { for: win.id + '-font' }, 'Font size:'),
              h('select', { class: 'xp-select', id: win.id + '-font', disabled: true, style: { width: '100%' } }, h('option', null, 'Normal'))
            );
          },
        },
      ]);
      tabs.el.querySelector('.xp-tabs__panel').style.height = '372px';
      win.body.append(h('div', { class: 'props' }, tabs.el), buttons.el);
      win.on('close', () => {
        stop();
        if (document.documentElement.dataset.scheme !== initial.scheme) document.documentElement.dataset.scheme = initial.scheme;
      });
      win.onKey = (e) => e.key === 'Escape' && (e.preventDefault(), win.close());
      win.onHelp = () => apps.open('help');
    },
  });

  /* ========================================== Sounds and Audio Devices */

  const SOUND_EVENTS = [
    ['Start Windows', 'startup'],
    ['Windows Logon', 'logon'],
    ['Windows Logoff', 'logoff'],
    ['Exit Windows', 'shutdown'],
    ['Critical Stop', 'error'],
    ['Exclamation', 'warning'],
    ['Asterisk', 'info'],
    ['Default Beep', 'ding'],
    ['Balloon Notification', 'notify'],
    ['Secret Found', 'egg'],
    ['Empty Recycle Bin', 'recycle'],
    ['Start Navigation', 'click'],
    ['Menu Command', 'menu'],
    ['Open Program', 'open'],
    ['Close Program', 'close'],
    ['Minimize', 'minimize'],
    ['Restore Up', 'restore'],
    ['Device Connect', 'plugIn'],
    ['Device Disconnect', 'unplug'],
  ];

  apps.register({
    id: 'sounds',
    title: 'Sounds and Audio Devices Properties',
    icon: 'audio',
    width: 412,
    height: 480,
    dialog: true,
    taskbar: true,
    help: true,
    singleton: true,
    render(win) {
      const initial = { volume: sound.volume, muted: sound.muted, scheme: sound.schemeName };
      let selected = SOUND_EVENTS[0][1];
      const tabs = ui.tabs([
        {
          label: 'Volume',
          render(panel) {
            const range = h('input', { class: 'xp-range', type: 'range', min: '0', max: '100', value: String(Math.round(sound.volume * 100)), id: win.id + '-vol', style: { width: '100%' } });
            const mute = h('input', { class: 'xp-check', type: 'checkbox', id: win.id + '-mute' });
            mute.checked = sound.muted;
            range.addEventListener('input', () => sound.setVolume(range.value / 100));
            range.addEventListener('change', () => sound.play('ding', { force: true }));
            mute.addEventListener('change', () => sound.setMuted(mute.checked));
            panel.append(
              h('div', { class: 'props__head' }, XP.iconImg('audio', 32), h('span', null, 'Speakers')),
              h('div', { class: 'hr' }),
              h(
                'fieldset',
                { class: 'xp-group' },
                h('legend', null, 'Device volume'),
                h('div', { class: 'field-row' }, XP.iconImg('volume', 32), h('div', { style: { flex: '1' } }, range, h('div', { style: { display: 'flex', justifyContent: 'space-between' } }, h('span', null, 'Low'), h('span', null, 'High')))),
                h('label', { class: 'xp-field', for: mute.id }, mute, 'Mute'),
                h('div', { style: { height: '6px' } }),
                h('label', { class: 'xp-field' }, h('input', { class: 'xp-check', type: 'checkbox', checked: true, disabled: true }), 'Place volume icon in the taskbar')
              )
            );
          },
        },
        {
          label: 'Sounds',
          render(panel) {
            const schemeSel = h('select', { class: 'xp-select', id: win.id + '-scheme', style: { width: '100%' } }, h('option', { value: 'default' }, 'Windows Default'), h('option', { value: 'none' }, 'No Sounds'));
            schemeSel.value = sound.schemeName;
            schemeSel.addEventListener('change', () => sound.setScheme(schemeSel.value));
            const list = h('div', { class: 'listbox snd-events', role: 'listbox', 'aria-label': 'Program events' });
            const fileBox = h('input', { class: 'xp-input', readonly: true, 'aria-label': 'Sound file', style: { flex: '1' } });
            const playBtn = ui.button('▶', { 'aria-label': 'Play', title: 'Play', style: { minWidth: '32px' }, onClick: () => sound.play(selected, { force: true }) });
            const renderList = () => {
              list.replaceChildren(
                ...SOUND_EVENTS.map(([label, id]) =>
                  h(
                    'button',
                    {
                      class: 'listbox__item' + (selected === id ? ' is-selected' : ''),
                      type: 'button',
                      role: 'option',
                      'aria-selected': String(selected === id),
                      onClick: () => ((selected = id), renderList()),
                      onDblClick: () => sound.play(id, { force: true }),
                    },
                    XP.iconImg('generic-audio', 16),
                    label
                  )
                )
              );
              fileBox.value = sound.fileFor(selected) || '(None)';
            };
            renderList();
            panel.append(
              h('label', { for: schemeSel.id }, 'Sound scheme:'),
              schemeSel,
              h('div', { style: { height: '10px' } }),
              h('div', null, 'Program events:'),
              list,
              h('div', { style: { height: '8px' } }),
              h('div', null, 'Sounds:'),
              h('div', { class: 'field-row', style: { margin: '2px 0 4px' } }, fileBox, playBtn)
            );
          },
        },
      ]);
      tabs.el.querySelector('.xp-tabs__panel').style.height = '350px';
      win.body.append(
        h('div', { class: 'props' }, tabs.el),
        dialogButtons(win, {
          onCancel: () => {
            sound.setVolume(initial.volume);
            sound.setMuted(initial.muted);
            sound.setScheme(initial.scheme);
          },
        }).el
      );
      win.onKey = (e) => e.key === 'Escape' && (e.preventDefault(), win.close());
      win.onHelp = () => apps.open('help');
    },
  });

  /* ================================================ System Properties */

  apps.register({
    id: 'system',
    title: 'System Properties',
    icon: 'system-properties',
    width: 412,
    height: 450,
    dialog: true,
    taskbar: true,
    help: true,
    singleton: true,
    render(win) {
      const tabs = ui.tabs([
        {
          label: 'General',
          render(panel) {
            panel.append(
              h(
                'div',
                { class: 'sys-general' },
                h('div', { class: 'sys-general__logo' }, h('img', { src: 'assets/img/logo.webp', alt: '' })),
                h(
                  'dl',
                  null,
                  h('dt', null, 'System:'),
                  h('dd', null, 'Microsoft Windows XP', h('br'), 'Professional', h('br'), 'Version 2002', h('br'), 'Service Pack 3'),
                  h('dt', null, 'Registered to:'),
                  h('dd', null, ME.name, h('br'), ME.role, h('br'), '76487-OEM-0011903-00102'),
                  h('dt', null, 'Computer:'),
                  h('dd', null, 'Intel(R) Pentium(R) 4 CPU 3.00GHz', h('br'), '3.00 GHz, 1.00 GB of RAM', h('br'), 'Physical Address Extension')
                )
              )
            );
          },
        },
        {
          label: 'Computer Name',
          render(panel) {
            panel.append(
              h('div', { class: 'props__head' }, XP.iconImg('my-computer', 32), h('span', null, 'Windows uses the following information to identify your computer on the network.')),
              h('div', { class: 'hr' }),
              dl([
                ['Computer description:', h('input', { class: 'xp-input', readonly: true, value: `${ME.fullName}'s portfolio`, style: { width: '100%' } })],
                ['Full computer name:', 'NIKHIL-PC'],
                ['Workgroup:', 'WORKGROUP'],
              ]),
              h('div', { class: 'hr' }),
              h('div', { class: 'field-row', style: { justifyContent: 'space-between' } }, h('span', null, 'To rename this computer or join a domain, click Change.'), ui.button('Change...', { disabled: true }))
            );
          },
        },
      ]);
      tabs.el.querySelector('.xp-tabs__panel').style.height = '320px';
      win.body.append(h('div', { class: 'props' }, tabs.el), dialogButtons(win).el);
      win.onKey = (e) => e.key === 'Escape' && (e.preventDefault(), win.close());
      win.onHelp = () => apps.open('help');
    },
  });

  /* ======================================================== About Windows */

  apps.register({
    id: 'winver',
    title: 'About Windows',
    icon: 'info',
    dialog: true,
    width: 'auto',
    height: 'auto',
    autoSize: true,
    center: true,
    render(win, args) {
      const program = args.program || 'Windows';
      win.setTitle(`About ${program}`);
      win.body.append(
        h(
          'div',
          { style: { width: '400px' } },
          h(
            'div',
            { style: { display: 'flex', alignItems: 'center', gap: '10px', padding: '14px 16px', background: 'linear-gradient(90deg,#0a246a,#3d6fe0)', color: '#fff' } },
            h('img', { src: 'assets/img/logo.webp', alt: '', width: '48', height: '48' }),
            h('div', { style: { font: 'bold 24px "Franklin Gothic Medium", Arial, sans-serif' } }, 'Windows', h('span', { class: 'xp-mark' }, 'xp'), h('div', { style: { font: '13px Arial, sans-serif' } }, 'Professional'))
          ),
          h(
            'div',
            { style: { display: 'flex', gap: '12px', padding: '14px 16px 4px', lineHeight: '1.5' } },
            XP.iconImg(args.icon || 'my-computer', 32),
            h(
              'div',
              null,
              h('div', null, `Microsoft ® ${program}`),
              h('div', null, 'Version 5.1 (Build 2600.xpsp_sp3_gdr.080814-1236 : Service Pack 3)'),
              h('div', { class: 'hr' }),
              h('div', null, 'This product is licensed to:'),
              h('div', { style: { paddingLeft: '20px' } }, ME.name, h('br'), ME.role),
              h('div', { class: 'hr' }),
              h('div', null, 'Physical memory available to Windows:   1,048,048 KB')
            )
          ),
          h('div', { class: 'dialog-buttons' }, ui.button('OK', { class: 'is-default', onClick: () => win.close() }))
        )
      );
      win.onKey = (e) => (e.key === 'Escape' || e.key === 'Enter') && (e.preventDefault(), win.close());
    },
  });

  /* ================================================== Date and Time */

  apps.register({
    id: 'datetime',
    title: 'Date and Time Properties',
    icon: 'date-time',
    width: 432,
    height: 380,
    dialog: true,
    taskbar: true,
    help: true,
    singleton: true,
    render(win) {
      let timer = null;
      const tabs = ui.tabs([
        {
          label: 'Date & Time',
          render(panel) {
            clearInterval(timer);
            const now = new Date();
            let month = now.getMonth();
            let year = now.getFullYear();
            const monthSel = h('select', { class: 'xp-select', 'aria-label': 'Month', style: { flex: '1' } }, Array.from({ length: 12 }, (_, i) => h('option', { value: String(i) }, new Date(2000, i, 1).toLocaleString('en-US', { month: 'long' }))));
            const yearIn = h('input', { class: 'xp-input', type: 'number', 'aria-label': 'Year', value: String(year), style: { width: '64px' } });
            monthSel.value = String(month);
            const table = h('table', { 'aria-label': 'Calendar' });
            const renderCal = () => {
              const first = new Date(year, month, 1).getDay();
              const days = new Date(year, month + 1, 0).getDate();
              const cells = Array.from({ length: first }, () => h('td')).concat(
                Array.from({ length: days }, (_, i) => h('td', { class: i + 1 === now.getDate() && month === now.getMonth() && year === now.getFullYear() ? 'is-today' : null }, String(i + 1)))
              );
              const rows = [];
              for (let i = 0; i < cells.length; i += 7) rows.push(h('tr', null, cells.slice(i, i + 7)));
              table.replaceChildren(h('thead', null, h('tr', null, ['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d) => h('th', null, d)))), h('tbody', null, rows));
            };
            monthSel.addEventListener('change', () => ((month = +monthSel.value), renderCal()));
            yearIn.addEventListener('input', () => ((year = +yearIn.value || year), renderCal()));
            renderCal();

            const ns = 'http://www.w3.org/2000/svg';
            const svg = document.createElementNS(ns, 'svg');
            svg.setAttribute('viewBox', '0 0 100 100');
            svg.setAttribute('role', 'img');
            svg.innerHTML =
              '<circle cx="50" cy="50" r="47" fill="#fff" stroke="#7a96df" stroke-width="3"/>' +
              Array.from({ length: 12 }, (_, i) => {
                const a = (i * Math.PI) / 6;
                return `<circle cx="${50 + 39 * Math.sin(a)}" cy="${50 - 39 * Math.cos(a)}" r="${i % 3 ? 1.4 : 2.6}" fill="#0b2f8a"/>`;
              }).join('') +
              '<line id="hh" x1="50" y1="50" x2="50" y2="28" stroke="#0b2f8a" stroke-width="4" stroke-linecap="round"/>' +
              '<line id="mm" x1="50" y1="50" x2="50" y2="17" stroke="#0b2f8a" stroke-width="2.6" stroke-linecap="round"/>' +
              '<line id="ss" x1="50" y1="56" x2="50" y2="14" stroke="#c00" stroke-width="1"/>' +
              '<circle cx="50" cy="50" r="2.6" fill="#0b2f8a"/>';
            const digital = h('input', { class: 'xp-input', readonly: true, 'aria-label': 'Time', style: { width: '110px', textAlign: 'center' } });
            const tick = () => {
              const d = new Date();
              const s = d.getSeconds();
              const m = d.getMinutes() + s / 60;
              const hr = (d.getHours() % 12) + m / 60;
              svg.querySelector('#hh').setAttribute('transform', `rotate(${hr * 30} 50 50)`);
              svg.querySelector('#mm').setAttribute('transform', `rotate(${m * 6} 50 50)`);
              svg.querySelector('#ss').setAttribute('transform', `rotate(${s * 6} 50 50)`);
              svg.setAttribute('aria-label', d.toLocaleTimeString());
              digital.value = d.toLocaleTimeString('en-US');
            };
            tick();
            timer = setInterval(tick, 1000);
            panel.append(
              h(
                'div',
                { class: 'dt' },
                h('fieldset', { class: 'xp-group dt__cal' }, h('legend', null, 'Date'), h('div', { class: 'field-row' }, monthSel, yearIn), table),
                h('fieldset', { class: 'xp-group dt__clock' }, h('legend', null, 'Time'), svg, digital)
              )
            );
          },
        },
        {
          label: 'Time Zone',
          render(panel) {
            clearInterval(timer);
            const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
            const offset = -new Date().getTimezoneOffset();
            const sign = offset >= 0 ? '+' : '-';
            const hh = String(Math.floor(Math.abs(offset) / 60)).padStart(2, '0');
            const mm = String(Math.abs(offset) % 60).padStart(2, '0');
            panel.append(
              h('select', { class: 'xp-select', 'aria-label': 'Time zone', disabled: true, style: { width: '100%' } }, h('option', null, `(GMT${sign}${hh}:${mm}) ${tz.replace(/_/g, ' ')}`)),
              h('div', { style: { height: '12px' } }),
              h('label', { class: 'xp-field' }, h('input', { class: 'xp-check', type: 'checkbox', checked: true, disabled: true }), 'Automatically adjust clock for daylight saving changes')
            );
          },
        },
      ]);
      tabs.el.querySelector('.xp-tabs__panel').style.height = '250px';
      win.body.append(h('div', { class: 'props' }, tabs.el), dialogButtons(win).el);
      win.on('close', () => clearInterval(timer));
      win.onKey = (e) => e.key === 'Escape' && (e.preventDefault(), win.close());
      win.onHelp = () => apps.open('help');
    },
  });

  /* ===================================================== User Accounts */

  apps.register({
    id: 'accounts',
    title: 'User Accounts',
    icon: 'user-accounts',
    width: 560,
    height: 380,
    minWidth: 320,
    minHeight: 260,
    singleton: true,
    render(win) {
      const pic = h('img', { src: shell.avatarSrc(), alt: '' });
      const changePicture = () => {
        const alt = !store.get('avatarAlt', false);
        store.set('avatarAlt', alt);
        pic.src = shell.avatarSrc();
        eggs.found('cat');
      };
      win.body.append(
        h(
          'div',
          { class: 'acct' },
          h('h1', null, 'Pick a task...'),
          h(
            'div',
            { class: 'acct__tasks' },
            h('button', { class: 'xp-link', type: 'button', onClick: changePicture }, 'Change my picture'),
            h('button', { class: 'xp-link', type: 'button', disabled: true }, 'Change an account'),
            h('button', { class: 'xp-link', type: 'button', disabled: true }, 'Create a new account')
          ),
          h('h1', { style: { marginTop: '22px' } }, 'or pick an account to change'),
          h(
            'div',
            { class: 'acct__cards' },
            h('div', { class: 'acct__card' }, pic, h('div', null, h('strong', null, ME.name), h('small', null, 'Computer administrator'))),
            h('div', { class: 'acct__card' }, XP.iconImg('user-accounts', 48), h('div', null, h('strong', null, 'Guest'), h('small', null, 'Guest account is off')))
          )
        )
      );
    },
  });

  /* =================================================================== Run */

  apps.register({
    id: 'run',
    title: 'Run',
    icon: 'run',
    dialog: true,
    taskbar: true,
    width: 'auto',
    height: 'auto',
    autoSize: true,
    singleton: true,
    render(win) {
      const mru = store.get('run:mru', ['cmd', 'notepad', 'about']);
      const listId = win.id + '-mru';
      const input = h('input', { class: 'xp-input', id: win.id + '-open', list: listId, value: mru[0] || '', autocomplete: 'off', spellcheck: 'false' });
      const ok = ui.button('OK', { class: 'is-default', onClick: run });
      function run() {
        const t = input.value.trim();
        if (!t) return;
        if (runCommand(t)) {
          store.set('run:mru', [t, ...mru.filter((m) => m !== t)].slice(0, 8));
          win.close();
        } else cannotFind(t, win);
      }
      win.body.append(
        h(
          'div',
          { class: 'run', style: { width: '360px' } },
          h('div', { class: 'run__intro' }, XP.iconImg('run', 32), h('span', null, 'Type the name of a program, folder, document, or Internet resource, and Windows will open it for you.')),
          h('div', { class: 'field-row' }, h('label', { for: input.id }, 'Open:'), input),
          h('datalist', { id: listId }, mru.map((m) => h('option', { value: m })))
        ),
        h('div', { class: 'dialog-buttons' }, ok, ui.button('Cancel', { onClick: () => win.close() }), ui.button('Browse...', { onClick: () => shell.launch('/My Computer') }))
      );
      input.addEventListener('keydown', (e) => e.key === 'Enter' && (e.preventDefault(), run()));
      win.onKey = (e) => e.key === 'Escape' && (e.preventDefault(), win.close());
      requestAnimationFrame(() => {
        win.moveTo(8, wm.area().h - win.el.offsetHeight - 8);
        input.focus();
        input.select();
      });
    },
  });

  /* ================================================ Terms and Privacy */

  /**
   * Terms of Use, Privacy and Credits, in plain words, shown as the last topic
   * in Help and Support (out of the way). It says what the site actually does:
   * no cookies, tracking or ads; the contact form e-mails me; everything else
   * stays in the visitor's own browser.
   */
  const LEGAL_UPDATED = 'November 30, 2026';
  const ext = (label, url) => h('button', { class: 'xp-link', type: 'button', onClick: () => shell.openUrl(url) }, label);
  const mail = () => h('a', { href: 'mailto:' + ME.email }, ME.email);
  const list = (...items) => Object.assign(items, { list: true });

  /** [[title, ...paragraphs]] -> headings and paragraphs (a list(...) becomes a bulleted list). */
  const legalSections = (blocks) =>
    blocks.map(([title, ...parts]) => [h('h4', null, title), parts.map((p) => (Array.isArray(p) && p.list ? h('ul', null, p.map((li) => h('li', null, li))) : h('p', null, p)))]);

  const LEGAL = [
    [
      'terms',
      'Terms of Use',
      () => [
        ['Using this site', `This is the personal portfolio of ${ME.fullName}. You're welcome to browse it, use the desktop, play the games and share links to it.`],
        [
          'Who owns what',
          `© 2025 to 2026 ${ME.fullName}. The site's code, design, text, résumé and original graphics are mine. Please don't copy, republish or reuse them, in whole or in part, without my written permission. Being able to see the code (in your browser or on GitHub) doesn't give permission to use it.`,
        ],
        [
          'Windows XP',
          'Microsoft, Windows and Windows XP are trademarks of Microsoft Corporation. The Windows XP look, sounds, icons and wallpapers belong to Microsoft and are used here in a non-commercial fan tribute. This site is not made, sponsored or endorsed by Microsoft.',
          ['If you own anything shown here and want it removed, e-mail ', mail(), " and I'll take it down promptly."],
        ],
        ['The contact form', 'Use it to get in touch. Please no spam, abuse or anything unlawful. I read every message, but I may not reply to all of them.'],
        ['No guarantees', 'The site is provided as is. I keep it working as well as I can, but I am not responsible for any loss from using it, or for the content of other websites it links to.'],
        ['Changes', 'I may update these terms. The date above shows the latest version.'],
      ],
    ],
    [
      'privacy',
      'Privacy',
      () => [
        ['In short', 'No cookies, no analytics, no ads and no tracking. The only personal information I receive is what you choose to send with the contact form.'],
        [
          'The contact form',
          'When you send a message, your name, e-mail address, subject and message are e-mailed to me (through Gmail, run by Google). I use them only to read and answer your message, and never sell or share them.',
          'To stop spam, the site briefly uses your IP address to limit how many messages can be sent in a few minutes. It is kept only in memory and is not stored.',
          ['Messages stay in my mailbox only as long as I need them. To have yours deleted, e-mail ', mail(), '.'],
        ],
        [
          'Stored in your own browser',
          'These stay on your device and are never sent to me:',
          list(
            'your settings, such as wallpaper, colour scheme and volume',
            'which secrets you have found, and where you moved desktop icons',
            'files you save in Notepad, and what you delete or restore',
            'a copy of the site itself, so it opens instantly and works offline'
          ),
          "You can remove all of it at any time by clearing this site's data in your browser settings.",
        ],
        ['Hosting', ['The site is hosted by Vercel, which handles technical data such as IP addresses to deliver and protect the site. See ', ext("Vercel's privacy policy", 'https://vercel.com/legal/privacy-policy'), '.']],
        ['Other websites', 'Links to GitHub, LinkedIn, X and Instagram open those sites, which have their own privacy policies.'],
        ['Your rights', ['You can ask what I hold about you, and ask me to correct or delete it. E-mail ', mail(), '.']],
      ],
    ],
    [
      'credits',
      'Credits',
      () => [
        ['Made by', `${ME.fullName}: design, code, the games (Snake and Minefield) and the original artwork, such as the mail and full-screen icons and the sending animation.`],
        ['Windows XP', 'Interface, sounds, icons and wallpapers © Microsoft Corporation, used in a non-commercial fan tribute. The Bliss wallpaper photograph is by Charles O’Rear.'],
        ['Technology logos', ['From ', ext('Devicon', 'https://devicon.dev'), ' (MIT License). Each logo is a trademark of its owner.']],
        [
          'Open-source software',
          list(
            h('span', null, ext('Nodemailer', 'https://nodemailer.com'), ' by Andris Reinman (MIT License) sends the contact form messages.'),
            h('span', null, ext('esbuild', 'https://esbuild.github.io'), ' by Evan Wallace (MIT License) compresses the site when it is published.')
          ),
        ],
        ['Pictures', 'The cat pictures are popular internet images; all rights belong to their creators.'],
        ['Fonts', 'The text uses fonts already on your device (Tahoma, Trebuchet MS, Franklin Gothic); none are downloaded.'],
      ],
    ],
  ];

  /** The Help and Support page: all three parts, with links to jump between them. */
  function legalPage() {
    const parts = LEGAL.map(([id, title, blocks]) => h('section', { class: 'legal__part', id: 'legal-' + id }, h('h3', null, title), legalSections(blocks())));
    const jump = (i) => parts[i].scrollIntoView({ block: 'start', behavior: util.reducedMotion() ? 'auto' : 'smooth' });
    return [
      h('h2', null, 'Terms and Privacy'),
      h('p', { class: 'legal__updated' }, `Last updated: ${LEGAL_UPDATED}`),
      h('p', { class: 'legal__jump' }, LEGAL.map(([, title], i) => [i ? ' · ' : null, h('button', { class: 'xp-link', type: 'button', onClick: () => jump(i) }, title)])),
      ...parts,
    ];
  }

  /* ================================================= Help and Support */

  apps.register({
    id: 'help',
    title: 'Help and Support Center',
    icon: 'help',
    width: 720,
    height: 520,
    minWidth: 320,
    minHeight: 280,
    singleton: true,
    render(win, args) {
      const nav = h('nav', { class: 'hsc__nav', 'aria-label': 'Help topics' });
      const page = h('div', { class: 'hsc__page selectable', tabindex: '-1' });
      let current = 'home';
      const PAGES = {
        home: ['Home', 'help'],
        around: ['Using this computer', 'tour'],
        keys: ['Keyboard shortcuts', 'keyboard'],
        secrets: ['Secrets', 'tip'],
        about: ['About this site', 'info'],
        legal: ['Terms and Privacy', 'certificate'],
      };

      const task = (icon, label, action) => h('button', { class: 'hsc__task', type: 'button', onClick: action }, XP.iconImg(icon, 32), h('span', null, label));

      function go(id) {
        current = id;
        nav.replaceChildren(
          ...Object.entries(PAGES).map(([pid, [label, icon]]) =>
            h('button', { class: 'hsc__navbtn' + (pid === id ? ' is-selected' : ''), type: 'button', 'aria-current': pid === id ? 'page' : null, onClick: () => go(pid) }, XP.iconImg(icon, 16), h('span', null, label))
          )
        );
        page.replaceChildren(...render[id]());
        page.scrollTop = 0;
      }

      const render = {
        home: () => [
          h('h2', null, 'Pick a Help topic'),
          h(
            'div',
            { class: 'hsc__tasks' },
            task('speech', `About ${ME.firstName}`, () => apps.open('about')),
            task('folder', 'Projects', () => shell.launch('/My Projects')),
            task('change-programs', 'Skills', () => apps.open('programs')),
            task('assets/icons/pdf.svg', 'Résumé', () => apps.open('resume')),
            task('outlook', 'Contact', () => apps.open('mail')),
            task('tip', `Secrets (${eggs.count()} of ${eggs.total()} found)`, () => go('secrets'))
          ),
        ],
        around: () => [
          h('h2', null, 'Using this computer'),
          h(
            'ul',
            null,
            h('li', null, 'Double-click an icon on the desktop to open it. On a phone or tablet, tap it once.'),
            h('li', null, 'Click ', h('strong', null, 'start'), ' to open programs, games and settings.'),
            h('li', null, 'Drag a window by its title bar. Double-click the title bar to maximize it.'),
            h('li', null, 'Right-click the desktop, icons, files or the taskbar for more options. On a touch screen, press and hold.'),
            h('li', null, 'My Computer lists everything in one place: About Me, My Projects, My Skills, Resume.pdf and Contact Me.'),
            h('li', null, 'Change the desktop background, screen saver and color scheme in Control Panel → Display.')
          ),
          h('h3', null, 'Games'),
          h('p', null, 'Snake and Minefield are on the desktop, in My Computer, and in start → All Programs → Games.'),
          h('h3', null, 'Sound'),
          h('p', null, 'Click the speaker icon in the notification area to change the volume or turn sound off.'),
        ],
        keys: () => [
          h('h2', null, 'Keyboard shortcuts'),
          h(
            'ul',
            null,
            h('li', null, h('kbd', null, 'Arrow keys'), ' select desktop icons; ', h('kbd', null, 'Enter'), ' opens the selected icon.'),
            h('li', null, h('kbd', null, 'Esc'), ' closes menus and dialog boxes.'),
            h('li', null, h('kbd', null, 'Backspace'), ' opens the parent folder in Windows Explorer.'),
            h('li', null, h('kbd', null, 'F5'), ' refreshes the desktop or a folder. In Notepad it inserts the time and date.'),
            h('li', null, h('kbd', null, 'F2'), ' starts a new game in Snake and Minefield. ', h('kbd', null, 'P'), ' pauses Snake.'),
            h('li', null, h('kbd', null, '↑'), ' and ', h('kbd', null, '↓'), ' recall previous commands in Command Prompt. ', h('kbd', null, 'Tab'), ' completes file names.')
          ),
        ],
        secrets: () => {
          const list = eggs.list();
          const found = list.filter((e) => e.found).length;
          return [
            h('h2', null, 'Secrets'),
            h('div', { class: 'secrets__progress' }, h('div', { class: 'progress', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(list.length), 'aria-valuenow': String(found) }, h('div', { class: 'progress__bar', style: { width: (found / list.length) * 100 + '%' } })), h('strong', null, `${found} of ${list.length} found`)),
            h(
              'ul',
              { class: 'secrets__list' },
              list.map((egg) => {
                const hint = h('small', { hidden: true }, egg.hint);
                return h(
                  'li',
                  { class: egg.found ? '' : 'is-locked' },
                  XP.iconImg(egg.found ? 'success' : 'lock', 16),
                  h('div', null, egg.found ? h('strong', null, egg.name) : h('span', null, 'Not found yet'), egg.found ? h('small', null, egg.blurb) : hint),
                  egg.found ? null : h('button', { class: 'xp-link', type: 'button', onClick: (e) => ((hint.hidden = false), e.target.remove()) }, 'Show hint')
                );
              })
            ),
            h('p', null, h('button', { class: 'xp-link', type: 'button', onClick: async () => (await dialog.confirm('Reset all secrets?', { title: 'Help and Support Center', parent: win })) && (eggs.reset(), go('secrets')) }, 'Reset secrets')),
          ];
        },
        about: () => [
          h('h2', null, 'About this site'),
          h('p', null, `This portfolio was designed and built by ${ME.fullName} as a working Windows XP desktop.`),
          h('p', null, 'It is plain HTML, CSS and JavaScript, with no frameworks. Snake and Minefield were written from scratch for this site.'),
          h('p', null, 'This is a fan-made tribute and is not affiliated with or endorsed by Microsoft. Windows and Windows XP are trademarks of Microsoft Corporation.'),
          h('p', null, 'See ', h('button', { class: 'xp-link', type: 'button', onClick: () => go('legal') }, 'Terms and Privacy'), ' for the terms of use, privacy and credits.'),
        ],
        legal: legalPage,
      };

      win.body.append(
        h('div', { class: 'hsc' }, h('header', { class: 'hsc__head' }, XP.iconImg('help', 32), h('div', null, h('h1', null, 'Help and Support Center'), h('p', null, 'Windows XP Professional'))), h('div', { class: 'hsc__main' }, nav, page))
      );
      const off = bus.on('egg', () => current === 'secrets' && go('secrets'));
      win.on('close', off);
      win._go = go;
      go(args.page && render[args.page] ? args.page : 'home');
    },
    reopen(win, args) {
      if (args.page) win._go(args.page);
    },
  });

  /* ======================================================== Calculator */

  apps.register({
    id: 'calc',
    title: 'Calculator',
    icon: 'calculator',
    resizable: false,
    maximizable: false,
    autoSize: true,
    singleton: true,
    render(win) {
      let display = '0';
      let acc = null;
      let op = null;
      let fresh = true;
      let mem = 0;
      let error = false;

      const screen = h('div', { class: 'calc__display', role: 'status', 'aria-live': 'polite' });
      const memEl = h('div', { class: 'calc__mem', 'aria-label': 'Memory indicator' });
      const show = () => {
        screen.textContent = error ? display : display.includes('.') || display.includes('e') ? display : display + '.';
        memEl.textContent = mem ? 'M' : '';
      };
      const num = () => parseFloat(display);
      const fmt = (n) => {
        if (!isFinite(n)) return fail('Result of function is undefined.');
        const s = String(parseFloat(n.toPrecision(15)));
        return s.length > 32 ? n.toExponential(14) : s;
      };
      function fail(msg) {
        error = true;
        display = msg;
        op = null;
        acc = null;
        fresh = true;
        return msg;
      }
      const reset = () => ((display = '0'), (acc = null), (op = null), (fresh = true), (error = false));

      function digit(d) {
        if (error) reset();
        if (fresh) {
          display = d === '.' ? '0.' : d;
          fresh = false;
        } else if (d === '.') {
          if (!display.includes('.')) display += '.';
        } else if (display === '0') display = d;
        else if (display.replace(/[-.]/g, '').length < 32) display += d;
      }
      function compute() {
        const b = num();
        let r = b;
        if (op === '+') r = acc + b;
        if (op === '-') r = acc - b;
        if (op === '*') r = acc * b;
        if (op === '/') {
          if (b === 0) return fail('Cannot divide by zero.');
          r = acc / b;
        }
        display = fmt(r);
        acc = r;
      }
      function operator(o) {
        if (error) return;
        if (op && !fresh) compute();
        if (error) return;
        acc = num();
        op = o;
        fresh = true;
      }
      function equals() {
        if (error) return reset();
        if (op) compute();
        op = null;
        fresh = true;
      }
      function unary(kind) {
        if (error) return;
        const x = num();
        if (kind === 'sqrt') display = x < 0 ? fail('Invalid input for function.') : fmt(Math.sqrt(x));
        if (kind === 'inv') display = x === 0 ? fail('Cannot divide by zero.') : fmt(1 / x);
        if (kind === 'pct') display = fmt(((acc ?? 0) * x) / 100);
        if (kind === 'neg') {
          display = display.startsWith('-') ? display.slice(1) : display === '0' ? '0' : '-' + display;
          return;
        }
        fresh = true;
      }
      function press(k) {
        if (/^[0-9.]$/.test(k)) digit(k);
        else if ('+-*/'.includes(k)) operator(k);
        else if (k === '=') equals();
        else if (k === 'C') reset();
        else if (k === 'CE') {
          if (error) reset();
          display = '0';
          fresh = true;
        } else if (k === 'BS') {
          if (!fresh && !error) display = display.length > 1 && display !== '-0' ? display.slice(0, -1).replace(/^-$/, '0') : '0';
        } else if (k === 'MC') mem = 0;
        else if (k === 'MR') {
          display = fmt(mem);
          fresh = true;
        } else if (k === 'MS') {
          mem = num();
          fresh = true;
        } else if (k === 'M+') {
          mem += num();
          fresh = true;
        } else unary(k);
        show();
      }

      const key = (label, k, cls, aria) => h('button', { class: `calc__key ${cls || ''}`, type: 'button', 'aria-label': aria || label, onClick: () => press(k) }, label);
      const D = (d) => key(d, d);
      const grid = h(
        'div',
        { class: 'calc__grid' },
        key('MC', 'MC', 'calc__key--mem', 'Memory clear'), D('7'), D('8'), D('9'), key('/', '/', 'calc__key--op', 'Divide'), key('sqrt', 'sqrt', '', 'Square root'),
        key('MR', 'MR', 'calc__key--mem', 'Memory recall'), D('4'), D('5'), D('6'), key('*', '*', 'calc__key--op', 'Multiply'), key('%', 'pct', '', 'Percent'),
        key('MS', 'MS', 'calc__key--mem', 'Memory store'), D('1'), D('2'), D('3'), key('-', '-', 'calc__key--op', 'Subtract'), key('1/x', 'inv', '', 'Reciprocal'),
        key('M+', 'M+', 'calc__key--mem', 'Memory add'), D('0'), key('+/-', 'neg', '', 'Negate'), key('.', '.', '', 'Decimal point'), key('+', '+', 'calc__key--op', 'Add'), key('=', '=', 'calc__key--op', 'Equals')
      );
      win.body.append(
        menu.bar([
          {
            label: 'Edit',
            items: [
              { label: 'Copy', shortcut: 'Ctrl+C', action: () => navigator.clipboard && navigator.clipboard.writeText(display) },
              { label: 'Paste', shortcut: 'Ctrl+V', action: async () => {
                try {
                  const t = (await navigator.clipboard.readText()).trim();
                  if (!isNaN(parseFloat(t))) {
                    display = String(parseFloat(t));
                    fresh = false;
                    show();
                  }
                } catch {
                  /* clipboard blocked */
                }
              } },
            ],
          },
          { label: 'View', items: [{ label: 'Standard', radio: true, checked: true }, { label: 'Scientific', radio: true, disabled: true }] },
          { label: 'Help', items: [{ label: 'About Calculator', action: () => apps.open('winver', { program: 'Calculator', icon: 'calculator' }) }] },
        ]),
        h(
          'div',
          { class: 'calc' },
          screen,
          h('div', { class: 'calc__top' }, memEl, key('Backspace', 'BS', 'calc__key--edit'), key('CE', 'CE', 'calc__key--edit', 'Clear entry'), key('C', 'C', 'calc__key--edit', 'Clear')),
          grid
        )
      );
      win.onKey = (e) => {
        const map = { Enter: '=', '=': '=', Escape: 'C', Delete: 'CE', Backspace: 'BS', '%': 'pct', r: 'inv', '@': 'sqrt', F9: 'neg', ',': '.' };
        const k = /^[0-9.+\-*/]$/.test(e.key) ? e.key : map[e.key];
        if (!k || e.ctrlKey || e.metaKey) return;
        e.preventDefault();
        press(k);
      };
      show();
    },
  });

  /* ======================================================= Games (lazy) */

  apps.register({ id: 'minefield', title: 'Minefield', icon: 'assets/icons/minefield.svg', js: 'js/games/minefield.js', css: 'css/minefield.css', resizable: false, maximizable: false, singleton: true, autoSize: true, center: true });
  apps.register({ id: 'snake', title: 'Snake', icon: 'assets/icons/snake.svg', js: 'js/games/snake.js', css: 'css/snake.css', resizable: false, maximizable: false, singleton: true, autoSize: true, center: true });

  XP.runCommand = runCommand;
})();
