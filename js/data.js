/*!
 * Portfolio content + the virtual file system behind My Computer / Explorer.
 *
 * To update the portfolio, edit the ME object below — every window (About Me,
 * My Projects, Add or Remove Programs, Contact Me, Command Prompt…)
 * reads from it. Project `links` are optional: add { label, url } entries and
 * they show up as buttons in the project's Properties window.
 */
(function () {
  'use strict';

  const XP = window.XP;

  /* ============================================================ content */

  const ME = {
    name: 'Urranki Nikhil',
    fullName: 'Nikhil Urranki',
    firstName: 'Nikhil',
    role: 'Software Developer',
    tagline: 'Recent graduate building web, mobile and AI-powered apps',
    status: 'Ready for hire',
    email: 'nick007116@gmail.com',
    phone: '+91 8919551032',
    resume: 'resume.pdf',
    avatar: 'assets/img/avatar.webp',
    avatarAlt: 'assets/img/avatar-shocked.webp',

    about: [
      {
        title: "Hello, I'm Nikhil Urranki",
        paragraphs: [
          "Welcome! I'm a recent graduate, eager to start my career as a developer. I'm passionate about building useful and interesting digital things.",
          "I'm currently looking for opportunities where I can use my skills to create great software and learn from experienced teams.",
        ],
      },
      {
        title: 'My Experience So Far',
        paragraphs: [
          "During my studies, I didn't just hit the books – I built stuff! I completed over 10+ personal projects, diving deep into the practical side of development.",
          'This hands-on work gave me experience in web development, mobile app creation, and even exploring the world of AI. I enjoy tackling challenges and turning ideas into working code.',
        ],
      },
      {
        title: 'My Coding Philosophy (Kind Of)',
        list: [
          ['Build Awesome Things', 'If it doesn\'t make you go "Neat!", is it even worth it? Aiming for the cool factor.'],
          ['Bug Hunter Extraordinaire', 'Tracking down tricky bugs feels like solving a mystery. Sometimes I feel like a detective, other times... well, the bug puts up a good fight!'],
          ['Learn All the Things!', 'My brain is like a sponge, but for code snippets and tech buzzwords. Always upgrading!'],
          ['Teamwork Makes the Dream Work', 'More people means more ideas, more snacks, and someone else to blame when the build breaks (kidding... mostly).'],
        ],
      },
      {
        title: 'When the Keyboard Cools Down',
        paragraphs: [
          "Okay, when I'm not coding, you might find me strategically planning my next attack in Clash of Clans (my base is *Nikhil The*), searching for the perfect playlist to code to, or maybe just staring into the void while my brain compiles its thoughts. It's all part of the ~magic~.",
        ],
      },
    ],

    socials: [
      { id: 'github', label: 'GitHub', handle: '@nick007116', url: 'https://github.com/nick007116', icon: 'assets/icons/brands/github.svg', action: 'View my code' },
      { id: 'linkedin', label: 'LinkedIn', handle: 'Urranki Nikhil', url: 'https://www.linkedin.com/in/nikhil-urranki-2b6515255/', icon: 'assets/icons/brands/linkedin.svg', action: 'Professional profile' },
      { id: 'x', label: 'X (Twitter)', handle: '@Nikhil007116', url: 'https://x.com/Nikhil007116', icon: 'assets/icons/brands/x.svg', action: 'Follow me' },
      { id: 'instagram', label: 'Instagram', handle: '@__urranki_nikhil__', url: 'https://www.instagram.com/__urranki_nikhil__/', icon: 'assets/icons/brands/instagram.svg', action: 'View photos' },
      { id: 'email', label: 'E-mail', handle: 'nick007116@gmail.com', url: 'mailto:nick007116@gmail.com', icon: 'email', action: 'Send a message' },
      { id: 'phone', label: 'Phone', handle: '+91 8919551032', url: 'tel:+918919551032', icon: 'phone', action: 'Call me' },
    ],

    projectCategories: ['Web Applications', 'AI-Powered Applications', 'Mobile Applications'],

    projects: [
      { id: 'campus-sync', featured: true, name: 'Campus Sync', category: 'Web Applications', icon: 'network-folder', summary: 'Platform for college events and placements information. Centralizes communication for students and staff.', tech: ['Next.js', 'Supabase', 'Tailwind CSS'], links: [] },
      { id: 'trackup', name: 'TrackUp', category: 'Web Applications', icon: 'performance', summary: 'Student performance tracking for results and attendance. Provides insights for students and faculty.', tech: ['MongoDB', 'Express', 'React', 'Node.js'], stack: 'MERN Stack', links: [] },
      { id: 'borrowbuddy', name: 'BorrowBuddy', category: 'Web Applications', icon: 'sharing', summary: 'Small borrows webapp connecting buyers and sellers locally. Facilitates easy item lending and borrowing.', tech: ['Next.js', 'Firebase', 'Tailwind CSS'], links: [] },
      { id: 'mediprice', name: 'MediPrice', category: 'Web Applications', icon: 'checklist', summary: 'Checks medicine prices via scraping & includes intake timer. Helps users find the best deals on medications.', tech: ['Flask', 'HTML', 'CSS', 'Tailwind CSS', 'JavaScript'], links: [] },
      { id: 'eduverse', name: 'EduVerse', category: 'Web Applications', icon: 'certificate', summary: 'Secure portal for assignments, exams, and plagiarism checks. Streamlines academic workflows for teachers and students.', tech: ['MongoDB', 'Express', 'React', 'Node.js'], stack: 'MERN Stack', links: [] },
      { id: 'devconnect', featured: true, name: 'DevConnect', category: 'AI-Powered Applications', icon: 'messenger', summary: 'Share code snippets & UML diagrams using AI assistance. Enhances developer collaboration and knowledge sharing.', tech: ['React', 'Node.js', 'Firebase', 'Gemini API'], links: [] },
      { id: 'ruralcare', featured: true, name: 'RuralCare AI', category: 'AI-Powered Applications', icon: 'help', summary: 'AI assistance for doctors treating patients & sending reports. Includes both web portal and mobile app (Flutter).', tech: ['Flask', 'HTML', 'CSS', 'JavaScript', 'Flutter'], links: [] },
      { id: 'textify', name: 'Textify', category: 'AI-Powered Applications', icon: 'document-search', summary: 'Upload and summarize PDFs using AI for easier exam reading. Quickly grasp key information from large documents.', tech: ['Supabase', 'Bootstrap', 'HTML', 'JavaScript'], links: [] },
      { id: 'emergency', name: 'Emergency App', category: 'Mobile Applications', icon: 'phone', summary: 'Application for quick emergency alerts and assistance. Sends location and critical info to contacts rapidly.', tech: ['Flutter', 'Firebase'], links: [] },
    ],

    skillCategories: ['Programming Languages', 'Frontend Technologies', 'Backend Technologies', 'Databases', 'Operating Systems & Tools', 'Cloud & DevOps'],

    skills: [
      { name: 'C', category: 'Programming Languages', icon: 'c' },
      { name: 'Java', category: 'Programming Languages', icon: 'java' },
      { name: 'Python', category: 'Programming Languages', icon: 'python' },
      { name: 'JavaScript', category: 'Programming Languages', icon: 'javascript' },
      { name: 'HTML', category: 'Frontend Technologies', icon: 'html5' },
      { name: 'CSS', category: 'Frontend Technologies', icon: 'css3' },
      { name: 'React', category: 'Frontend Technologies', icon: 'react' },
      { name: 'Next.js', category: 'Frontend Technologies', icon: 'nextjs' },
      { name: 'Tailwind CSS', category: 'Frontend Technologies', icon: 'tailwindcss' },
      { name: 'Flutter', category: 'Frontend Technologies', icon: 'flutter' },
      { name: 'Node.js', category: 'Backend Technologies', icon: 'nodejs' },
      { name: 'Flask', category: 'Backend Technologies', icon: 'flask' },
      { name: 'MongoDB', category: 'Databases', icon: 'mongodb' },
      { name: 'MySQL', category: 'Databases', icon: 'mysql' },
      { name: 'PostgreSQL', category: 'Databases', icon: 'postgresql' },
      { name: 'Firebase', category: 'Databases', icon: 'firebase' },
      { name: 'Supabase', category: 'Databases', icon: 'supabase' },
      { name: 'Linux', category: 'Operating Systems & Tools', icon: 'linux' },
      { name: 'Git', category: 'Operating Systems & Tools', icon: 'git' },
      { name: 'GitHub', category: 'Operating Systems & Tools', icon: 'github' },
      { name: 'AWS', category: 'Cloud & DevOps', icon: 'amazonwebservices' },
      { name: 'Google Cloud Platform', category: 'Cloud & DevOps', icon: 'googlecloud' },
    ],
  };

  ME.skills.forEach((s) => {
    s.iconUrl = `assets/icons/tech/${s.icon}.svg`;
    s.projects = ME.projects.filter((p) => p.tech.includes(s.name)).map((p) => p.name);
  });

  /* ===================================================== easter eggs */

  XP.eggs.define([
    { id: 'hire', name: 'Straight to the Point', hint: 'Click an empty spot on the desktop and type a four-letter word that starts with "h".', blurb: 'A new message to Nikhil is ready.' },
    { id: 'cat', name: 'Cat Person', hint: 'Click the account picture at the top of the Start menu.', blurb: 'Account picture changed.' },
    { id: 'recycle', name: 'Dumpster Diver', hint: 'Open a file in the Recycle Bin.', blurb: 'Found an old file.' },
    { id: 'uninstall', name: 'Nice Try', hint: "Try to remove one of Nikhil's skills in Add or Remove Programs.", blurb: 'Skills cannot be removed.' },
    { id: 'regedit', name: 'Access Denied', hint: 'Ask the Run dialog for the registry editor.', blurb: 'Registry editing is disabled.' },
    { id: 'matrix', name: 'Follow the White Rabbit', hint: "The Command Prompt knows a command that HELP doesn't list. Think green rain.", blurb: 'Wake up, Neo…' },
    { id: 'konami', name: 'Gravity Check', hint: 'Old-school cheat codes still work on the desktop. ↑ ↑ ↓ ↓ …', blurb: 'Press F5 to put the icons back.' },
    { id: 'bsod', name: 'Blue Screen', hint: 'Some folders inside C:\\WINDOWS really should not be deleted.', blurb: 'Windows recovered from a serious error.' },
    { id: 'screensaver', name: 'Idle Hands', hint: 'Leave the computer alone for a couple of minutes.', blurb: 'The screen saver started.' },
    { id: 'minefield-win', name: 'Mine Detector', hint: 'Win a game of Minefield.', blurb: 'Every mine found.' },
    { id: 'snake', name: 'Long Snake', hint: 'Score 25 points in a single game of Snake.', blurb: 'Score of 25 reached.' },
  ]);

  /* ============================================= virtual file system */

  const txt = (name, text, extra = {}) => ({ type: 'file', name, icon: 'txt', typeLabel: 'Text Document', size: `${Math.max(1, Math.round(text.length / 1024))} KB`, text, ...extra });
  const exe = (name, app, extra = {}) => ({ type: 'file', name, icon: extra.icon || 'app-window', typeLabel: 'Application', app, ...extra });
  const img = (name, src, extra = {}) => ({ type: 'file', name, icon: 'jpg', typeLabel: 'JPEG Image', image: src, ...extra });
  const folder = (name, children, extra = {}) => ({ type: 'folder', name, icon: 'folder', typeLabel: 'File Folder', children, ...extra });
  const err = (title, text, icon = 'error') => () => XP.dialog.message({ title, text, icon });
  const cannotOpen = (name) => () =>
    XP.dialog.message({
      title: 'Windows',
      icon: 'warning',
      text: `Windows cannot open this file:\n\nFile: ${name}\n\nTo open this file, Windows needs to know what program created it.`,
    });

  const WALLPAPERS = [
    { id: 'bliss', name: 'Bliss' },
    { id: 'autumn', name: 'Autumn' },
    { id: 'azul', name: 'Azul' },
    { id: 'ascent', name: 'Ascent' },
    { id: 'stonehenge', name: 'Stonehenge' },
    { id: 'tulips', name: 'Tulips' },
  ];

  const wallpaperFiles = () =>
    WALLPAPERS.map((w) => img(`${w.name}.jpg`, `assets/wallpapers/${w.id}.webp`, { wallpaper: w.id, size: '120 KB' }));

  // The first lines of the previous version of this portfolio.
  const OLD_PORTFOLIO = [
    '<!DOCTYPE html>',
    '<html lang="en">',
    '<head>',
    '  <meta charset="UTF-8">',
    '  <meta name="viewport" content="width=device-width, initial-scale=1.0">',
    '  <title>Portfolio</title>',
    '  <link rel="stylesheet" href="style.css">',
    '</head>',
    '<body>',
    '  <div id="background-wrapper">',
    '    <div id="desktop-icons">',
    '      <div class="desktop-icon" id="my-computer" data-window="my-computer-window">',
    '        <img src="Windows XP Icons/My Computer.png" alt="My Computer">',
    '        <span>My Computer</span>',
    '      </div>',
    '      <div class="desktop-icon" id="projects" data-window="projects-window">',
    '        <img src="Windows XP Icons/My Pictures.png" alt="My Projects">',
    '        <span>My Projects</span>',
    '      </div>',
    '    </div>',
    '  </div>',
    '</body>',
    '</html>',
  ].join('\r\n');

  const recycled = () => [
    txt('old_portfolio.html', OLD_PORTFOLIO, { icon: 'html', typeLabel: 'HTML Document', recycled: true }),
    txt(
      'todo.txt',
      ['Portfolio', '---------', '[x] Rebuild the portfolio as a Windows XP desktop', '[x] Boot screen, Welcome screen and Start menu', '[x] Projects, skills and contact windows', '[x] Minefield and Snake', '[ ] Add live demo links to every project'].join('\r\n'),
      { recycled: true }
    ),
    { type: 'file', name: 'project_backup.zip', icon: 'zip', typeLabel: 'Compressed (zipped) Folder', size: '0 KB', recycled: true, open: err('Compressed (zipped) Folders Error', 'The Compressed (zipped) Folder is invalid or corrupted.') },
  ];

  const projectNodes = () =>
    ME.projects.map((p) => ({
      type: 'project',
      name: p.name,
      icon: p.icon,
      typeLabel: p.category.replace(/s$/, ''),
      group: p.category,
      info: p.stack || p.tech.slice(0, 3).join(', '),
      project: p,
    }));

  const resumeNode = (extra = {}) => ({ type: 'file', name: 'Resume.pdf', icon: 'assets/icons/pdf.svg', typeLabel: 'PDF Document', size: '83 KB', app: 'resume', ...extra });

  function buildTree() {
    return {
      type: 'folder',
      name: 'Desktop',
      icon: 'show-desktop',
      address: 'Desktop',
      typeLabel: 'System Folder',
      children: [
        {
          type: 'folder',
          name: 'My Computer',
          icon: 'my-computer',
          typeLabel: 'System Folder',
          address: 'My Computer',
          tasks: 'computer',
          groups: ['Portfolio', 'Games', 'Hard Disk Drives'],
          children: [
            { type: 'file', name: 'About Me', icon: 'speech', typeLabel: 'Profile', group: 'Portfolio', info: ME.role, app: 'about' },
            { type: 'link', name: 'My Projects', icon: 'folder', typeLabel: 'File Folder', group: 'Portfolio', info: `${ME.projects.length} projects`, target: '/My Projects', noArrow: true },
            { type: 'file', name: 'My Skills', icon: 'change-programs', typeLabel: 'Installed Programs', group: 'Portfolio', info: `${ME.skills.length} technologies`, app: 'programs' },
            resumeNode({ group: 'Portfolio' }),
            { type: 'file', name: 'Contact Me', icon: 'outlook', typeLabel: 'E-mail, phone and profiles', group: 'Portfolio', info: ME.email, app: 'mail' },
            exe('Snake', 'snake', { icon: 'assets/icons/snake.svg', group: 'Games', typeLabel: 'Game' }),
            exe('Minefield', 'minefield', { icon: 'assets/icons/minefield.svg', group: 'Games', typeLabel: 'Game' }),
            {
              type: 'folder',
              name: 'Local Disk (C:)',
              icon: 'local-disk',
              typeLabel: 'Local Disk',
              letter: 'C:',
              group: 'Hard Disk Drives',
              info: '73.2 GB free of 80.0 GB',
              children: [
                folder('Program Files', [
                  folder('Accessories', [
                    exe('calc.exe', 'calc', { icon: 'calculator' }),
                    exe('cmd.exe', 'cmd', { icon: 'cmd' }),
                    exe('notepad.exe', 'notepad', { icon: 'notepad' }),
                  ]),
                  folder('Games', [
                    exe('minefield.exe', 'minefield', { icon: 'assets/icons/minefield.svg' }),
                    exe('snake.exe', 'snake', { icon: 'assets/icons/snake.svg' }),
                  ]),
                ]),
                folder('WINDOWS', [
                  folder(
                    'system32',
                    [
                      folder('drivers', [
                        folder('etc', [
                          txt(
                            'hosts',
                            [
                              '# This is a sample HOSTS file used by Microsoft TCP/IP for Windows.',
                              '#',
                              '# This file contains the mappings of IP addresses to host names. Each',
                              '# entry should be kept on an individual line. The IP address should',
                              '# be placed in the first column followed by the corresponding host name.',
                              '',
                              '127.0.0.1       localhost',
                            ].join('\r\n'),
                            { icon: 'text-doc', typeLabel: 'File' }
                          ),
                        ]),
                      ]),
                      exe('calc.exe', 'calc', { icon: 'calculator' }),
                      exe('cmd.exe', 'cmd', { icon: 'cmd' }),
                      exe('notepad.exe', 'notepad', { icon: 'notepad' }),
                      exe('regedit.exe', null, { icon: 'regedit', open: () => XP.shell.regedit() }),
                      { type: 'file', name: 'hal.dll', icon: 'dll', typeLabel: 'Application Extension', size: '131 KB', open: cannotOpen('hal.dll') },
                    ],
                    { system: true, deletable: true, onDelete: () => XP.shell.bsod() }
                  ),
                  folder('Web', [folder('Wallpaper', wallpaperFiles(), { tasks: 'pictures' })]),
                  exe('explorer.exe', 'explorer', { icon: 'explorer' }),
                  exe('notepad.exe', 'notepad', { icon: 'notepad' }),
                  txt('win.ini', ['; for 16-bit app support', '[fonts]', '[extensions]', '[mci extensions]', '[files]', '[Mail]', 'MAPI=1'].join('\r\n'), { icon: 'text-doc', typeLabel: 'Configuration Settings' }),
                ]),
                txt(
                  'boot.ini',
                  ['[boot loader]', 'timeout=30', 'default=multi(0)disk(0)rdisk(0)partition(1)\\WINDOWS', '[operating systems]', 'multi(0)disk(0)rdisk(0)partition(1)\\WINDOWS="Microsoft Windows XP Professional" /fastdetect /noexecute=optin'].join('\r\n'),
                  { icon: 'text-doc', typeLabel: 'Configuration Settings' }
                ),
              ],
            },
            {
              type: 'folder',
              name: 'Control Panel',
              icon: 'control-panel',
              typeLabel: 'System Folder',
              address: 'Control Panel',
              tasks: 'control',
              hiddenInParent: true,
              children: [
                { type: 'applet', name: 'Add or Remove Programs', icon: 'change-programs', app: 'programs', info: 'Install or remove programs and Windows components.' },
                { type: 'applet', name: 'Date and Time', icon: 'date-time', app: 'datetime', info: 'Set the date, time, and time zone for your computer.' },
                { type: 'applet', name: 'Display', icon: 'display', app: 'display', info: 'Change the appearance of your desktop, such as the background, screen saver, colors, and font sizes.' },
                { type: 'applet', name: 'Sounds and Audio Devices', icon: 'audio', app: 'sounds', info: 'Change the sound scheme for your computer, or configure the settings for your speakers.' },
                { type: 'applet', name: 'System', icon: 'system-properties', app: 'system', info: 'See information about your computer system.' },
                { type: 'applet', name: 'User Accounts', icon: 'user-accounts', app: 'accounts', info: 'Change user account settings and pictures.' },
              ],
            },
          ],
        },
        {
          type: 'folder',
          name: 'My Projects',
          icon: 'folder',
          typeLabel: 'File Folder',
          address: 'C:\\Documents and Settings\\Nikhil\\Desktop\\My Projects',
          base: 'C:\\Documents and Settings\\Nikhil\\Desktop\\My Projects',
          tasks: 'projects',
          groups: ME.projectCategories,
          info: `${ME.projects.length} projects`,
          children: projectNodes(),
        },
        {
          type: 'folder',
          name: 'Recycle Bin',
          icon: 'recycle-full',
          typeLabel: 'System Folder',
          address: 'Recycle Bin',
          tasks: 'recycle',
          children: recycled(),
        },
      ],
    };
  }

  /* ---------------------------------------------------------- vfs api */

  const tree = buildTree();
  const parents = new WeakMap();

  function index(node, parent) {
    if (parent) parents.set(node, parent);
    (node.children || []).forEach((c) => index(c, node));
  }
  index(tree, null);

  /** '/My Computer/Local Disk (C:)' -> node. '' or '/' is the Desktop. */
  function resolve(path) {
    if (path == null) return null;
    const parts = String(path).split('/').filter(Boolean);
    let node = tree;
    for (const part of parts) {
      const next = (node.children || []).find((c) => c.name.toLowerCase() === part.toLowerCase());
      if (!next) return null;
      node = next;
    }
    return node;
  }

  function pathOf(node) {
    const parts = [];
    for (let n = node; n && n !== tree; n = parents.get(n)) parts.unshift(n.name);
    return '/' + parts.join('/');
  }

  const parentOf = (node) => parents.get(node) || null;

  /** Base prefix used to build child addresses (C:\…). */
  function baseOf(node) {
    if (!node || node === tree) return '';
    if (node.base) return node.base;
    if (node.letter) return node.letter;
    const parentBase = baseOf(parentOf(node));
    return parentBase ? parentBase + '\\' + node.name : node.name;
  }

  /** What the Explorer address bar shows for a folder. */
  function addressOf(node) {
    if (node.address) return node.address;
    if (node.letter) return node.letter + '\\';
    return baseOf(node);
  }

  /** Find a node from text typed into an address bar / Run box. */
  function find(text) {
    const q = String(text).trim().replace(/[\\/]+$/, '').toLowerCase();
    if (!q) return null;
    let hit = null;
    (function walk(node) {
      if (hit) return;
      const addr = addressOf(node).toLowerCase().replace(/\\$/, '');
      if (addr === q || (node.name && node.name.toLowerCase() === q && node.children)) hit = node;
      (node.children || []).forEach(walk);
    })(tree);
    return hit;
  }

  /* ------------------------------------------- visitor's own changes */

  /**
   * Everything a visitor saves, deletes or restores is kept in *their* browser
   * only (localStorage, via XP.store): nothing is uploaded, nothing is
   * downloaded to their computer, and other visitors never see it.
   *
   *  - Notepad saves text files to the Desktop or to Local Disk (C:).
   *  - Deleting a saved file sends it to the Recycle Bin, where it can be
   *    restored or deleted for good. The portfolio itself can't be deleted.
   *  - Built-in Recycle Bin items can be deleted for good.
   *
   * Stored as  xp:files = { saved: [{dir, name, text, from?}], deleted: [path] }
   */
  const SAVE_DIRS = ['/', '/My Computer/Local Disk (C:)'];
  const BIN = '/Recycle Bin';
  const STORE_KEY = 'files';
  const bin = resolve(BIN);

  const state = () => {
    const s = XP.store.get(STORE_KEY, {});
    return { saved: s.saved || [], deleted: s.deleted || [] };
  };
  const writeState = (s) => XP.store.set(STORE_KEY, s);
  const emit = (node) => XP.bus.emit('vfs:change', node);

  /** Explorer's size column: 0 KB when empty, otherwise whole KB rounded up. */
  const sizeOf = (text) => `${Math.ceil(text.length / 1024)} KB`;

  function makeUserFile(name, text) {
    return { type: 'file', name, icon: 'txt', typeLabel: 'Text Document', size: sizeOf(text), text, userFile: true };
  }

  function attach(dir, node) {
    dir.children.push(node);
    parents.set(node, dir);
  }

  function detach(node) {
    const parent = parentOf(node);
    if (parent) parent.children = parent.children.filter((c) => c !== node);
    return parent;
  }

  /** Look up a file by name in a folder (case-insensitive, like Windows). */
  function fileIn(dir, name) {
    return (dir.children || []).find((c) => c.name.toLowerCase() === name.toLowerCase()) || null;
  }

  /** Write the visitor's files back to storage. */
  function persist() {
    const s = state();
    s.saved = [];
    for (const dir of [...SAVE_DIRS, BIN]) {
      const d = resolve(dir);
      (d ? d.children : []).filter((c) => c.userFile).forEach((c) => s.saved.push({ dir, name: c.name, text: c.text, from: c.from }));
    }
    writeState(s);
  }

  function rememberDeleted(paths) {
    const s = state();
    writeState({ ...s, deleted: [...new Set([...s.deleted, ...paths])] });
  }

  function updateBinIcon() {
    bin.icon = bin.children.length ? 'recycle-full' : 'recycle-empty';
  }

  /** Re-apply this visitor's saved files and deletions on page load. */
  (function restoreState() {
    const s = state();
    for (const path of s.deleted) {
      const node = resolve(path);
      if (node && node !== tree) detach(node);
    }
    for (const f of s.saved) {
      const dir = resolve(f.dir);
      if (!dir || !dir.children || (f.dir !== BIN && fileIn(dir, f.name))) continue;
      const node = makeUserFile(f.name, f.text);
      if (f.dir === BIN) Object.assign(node, { recycled: true, from: f.from || '/' });
      attach(dir, node);
    }
    updateBinIcon();
  })();

  /** Folders a visitor can save into (Save As dialog). */
  function saveDirs() {
    return SAVE_DIRS.map(resolve).filter(Boolean);
  }

  /** "New Text Document.txt" -> "New Text Document (2).txt" when the name is taken. */
  function uniqueName(dir, name) {
    if (!fileIn(dir, name)) return name;
    const dot = name.lastIndexOf('.');
    const [base, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
    let n = 2;
    while (fileIn(dir, `${base} (${n})${ext}`)) n++;
    return `${base} (${n})${ext}`;
  }

  /** Save a visitor's text file. Returns the node, or null if a built-in file has that name. */
  function saveFile(dir, name, text) {
    const existing = fileIn(dir, name);
    if (existing && !existing.userFile) return null;
    if (existing) return writeText(existing, text), existing;
    const node = makeUserFile(name, text);
    attach(dir, node);
    persist();
    emit(dir);
    return node;
  }

  /** Save edited text. Visitors' own files persist (in their browser); built-in files can't be overwritten. */
  function writeText(node, text) {
    if (!node.userFile) return false;
    node.text = text;
    node.size = sizeOf(text);
    persist();
    emit(parentOf(node));
    return true;
  }

  /** Send a visitor's own file to the Recycle Bin. */
  function recycle(node) {
    if (!node.userFile || node.recycled) return false;
    const parent = detach(node);
    if (!parent) return false;
    Object.assign(node, { recycled: true, from: pathOf(parent) });
    attach(bin, node);
    persist();
    updateBinIcon();
    emit(parent);
    emit(bin);
    return true;
  }

  /** Only the visitor's own files can go back where they came from. */
  const restorable = (node) => !!(node && node.recycled && node.userFile);

  /** Put a recycled file back where it was deleted from. */
  function restore(node) {
    if (!restorable(node) || parentOf(node) !== bin) return false;
    detach(node);
    const dir = resolve(node.from) || tree;
    node.name = uniqueName(dir, node.name);
    delete node.recycled;
    delete node.from;
    attach(dir, node);
    persist();
    updateBinIcon();
    emit(dir);
    emit(bin);
    return true;
  }

  /** Delete for good (from the Recycle Bin). */
  function remove(node) {
    const path = pathOf(node);
    const parent = detach(node);
    if (!parent) return;
    if (!node.userFile) rememberDeleted([path]);
    persist();
    updateBinIcon();
    emit(parent);
  }

  function emptyRecycleBin() {
    rememberDeleted(bin.children.filter((c) => !c.userFile).map((c) => BIN + '/' + c.name));
    bin.children = [];
    persist();
    updateBinIcon();
    emit(bin);
  }

  XP.data = { ME, WALLPAPERS };
  XP.vfs = {
    root: tree,
    resolve,
    pathOf,
    parentOf,
    addressOf,
    dosPath: baseOf,
    find,
    saveDirs,
    fileIn,
    uniqueName,
    saveFile,
    writeText,
    recycle,
    restorable,
    restore,
    remove,
    emptyRecycleBin,
  };
})();
