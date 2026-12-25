(() => {
'use strict';
const ICONS = Object.freeze({
    dashboard: '<rect width="7" height="9" x="3" y="3" rx="1.5"/><rect width="7" height="5" x="14" y="3" rx="1.5"/><rect width="7" height="9" x="14" y="12" rx="1.5"/><rect width="7" height="5" x="3" y="16" rx="1.5"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
    activity: '<path d="M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    sliders: '<path d="M21 4h-7M10 4H3M21 12h-9M8 12H3M21 20h-5M12 20H3M14 2v4M8 10v4M16 18v4"/>',
    globe: '<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20M2 12h20"/>',
    languages: '<path d="m5 8 4 8M3 16l4-8 4 8M4 13h6M13 5h8M17 5c0 6-2 10-6 13M14 12h6"/>',
    message: '<path d="M21 11.5a8.38 8.38 0 0 1-9 8.5 9.6 9.6 0 0 1-4-.8L3 21l1.8-4A8.4 8.4 0 0 1 3 11.5 8.5 8.5 0 0 1 12 3a8.5 8.5 0 0 1 9 8.5Z"/>',
    database: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
    building: '<path d="M3 21h18M5 21V7l7-4 7 4v14M9 21v-4h6v4M9 10h.01M15 10h.01M9 13.5h.01M15 13.5h.01"/>',
    inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11Z"/>',
    folder: '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
    key: '<circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6M15.5 7.5l3 3L22 7l-3-3"/>',
    badge: '<rect width="18" height="14" x="3" y="5" rx="2"/><circle cx="9" cy="11" r="2"/><path d="M6 17c.5-1.5 1.7-2 3-2s2.5.5 3 2M15 10h3M15 13h3"/>',
    lifebuoy: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="4"/><path d="m4.93 4.93 4.24 4.24M14.83 9.17l4.24-4.24M14.83 14.83l4.24 4.24M9.17 14.83l-4.24 4.24"/>',
    bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
    megaphone: '<path d="m3 11 18-5v12L3 14v-3ZM11.6 16.8a3 3 0 1 1-5.8-1.6"/>',
    search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
    close: '<path d="M18 6 6 18M6 6l12 12"/>',
    edit: '<path d="M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    cap: '<path d="M22 10 12 5 2 10l10 5 10-5ZM6 12v5c3 2 9 2 12 0v-5"/>',
    layers: '<path d="m12 2 10 5-10 5L2 7l10-5ZM2 17l10 5 10-5M2 12l10 5 10-5"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/>',
    eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    'eye-off': '<path d="M17.94 17.94A10.9 10.9 0 0 1 12 19c-6.5 0-10-7-10-7a18.5 18.5 0 0 1 5.06-5.94M9.9 4.24A9.1 9.1 0 0 1 12 5c6.5 0 10 7 10 7a18.6 18.6 0 0 1-2.16 3.19M1 1l22 22"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
    grip: '<circle cx="9" cy="6" r="1.4"/><circle cx="15" cy="6" r="1.4"/><circle cx="9" cy="12" r="1.4"/><circle cx="15" cy="12" r="1.4"/><circle cx="9" cy="18" r="1.4"/><circle cx="15" cy="18" r="1.4"/>',
    history: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l4 2"/>',
    trash: '<path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>'
});
const academic = Object.freeze({
    'calendar-clock': '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4M17 3v4M3 10h18"/><circle cx="15" cy="15" r="4"/><path d="M15 13v2l2 1"/>',
    'square-play': '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="m10 8 6 4-6 4Z"/>',
    'file-text': '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8ZM14 2v6h6M8 13h8M8 17h8"/>',
    'sticky-note': '<path d="M4 3h16a1 1 0 0 1 1 1v11l-6 6H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1ZM15 21v-6h6M7 8h10M7 12h6"/>',
    'clipboard-check': '<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M8 4H5v18h14V4h-3M8 14l3 3 5-6"/>',
    files: '<path d="M7 2h10l4 4v13H7ZM17 2v4h4M3 6v16h14"/>',
    'book-open': '<path d="M12 5v16M12 5C9 3 5 3 2 5v15c4-2 7-1 10 1 3-2 6-3 10-1V5c-3-2-7-2-10 0Z"/>'
});
const paths = Object.freeze({...ICONS,...academic});
const metadata = [
['users','Users','people class group kuppi'],['folder','Folder','documents resources'],['layers','Layers','sessions stack'],['cap','Graduation cap','education academic'],['link','Link','url resources'],['globe','Globe','public web'],['languages','Languages','translation'],['message','Message','chat discussion'],['database','Database','storage'],['building','Building','university organisation'],['inbox','Inbox','messages'],['key','Key','access'],['badge','Badge','identity'],['bell','Bell','notification'],['megaphone','Megaphone','announcement'],['search','Search','find'],['download','Download','files'],['history','History','recent'],['settings','Settings','preferences'],['activity','Activity','status'],['plus','Plus','add'],['check','Check','complete'],['sliders','Sliders','filters'],['dashboard','Dashboard','overview'],['calendar-clock','Calendar clock','timetable sessions schedule'],['square-play','Square play','lecture videos media'],['file-text','File text','lecture notes document'],['sticky-note','Sticky note','short notes'],['clipboard-check','Clipboard check','CA CAT assessment'],['files','Files','past papers archive'],['book-open','Book open','student handbook reading']
];
const CATEGORY_ICON_REGISTRY = Object.freeze(Object.fromEntries(metadata.map(([key,label,tags]) => [key,Object.freeze({key,label,tags:Object.freeze(tags.split(' '))})])));
const fallback = () => ({icon_type:'library',icon_value:'folder'});
const escape = value => value.replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[ch]);
function sanitizeCategoryIconUrl(value) {
    if (typeof value !== 'string' || value.length > 1024 || !/^https:\/\//i.test(value) || /[\s\\\p{Cc}]/u.test(value)) return null;
    try { const url = new URL(value); return url.protocol === 'https:' && url.hostname && !url.username && !url.password ? value : null; } catch { return null; }
}
function firstCategoryGrapheme(value) {
    if (typeof value !== 'string' || /[\p{Cc}]/u.test(value)) return '';
    const clean = value.trim();
    if (!clean) return '';
    if (typeof Intl.Segmenter === 'function') return new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(clean)[Symbol.iterator]().next().value.segment;
    return clean.match(/^(?:\p{Regional_Indicator}{2}|[^\p{M}](?:\p{M}|\p{Emoji_Modifier})*(?:\u200d[^\p{M}](?:\p{M}|\p{Emoji_Modifier})*)*)/u)?.[0] || '';
}
function normalizeCategoryIconInput(input = {}) {
    const {icon,icon_type,icon_value} = input || {};
    const legacy = icon_value == null || icon_value === '';
    const type = legacy ? 'symbol' : icon_type;
    const value = legacy ? icon : icon_value;
    if (type === 'library' && typeof value === 'string' && Object.prototype.hasOwnProperty.call(CATEGORY_ICON_REGISTRY,value)) return {icon_type:type,icon_value:value};
    if (type === 'url' && sanitizeCategoryIconUrl(value)) return {icon_type:type,icon_value:value};
    if (type === 'symbol') { const symbol = firstCategoryGrapheme(value); if (symbol) return {icon_type:type,icon_value:symbol}; }
    return fallback();
}
function iconSize(value) {
    return Number.isInteger(value) && value > 0 ? Math.min(128, value) : 16;
}
function svg(key, size = 16) {
    return '<svg class="category-icon" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">'+paths[key]+'</svg>';
}
function renderCategoryIcon(input, options = {}) {
    const size = iconSize(options?.size);
    const {icon_type:type,icon_value:value} = normalizeCategoryIconInput(input);
    if (type === 'library') return svg(value,size);
    if (type === 'symbol') return '<span aria-hidden="true" class="category-icon" style="display:inline-grid;place-items:center;width:'+size+'px;height:'+size+'px;font-size:'+size+'px">'+escape(value)+'</span>';
    return '<img class="category-icon" aria-hidden="true" src="'+escape(value)+'" alt="" width="'+size+'" height="'+size+'" loading="lazy" decoding="async" referrerpolicy="no-referrer" data-category-icon-fallback="folder">';
}
const fallbackListeners = new WeakMap();
function attachCategoryIconFallbacks(root = globalThis.document) {
    if (!root?.addEventListener) return () => {};
    if (fallbackListeners.has(root)) return fallbackListeners.get(root);
    function replaceFailed(img) {
        if (!img?.matches?.('img[data-category-icon-fallback="folder"]')) return;
        const size = iconSize(Number(img.getAttribute('width')));
        img.removeAttribute('data-category-icon-fallback');
        const ns = 'http://www.w3.org/2000/svg';
        const node = img.ownerDocument.createElementNS(ns,'svg');
        for (const [key,value] of Object.entries({class:'category-icon',width:size,height:size,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':'2','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true',focusable:'false'})) node.setAttribute(key,String(value));
        const path = img.ownerDocument.createElementNS(ns,'path');
        path.setAttribute('d',paths.folder.match(/d="([^"]+)"/)[1]);
        node.append(path);
        img.replaceWith(node);
    }
    const listener = event => replaceFailed(event.target);
    root.addEventListener('error',listener,true);
    const detach = () => { root.removeEventListener('error',listener,true); fallbackListeners.delete(root); };
    fallbackListeners.set(root,detach);
    for (const img of root.querySelectorAll?.('img[data-category-icon-fallback="folder"]') || []) {
        if (img.complete && img.naturalWidth === 0) replaceFailed(img);
    }
    return detach;
}

function validateCategoryIconInput(type, value) {
    if (typeof type !== 'string' || typeof value !== 'string' || !value || value.length > 1024) return null;
    if (type === 'library' && Object.prototype.hasOwnProperty.call(CATEGORY_ICON_REGISTRY, value)) return {icon_type:type,icon_value:value};
    if (type === 'url' && sanitizeCategoryIconUrl(value)) return {icon_type:type,icon_value:value};
    if (type === 'symbol' && value.length <= 64 && firstCategoryGrapheme(value) === value && !/[\p{Cc}\p{Cs}]/u.test(value)) return {icon_type:type,icon_value:value};
    return null;
}
function createCategoryIcon(input, options) {
    const template = document.createElement('template');
    template.innerHTML = renderCategoryIcon(input, options);
    return template.content.firstElementChild;
}

globalThis.ULLMSCategoryIcons = Object.freeze({ICONS,CATEGORY_ICON_REGISTRY,sanitizeCategoryIconUrl,firstCategoryGrapheme,normalizeCategoryIconInput,renderCategoryIcon,attachCategoryIconFallbacks,validateCategoryIconInput,createCategoryIcon});
if (typeof document !== 'undefined') attachCategoryIconFallbacks(document);
})();
