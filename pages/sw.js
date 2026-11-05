const CACHE_NAME = 'uovt-shell-v2';
const SHELL = ['/', '/css/global.css', '/css/theme.css', '/css/account.css', '/manifest.webmanifest'];

self.addEventListener('install', event => {
    event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
    event.waitUntil(
        caches.keys().then(keys => Promise.all(keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key))))
            .then(() => self.clients.claim())
    );
});

self.addEventListener('message', event => {
    if (event.data?.type === 'clear-caches') {
        event.waitUntil(caches.keys().then(keys => Promise.all(keys.map(key => caches.delete(key)))));
    }
});

self.addEventListener('fetch', event => {
    if (event.request.method !== 'GET' || new URL(event.request.url).origin !== self.location.origin) return;
    event.respondWith(
        fetch(event.request).then(response => {
            if (response.ok && (event.request.destination === 'style' || event.request.destination === 'script')) {
                const copy = response.clone();
                caches.open(CACHE_NAME).then(cache => cache.put(event.request, copy)).catch(() => {});
            }
            return response;
        }).catch(() => caches.match(event.request))
    );
});
