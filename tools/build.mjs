/**
 * Production build: `npm run build` (Vercel runs it on every deploy; see vercel.json).
 *
 * Writes dist/, the only folder that is deployed. The source files are never
 * changed, so the site still runs unbuilt (open index.html or any static server)
 * while you work on it.
 *
 *  - index.html: the boot / Welcome / desktop styles are inlined, so the boot
 *    screen paints as soon as the HTML arrives, and the four startup scripts
 *    become one minified file, fetched at high priority.
 *  - _app/: minified JS and CSS with a content hash in each name, so browsers
 *    and Vercel's CDN can cache them forever (vercel.json).
 *  - assets/, favicon.png, resume.pdf, og.jpg: copied as they are.
 *  - sw.js: the service worker (tools/sw.js) with this build's file hashes, so
 *    repeat visits load from the visitor's own cache.
 */
import { transform } from 'esbuild';
import { createHash } from 'node:crypto';
import { brotliCompressSync } from 'node:zlib';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const OUT = path.join(ROOT, 'dist');
const COPY = ['assets', 'favicon.png', 'resume.pdf', 'og.jpg'];
// The address written into the link-preview tags in index.html. On Vercel the
// production domain is known at build time, so a custom domain just works.
const SOURCE_SITE = 'https://my-portfolio-one-phi-12.vercel.app';
const SITE = process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : SOURCE_SITE;

const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const hash = (data) => createHash('sha256').update(data).digest('hex').slice(0, 16);
const toPosix = (p) => p.split(path.sep).join('/');

function write(file, data) {
  const full = path.join(OUT, file);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, data);
}

/** Replace a quoted path literal in source code; fail loudly if it isn't there. */
function relink(code, from, to, where) {
  const quoted = `'${from}'`;
  if (!code.includes(quoted)) throw new Error(`${where}: expected to find ${quoted}`);
  return code.split(quoted).join(`'${to}'`);
}

const minifyJs = async (code) => (await transform(code, { loader: 'js', minify: true, legalComments: 'none', charset: 'utf8' })).code;
const minifyCss = async (code) => (await transform(code, { loader: 'css', minify: true, legalComments: 'none', charset: 'utf8' })).code;

/** Write a content-hashed file into _app/ and return its path. */
function emit(name, ext, code) {
  const file = `_app/${name}.${hash(code).slice(0, 10)}.${ext}`;
  write(file, code);
  return file;
}

async function build() {
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });

  // Games: loaded the first time they're opened.
  const games = {};
  for (const id of ['snake', 'minefield']) {
    games[id] = {
      js: emit(id, 'js', await minifyJs(read(`js/games/${id}.js`))),
      css: emit(id, 'css', await minifyCss(read(`css/${id}.css`))),
    };
  }

  // Windows and their styles: downloaded in the background during boot.
  let apps = read('js/apps.js');
  for (const [id, files] of Object.entries(games)) {
    apps = relink(apps, `js/games/${id}.js`, files.js, 'js/apps.js');
    apps = relink(apps, `css/${id}.css`, files.css, 'js/apps.js');
  }
  const appsJs = emit('apps', 'js', await minifyJs(apps));
  const appsCss = emit('apps', 'css', await minifyCss(read('css/apps.css')));

  // The startup scripts, in the order index.html lists them, as one file.
  let html = read('index.html');
  const scripts = [...html.matchAll(/<script defer src="([^"]+)"><\/script>\s*/g)];
  const styles = [...html.matchAll(/<link rel="stylesheet" href="([^"]+)">\s*/g)];
  if (scripts.length < 3 || styles.length < 2) throw new Error('index.html: startup scripts/styles not found');
  let startup = 'self.XP_BUILD=1;\n';
  for (const [, src] of scripts) {
    let code = read(src);
    if (src === 'js/shell.js') {
      code = relink(code, 'css/apps.css', appsCss, src);
      code = relink(code, 'js/apps.js', appsJs, src);
    }
    startup += code + '\n;\n';
  }
  const appJs = emit('app', 'js', await minifyJs(startup));

  // Boot/Welcome/desktop styles inline: no stylesheet request before first paint.
  const css = await minifyCss(styles.map(([, href]) => read(href)).join('\n'));
  // (Function replacements: a "$" in the CSS must not be read as a replace pattern.)
  html = html.replace(styles[0][0], () => `<style>${css}</style>\n  `);
  for (const s of styles.slice(1)) html = html.replace(s[0], () => '');
  html = html.replace(scripts[0][0], () => `<script defer fetchpriority="high" src="${appJs}"></script>\n`);
  for (const s of scripts.slice(1)) html = html.replace(s[0], () => '');
  html = html.split(SOURCE_SITE).join(SITE);
  html = html.replace(/^[ \t]+/gm, '').replace(/<!--(?!\[)[\s\S]*?-->\n?/g, '');
  write('index.html', html);

  for (const item of COPY) {
    const from = path.join(ROOT, item);
    if (fs.existsSync(from)) fs.cpSync(from, path.join(OUT, item), { recursive: true });
  }

  // Service worker: every deployed file with its hash.
  const files = {};
  (function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else files[toPosix(path.relative(OUT, full))] = hash(fs.readFileSync(full));
    }
  })(OUT);
  const version = hash(JSON.stringify(files)).slice(0, 12);
  const manifest = { version, core: ['index.html', appJs, appsJs, appsCss], files };
  const sw = read('tools/sw.js').replace(/\/\* BUILD \*\/ \{[^}]*\{\} \}/, () => JSON.stringify(manifest));
  if (!sw.includes(version)) throw new Error('tools/sw.js: BUILD placeholder not found');
  write('sw.js', await minifyJs(sw));

  // Report what a first visit downloads before the desktop appears.
  const kb = (n) => (n / 1024).toFixed(1).padStart(6) + ' KB';
  const row = (file) => {
    const data = fs.readFileSync(path.join(OUT, file));
    return `  ${file.padEnd(34)} ${kb(data.length)}  ${kb(brotliCompressSync(data).length)} br`;
  };
  console.log(`dist/ build ${version}: ${Object.keys(files).length} files`);
  for (const f of ['index.html', appJs, appsJs, appsCss, 'sw.js']) console.log(row(f));
}

build().catch((err) => {
  console.error(err);
  process.exit(1);
});
