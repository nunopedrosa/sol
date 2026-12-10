/* Sol offline shell. Bump VERSION together with js/config.js, HTML queries and manifest. */
'use strict';

var VERSION = '1.1.0';
var CACHE = 'sol-' + VERSION;
var ASSETS = [
  'index.html',
  'app.css',
  'shared-controls.css',
  'shared-icons.svg',
  'shared-chevron.svg',
  'favicon.svg',
  'manifest.webmanifest',
  'assets/icon.svg',
  'assets/icon-192.png',
  'assets/icon-512.png',
  'assets/icon-maskable-512.png',
  'assets/apple-touch-icon.png',
  'assets/favicon-32.png',
  'assets/helper.ttf',
  'js/config.js',
  'js/geo.js',
  'js/solar.js',
  'js/shadow.js',
  'js/store.js',
  'js/i18n.js',
  'js/export.js',
  'js/pwa.js',
  'js/ui.js',
  'vendor/tz-lookup.js',
  'vendor/leaflet/leaflet.js',
  'vendor/leaflet/leaflet.css',
  'vendor/leaflet/images/marker-icon.png',
  'vendor/leaflet/images/marker-icon-2x.png',
  'vendor/leaflet/images/marker-shadow.png',
  'vendor/leaflet/images/layers.png',
  'vendor/leaflet/images/layers-2x.png'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) {
      return cache.addAll(ASSETS);
    })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (key) {
        if (key.indexOf('sol-') === 0 && key !== CACHE) {
          return caches.delete(key);
        }
        return null;
      }));
    }).then(function () {
      return self.clients.claim();
    })
  );
});

function isCacheable(request) {
  if (request.method !== 'GET') { return false; }
  var url = new URL(request.url);
  if (url.origin !== self.location.origin) { return false; }
  if (url.pathname.indexOf('/api/') !== -1) { return false; }
  return true;
}

self.addEventListener('fetch', function (event) {
  var request = event.request;
  if (!isCacheable(request)) {
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(
      caches.match('index.html', { ignoreSearch: true }).then(function (cached) {
        if (cached) { return cached; }
        return fetch(request).catch(function () {
          return caches.match('index.html', { ignoreSearch: true });
        });
      })
    );
    return;
  }

  event.respondWith(
    caches.match(request, { ignoreSearch: true }).then(function (cached) {
      if (cached) { return cached; }
      return fetch(request).then(function (response) {
        if (response && response.ok) {
          var copy = response.clone();
          caches.open(CACHE).then(function (cache) {
            cache.put(request, copy);
          });
        }
        return response;
      });
    })
  );
});

self.addEventListener('message', function (event) {
  var data = event.data || {};
  if (data.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }
  if (data.type === 'CACHE_STATUS') {
    var reply = function (message) {
      if (event.ports && event.ports[0]) {
        event.ports[0].postMessage(message);
      } else if (event.source) {
        event.source.postMessage(message);
      }
    };
    caches.open(CACHE).then(function (cache) {
      return Promise.all(ASSETS.map(function (asset) {
        return cache.match(asset, { ignoreSearch: true }).then(function (match) {
          return match ? null : asset;
        });
      }));
    }).then(function (missing) {
      var gaps = missing.filter(function (item) { return item; });
      reply({ type: 'CACHE_STATUS_RESULT', ready: gaps.length === 0, missing: gaps });
    }).catch(function () {
      reply({ type: 'CACHE_STATUS_RESULT', ready: false, missing: ASSETS });
    });
  }
});
