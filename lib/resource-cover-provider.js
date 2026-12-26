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
         url.hostname === 'googleusercontent.com' || url.hostname.endsWith('.googleusercontent.com') ||
         ['ssl.gstatic.com', 'www.gstatic.com', 't.me'].includes(url.hostname) || /^cdn[0-9]+\.telesco\.pe$/.test(url.hostname));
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
// Preview only public provider pages; never fetch arbitrary resource hosts (SSRF).
export function previewSource(link) {
    try {
        const u = new URL(link);
        if (u.protocol !== 'https:' || u.username || u.password || u.port) return null;
        const host = u.hostname;
        if (host === 'drive.google.com' || host === 'docs.google.com') {
            const folder = /^\/drive\/(?:u\/\d+\/)?folders\/([A-Za-z0-9_-]{10,100})\/?$/.exec(u.pathname);
            if (folder) {
                const page = new URL('https://drive.google.com/drive/folders/' + folder[1]);
                const key = u.searchParams.get('resourcekey');
                if (PROVIDER_ID.test(key || '')) page.searchParams.set('resourcekey', key);
                return { page: page.href, fallback: '/subject-images/preview-drive-folder.svg' };
            }
            return { fallback: '/subject-images/preview-drive-file.svg' };
        }
        if (['youtube.com','www.youtube.com','m.youtube.com','youtu.be','www.youtu.be','www.youtube-nocookie.com'].includes(host))
            return { fallback: '/subject-images/preview-youtube.svg' };
        if (host === 't.me' || host === 'telegram.me') {
            const match = /^\/([A-Za-z][A-Za-z0-9_]{3,31})(?:\/(\d+))?\/?$/.exec(u.pathname);
            const page = match && !['joinchat','share','addstickers','proxy','socks','login'].includes(match[1].toLowerCase())
                ? 'https://t.me/' + match[1] + (match[2] ? '/' + match[2] : '') : null;
            return { page, fallback: '/subject-images/preview-telegram.svg' };
        }
        return { fallback: '/subject-images/preview-web.svg' };
    } catch { return null; }
}

export function previewImageFromHtml(html, page) {
    for (const tag of html.match(/<meta\b[^>]*>/gi) || []) {
        const attrs = Object.fromEntries(Array.from(tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g), m => [m[1].toLowerCase(), m[2] ?? m[3]]));
        if (!['og:image','og:image:secure_url','twitter:image','twitter:image:src'].includes((attrs.property || attrs.name || '').toLowerCase())) continue;
        try {
            const base = new URL(page);
            const url = new URL((attrs.content || '').replace(/&amp;/g, '&'), base);
            if (!attrs.content || !imageHost(url)) continue;
            const h = url.hostname;
            if (base.hostname === 'drive.google.com' && (h === 'drive.google.com' || h.endsWith('.googleusercontent.com') || h === 'googleusercontent.com' || ['ssl.gstatic.com','www.gstatic.com'].includes(h))) return url.href;
            if (base.hostname === 't.me' && (h === 't.me' || /^cdn[0-9]+\.telesco\.pe$/.test(h))) return url.href;
        } catch {}
    }
    return null;
}

export async function resolvePublicPreview(link, fetchImpl = globalThis.fetch) {
    const source = previewSource(link);
    if (!source?.page) return null;
    try {
        const response = await fetchImpl(source.page, { redirect: 'error', signal: AbortSignal.timeout(2500), headers: { Accept: 'text/html' } });
        if (!response.ok || !response.body || !/text\/html/i.test(response.headers.get('content-type') || '')) {
            await response.body?.cancel(); return null;
        }
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let html = '', bytes = 0;
        try {
            while (bytes < 131072) {
                const { done, value } = await reader.read();
                if (done) break;
                html += decoder.decode(value.subarray(0, 131072 - bytes), { stream: true });
                bytes += value.length;
                if (/<\/head\s*>/i.test(html)) break;
            }
        } finally { await reader.cancel().catch(() => {}); }
        return previewImageFromHtml(html.split(/<\/head\s*>/i)[0], source.page);
    } catch { return null; }
}

