const KINDS = {
    yt: { name: 'YouTube', icon: '▶', verb: 'Watch', style: 'btn-yt' },
    telegram: { name: 'Telegram', icon: '➤', verb: 'Open', style: 'btn-telegram' },
    drive: { name: 'Google Drive', icon: '▤', verb: 'Open', style: 'btn-drive' },
    whatsapp: { name: 'WhatsApp', icon: '✆', verb: 'Join', style: 'btn-whatsapp' },
    default: { name: '', icon: '↗', verb: 'Open', style: 'btn-default' }
};

(function (global) {
const DEFAULT_PICTURE = '/subject-images/default.svg';

function textNode(tag, className, text) {
    const node = document.createElement(tag);
    node.className = className;
    node.textContent = text;
    return node;
}

function resourceButtonStyle(type) {
    return (KINDS[type] || KINDS.default).style;
}

function isSafeResourceUrl(value) {
    try {
        return new URL(value).protocol === 'https:';
    } catch {
        return false;
    }
}

// Read provider IDs from the URL itself, not the manually selected link type.
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const PROVIDER_ID = /^[A-Za-z0-9_-]{10,100}$/;
function thumbnailCandidate(value) {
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
function explicitPicture(subject) {
    const given = typeof subject.image === 'string' ? subject.image.trim() : '';
    const usable = /^https:\/\/[^\s"'<>]+$/.test(given) || /^\/subject-images\/[a-z]+\.svg$/.test(given);
    if (!usable || given === DEFAULT_PICTURE) return '';
    if (given.startsWith('/')) return given;
    try { const u = new URL(given); return !u.username && !u.password ? given : ''; } catch { return ''; }
}
function thumbnailCandidates(subject) {
    const links = Array.isArray(subject.coverLinks) ? subject.coverLinks : Array.isArray(subject.links) ? subject.links : [];
    const unique = new Map();
    for (const link of links) {
        const candidate = thumbnailCandidate(link?.url);
        if (candidate) unique.set(candidate.url || candidate.playlist, candidate);
        if (unique.size >= 3) break;
    }
    return [...unique.values()];
}
const playlistCache = new Map();
function playlistImage(id) {
    const existing = playlistCache.get(id);
    if (existing && existing.until > Date.now()) return existing.promise;
    if (playlistCache.size >= 128) playlistCache.delete(playlistCache.keys().next().value);
    const entry = { until: Date.now() + 60000 };
    entry.promise = global.fetch('/api/resource-thumbnail?playlist=' + encodeURIComponent(id), { credentials: 'omit', signal: typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(5000) : undefined })
        .then(r => r.ok ? r.json() : null).then(data => {
            if (!data?.url) return null;
            const u = new URL(data.url);
            if (u.protocol !== 'https:' || u.username || u.password || u.port || !['i.ytimg.com', 'img.youtube.com'].includes(u.hostname)) return null;
            entry.until = Date.now() + 3600000;
            return u.href;
        }).catch(() => null);
    playlistCache.set(id, entry);
    return entry.promise;
}
function visibleOnce(node, callback) {
    if (typeof global.IntersectionObserver !== 'function') { callback(); return; }
    const observer = new global.IntersectionObserver(entries => {
        if (entries.some(entry => entry.isIntersecting)) { observer.disconnect(); callback(); }
        else if (!node.isConnected) observer.disconnect();
    }, { rootMargin: '200px' });
    observer.observe(node);
}
function makePicture() {
    const image = document.createElement('img');
    image.className = 'subject-card-picture';
    image.alt = '';
    image.loading = 'lazy';
    image.decoding = 'async';
    image.width = 320;
    image.height = 180;
    image.referrerPolicy = 'no-referrer';
    return image;
}
function showAutomaticPicture(image, candidates, { onLoaded = () => {}, onMissing = () => {} } = {}) {
    let index = 0;
    const next = async () => {
        const candidate = candidates[index++];
        if (!candidate) { onMissing(); return; }
        const address = candidate.url || await playlistImage(candidate.playlist);
        if (!address) { next(); return; }
        image.classList.toggle('is-document-preview', candidate.kind === 'document');
        image.onload = () => {
            // YouTube sometimes returns a successful but tiny placeholder for missing videos.
            if (candidate.kind === 'video' && image.naturalWidth <= 120) { next(); return; }
            onLoaded();
        };
        image.onerror = next;
        image.src = address;
    };
    visibleOnce(image, next);
}
function buildSubjectPicture(subject) {
    const image = makePicture();
    const manual = explicitPicture(subject);
    const candidates = thumbnailCandidates(subject);
    function auto() {
        image.onload = image.onerror = null;
        if (candidates.length) showAutomaticPicture(image, candidates, {
            onMissing: () => { image.onload = image.onerror = null; image.classList.remove('is-document-preview'); image.src = DEFAULT_PICTURE; }
        });
    }
    image.addEventListener('error', () => {
        if (manual && image.getAttribute('src') === manual) {
            image.src = DEFAULT_PICTURE;
            auto();
        }
    });
    image.src = manual || DEFAULT_PICTURE;
    if (!manual) auto();
    return image;
}
function buildCompactPicture(subject, category) {
    const candidates = thumbnailCandidates(subject);
    const icon = buildMediaIcon(category);
    if (!candidates.length) return icon;
    const wrapper = textNode('span', 'subject-card-thumbnail', '');
    const image = makePicture();
    wrapper.append(icon, image);
    showAutomaticPicture(image, candidates, {
        onLoaded: () => wrapper.classList.add('has-thumbnail'),
        onMissing: () => { image.onload = image.onerror = null; image.remove(); }
    });
    return wrapper;
}

// Keep every explicit cover and all document/PDF covers. Only media collections with
// no configured cover get a compact category symbol. Drive URLs can contain PDFs.
function useCompactSubjectPicture(subject, category) {
    if (explicitPicture(subject)) return false;
    if (!['lectureVideo', 'kuppi-classes', 'other-session'].includes(category)) return false;
    const links = Array.isArray(subject.coverLinks) ? subject.coverLinks : Array.isArray(subject.links) ? subject.links : [];
    return links.length > 0 && links.every(link => {
        if (link.type !== 'yt') return false;
        try {
            const url = new URL(link.url);
            return url.protocol === 'https:' && /^(?:www\.|m\.)?(?:youtube\.com|youtu\.be)$/.test(url.hostname)
                && !/\.pdf(?:[?#]|$)/i.test(url.href);
        } catch { return false; }
    });
}
function buildMediaIcon(category) {
    const holder = textNode('span', 'subject-card-symbol', '');
    const key = {'lectureVideo':'square-play','kuppi-classes':'kuppi-video-note','other-session':'presentation-play'}[category];
    const registry = global.ULLMSCategoryIcons;
    const icon = registry?.createCategoryIcon({icon_type:'library', icon_value:key}, {size:24});
    if (icon) holder.append(icon); else holder.textContent = '▶';
    holder.setAttribute('aria-hidden', 'true');
    return holder;
}

/** Build the same subject-card structure for the live library and admin preview. */
function buildSubjectCard(subject, buildItem, { includeInvalidLinks = false, category = '' } = {}) {
    const card = document.createElement('article');
    card.className = 'subject-card';
    const compact = useCompactSubjectPicture(subject, category);
    if (!compact) card.append(buildSubjectPicture(subject));
    const heading = document.createElement('h3');
    heading.textContent = subject.title || 'Untitled subject';
    const links = Array.isArray(subject.links) ? subject.links : [];
    const shown = links.filter(link => isSafeResourceUrl(link.url));
    if (shown.length > 1) heading.append(textNode('span', 'subject-count', shown.length + ' links'));
    if (compact) {
        const header = textNode('div', 'subject-card-header', '');
        header.append(buildCompactPicture(subject, category), heading);
        card.append(header);
    } else card.append(heading);
    const list = document.createElement('div');
    list.className = 'resource-links';
    for (const link of links) {
        if (!includeInvalidLinks && !isSafeResourceUrl(link.url)) continue;
        list.append(buildItem(link));
    }
    card.append(list);
    return card;
}

// A single line-art action set for the student cards and their admin previews.
const ACTION_PATHS = {
    like: ['M7 10v10H3V10h4Z', 'M7 11 11 4c1-2 4-1 4 1l-1 5h5a2 2 0 0 1 2 2.4l-1.5 6A2 2 0 0 1 17.5 20H7'],
    dislike: ['M7 4v10H3V4h4Z', 'M7 13l4 7c1 2 4 1 4-1l-1-5h5a2 2 0 0 0 2-2.4l-1.5-6A2 2 0 0 0 17.5 4H7'],
    pin: ['M9 3h6l-1 6 4 4v2H6v-2l4-4-1-6Z', 'M12 15v6'],
    copy: ['M8 7V5a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2', 'M5 8h9a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2Z'],
    details: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z', 'M12 11v5', 'M12 7.5h.01'],
    report: ['M3 6h18v4a2 2 0 0 0 0 4v4H3v-4a2 2 0 0 0 0-4V6Z', 'M12 9v4', 'M12 15.5h.01'],
    check: ['m5 12 4 4L19 6'],
    error: ['M12 3 2.5 20h19L12 3Z', 'M12 9v4', 'M12 16h.01']
};
function setResourceAction(button, icon, label, count = 0) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    for (const [key, val] of Object.entries({ viewBox: '0 0 24 24', width: '18', height: '18', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', focusable: 'false' })) svg.setAttribute(key, val);
    for (const path of ACTION_PATHS[icon] || ACTION_PATHS.details) {
        const element = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        element.setAttribute('d', path);
        element.setAttribute('fill', 'none');
        svg.append(element);
    }
    button.replaceChildren(svg, ...(count > 0 ? [textNode('span', 'resource-action-count', String(count))] : []));
    button.title = label;
    button.setAttribute('data-tooltip', label);
    button.setAttribute('aria-label', label + (count > 0 ? ', ' + count : ''));
}

/** The resource item skeleton used by both the live library and the admin's non-interactive preview. */
function buildResourceItem(link, { isNew = false, pinned = false, preview = false } = {}) {
    const kind = KINDS[link.type] || KINDS.default;
    const item = textNode('div', 'resource-item', '');
    const anchor = textNode('a', `btn resource-open ${kind.style}`, '');
    if (isSafeResourceUrl(link.url)) {
        anchor.href = link.url;
        anchor.target = '_blank';
        anchor.rel = 'noopener noreferrer';
    } else {
        anchor.setAttribute('aria-disabled', 'true');
        anchor.tabIndex = -1;
    }
    const text = textNode('span', 'resource-open-text', '');
    const label = textNode('strong', 'resource-open-label', link.label || 'Open resource');
    if (isNew) label.append(textNode('span', 'resource-new', 'NEW'));
    text.append(label, textNode('small', 'resource-open-kind',
        (kind.name ? `${kind.verb} on ${kind.name}` : 'Opens in a new tab') + (link.batch ? ` · Batch ${link.batch}` : '')));
    anchor.append(textNode('span', 'resource-open-icon', kind.icon), text, textNode('span', 'resource-open-go', '→'));
    item.append(anchor);

    const tools = textNode('div', 'resource-actions', '');
    const feedback = textNode('span', 'resource-feedback', '');
    const note = textNode('small', 'resource-feedback-note', 'Helpful?');
    const thumbs = [['true', 'like', 'Like'], ['false', 'dislike', 'Dislike']].map(([value, symbol, labelText]) => {
        const button = textNode('button', 'resource-vote', '');
        button.type = 'button';
        setResourceAction(button, symbol, labelText, Number(value === 'true' ? link.up : link.down) || 0);
        button.setAttribute('aria-pressed', 'false');
        if (preview) button.disabled = true;
        return [value, button];
    });
    note.setAttribute('role', 'status');
    feedback.append(note, ...thumbs.map(([, button]) => button));
    const pinButton = textNode('button', 'resource-pin' + (pinned ? ' is-pinned' : ''), '');
    pinButton.type = 'button';
    setResourceAction(pinButton, 'pin', pinned ? 'Unpin' : 'Pin');
    pinButton.setAttribute('aria-pressed', String(pinned));
    const copyButton = textNode('button', 'resource-copy', '');
    copyButton.type = 'button';
    setResourceAction(copyButton, 'copy', 'Copy link');
    const infoButton = textNode('button', 'resource-info', '');
    infoButton.type = 'button';
    setResourceAction(infoButton, 'details', 'Details');
    const reportButton = textNode('button', 'resource-report', '');
    reportButton.type = 'button';
    setResourceAction(reportButton, 'report', 'Report link');
    const end = textNode('span', 'resource-actions-end', '');
    end.append(infoButton, reportButton);
    tools.append(feedback, pinButton, copyButton, end);
    if (preview) [pinButton, copyButton, infoButton, reportButton].forEach(button => { button.disabled = true; });
    item.append(tools);
    return { item, anchor, tools, feedback, note, thumbs, pinButton, copyButton, infoButton, reportButton };
}

global.ullmsLibraryCard = { KINDS, buildSubjectCard, buildResourceItem, buildSubjectPicture, resourceButtonStyle, isSafeResourceUrl, useCompactSubjectPicture, thumbnailCandidate, thumbnailCandidates, explicitPicture, setResourceAction };
})(window);
