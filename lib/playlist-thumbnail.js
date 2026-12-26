// Public YouTube playlist metadata only. No user-supplied host, redirects, cookies,
// image proxy, or persistent thumbnail storage. Keep failure and success lookups bounded.
const ID = /^[A-Za-z0-9_-]{10,100}$/;
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const cache = new Map();
let active = 0;
const MAX_BYTES = 128 * 1024;

function safeThumbnail(value) {
    try {
        const url = new URL((value || '').replace(/&amp;/g, '&'));
        if (url.protocol === 'https:' && !url.username && !url.password && !url.port
            && ['i.ytimg.com', 'img.youtube.com'].includes(url.hostname)
            && /^\/(?:vi|vi_webp|pl)\//.test(url.pathname)) return url.href;
    } catch { /* no usable metadata */ }
    return null;
}

export function playlistThumbnailFromHtml(html) {
    for (const tag of html.match(/<meta\b[^>]*>/gi) || []) {
        const attrs = Object.fromEntries(Array.from(tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g), match => [match[1].toLowerCase(), match[2] ?? match[3]]));
        if (!['og:image', 'twitter:image'].includes(attrs.property || attrs.name)) continue;
        const url = safeThumbnail(attrs.content);
        if (url) return url;
    }
    return null;
}

export function playlistThumbnailFromFeed(xml) {
    // Only a real first video ID from the public provider feed; never arbitrary media URLs.
    const id = /<yt:videoId>\s*([A-Za-z0-9_-]{11})\s*<\/yt:videoId>/.exec(xml)?.[1];
    return VIDEO_ID.test(id || '') ? 'https://i.ytimg.com/vi/' + id + '/hqdefault.jpg' : null;
}

export function validPlaylistId(id) { return typeof id === 'string' && ID.test(id); }

async function fetchText(url, fetchImpl, accept, timeout, stopAtHead = false, headers = {}) {
    const response = await fetchImpl(url, {
        redirect: 'error', signal: AbortSignal.timeout(timeout),
        headers: { Accept: accept, 'Accept-Language': 'en-US,en;q=0.8', ...headers }
    });
    const contentType = response.headers.get('content-type') || '';
    if (!response.ok || !accept.split(',').some(type => contentType.includes(type)) || !response.body) {
        await response.body?.cancel();
        return null;
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let text = '', bytes = 0;
    try {
        while (bytes < MAX_BYTES) {
            const { done, value } = await reader.read();
            if (done) break;
            text += decoder.decode(value.subarray(0, MAX_BYTES - bytes), { stream: true });
            bytes += value.length;
            if (stopAtHead && /<\/head\s*>/i.test(text)) break;
        }
        return text;
    } finally { await reader.cancel().catch(() => {}); }
}

async function scan(id, fetchImpl, apiKey) {
    const encoded = encodeURIComponent(id);
    if (apiKey) {
        // The official metadata API is preferred when an operator configures a dedicated key.
        // The key is server-only and is never returned or logged.
        try {
            const text = await fetchText('https://youtube.googleapis.com/youtube/v3/playlists?part=snippet&id=' + encoded + '&fields=items(snippet(thumbnails))', fetchImpl, 'application/json', 2500, false, { 'X-Goog-Api-Key': apiKey });
            const thumbnails = JSON.parse(text || '{}').items?.[0]?.snippet?.thumbnails || {};
            for (const size of ['high', 'medium', 'standard', 'default', 'maxres']) {
                const url = safeThumbnail(thumbnails[size]?.url);
                if (url) return url;
            }
        } catch { /* continue to public metadata */ }
    }
    try {
        const html = await fetchText('https://www.youtube.com/playlist?list=' + encoded, fetchImpl, 'text/html', 2000, true);
        const url = playlistThumbnailFromHtml((html || '').split(/<\/head\s*>/i)[0]);
        if (url) return url;
    } catch { /* try feed */ }
    try {
        const feed = await fetchText('https://www.youtube.com/feeds/videos.xml?playlist_id=' + encoded, fetchImpl, 'application/atom+xml,application/xml,text/xml', 2000);
        return playlistThumbnailFromFeed(feed || '');
    } catch { return null; }
}

export async function resolvePlaylistThumbnail(id, fetchImpl = globalThis.fetch, apiKey = process.env.YOUTUBE_DATA_API_KEY) {
    if (!validPlaylistId(id)) return null;
    const existing = cache.get(id);
    if (existing && existing.expires > Date.now()) return existing.promise;
    if (active >= 4) return null;
    if (cache.size >= 256) cache.delete(cache.keys().next().value);
    active++;
    const entry = { expires: Date.now() + 60000, promise: null };
    entry.promise = scan(id, fetchImpl, apiKey).catch(() => null).then(url => {
        entry.expires = Date.now() + (url ? 3600000 : 60000);
        return url;
    }).finally(() => { active--; });
    cache.set(id, entry);
    return entry.promise;
}
