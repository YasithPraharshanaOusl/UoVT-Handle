// The page registers /sw.js?v=<deploy id>, so every deploy gets its own cache and an old stylesheet never survives it.
const VERSION = (new URLSearchParams(self.location.search).get('v') || 'dev').replace(/[^A-Za-z0-9._-]/g, '').slice(0, 40) || 'dev';
const CACHE_NAME = 'ullms-shell-' + VERSION;
// These are public, immutable seasonal assets, independent of site deploys.
// Bump this revision if the bytes at any existing object key are replaced.
const AUDIO_CACHE_NAME = 'ullms-seasonal-audio-v1';
const AUDIO_TRACKS = Object.freeze({ before: 'audio/ogg', after: 'audio/ogg', countdown: 'audio/mpeg', 'voice-si': 'audio/ogg', 'voice-en': 'audio/ogg' });
const AUDIO_ORIGIN = 'https://ullms-asset.t3.tigrisfiles.io';
const audioInflight = new Map();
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
        caches.keys().then(keys => Promise.all(keys.filter(key => key !== CACHE_NAME && key !== AUDIO_CACHE_NAME).map(key => caches.delete(key))))
            .then(() => self.clients.claim())
    );
});

self.addEventListener('message', event => {
    if (event.data?.type === 'clear-caches') {
        event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => !event.data.preserveSeasonalAudio || key !== AUDIO_CACHE_NAME).map(key => caches.delete(key)))));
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

// Only cache the five allowlisted audio objects, never an authenticated API response
// or a signed URL. Download on demand; no soundtrack is prefetched on installation.
function isSeasonalAudioRequest(request, url) {
    return url.pathname === '/api/seasonal-music' && request.destination === 'audio' &&
        url.searchParams.getAll('track').length === 1 && Object.prototype.hasOwnProperty.call(AUDIO_TRACKS, url.searchParams.get('track'));
}

function audioCacheKey(track) {
    return new URL('/api/seasonal-music?track=' + encodeURIComponent(track), self.location.origin).href;
}

async function readBoundedAudio(response, limit) {
    const length = Number(response.headers.get('content-length'));
    if (length > limit) throw new Error('Seasonal audio too large for cache');
    if (!response.body || !response.body.getReader) {
        const body = await response.arrayBuffer();
        if (!body.byteLength || body.byteLength > limit) throw new Error('Invalid audio length');
        return body;
    }
    const reader = response.body.getReader();
    const chunks = [];
    let size = 0;
    try {
        while (true) {
            const part = await reader.read();
            if (part.done) break;
            size += part.value.byteLength;
            if (size > limit) { await reader.cancel(); throw new Error('Seasonal audio too large for cache'); }
            chunks.push(part.value);
        }
    } finally { reader.releaseLock(); }
    if (!size) throw new Error('Empty seasonal audio');
    const merged = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { merged.set(chunk, offset); offset += chunk.byteLength; }
    return merged.buffer;
}

async function downloadSeasonalAudio(track, key) {
    // Request a signed GET URL without passing any cookie or caching the signature.
    // Fetch directly from the approved origin so cross-origin redirects do not taint CORS.
    const signed = await fetch(key + '&format=json', { credentials: 'omit', cache: 'no-store' });
    if (!signed.ok) throw new Error('Seasonal audio URL unavailable');
    const info = await signed.json();
    const target = new URL(info.url);
    if (target.origin !== AUDIO_ORIGIN) throw new Error('Unexpected audio origin');
    const response = await fetch(target.href, { credentials: 'omit', mode: 'cors', cache: 'no-store', redirect: 'error' });
    if (response.status !== 200 || response.headers.has('content-range')) throw new Error('Expected complete audio file');
    const type = (response.headers.get('content-type') || '').toLowerCase();
    if (!type.startsWith('audio/') && !type.startsWith('application/ogg') && !type.startsWith('application/octet-stream')) throw new Error('Unexpected audio content');
    const limit = track === 'countdown' ? 8 * 1024 * 1024 : 2 * 1024 * 1024;
    const bytes = await readBoundedAudio(response, limit);
    return new Response(bytes, { headers: { 'Content-Type': AUDIO_TRACKS[track], 'Content-Length': String(bytes.byteLength), 'Accept-Ranges': 'bytes' } });
}

async function cachedSeasonalAudio(track) {
    const key = audioCacheKey(track);
    const cache = await caches.open(AUDIO_CACHE_NAME);
    const hit = await cache.match(key);
    if (hit && hit.status === 200) return { response: hit, hit: true };
    if (!audioInflight.has(track)) {
        const pending = (async () => {
            const full = await downloadSeasonalAudio(track, key);
            // Quota failures must not prevent the already-downloaded asset from playing.
            try { await cache.put(key, full.clone()); } catch {}
            return full;
        })();
        audioInflight.set(track, pending);
    }
    const pending = audioInflight.get(track);
    try { return { response: (await pending).clone(), hit: false }; }
    finally { if (audioInflight.get(track) === pending) audioInflight.delete(track); }
}

// Media elements commonly use byte ranges to start playback and to seek after navigation.
// Cache Storage retains a complete 200 response; only the response to the player is sliced.
function parseAudioRange(value, size) {
    const match = /^bytes=(\d*)-(\d*)$/i.exec(value.trim());
    if (!match || (!match[1] && !match[2]) || size <= 0) return null;
    let start, end;
    if (!match[1]) {
        const suffix = Number(match[2]);
        if (!Number.isSafeInteger(suffix) || suffix <= 0) return null;
        start = Math.max(0, size - suffix); end = size - 1;
    } else {
        start = Number(match[1]); end = match[2] ? Number(match[2]) : size - 1;
        if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start >= size || end < start) return null;
        end = Math.min(end, size - 1);
    }
    return { start, end };
}

async function serveSeasonalAudio(request, track) {
    const range = request.headers.get('Range');
    // Multi-range media requests are uncommon; retain native network semantics for them.
    if (range && range.includes(',')) return fetch(request);
    try {
        const { response, hit } = await cachedSeasonalAudio(track);
        const headers = new Headers(response.headers);
        headers.set('X-ULLMS-Audio-Cache', hit ? 'HIT' : 'MISS');
        if (!range) return new Response(response.body, { status: 200, headers });
        const bytes = await response.arrayBuffer();
        const parsed = parseAudioRange(range, bytes.byteLength);
        if (!parsed) {
            headers.set('Content-Range', 'bytes */' + bytes.byteLength);
            headers.set('Content-Length', '0');
            return new Response(null, { status: 416, headers });
        }
        const { start, end } = parsed;
        headers.set('Content-Range', 'bytes ' + start + '-' + end + '/' + bytes.byteLength);
        headers.set('Content-Length', String(end - start + 1));
        return new Response(bytes.slice(start, end + 1), { status: 206, headers });
    } catch {
        // No Cache Storage, CORS failure, offline or unsupported media: retain the
        // original direct signed redirect streaming path instead of breaking playback.
        return fetch(request);
    }
}

self.addEventListener('fetch', event => {
    const url = new URL(event.request.url);
    if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
    if (isSeasonalAudioRequest(event.request, url)) {
        event.respondWith(serveSeasonalAudio(event.request, url.searchParams.get('track')));
        return;
    }
    // All other APIs and team workspaces stay network-only.
    if (url.pathname.startsWith('/team') || url.pathname.startsWith('/api/')) return;
    const kind = event.request.destination;
    event.respondWith(kind === 'font' || kind === 'image' ? cacheFirst(event.request) : networkFirst(event.request));
});
