// Public YouTube playlist metadata only. No user-supplied host, redirects, cookies,
// image proxy, or persistent thumbnail storage. Keep failure and success lookups bounded.
const ID = /^[A-Za-z0-9_-]{10,100}$/;
const cache = new Map();
let active = 0;
const MAX_BYTES = 128 * 1024;

export function playlistThumbnailFromHtml(html) {
    for (const tag of html.match(/<meta\b[^>]*>/gi) || []) {
        const attrs = Object.fromEntries(Array.from(tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g), match => [match[1].toLowerCase(), match[2] ?? match[3]]));
        if (!['og:image', 'twitter:image'].includes(attrs.property || attrs.name)) continue;
        try {
            const url = new URL((attrs.content || '').replace(/&amp;/g, '&'));
            if (url.protocol === 'https:' && !url.username && !url.password && !url.port
                && ['i.ytimg.com', 'img.youtube.com'].includes(url.hostname)
                && /^\/(?:vi|vi_webp|pl)\//.test(url.pathname)) return url.href;
        } catch { /* no usable metadata */ }
    }
    return null;
}

export function validPlaylistId(id) { return typeof id === 'string' && ID.test(id); }

async function scan(id, fetchImpl) {
    const response = await fetchImpl('https://www.youtube.com/playlist?list=' + encodeURIComponent(id), {
        redirect: 'error', signal: AbortSignal.timeout(3500),
        headers: { Accept: 'text/html', 'Accept-Language': 'en-US,en;q=0.8' }
    });
    if (!response.ok || !response.headers.get('content-type')?.includes('text/html') || !response.body) {
        await response.body?.cancel();
        return null;
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let html = '', bytes = 0;
    try {
        while (bytes < MAX_BYTES) {
            const { done, value } = await reader.read();
            if (done) break;
            const remaining = MAX_BYTES - bytes;
            html += decoder.decode(value.subarray(0, remaining), { stream: true });
            bytes += value.length;
            if (/<\/head\s*>/i.test(html)) break;
        }
        return playlistThumbnailFromHtml(html.split(/<\/head\s*>/i)[0]);
    } finally { await reader.cancel().catch(() => {}); }
}

export async function resolvePlaylistThumbnail(id, fetchImpl = globalThis.fetch) {
    if (!validPlaylistId(id)) return null;
    const existing = cache.get(id);
    if (existing && existing.expires > Date.now()) return existing.promise;
    if (active >= 4) return null;
    if (cache.size >= 256) cache.delete(cache.keys().next().value);
    active++;
    const entry = { expires: Date.now() + 60000, promise: null };
    entry.promise = scan(id, fetchImpl).catch(() => null).then(url => {
        entry.expires = Date.now() + (url ? 3600000 : 60000);
        return url;
    }).finally(() => { active--; });
    cache.set(id, entry);
    return entry.promise;
}
