// The page registers /sw.js?v=<deploy id>, so every deploy gets its own cache and an old stylesheet never survives it.
const VERSION = (new URLSearchParams(self.location.search).get('v') || 'dev').replace(/[^A-Za-z0-9._-]/g, '').slice(0, 40) || 'dev';
const CACHE_NAME = 'ullms-shell-' + VERSION;
// Only files that never change per visitor. '/' is a page that can fail (maintenance, database down) and must not be listed:
// cache.addAll() rejects as a whole when one entry is not a 2xx response, and the worker would then never install.
const SHELL = ['/css/global.css', '/css/tokens.css', '/css/theme.css', '/css/account.css', '/manifest.webmanifest'];

async function precache() {
    const cache = await caches.open(CACHE_NAME);
    await Promise.all(SHELL.map(async url => {
        try {
            const response = await fetch(url, { cache: 'reload' });
            if (response.ok) await cache.put(url, response);
        } catch (error) { /* offline during install: the file is cached the first time a page asks for it */ }
    }));
}

self.addEventListener('install', event => {
    event.waitUntil(precache().then(() => self.skipWaiting()));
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

// Shown instead of the browser's own error page when a page is opened without a connection. It follows the theme the
// visitor saved (the same keys as theme-boot.js) and needs no other file.
const OFFLINE_PAGE = '<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Offline \u00b7 ULLMS</title>'
    + '<style>:root{color-scheme:light dark;--bg:#f8fafc;--text:#18324d;--muted:#4b5d73;--accent:#2563eb;--on:#fff}'
    + '@media (prefers-color-scheme:dark){:root{--bg:#0f1420;--text:#e8edf7;--muted:#a5b0c6;--accent:#6aa0ff;--on:#0b1220}}'
    + 'html[data-theme="dark"]{--bg:#0f1420;--text:#e8edf7;--muted:#a5b0c6;--accent:#6aa0ff;--on:#0b1220;color-scheme:dark}'
    + 'html[data-theme="light"]{--bg:#f8fafc;--text:#18324d;--muted:#4b5d73;--accent:#2563eb;--on:#fff;color-scheme:light}'
    + 'body{margin:0;min-height:100vh;display:grid;place-items:center;background:var(--bg);color:var(--text);font-family:system-ui,sans-serif}'
    + 'main{max-width:28rem;padding:24px;text-align:center}h1{margin:0 0 8px}p{color:var(--muted)}'
    + 'button{padding:12px 20px;border:0;border-radius:10px;background:var(--accent);color:var(--on);font:inherit;cursor:pointer}</style>'
    + '<script>try{var t=localStorage.getItem("ullms-theme");if(t==="dark"||t==="night")document.documentElement.setAttribute("data-theme","dark");else if(t==="light")document.documentElement.setAttribute("data-theme","light");}catch(e){}</script>'
    + '</head><body><main role="main"><h1>You are offline</h1><p>Check your connection, then try again. Pages you opened before may still work.</p><button type="button" onclick="location.reload()">Try again</button></main></body></html>';

function offlinePage() {
    return new Response(OFFLINE_PAGE, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}

// Fonts and images do not change under the same address: answer from the cache first, fill it in the background.
async function cacheFirst(request) {
    const cache = await caches.open(CACHE_NAME);
    const hit = await cache.match(request);
    if (hit) return hit;
    const response = await fetch(request);
    if (response.ok) cache.put(request, response.clone()).catch(() => {});
    return response;
}

// Pages, stylesheets and scripts: always ask the network first so a release is seen at once; the cache is only the fallback.
async function networkFirst(request) {
    try {
        const response = await fetch(request);
        if (response.ok && (request.destination === 'style' || request.destination === 'script')) {
            const cache = await caches.open(CACHE_NAME);
            cache.put(request, response.clone()).catch(() => {});
        }
        return response;
    } catch (error) {
        const hit = await caches.match(request);
        if (hit) return hit;
        if (request.mode === 'navigate') return offlinePage();
        return new Response('Offline. Please check your connection.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }
}

self.addEventListener('fetch', event => {
    const url = new URL(event.request.url);
    if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
    // Team workspaces and APIs are never cached or intercepted: always straight to the network.
    if (url.pathname.startsWith('/team') || url.pathname.startsWith('/api/')) return;
    const kind = event.request.destination;
    event.respondWith(kind === 'font' || kind === 'image' ? cacheFirst(event.request) : networkFirst(event.request));
});
