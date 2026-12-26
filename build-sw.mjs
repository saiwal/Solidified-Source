// build-sw.mjs
import { generateSW } from 'workbox-build';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import { ASSET_WEB_PATH, SW_OUT_DIR_REL } from './theme.config.mjs';
import assert from 'assert';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// The stream poll tick (createStreamStore.checkForNew) requests
// /spa/network?...&dbegin=<now> — a brand-new URL every ~30s. Caching those
// would churn the whole offline archive out of the LRU within an hour, so
// they're routed NetworkOnly. Same for the live-count poll
// (refreshCounts), whose URL changes with whatever posts are on screen, and
// the admin log tail (?after=<offset> every few seconds).
// The credential vault rides the same rule: its ciphertext must never be cached.
const POLL_URL = /\/spa\/(.*[?&]dbegin=|item\/counts\b|admin\/logs\b|vault\b)/;
assert(POLL_URL.test('https://h/spa/network?order=created&dbegin=2026-08-16%2010%3A00%3A00'));
assert(POLL_URL.test('https://h/spa/channel/bob?dbegin=x'));
assert(!POLL_URL.test('https://h/spa/network?star=1'));
assert(POLL_URL.test('https://h/spa/item/counts?uid=2&uuids%5B%5D=x'));
assert(POLL_URL.test('https://h/spa/admin/logs?after=1024'));
assert(POLL_URL.test('https://h/spa/vault/jellyfin'));

// The "remote-avatars" rule below must never match the hub's own images: a
// same-origin /cloud/ hit lands in SabreDAV, and /photo/ has its own rule.
// Workbox serialises that rule's arrow into sw.js with toString(), so it can't
// reference anything out here — this is the same predicate, kept testable.
const remoteImage = (origin, href) =>
  new URL(href).origin !== origin && /\.(jpg|jpeg|png|webp|gif)$/i.test(new URL(href).pathname);
assert(remoteImage('https://hub.example', 'https://cdn.example/avatar.png'));
assert(!remoteImage('https://hub.example', 'https://hub.example/cloud/bob/Bilder/x.png'));
assert(!remoteImage('https://hub.example', 'https://hub.example/photo/abc-2.png'));

const OUT_DIR = path.resolve(__dirname, SW_OUT_DIR_REL);

// ── What the precache holds, derived from Vite's build manifest ──────────────
// The shell is everything the app's *own* code can reach: the entry's static
// graph, plus every chunk app code lazy-loads (routes, widgets, views) with
// its static imports and CSS. Not followed: a dynamic import *into a library*
// (mermaid, epub.js, libsodium, hls.js, … — each pulls a large graph only one
// feature uses), or into the HEAVY_TOOLS below. Everything not reached is
// left out of the precache and runtime-cached on first use (hz-lazy-chunks).
// This replaced a hand-kept list of filename globs, two of them rolldown
// chunk ids that silently stopped matching whenever chunk boundaries moved —
// the precache had crept to 7.4 MB.
// messenger/matrix/: the Matrix tab (matrix-js-sdk + 7.8 MB crypto wasm), lazy behind its tab.
// mermaid by name too: its shared chunks have no node_modules/ in their key, so
// the walk below took 18 of them (0.6 MB) for the app's own.
const HEAVY_TOOLS = /\/excalidraw\/|ImageEditor|\/messenger\/matrix\/|matrix-js-sdk|matrix-sdk-crypto|rust-crypto|mermaid/;
const manifest = JSON.parse(fs.readFileSync(path.join(OUT_DIR, '.vite/manifest.json'), 'utf8'));
const shell = new Set();
const visit = (key) => {
  const e = manifest[key];
  // Checked on every edge, static too: a lazy app chunk can import a tool
  // statically, and that must not pull the tool into the shell.
  if (!e || shell.has(e.file) || HEAVY_TOOLS.test(key)) return;
  shell.add(e.file);
  for (const c of e.css ?? []) shell.add(c);
  for (const k of e.imports ?? []) visit(k);
  for (const k of e.dynamicImports ?? []) {
    if (!k.includes('node_modules/')) visit(k);
  }
};
for (const [key, e] of Object.entries(manifest)) if (e.isEntry) visit(key);
const lazyOnly = fs.readdirSync(OUT_DIR)
  .filter((f) => /^app-.+\.(js|css)$/.test(f) && !shell.has(f));
assert(shell.size > 10, `[SW] manifest walk found only ${shell.size} shell files — is .vite/manifest.json from this build?`);

