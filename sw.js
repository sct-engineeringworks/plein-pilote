// Service worker : appli disponible hors connexion, notifications.
const VERSION = 'pp-1.4.0';
const COQUILLE = [
  './', 'index.html', 'manifest.webmanifest',
  'app/styles.css', 'app/main.js', 'app/config.js', 'app/outils.js', 'app/etat.js', 'app/donnees.js', 'app/github.js', 'app/notifications.js', 'app/courbe.js', 'app/tendance.js', 'app/reseau.js',
  'app/vues/conseil.js', 'app/vues/accueils.js', 'app/vues/carte.js', 'app/vues/stations.js', 'app/vues/demain.js', 'app/vues/reglages.js', 'app/vues/station.js',
  'moteur/conseil.mjs', 'moteur/gain.mjs', 'moteur/routes.mjs', 'moteur/secteurs.mjs', 'moteur/stations.mjs', 'moteur/regie.mjs', 'moteur/temps.mjs', 'moteur/format.mjs', 'moteur/messages.mjs',
  'app/vendor/leaflet/leaflet.js', 'app/vendor/leaflet/leaflet.css',
  'icones/apple-touch-icon.png', 'icones/icone-192.png', 'icones/icone-512.png', 'icones/favicon-64.png',
];
const ROUTES = 'pp-routes'; // réseau routier : gros fichier, gardé d'une version à l'autre

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(COQUILLE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((cles) => Promise.all(cles.filter((k) => k !== VERSION && k !== ROUTES).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  // Prix : réseau d'abord, dernière copie si hors connexion.
  if (url.hostname === 'raw.githubusercontent.com' || url.pathname.includes('/donnees/')) {
    e.respondWith(fetch(e.request).then((rep) => {
      if (rep.ok) { const copie = rep.clone(); caches.open(`${VERSION}-donnees`).then((c) => c.put(e.request.url.split('?')[0], copie)); }
      return rep;
    }).catch(() => caches.match(e.request.url.split('?')[0])));
    return;
  }
  // Réseau routier : son adresse porte son empreinte, donc une copie gardée reste toujours bonne.
  if (url.origin === self.location.origin && url.pathname.endsWith('/routes/reseau.bin.gz')) {
    e.respondWith(caches.open(ROUTES).then(async (c) => {
      const enCache = await c.match(e.request);
      if (enCache) return enCache;
      const rep = await fetch(e.request);
      if (rep.ok) {
        const copie = rep.clone();
        for (const ancienne of await c.keys()) await c.delete(ancienne);
        c.put(e.request, copie);
      }
      return rep;
    }));
    return;
  }
  // Fichiers de l'appli : copie locale, mise à jour en arrière-plan.
  if (url.origin === self.location.origin) {
    e.respondWith(caches.open(VERSION).then(async (c) => {
      const enCache = await c.match(e.request, { ignoreSearch: true });
      const reseau = fetch(e.request).then((rep) => { if (rep.ok) c.put(e.request, rep.clone()); return rep; }).catch(() => enCache);
      return enCache ?? reseau;
    }));
  }
});

self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { corps: e.data?.text() }; }
  const titre = d.titre || 'Plein Pilote';
  // Sur iPhone, chaque notification poussée doit s'afficher : sinon iOS retire l'abonnement.
  e.waitUntil(self.registration.showNotification(titre, {
    body: d.corps || '',
    tag: d.tag || undefined,
    icon: 'icones/icone-192.png',
    badge: 'icones/icone-192.png',
    data: { url: d.url || './#conseil' },
    timestamp: d.envoye ? Date.parse(d.envoye) : Date.now(),
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const cible = new URL(e.notification.data?.url || './#conseil', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((fenetres) => {
    for (const f of fenetres) {
      if (f.url.startsWith(self.registration.scope)) {
        f.postMessage({ vue: new URL(cible).hash.replace('#', '') || 'conseil' });
        return f.focus();
      }
    }
    return self.clients.openWindow(cible);
  }));
});
