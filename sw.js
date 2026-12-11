// Preprost service worker: omogoča namestitev na telefon in hitrejše odpiranje.
// Vedno najprej poskusi omrežje (da je aplikacija vedno sveža), predpomnilnik je samo rezerva.
const CACHE = 'max-app-v4';
const SHELL = ['./', 'index.html', 'css/app.css', 'js/app.js', 'js/db.js', 'js/ui.js', 'js/util.js', 'js/finance.js', 'js/config.js', 'js/demo-data.js', 'js/zaloga.js', 'js/sms.js', 'js/weather.js', 'manifest.webmanifest', 'icons/icon-192.png', 'img/logo-gold.png', 'img/logo-mark.png'];

self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // Supabase in slike gredo mimo
  e.respondWith(
    fetch(e.request).then((r) => { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return r; })
      .catch(() => caches.match(e.request).then((r) => r || caches.match('index.html')))
  );
});
