const DEFAULT_PICTURE = '/subject-images/default.svg';
const SAMPLE_PICTURES = new Set([
    '/subject-images/default.svg',
    '/subject-images/book.svg',
    '/subject-images/code.svg',
    '/subject-images/math.svg',
    '/subject-images/science.svg',
    '/subject-images/network.svg',
    '/subject-images/design.svg'
]);
const LINK_KINDS = {
    yt: { name: 'YouTube', icon: '▶', verb: 'Watch', style: 'btn-yt' },
    telegram: { name: 'Telegram', icon: '➤', verb: 'Open', style: 'btn-telegram' },
    drive: { name: 'Google Drive', icon: '▤', verb: 'Open', style: 'btn-drive' },
    whatsapp: { name: 'WhatsApp', icon: '✆', verb: 'Join', style: 'btn-whatsapp' },
    default: { name: '', icon: '↗', verb: 'Open', style: 'btn-default' }
};

function node(tag, className, text) {
    const element = document.createElement(tag);
    element.className = className;
    if (text) element.textContent = text;
    return element;
}

function safePicture(value) {
    const picture = String(value || '').trim();
    if (SAMPLE_PICTURES.has(picture)) return picture;
    try {
        const url = new URL(picture);
        return /^https:\/\/[^/]/i.test(picture) && url.protocol === 'https:' && url.hostname
            && !url.username && !url.password && picture.length <= 2048
            && !/[\s\u0000-\u001f\u007f"'<>\\]/.test(picture)
            ? url.href : DEFAULT_PICTURE;
    } catch {
        return DEFAULT_PICTURE;
    }
}

function safeLink(value) {
    const link = String(value || '').trim();
    if (link.length > 2048) return '';
    try {
        const url = new URL(link);
        return url.protocol === 'https:' && url.hostname && !url.username && !url.password ? url.href : '';
    } catch {
        return '';
    }
}

export function renderStudentCardPreview(container, resource = {}) {
    if (!container) return;
    const kind = LINK_KINDS[resource.linkType] || LINK_KINDS.default;
    const card = node('article', 'subject-card admin-student-card-preview');
    const picture = node('img', 'subject-card-picture');
    picture.src = safePicture(resource.picture);
    picture.alt = '';
    picture.width = 320;
    picture.height = 180;
    picture.loading = 'lazy';
    picture.decoding = 'async';
    picture.referrerPolicy = 'no-referrer';
    picture.addEventListener('error', () => {
        if (picture.getAttribute('src') !== DEFAULT_PICTURE) picture.src = DEFAULT_PICTURE;
    });

    const title = node('h3', '', String(resource.title || '').trim() || 'Your resource title');
    const links = node('div', 'resource-links', '');
    const item = node('div', 'resource-item', '');
    const action = node('a', `btn resource-open ${kind.style}`, '');
    const url = safeLink(resource.url);
    if (url) {
        action.href = url;
        action.target = '_blank';
        action.rel = 'noopener noreferrer';
    } else {
        action.setAttribute('aria-disabled', 'true');
        action.tabIndex = -1;
    }
    action.append(node('span', 'resource-open-icon', kind.icon));
    const text = node('span', 'resource-open-text', '');
    text.append(
        node('strong', 'resource-open-label', String(resource.label || '').trim() || 'Link button preview'),
        node('small', 'resource-open-kind', `${kind.verb}${kind.name ? ` on ${kind.name}` : ' in a new tab'}${resource.batch ? ` · Batch ${resource.batch}` : ''}`)
    );
    action.append(text, node('span', 'resource-open-go', '→'));
    item.append(action);

    const tools = node('div', 'resource-actions', '');
    const feedback = node('span', 'resource-feedback', '');
    feedback.append(node('small', 'resource-feedback-note', 'Helpful?'));
    for (const [label, icon] of [['Mark helpful', '👍'], ['Mark not helpful', '👎']]) {
        const vote = node('button', '', icon);
        vote.type = 'button';
        vote.disabled = true;
        vote.setAttribute('aria-label', label);
        feedback.append(vote);
    }
    const pin = node('button', 'resource-pin', '☆ Pin');
    pin.type = 'button';
    pin.disabled = true;
    const copy = node('button', 'resource-copy', 'Copy');
    copy.type = 'button';
    copy.disabled = true;
    tools.append(feedback, pin, copy);
    item.append(tools);
    links.append(item);
    card.append(picture, title, links);
    container.replaceChildren(card);
}
