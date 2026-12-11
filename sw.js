// Offline-Modus: alle App-Dateien werden beim ersten Öffnen gespeichert.
// Bei jeder Änderung an Dateien die Versionsnummer erhöhen (VERSION), damit Geräte die neue Fassung laden.
const VERSION = 'v3';
const CACHE = `life-app-${VERSION}`;
const FILES = [
  './', 'index.html', 'manifest.webmanifest',
  'src/main.js', 'src/store.js', 'src/styles/app.css',
  'src/core/index.js', 'src/core/dates.js', 'src/core/config.js', 'src/core/model.js', 'src/core/planner.js',
  'src/core/session.js', 'src/core/mistakes.js', 'src/core/prompts.js', 'src/core/conflicts.js', 'src/core/ics.js', 'src/core/ai.js', 'src/core/budget.js', 'src/core/migrations.js', 'src/core/studyplan.js',
  'src/platform/storage.js', 'src/platform/backup.js', 'src/platform/notify.js',
  'src/ui/dom.js', 'src/ui/forms.js', 'src/ui/router.js', 'src/ui/theme.js', 'src/ui/today.js', 'src/ui/planner-view.js', 'src/ui/settings-view.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png',
];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE && k.startsWith('life-app-')).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request).catch(() => caches.match('index.html'))));
});
self.addEventListener('notificationclick', (e) => { e.notification.close(); e.waitUntil(self.clients.matchAll({ type: 'window' }).then((cs) => (cs[0] ? cs[0].focus() : self.clients.openWindow('./')))); });
