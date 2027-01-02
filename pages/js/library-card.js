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

function explicitPicture(subject) {
    const given = typeof subject.image === 'string' ? subject.image.trim() : '';
    const usable = /^https:\/\/[^\s"'<>]+$/.test(given) || /^\/subject-images\/(?:[a-z]+\.svg|studio-(?:waves|code|mathematics|electricity|landscape|structures|layers|science)\.svg|studio-water\.webp)$/.test(given);
    if (!usable || given === DEFAULT_PICTURE) return '';
    if (given.startsWith('/')) return given;
    try { const u = new URL(given); return !u.username && !u.password ? given : ''; } catch { return ''; }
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
// Students render a single saved URL. No metadata requests or retries against resource providers.
function savedAutomaticPicture(subject) {
    if (/^\/subject-images\/preview-(?:drive-folder|drive-file|youtube|telegram|web)\.svg$/.test(subject.autoImage || '')) return subject.autoImage;
    try {
        const url = new URL(subject.autoImage);
        if (url.protocol === 'https:' && !url.username && !url.password && !url.port &&
            (['drive.google.com','i.ytimg.com','img.youtube.com','googleusercontent.com','ssl.gstatic.com','www.gstatic.com','t.me'].includes(url.hostname) || url.hostname.endsWith('.googleusercontent.com') || /^cdn[0-9]+\.telesco\.pe$/.test(url.hostname))) return url.href;
    } catch {}
    return '';
}
function platformFallbackPicture(subject) {
    for (const link of [...(subject.coverLinks || []), ...(subject.links || [])]) {
        try {
            const url = new URL(typeof link === 'string' ? link : link.url);
            if (url.protocol !== 'https:' || url.username || url.password || url.port) continue;
            if (url.hostname === 'drive.google.com' || url.hostname === 'docs.google.com')
                return '/subject-images/preview-drive-' + (/\/folders\//.test(url.pathname) ? 'folder' : 'file') + '.svg';
            if (['t.me','telegram.me'].includes(url.hostname)) return '/subject-images/preview-telegram.svg';
            if (['youtube.com','www.youtube.com','m.youtube.com','youtu.be','www.youtu.be','www.youtube-nocookie.com'].includes(url.hostname)) return '/subject-images/preview-youtube.svg';
            return '/subject-images/preview-web.svg';
        } catch {}
    }
    return DEFAULT_PICTURE;
}
function buildSubjectPicture(subject) {
    const image = makePicture();
    const manual = explicitPicture(subject);
    const automatic = savedAutomaticPicture(subject);
    const address = manual || automatic || platformFallbackPicture(subject);
    if (!manual && (address.startsWith('/subject-images/preview-') || /https:\/\/(?:drive\.google\.com|[^/]*googleusercontent\.com)\//.test(address))) image.classList.add('is-document-preview');
    image.addEventListener('error', () => {
        const current = image.getAttribute('src');
        const fallback = platformFallbackPicture(subject);
        if (manual && automatic && current === manual && automatic !== manual) image.src = automatic;
        else if (current !== fallback && current !== DEFAULT_PICTURE) image.src = fallback;
        else if (current !== DEFAULT_PICTURE) image.src = DEFAULT_PICTURE;
    });
    image.src = address;
    return image;
}
function buildCompactPicture(subject, category) {
    const saved = savedAutomaticPicture(subject) || platformFallbackPicture(subject);
    const icon = buildMediaIcon(category);
    if (!saved) return icon;
    const wrapper = textNode('span', 'subject-card-thumbnail', '');
    const image = makePicture();
    wrapper.append(icon, image);
    image.onload = () => {
        if (image.naturalWidth > 120) wrapper.classList.add('has-thumbnail');
        else image.remove();
    };
    image.onerror = () => image.remove();
    image.src = saved;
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
    if (subject.description) card.append(textNode('p', 'subject-card-description', String(subject.description).slice(0, 600)));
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

global.ullmsLibraryCard = { KINDS, buildSubjectCard, buildResourceItem, buildSubjectPicture, resourceButtonStyle, isSafeResourceUrl, useCompactSubjectPicture, savedAutomaticPicture, explicitPicture, setResourceAction };
})(window);
