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

function buildSubjectPicture(subject) {
    const image = document.createElement('img');
    const given = typeof subject.image === 'string' ? subject.image : '';
    const usable = /^https:\/\/[^\s"'<>]+$/.test(given) || /^\/subject-images\/[a-z]+\.svg$/.test(given);
    image.className = 'subject-card-picture';
    image.src = usable ? given : DEFAULT_PICTURE;
    image.alt = '';
    image.loading = 'lazy';
    image.decoding = 'async';
    image.width = 320;
    image.height = 180;
    image.referrerPolicy = 'no-referrer';
    image.addEventListener('error', () => { if (image.getAttribute('src') !== DEFAULT_PICTURE) image.src = DEFAULT_PICTURE; });
    return image;
}

/** Build the same subject-card structure for the live library and admin preview. */
function buildSubjectCard(subject, buildItem, { includeInvalidLinks = false } = {}) {
    const card = document.createElement('article');
    card.className = 'subject-card';
    card.append(buildSubjectPicture(subject));
    const heading = document.createElement('h3');
    heading.textContent = subject.title || 'Untitled subject';
    const links = Array.isArray(subject.links) ? subject.links : [];
    const shown = links.filter(link => isSafeResourceUrl(link.url));
    if (shown.length > 1) heading.append(textNode('span', 'subject-count', shown.length + ' links'));
    card.append(heading);
    const list = document.createElement('div');
    list.className = 'resource-links';
    for (const link of links) {
        if (!includeInvalidLinks && !isSafeResourceUrl(link.url)) continue;
        list.append(buildItem(link));
    }
    card.append(list);
    return card;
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
    const thumbs = [['true', '👍', 'Mark helpful'], ['false', '👎', 'Mark not helpful']].map(([value, face, labelText]) => {
        const upVotes = Number(link.up) || 0;
        const button = textNode('button', value === 'true' && upVotes > 0 ? 'has-count' : '', value === 'true' && upVotes > 0 ? `${face} ${upVotes}` : face);
        button.type = 'button';
        button.setAttribute('aria-label', labelText);
        if (preview) button.disabled = true;
        return [value, button];
    });
    feedback.append(note, ...thumbs.map(([, button]) => button));
    const pinButton = textNode('button', 'resource-pin' + (pinned ? ' is-pinned' : ''), pinned ? '★ Pinned' : '☆ Pin');
    pinButton.type = 'button';
    pinButton.setAttribute('aria-pressed', String(pinned));
    const copyButton = textNode('button', 'resource-copy', 'Copy');
    copyButton.type = 'button';
    copyButton.setAttribute('aria-label', 'Copy link for ' + (link.label || 'this resource'));
    copyButton.title = 'Copy link address';
    const infoButton = textNode('button', 'resource-info', 'i');
    infoButton.type = 'button';
    infoButton.title = 'Details: who added it, for which batch, and when';
    infoButton.setAttribute('aria-label', 'Details of ' + (link.label || 'this resource'));
    const reportButton = textNode('button', 'resource-report', '⚠');
    reportButton.type = 'button';
    reportButton.title = 'Link not working? Tell the admin';
    reportButton.setAttribute('aria-label', 'Link not working? Tell the admin');
    const end = textNode('span', 'resource-actions-end', '');
    end.append(infoButton, reportButton);
    tools.append(feedback, pinButton, copyButton, end);
    if (preview) [pinButton, copyButton, infoButton, reportButton].forEach(button => { button.disabled = true; });
    item.append(tools);
    return { item, anchor, tools, feedback, note, thumbs, pinButton, copyButton, infoButton, reportButton };
}

global.ullmsLibraryCard = { KINDS, buildSubjectCard, buildResourceItem, buildSubjectPicture, resourceButtonStyle, isSafeResourceUrl };
})(window);
