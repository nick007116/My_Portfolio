/*
 * Portfolio XP service worker. tools/build.mjs fills in BUILD and writes the
 * result to dist/sw.js; it is not used when the site runs unbuilt.
 *
 * It keeps the desktop in the visitor's browser, so repeat visits start
 * instantly (and work offline), while every deploy still reaches them:
 *
 *  - The page and its code (_app/…, content-hashed names) are cached per
 *    build. A deploy changes this file; the browser installs the new build in
 *    the background and the visitor gets it on their next visit. The previous
 *    build's code is kept so a page that's still open keeps working.
 *  - Icons, wallpapers, sounds and other files are cached the first time
 *    they're used and checked against the hash this build recorded for them,
 *    so a changed file is downloaded again and an unchanged one never is.
 */
const BUILD = /* BUILD */ { version: 'dev', core: [], files: {} };

const CODE = 'xp-code-' + BUILD.version;
const ASSETS = 'xp-assets';
const META = 'xp-meta';
const ROOT = new URL('./', self.location).pathname;

/** First 16 hex characters of the SHA-256 of a response's body (matches tools/build.mjs). */
async function hashOf(response) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', await response.arrayBuffer()));
  return [...digest.slice(0, 8)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** "/assets/icons/96/folder.webp" -> "assets/icons/96/folder.webp" */
function pathOf(url) {
  const p = decodeURIComponent(url.pathname);
  return p.startsWith(ROOT) ? p.slice(ROOT.length) : null;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CODE);
      await Promise.all(
        BUILD.core.map(async (path) => {
          const response = await fetch(path, { cache: 'no-cache' });
          if (!response.ok) throw new Error(`${path}: ${response.status}`);
          // The page names this build's code files, so it must be exactly this build's page.
          if (BUILD.files[path] && (await hashOf(response.clone())) !== BUILD.files[path]) throw new Error(`${path} changed during deploy`);
          await cache.put(path, response);
        })
      );
      await self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      // Keep this build and the one before it; drop older code.
      const meta = await caches.open(META);
      const stored = await meta.match('builds');
      const builds = stored ? await stored.json() : [];
      const keep = [...builds.filter((v) => v !== BUILD.version).slice(-1), BUILD.version];
      await meta.put('builds', new Response(JSON.stringify(keep)));
      for (const name of await caches.keys()) {
        if (name.startsWith('xp-code-') && !keep.includes(name.slice(8))) await caches.delete(name);
      }
      // Drop cached files this build no longer has, or has changed.
      const assets = await caches.open(ASSETS);
      for (const request of await assets.keys()) {
        const url = new URL(request.url);
        if (BUILD.files[pathOf(url)] !== url.searchParams.get('v')) await assets.delete(request);
      }
      await self.clients.claim();
    })()
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || request.headers.has('range')) return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  const path = pathOf(url);
  if (path === null) return;
  if (request.mode === 'navigate') {
    if (path === '' || path === 'index.html') event.respondWith(page(request));
    return;
  }
  if (path.startsWith('_app/')) event.respondWith(code(request));
  else if (BUILD.files[path]) event.respondWith(asset(request, path));
});

/** The page itself: this build's copy, straight from the cache. */
async function page(request) {
  const cached = (await (await caches.open(CODE)).match('index.html')) || (await caches.match('index.html'));
  if (cached) return cached;
  return fetch(request);
}

/** Content-hashed code: never changes, so any build's cached copy will do. */
async function code(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) await (await caches.open(CODE)).put(request, response.clone());
  return response;
}

/** Everything else the build knows about, cached under its content hash. */
async function asset(request, path) {
  const want = BUILD.files[path];
  const key = `${ROOT}${path}?v=${want}`;
  const cache = await caches.open(ASSETS);
  const cached = await cache.match(key);
  if (cached) return cached;
  let response = await fetch(request);
  if (!response.ok || response.type !== 'basic') return response;
  if ((await hashOf(response.clone())) !== want) {
    // The browser's own cache had an older copy: get the current one.
    response = await fetch(request.url, { cache: 'reload' });
    if (!response.ok || (await hashOf(response.clone())) !== want) return response; // mid-deploy: don't keep it
  }
  await cache.put(key, response.clone());
  return response;
}

/**
 * On the first visit the page downloads things before this worker is running.
 * It sends their URLs once the worker is active so they're kept too — they
 * come from the browser's HTTP cache, so nothing is downloaded twice.
 */
self.addEventListener('message', (event) => {
  if (!event.data || event.data.type !== 'keep' || !Array.isArray(event.data.urls)) return;
  event.waitUntil(
    (async () => {
      for (const href of event.data.urls) {
        try {
          const url = new URL(href, self.location);
          const path = url.origin === self.location.origin ? pathOf(url) : null;
          if (path && path.startsWith('_app/')) await code(new Request(url));
          else if (path && BUILD.files[path]) await asset(new Request(url), path);
        } catch {
          /* offline or gone: it will be cached next time it's used */
        }
      }
    })()
  );
});
