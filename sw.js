/* Unknot offline support. Everything the game needs (the page, core.js, icons and all
   seven level packs) is cached on install, so after one visit the whole game, including
   every pack level, plays with no connection. Same-origin files are network-first with
   a short timeout (so updates arrive when online) and fall back to the cache. The
   Baniantree SDK (and the Firebase files it loads for the Ranks tab) are optional extras: cached copies are used
   when offline and the game runs without them. */
const C = 'unknot-v7';
const PACKS = ['starter', 'classic', 'tricky', 'master', 'twist', 'shift', 'handmade'].map(p => `levels/${p}.json`);
const CORE = ['./', 'index.html', 'core.js', 'manifest.webmanifest', 'icon.svg', 'leaderboard.js', ...PACKS];
self.addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(CORE)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== C).map(k => caches.delete(k)))).then(() => self.clients.claim())));
const timeout = (p, ms) => new Promise((res, rej) => { const t = setTimeout(() => rej(new Error('timeout')), ms); p.then(r => { clearTimeout(t); res(r); }, err => { clearTimeout(t); rej(err); }); });
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url), same = url.origin === location.origin;
  if (!same && !/^https?:$/.test(url.protocol)) return;
  e.respondWith((async () => {
    const cache = await caches.open(C);
    const net = fetch(req).then(r => { if (r && (r.ok || r.type === 'opaque')) cache.put(req, r.clone()).catch(() => {}); return r; });
    try { return await timeout(net, same ? 4000 : 6000); }
    catch (err) {
      const hit = await cache.match(req, {ignoreSearch: same}) || (req.mode === 'navigate' ? await cache.match('index.html') : null);
      if (hit) return hit;
      try { return await net; } catch (_) { return Response.error(); }
    }
  })());
});