const { count, size } = await generateSW({
  swDest: path.join(OUT_DIR, 'sw.js'),
  globDirectory: OUT_DIR,
  // Shell only: the hashed app chunks plus the PWA icons.
  // Deliberately NOT recursive — the subdirectories hold 31 MB of ffmpeg
  // wasm, 15 MB of background patterns, 10 MB of puzzle wasm and 4 MB of
  // fonts. Precaching those made SW install a 36 MB download, which mobile
  // browsers fail or evict outright — and a failed install means no service
  // worker at all, so offline stopped working entirely. They're runtime-cached
  // on first use instead (see hz-assets below); ffmpeg is left uncached, a
  // 32 MB entry is not worth an origin's storage quota. Top-level chunks only
  // a library or heavy tool reaches are excluded via the manifest walk above.
  globPatterns: ['*.{js,css}', '*.{png,svg,ico}'],
  // Lazy-only chunks (see the manifest walk above) stay out of the shell.
  globIgnores: ['sw.js', ...lazyOnly],
  maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,

  // app-*.js/css names contain a content hash; the URL itself is the revision
  dontCacheBustURLsMatching: /app-[^/]+\.(?:js|css)$/,

  modifyURLPrefix: { '': `${ASSET_WEB_PATH}/` },

  navigateFallback: null,

  // sw.js is served from /spa/sw (Handlers/Sw.php), so the default
  // `define(["./workbox-<hash>"])` resolved to /spa/workbox-<hash>.js — a 404.
  // importScripts threw, registration failed, and there was no service worker
  // at all: an offline PWA launch got the browser's "address not found".
  inlineWorkboxRuntime: true,

  skipWaiting: true,
  clientsClaim: true,

  runtimeCaching: [
    {
      urlPattern: /\/pconfig(\?.*)?$/,
      handler: 'NetworkFirst',
      options: {
        cacheName: 'api-config',
        networkTimeoutSeconds: 5,
        expiration: { maxAgeSeconds: 86400 },
        cacheableResponse: { statuses: [0, 200] },
      },
    },
    {
      urlPattern: /\?format=json/,
      handler: 'NetworkFirst',
      options: {
        cacheName: 'api-json',
        networkTimeoutSeconds: 8,
        expiration: { maxEntries: 120, maxAgeSeconds: 300 },
        cacheableResponse: { statuses: [0, 200] },
      },
    },
    { urlPattern: POLL_URL, handler: 'NetworkOnly' },
    {
      // Long-lived offline archive: online this always tries the network
      // first, so nothing goes stale; offline the last-seen response for each
      // stream URL stays readable for a month.
      urlPattern: /^https?:\/\/[^/]+\/spa\//,
      handler: 'NetworkFirst',
      options: {
        cacheName: 'theme-api',
        // Only fires when the hub is reachable but slow — offline, fetch()
        // rejects at once and the cached copy is served without waiting. Kept
        // high because the fallback here can be a month-old response, and
        // silently serving one (a folder listing missing its newest files) is
        // worse than making the user wait.
        networkTimeoutSeconds: 25,
        expiration: { maxEntries: 300, maxAgeSeconds: 30 * 86400 },
        cacheableResponse: { statuses: [0, 200] },
        // Every /spa/ response carries `Vary: Accept-Encoding`. The browser
        // hides Accept-Encoding from the SW's view of a Request, so a stored
        // entry can become unmatchable — a cache that looks empty offline.
        matchOptions: { ignoreVary: true },
      },
    },
    {
      // Without this a cold start while offline (reopened tab, PWA launch)
      // gets no HTML at all and the precached assets are unreachable. The
      // shell names content-hashed assets, so a refresh whenever online keeps
      // it pointing at whatever the precache currently holds.
      urlPattern: ({ request, url }) =>
        request.mode === 'navigate' && url.origin === self.location.origin,
      handler: 'NetworkFirst',
      options: {
        cacheName: 'app-shell',
        networkTimeoutSeconds: 5,
        expiration: { maxEntries: 20, maxAgeSeconds: 30 * 86400 },
        cacheableResponse: { statuses: [200] },
        matchOptions: { ignoreVary: true },
        // Nothing cached for *this* URL: serve the start page. Every SPA route
        // gets the same HTML, so any deep link boots offline. handlerDidError
        // only fires when the network genuinely failed, so online navigations
        // to real Hubzilla endpoints (/cloud downloads, classic pages, OWA)
        // are untouched — which is why this is not workbox's navigateFallback.
        plugins: [
          {
            // A proxy's "502 Bad Gateway" page is the hub being down, not an
            // answer from it: thrown, it counts as the network failing.
            fetchDidSucceed: async ({ response }) => {
              if (response.status >= 502) throw new Error(`hub down: ${response.status}`);
              return response;
            },
            handlerDidError: async () =>
              // Newest first: visited since this build took over, …
              (await caches.match('/hq', { cacheName: 'app-shell', ignoreVary: true })) ||
              // … else as warmed at install (below). Its own cache, because
              // here twenty other pages pushed it out …
              (await caches.match('/hq', { cacheName: 'hz-shell', ignoreVary: true })) ||
              // … and if the warm failed, any earlier real navigation will do.
              caches.match('/', { cacheName: 'app-shell', ignoreVary: true }),
          },
        ],
      },
    },
    {
      // Core already caches these properly: Zotlabs/Module/Photo.php sets
      // max-age (1 day by default, and deliberately so — it caps how long a
      // photo stays viewable after its permissions are tightened), ETag/304,
      // and no-store for one the viewer shouldn't keep. StaleWhileRevalidate
      // overrode all of that: a network request per image per render even on a
      // cache hit. On a public post with several embedded images that is a
      // php-fpm request per image per viewer, indefinitely.
      // So: no request within core's day, one after it (usually a 304), and
      // the copy is kept for a month only to be shown while the hub can't be
      // reached.
      urlPattern: /\/photo\//,
      handler: 'CacheFirst',
      options: {
        cacheName: 'hz-photos',
        expiration: { maxEntries: 500, maxAgeSeconds: 30 * 86400 },
        cacheableResponse: { statuses: [200] },
        // /photo/ responses carry Vary too — see the theme-api rule above.
        matchOptions: { ignoreVary: true },
        plugins: [
          {
            // Don't persist what core told us not to keep.
            cacheWillUpdate: async ({ response }) =>
              /no-store|private/i.test(response.headers.get('Cache-Control') || '')
                ? null
                : response,
            // Over a day old: ask the hub first …
            cachedResponseWillBeUsed: async ({ cachedResponse }) =>
              cachedResponse && Date.now() - Date.parse(cachedResponse.headers.get('Date')) < 864e5
                ? cachedResponse
                : null,
            // … which may have withdrawn it: then the copy goes too.
            fetchDidSucceed: async ({ request, response }) => {
              if (response.status >= 502) throw new Error(`hub down: ${response.status}`);
              if (response.status === 403 || response.status === 404) {
                await (await caches.open('hz-photos')).delete(request, { ignoreVary: true });
              }
              return response;
            },
            // No answer: an old photo beats a broken image.
            handlerDidError: async ({ request }) =>
              caches.match(request, { cacheName: 'hz-photos', ignoreVary: true }),
          },
        ],
      },
    },
    {
      // Puzzles: each <game>.js only runs with the <game>.wasm of the same
      // upstream build, and `npm run games:download` replaces both under the
      // same names. CacheFirst served an old .js beside a new .wasm (or the
      // reverse, once eviction split a pair) and the game showed "Puzzle not
      // loading…" until a hard refresh. NetworkFirst keeps the pair matched
      // online (a 304 is cheap) and still plays offline. 41 games × 2 files.
      urlPattern: /\/assets\/puzzles\//,
      handler: 'NetworkFirst',
      options: {
        cacheName: 'hz-puzzles',
        expiration: { maxEntries: 100, maxAgeSeconds: 30 * 86400 },
        cacheableResponse: { statuses: [0, 200] },
      },
    },
    {
      // Bulk theme assets, pulled out of the precache: whichever font family,
      // or background pattern the user actually loads gets kept, rather than
      // shipping all of them to every device up front.
      // ponytail: CacheFirst on unhashed paths — a changed pattern/font file
      // keeps serving stale for 30 days; hash them if that ever matters.
      urlPattern: /\/assets\/(fonts|patterns|bg)\//,
      handler: 'CacheFirst',
      options: {
        cacheName: 'hz-assets',
        expiration: { maxEntries: 80, maxAgeSeconds: 30 * 86400 },
        cacheableResponse: { statuses: [0, 200] },
      },
    },
    {
      // Every hashed app chunk the precache left out (lazyOnly above): heavy
      // tools and the libraries features pull in on demand. Content-hashed and
      // immutable, so CacheFirst is safe. Precached URLs never get here — the
      // precache route answers them first.
      urlPattern: /\/assets\/app-[^/]+\.(js|css)$/,
      handler: 'CacheFirst',
      options: {
        cacheName: 'hz-lazy-chunks',
        // mermaid alone is ~30 chunks (one per diagram type)
        expiration: { maxEntries: 200, maxAgeSeconds: 30 * 86400 },
        cacheableResponse: { statuses: [0, 200] },
      },
    },
    {
      // Cross-origin only. This used to exclude the hub by name — and the name
      // hardcoded was the *dev* host, so on a real hub it swallowed the hub's
      // own /cloud/ and /attach/ images into this 200-entry cache shared with
      // every remote avatar. Same-origin images are left to the browser's HTTP
      // cache and the server's own validators. Mirrored by remoteImage() above.
      urlPattern: ({ url }) =>
        url.origin !== self.location.origin
        && /\.(jpg|jpeg|png|webp|gif)$/i.test(url.pathname),
      handler: 'CacheFirst',
      options: {
        cacheName: 'remote-avatars',
        expiration: { maxEntries: 200, maxAgeSeconds: 3 * 86400 },
        cacheableResponse: { statuses: [0, 200] },
      },
    },
  ],
});