// Read at most one page of publicly accessible folder members. Persist only the verified image URL.
export async function resolveDriveFolderCover(link, { fetchImpl = globalThis.fetch, apiKey = process.env.GOOGLE_DRIVE_API_KEY, probe = probeImage } = {}) {
    if (!apiKey) return null;
    try {
        const source = new URL(link);
        if (source.protocol !== 'https:' || source.hostname !== 'drive.google.com' || source.username || source.password || source.port) return null;
        const match = /^\/drive\/(?:u\/\d+\/)?folders\/([A-Za-z0-9_-]{10,100})\/?$/.exec(source.pathname);
        if (!match) return null;
        const id = match[1];
        const endpoint = new URL('https://www.googleapis.com/drive/v3/files');
        endpoint.searchParams.set('q', "'" + id + "' in parents and trashed = false");
        endpoint.searchParams.set('fields', 'files(id,mimeType,hasThumbnail,thumbnailLink,resourceKey)');
        endpoint.searchParams.set('pageSize', '10');
        endpoint.searchParams.set('orderBy', 'name');
        endpoint.searchParams.set('supportsAllDrives', 'true');
        endpoint.searchParams.set('includeItemsFromAllDrives', 'true');
        const headers = { 'X-Goog-Api-Key': apiKey, Accept: 'application/json' };
        const key = source.searchParams.get('resourcekey');
        if (PROVIDER_ID.test(key || '')) headers['X-Goog-Drive-Resource-Keys'] = id + '/' + key;
        const response = await fetchImpl(endpoint.href, { headers, redirect: 'error', signal: AbortSignal.timeout(2500) });
        if (!response.ok) { await response.body?.cancel(); return null; }
        const data = await response.json();
        const files = (Array.isArray(data.files) ? data.files : []).filter(f => PROVIDER_ID.test(f.id || '') && /^(video\/|image\/|application\/pdf$|application\/vnd\.google-apps\.(document|presentation|spreadsheet)$)/.test(f.mimeType || ''));
        files.sort((a,b) => Number(Boolean(b.hasThumbnail)) - Number(Boolean(a.hasThumbnail)));
        for (const file of files.slice(0, 1)) {
            const stable = new URL('https://drive.google.com/thumbnail');
            stable.searchParams.set('id', file.id);
            stable.searchParams.set('sz', 'w640');
            if (PROVIDER_ID.test(file.resourceKey || '')) stable.searchParams.set('resourcekey', file.resourceKey);
            if (await probe(stable.href)) return stable.href;
            if (file.hasThumbnail && file.thumbnailLink) {
                const thumb = new URL(file.thumbnailLink);
                if (imageHost(thumb) && await probe(thumb.href)) return thumb.href;
            }
        }
    } catch { /* inaccessible or unavailable */ }
    return null;
}

export async function resolveResourceCover(link, { playlist = resolvePlaylistThumbnail, probe = probeImage, drive = resolveDriveThumbnail, preview = resolvePublicPreview, folder = resolveDriveFolderCover } = {}) {
    const source = previewSource(link);
    if (!source) return { status: 'unsupported', url: null };
    const candidate = thumbnailCandidate(link);
    if (candidate?.kind === 'document') {
        if (await probe(candidate.url)) return { status: 'generated', url: candidate.url };
        const metadataUrl = await drive(candidate.url);
        if (metadataUrl && await probe(metadataUrl)) return { status: 'generated', url: metadataUrl };
    } else if (candidate) {
        const url = candidate.url || await playlist(candidate.playlist);
        if (url && await probe(url)) return { status: 'generated', url };
    }
    if (source.fallback === '/subject-images/preview-drive-folder.svg') {
        const url = await folder(link, { probe });
        if (url) return { status: 'generated', url };
    }
    if (source.page) {
        const url = await preview(link);
        if (url && await probe(url)) return { status: 'generated', url };
    }
    return { status: 'fallback', url: source.fallback };
}
