/* ============================================================
   Service Worker — stratégie de cache à invalidation AUTOMATIQUE
   ------------------------------------------------------------
   · HTML (navigations)  : RÉSEAU D'ABORD (cache: 'no-cache')
     → tout rafraîchissement récupère la dernière version en ligne.
   · Actifs css/js/img   : CACHE D'ABORD (URLs versionnées ?v=)
     → rapides, et l'app reste utilisable hors-ligne.
   · SÉCURITÉ ANTI-PLANTAGE :
     - seules les réponses OK (200) sont mises en cache (jamais une
       page d'erreur 404/500 qui resterait servie indéfiniment) ;
     - le cache est strictement celui de cette version (pas de
       confusion entre anciennes versions) ;
     - installation « best-effort » : un fichier manquant ne bloque
       jamais l'installation du service worker ;
     - chaque requête aboutit à une réponse (jamais de blocage).
   · À chaque nouvelle version (ce fichier change) :
     - le nouveau service worker s'installe, prend la main (skipWaiting)
     - TOUS les anciens caches sont supprimés (activate)
   · Les DONNÉES UTILISATEUR (localStorage : affaires, réglages,
     identifiants) ne sont JAMAIS lues, modifiées ni supprimées.
   ⚠️ À chaque mise en ligne : mettre à jour VERSION et les ?v= ci-
     dessous (et dans index.html) — c'est ce qui déclenche l'update.
   ============================================================ */
const VERSION = 'v20261222b';
const CACHE = 'srm-app-' + VERSION;
const CORE = [
  './',
  './index.html',
  './404.html',
  './manifest.webmanifest',
  './favicon.ico',
  './assets/css/main.css?v=20261222b',
  './assets/js/app.js?v=20261222b',
  './assets/js/multiuser.js?v=20261222b',
  './assets/js/pv.js?v=20261222b',
  './assets/js/vendor/html2canvas.min.js',
  './assets/js/vendor/jspdf.umd.min.js',
  './assets/js/vendor/jszip.min.js',
  './assets/js/vendor/mqtt.min.js',
  './assets/js/vendor/pdf.min.js',
  './assets/js/vendor/pdf.worker.min.js',
  './assets/js/vendor/xlsx.full.min.js',
  './assets/img/apple-touch-icon.png',
  './assets/img/favicon-16.png',
  './assets/img/favicon-32.png',
  './assets/img/favicon-48.png',
  './assets/img/icon-192.png',
  './assets/img/icon-512.png',
  './assets/img/logo-srm-1024.png',
  './assets/img/logo-srm.jpg'
];

/* Installation : pré-cache best-effort (un 404 ponctuel ne bloque pas) */
self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE)
      .then(function (c) {
        return Promise.all(CORE.map(function (u) {
          return c.add(u).catch(function () {});
        }));
      })
      .then(function () { return self.skipWaiting(); })
  );
});

/* Activation : suppression automatique de TOUS les anciens caches */
self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys()
      .then(function (keys) {
        return Promise.all(keys.filter(function (k) { return k !== CACHE; })
          .map(function (k) { return caches.delete(k); }));
      })
      .then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);

  /* 1) Navigations : réseau d'abord, sans cache HTTP — version fraîche garantie */
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req, { cache: 'no-cache' })
        .then(function (res) {
          if (res && res.ok) {
            var copy = res.clone();
            caches.open(CACHE).then(function (c) { c.put(req, copy); }).catch(function () {});
          }
          return res;
        })
        .catch(function () {
          return caches.open(CACHE).then(function (c) {
            return c.match(req).then(function (m) {
              return m || c.match('./index.html');
            });
          }).then(function (m) {
            return m || new Response('Hors connexion — contenu non disponible.', {
              status: 503,
              headers: { 'Content-Type': 'text/plain; charset=utf-8' }
            });
          }).catch(function () {
            return new Response('Hors connexion — contenu non disponible.', {
              status: 503,
              headers: { 'Content-Type': 'text/plain; charset=utf-8' }
            });
          });
        })
    );
    return;
  }

  /* 2) Même origine : cache d'abord, uniquement dans le cache de CETTE version */
  if (url.origin === self.location.origin) {
    e.respondWith(
      caches.open(CACHE).then(function (c) {
        return c.match(req).then(function (hit) {
          if (hit) return hit;
          return fetch(req).then(function (res) {
            if (res && res.ok) {
              var copy = res.clone();
              c.put(req, copy).catch(function () {});
            }
            return res;
          });
        });
      }).catch(function () { return fetch(req); })
    );
    return;
  }

  /* 3) Ressources externes (polices…) : stale-while-revalidate */
  e.respondWith(
    caches.open(CACHE).then(function (c) {
      return c.match(req).then(function (hit) {
        var net = fetch(req).then(function (res) {
          if (res && (res.ok || res.type === 'opaque')) {
            var copy = res.clone();
            c.put(req, copy).catch(function () {});
          }
          return res;
        }).catch(function () {
          return hit || Response.error();
        });
        return hit || net;
      });
    }).catch(function () { return fetch(req); })
  );
});
