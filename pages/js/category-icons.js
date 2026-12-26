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
const extraAcademic = Object.freeze({
    'presentation-play': '<path d="M2 3.5h20M3.5 3.5v11a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-11M9.5 6.5l6.5 3.5-6.5 3.5ZM8 20.5l4-4 4 4"/>',
    'media-link': '<path d="M11 4H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-6M15 3h6v6M21 3l-6.5 6.5M7.5 10.2l6.3 3.6-6.3 3.6Z"/>',
    'media-stack': '<path d="M7 7V3h14v14h-4M3 7h14v14H3ZM7.5 10.5l6.3 3.5-6.3 3.5Z"/>',
    'broadcast-session': '<path d="M9.3 8.5L16 12l-6.7 3.5ZM7.19 7.19a6.8 6.8 0 0 0 0 9.62M16.81 7.19a6.8 6.8 0 0 1 0 9.62M5.44 4.72a9.8 9.8 0 0 0 0 14.56M18.56 4.72a9.8 9.8 0 0 1 0 14.56"/>',
    'external-link-doc': '<path d="M12 3H4v18h16v-9M15 3h6v6M21 3l-7 7M8 13.5h8M8 17h5"/>',
    'tutorial-board': '<path d="M3 4h18v12.5H3ZM7 8.5h10M7 12.5h5M15 12.5h2M8 20.5l4-4 4 4"/>',
    'cloud-resource': '<path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/>',
    'slide-deck': '<path d="M7 7V3h14v14h-4M3 7h14v14H3ZM6.5 11.5h7M6.5 15.5h4.5"/>',
    'video-playlist': '<path d="M4 5.5h16M4 10h16M4 15.5h6.5M13.5 13l6.2 3.2-6.2 3.2Z"/>',
    'code-lab': '<path d="M8.5 7.5L4 12l4.5 4.5M15.5 7.5L20 12l-4.5 4.5M13.5 5.5l-3 13"/>',
    'audio-recording': '<path d="M9 6a3 3 0 0 1 6 0v4.5a3 3 0 0 1-6 0ZM5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7"/>',
    'workshop-badge': '<path d="M12 3.5a5.5 5.5 0 1 0 0 11a5.5 5.5 0 1 0 0-11M8.8 13.5L7.5 21l4.5-2.5 4.5 2.5-1.3-7.5"/>',
    'notebook-pen': '<path d="M4 3h12v18H4ZM2 7h4M2 12h4M2 17h4M9 15l2-5 8-8 3 3-8 8Z"/>',
    'library': '<path d="M3 3h4v18H3ZM9 3h4v18H9ZM15 5l4-1 4 16-4 1Z"/>',
    'book-marked': '<path d="M4 3h16v18H6a2 2 0 0 1 0-4h14M9 3v9l3-2 3 2V3"/>',
    'school': '<path d="M3 21h18M5 21V10l7-7 7 7v11M10 21v-6h4v6M12 8v3"/>',
    'brain': '<path d="M12 5C8 0 3 5 5 9c-5 3-2 9 2 9 0 5 5 4 5 0V5c4-5 9 0 7 4 5 3 2 9-2 9 0 5-5 4-5 0M5 9l3 2M19 9l-3 2"/>',
    'clipboard-list': '<path d="M8 4H5v18h14V4h-3M8 2h8v4H8ZM9 10h6M9 14h6M9 18h6"/>',
    'file-question': '<path d="M14 2H4v20h16V8ZM14 2v6h6M9 12a3 3 0 1 1 4 3l-1 1v1M12 19h.01"/>',
    'list-checks': '<path d="M3 6l2 2 4-4M12 6h9M3 13l2 2 4-4M12 13h9M3 20l2 2 4-4M12 20h9"/>',
    'file-check': '<path d="M14 2H4v20h16V8ZM14 2v6h6M8 15l3 3 5-6"/>',
    'timer': '<path d="M9 2h6M12 2v3M19 5l2 2M12 5a8 8 0 1 0 0 16a8 8 0 1 0 0-16M12 9v5l3 2"/>',
    'file-pen-line': '<path d="M14 2H4v20h16v-8M14 2v6h6M9 17l1-4 9-9 3 3-9 9Z"/>',
    'video': '<path d="M3 5h13v14H3ZM16 10l5-4v12l-5-4"/>',
    'monitor-play': '<path d="M2 3h20v15H2ZM8 22h8M12 18v4M10 7l6 3.5-6 3.5Z"/>',
    'clapperboard': '<path d="M3 9h18v12H3ZM3 9l-1-5 18-3 1 5ZM7 3l4 5M14 2l4 5"/>',
    'headphones': '<path d="M3 14v-2a9 9 0 0 1 18 0v2M3 13h5v8H3ZM16 13h5v8h-5Z"/>',
    'messages-square': '<path d="M3 3h15v12H7l-4 4ZM18 7h3v13l-4-3h-6"/>',
    'flask-conical': '<path d="M9 3h6M10 3v7L4 20a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1l-6-10V3M7 15h10"/>',
    'drafting-compass': '<path d="M12 3v3M12 6a2 2 0 1 0 0 4a2 2 0 1 0 0-4M11 10L5 22M13 10l6 12M7 17h10"/>',
    'calculator': '<path d="M5 2h14v20H5ZM8 5h8v4H8ZM8 13h1M15 13h1M8 17h1M15 17h1"/>',
    'wrench': '<path d="M14 3a6 6 0 0 0-7 8L2 18l4 4 7-7a6 6 0 0 0 8-7l-4 4-5-5Z"/>',
    'circuit-board': '<path d="M3 3h18v18H3ZM7 7h4v4H7ZM13 13h4v4h-4ZM11 9h6V5M9 11v6H5M15 17v4"/>',
    'hard-hat': '<path d="M3 16a9 9 0 0 1 6-9V4h6v3a9 9 0 0 1 6 9M2 16h20v4H2ZM9 7v5M15 7v5"/>',
    'ruler': '<path d="M3 16L16 3l5 5L8 21ZM7 12l3 3M11 8l3 3M15 4l3 3"/>',
    'file-spreadsheet': '<path d="M14 2H4v20h16V8ZM14 2v6h6M7 12h10v7H7ZM12 12v7M7 15.5h10"/>',
    'folder-open': '<path d="M3 19V5h7l2 3h8v3M3 19l4-8h15l-4 8Z"/>',
    'file-archive': '<path d="M14 2H4v20h16V8ZM14 2v6h6M9 3h2M11 6h2M9 9h2M11 12h2M9 15h4v4H9Z"/>',
    'external-link': '<path d="M12 3H3v18h18v-9M15 3h6v6M21 3L10 14"/>'
});
const kuppiIcons = Object.freeze({
    'kuppi-video-note': '<rect x="3" y="2.5" width="18" height="11" rx="2" fill="none" /><path d="M10.1 5l5.6 3-5.6 3V5z" fill="none" /><path d="M4.5 17.5h15" fill="none" /><path d="M4.5 21h9.5" fill="none" />',
    'kuppi-explain': '<path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5 8.5 8.5 0 0 1-3.8-.9L3 21l1.9-5.7a8.5 8.5 0 0 1-.9-3.8A8.5 8.5 0 0 1 12.5 3a8.5 8.5 0 0 1 8.5 8.5Z" fill="none" /><path d="M10.3 7.75l6.5 3.75-6.5 3.75V7.75z" fill="none" />',
    'peer-tutor': '<circle cx="6.2" cy="8.2" r="2.7" fill="none" /><path d="M2 20v-1.2a4.2 4.2 0 0 1 8.4 0V20" fill="none" /><rect x="12" y="3" width="9.5" height="10.5" rx="1.8" fill="none" /><path d="M14.7 6.8h4.1" fill="none" /><path d="M14.7 9.9h2.8" fill="none" /><path d="M16.75 13.5V20" fill="none" /><path d="M14 20h5.5" fill="none" />',
    'video-notes-pencil': '<path d="M9.5 16H4.5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v2.5" fill="none" /><path d="M7.5 7l5.2 3-5.2 3V7z" fill="none" /><path d="M19.2 11.2a1.7 1.7 0 0 1 2.4 2.4l-6.8 6.8-3 .6.6-3 6.8-6.8Z" fill="none" />'
});
const paths = Object.freeze({...ICONS,...academic,...extraAcademic,...kuppiIcons});
const metadata = [
['users','Users','people class group kuppi'],['folder','Folder','documents resources'],['layers','Layers','sessions stack'],['cap','Graduation cap','education academic'],['link','Link','url resources'],['globe','Globe','public web'],['languages','Languages','translation'],['message','Message','chat discussion'],['database','Database','storage'],['building','Building','university organisation'],['inbox','Inbox','messages'],['key','Key','access'],['badge','Badge','identity'],['bell','Bell','notification'],['megaphone','Megaphone','announcement'],['search','Search','find'],['download','Download','files'],['history','History','recent'],['settings','Settings','preferences'],['activity','Activity','status'],['plus','Plus','add'],['check','Check','complete'],['sliders','Sliders','filters'],['dashboard','Dashboard','overview'],['calendar-clock','Calendar clock','timetable sessions schedule'],['square-play','Square play','lecture videos media'],['file-text','File text','lecture notes document'],['sticky-note','Sticky note','short notes'],['clipboard-check','Clipboard check','CA CAT assessment'],['files','Files','past papers archive'],['book-open','Book open','student handbook reading']
];
metadata.push(
["presentation-play","Presentation play","session workshop seminar video webinar"],
["media-link","Media link","session youtube external video drive"],
["media-stack","Media stack","session videos mixed resources"],
["broadcast-session","Broadcast","live session webinar stream"],
["external-link-doc","External document","document drive pdf external file"],
["tutorial-board","Tutorial board","kuppi tutorial class revision teaching"],
["cloud-resource","Cloud","drive cloud storage shared link"],
["slide-deck","Slide deck","slides ppt presentation notes"],
["video-playlist","Playlist","series videos youtube list"],
["code-lab","Code lab","code lab practical programming github"],
["audio-recording","Audio","audio voice recording podcast mic"],
["workshop-badge","Certificate","workshop certificate badge award event"],
["notebook-pen","Lecture notebook","academic notes writing"],
["library","Library","academic books reading"],
["book-marked","Handbook","academic textbook guide"],
["school","University","academic campus school"],
["brain","Self study","academic learning revision"],
["clipboard-list","Assignment","exam coursework tasks"],
["file-question","Past paper","exam question paper"],
["list-checks","Quiz","exam checklist test"],
["file-check","Answers","exam solutions marking"],
["timer","Timed exam","exam duration clock"],
["file-pen-line","Model paper","exam practice writing"],
["video","Video lecture","multimedia recording"],
["monitor-play","Online session","multimedia remote lecture"],
["clapperboard","Recording","multimedia film video"],
["headphones","Audio lesson","multimedia listening"],
["messages-square","Discussion","multimedia group chat"],
["flask-conical","Laboratory","technical science practical"],
["drafting-compass","Drawing","technical engineering drafting"],
["calculator","Calculation","technical maths engineering"],
["wrench","Practical","technical tools workshop"],
["circuit-board","Electronics","technical circuit engineering"],
["hard-hat","Engineering","technical construction safety"],
["ruler","Measurements","technical scale drawing"],
["file-spreadsheet","Spreadsheet","documents excel table"],
["folder-open","Open folder","documents resources"],
["file-archive","ZIP archive","documents compressed download"],
["external-link","External link","documents web url"]
);
metadata.push(
["kuppi-video-note","Kuppi video & notes","kuppi peer extra class video notes study revision exam"],
["kuppi-explain","Explain video","kuppi explain discussion peer help video tutorial"],
["peer-tutor","Peer tutor","kuppi tutor student teaching peer class support"],
["video-notes-pencil","Video & notes","kuppi video notes written pencil study document"]
);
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
    return '<svg class="category-icon" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="'+(Object.prototype.hasOwnProperty.call(kuppiIcons,key)?'1.6':'2')+'" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">'+paths[key]+'</svg>';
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