// Workbox's generateSW() only produces precaching/runtimeCaching logic — it has
// no notion of Web Push. Append a plain push/notificationclick listener to the
// generated file rather than switching to injectManifest for this one addition.
const PUSH_SW_SNIPPET = `
// The PWA launches at start_url /hq, but /hq is only ever reached by the
// client-side redirect in App.tsx — so no navigation response for it exists,
// and the first-ever visit isn't SW-controlled either. Without this warm, a
// first launch while offline gets no HTML at all and renders blank.
// /spa/pconfig + /spa/nav are the only two requests the chrome needs to render.
self.addEventListener('install', function (event) {
  event.waitUntil(
    Promise.all([
      ['/hq', 'hz-shell'],
      ['/spa/pconfig', 'theme-api'],
      ['/spa/nav', 'theme-api'],
    ].map(function (pair) {
      return Promise.all([
        fetch(pair[0], { credentials: 'same-origin', cache: 'reload' }),
        caches.open(pair[1]),
      ]).then(function (r) {
        var res = r[0];
        if (!res.ok) return;
        // A Response with the redirect flag set cannot be handed to a
        // navigation's respondWith() — the browser throws and the launch fails
        // with "unable to open". /hq redirects for a logged-out install, so
        // rebuild the response body-first to clear the flag before storing.
        return res.blob().then(function (body) {
          return r[1].put(
            pair[0],
            new Response(body, { status: 200, headers: res.headers }),
          );
        });
      });
      // A failed warm must never fail the install — no SW at all is far worse
      // than a cold cache.
    })).catch(function () {})
  );
});

// Navigation entries name the content-hashed chunks of the build that served
// them; once this SW's precache replaces those chunks, an old entry boots
// nothing offline. The /hq warmed above is in a cache of its own — the
// navigation route's handlerDidError serves it for every URL.
self.addEventListener('activate', function (event) {
  event.waitUntil(caches.delete('app-shell'));
});

self.addEventListener('push', function (event) {
  var data = {};
  try { data = event.data ? event.data.json() : {}; } catch (e) {}
  var title = data.title || 'Hubzilla';
  var options = {
    body: data.body || '',
    icon: data.icon || undefined,
    tag: data.tag || undefined,
    data: { url: data.url || '/' },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  // Absolute: payload urls are often relative, client.url never is.
  var url = new URL((event.notification.data && event.notification.data.url) || '/', self.location.origin).href;
  event.waitUntil(
    clients.matchAll({ type: 'window' }).then(function (clientList) {
      for (var i = 0; i < clientList.length; i++) {
        if (clientList[i].url === url && 'focus' in clientList[i]) {
          return clientList[i].focus();
        }
      }
      // Reuse the open app window rather than stacking a new one per click.
      var win = clientList[0];
      if (win && 'navigate' in win) {
        return win.focus().then(function (c) { return (c || win).navigate(url); });
      }
      if (clients.openWindow) return clients.openWindow(url);
    })
  );
});
`;
fs.appendFileSync(path.join(OUT_DIR, 'sw.js'), PUSH_SW_SNIPPET);

console.log(`[SW] ${count} files precached, ${(size / 1024).toFixed(1)} KB`);

// A precache this size installs in one shot on a phone; past ~10 MB mobile
// browsers start failing or evicting the install, which silently kills every
// offline feature. If this trips, runtime-cache the new bulk asset instead of
// raising the limit.
assert(
  size < 10 * 1024 * 1024,
  `[SW] precache is ${(size / 1048576).toFixed(1)} MB — too large to install reliably on mobile`,
);
