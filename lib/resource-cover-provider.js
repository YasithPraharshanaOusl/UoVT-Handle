import { resolvePlaylistThumbnail } from './playlist-thumbnail.js';

// Read provider IDs from the URL itself, not the manually selected link type.
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const PROVIDER_ID = /^[A-Za-z0-9_-]{10,100}$/;
export function thumbnailCandidate(value) {
    let url;
    try { url = new URL(value); } catch { return null; }
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
    const host = url.hostname;
    const parts = url.pathname.split('/').filter(Boolean);
    if (['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be', 'www.youtu.be', 'www.youtube-nocookie.com'].includes(host)) {
        let id = '';
        if (host === 'youtu.be' || host === 'www.youtu.be') id = parts[0];
        else if (url.pathname === '/watch') id = url.searchParams.get('v');
        else if (['embed', 'shorts', 'live', 'v'].includes(parts[0])) id = parts[1];
        if (VIDEO_ID.test(id || '')) return { url: 'https://i.ytimg.com/vi/' + id + '/hqdefault.jpg', kind: 'video' };
        const playlist = url.searchParams.get('list');
        if (PROVIDER_ID.test(playlist || '') && (['playlist', 'watch', 'embed'].includes(parts[0]) || host === 'youtu.be')) return { playlist, kind: 'video' };
    }
    if (['drive.google.com', 'docs.google.com'].includes(host)) {
        let id = '';
        if (host === 'drive.google.com' && (['open', 'uc', 'thumbnail'].includes(parts[0]))) id = url.searchParams.get('id');
        else if (host === 'drive.google.com' && parts[0] === 'file' && parts[1] === 'd') id = parts[2];
        else if (host === 'docs.google.com' && ['document', 'spreadsheets', 'presentation', 'drawings', 'forms'].includes(parts[0]) && parts[1] === 'd' && parts[2] !== 'e') id = parts[2];
        // A folder has no guaranteed cover. Do not try to read its members or bypass sharing permissions.
        if (PROVIDER_ID.test(id || '')) {
            const thumb = new URL('https://drive.google.com/thumbnail');
            thumb.searchParams.set('id', id);
            thumb.searchParams.set('sz', 'w640');
            const key = url.searchParams.get('resourcekey');
            if (PROVIDER_ID.test(key || '')) thumb.searchParams.set('resourcekey', key);
            return { url: thumb.href, kind: 'document' };
        }
    }
    return null;
}

// Only known provider hosts are contacted. Follow Drive redirects to its own CDN only.
function imageHost(url) {
    return url.protocol === 'https:' && !url.username && !url.password && !url.port &&
        (['drive.google.com', 'i.ytimg.com', 'img.youtube.com'].includes(url.hostname) ||
         url.hostname === 'googleusercontent.com' || url.hostname.endsWith('.googleusercontent.com'));
}
export async function probeImage(address, fetchImpl = globalThis.fetch) {
    try {
        let url = new URL(address);
        const signal = AbortSignal.timeout(3000);
        for (let i = 0; i < 3; i++) {
            if (!imageHost(url)) return false;
            const response = await fetchImpl(url.href, { method: 'GET', redirect: 'manual', signal, headers: { Range: 'bytes=0-1023', Accept: 'image/*' } });
            const type = response.headers.get('content-type') || '';
            const location = response.headers.get('location');
            await response.body?.cancel().catch(() => {});
            if (response.status >= 300 && response.status < 400 && location) { url = new URL(location, url); continue; }
            return response.ok && /^image\/(?:jpeg|png|webp|gif|avif)(?:;|$)/i.test(type);
        }
    } catch { /* missing, inaccessible or blocked */ }
    return false;
}
// Public metadata only; never send the key to the browser or image host.
export async function resolveDriveThumbnail(address, fetchImpl = globalThis.fetch, apiKey = process.env.GOOGLE_DRIVE_API_KEY) {
    if (!apiKey) return null;
    try {
        const source = new URL(address);
        const id = source.searchParams.get('id');
        if (!PROVIDER_ID.test(id || '')) return null;
        const endpoint = new URL('https://www.googleapis.com/drive/v3/files/' + id);
        endpoint.searchParams.set('fields', 'hasThumbnail,thumbnailLink,mimeType');
        endpoint.searchParams.set('supportsAllDrives', 'true');
        const headers = { 'X-Goog-Api-Key': apiKey, Accept: 'application/json' };
        const key = source.searchParams.get('resourcekey');
        if (PROVIDER_ID.test(key || '')) headers['X-Goog-Drive-Resource-Keys'] = id + '/' + key;
        const response = await fetchImpl(endpoint.href, { headers, redirect: 'error', signal: AbortSignal.timeout(2500) });
        if (!response.ok) { await response.body?.cancel(); return null; }
        const data = await response.json();
        if (!data.hasThumbnail || !data.thumbnailLink) return null;
        const thumb = new URL(data.thumbnailLink);
        if (!imageHost(thumb)) return null;
        return thumb.href;
    } catch { return null; }
}
export async function resolveResourceCover(link, { playlist = resolvePlaylistThumbnail, probe = probeImage, drive = resolveDriveThumbnail } = {}) {
    const candidate = thumbnailCandidate(link);
    if (!candidate) return { status: 'unsupported', url: null };
    // Prefer the durable public thumbnail URL; API links can expire.
    if (candidate.kind === 'document') {
        if (await probe(candidate.url)) return { status: 'generated', url: candidate.url };
        const metadataUrl = await drive(candidate.url);
        if (metadataUrl && await probe(metadataUrl)) return { status: 'generated', url: metadataUrl };
        return { status: 'failed', url: null };
    }
    const url = candidate.url || await playlist(candidate.playlist);
    if (!url || !await probe(url)) return { status: 'failed', url: null };
    return { status: 'generated', url };
}
