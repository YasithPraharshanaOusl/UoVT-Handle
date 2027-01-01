// Editable text for the public About, Services and Contact pages.
//
//  * DEFAULTS      - what the site shows until an admin changes something (Admin > Site pages).
//  * cleanContent  - the ONLY door between an admin form and the database: trims, limits lengths, checks links.
//  * render*       - turn the content into the page body. Everything is escaped here.
//  * createSiteContent - reads the content (memory -> Redis -> database) and keeps the finished HTML for a short
//    time, so a visitor to /about, /services or /contact normally costs no database query at all.
import { escapeHtml } from './html.js';

export const SITE_KEYS = ['about', 'services', 'contact'];
export const CATEGORIES = {
    lectureVideo: { label: 'Lecture videos' },
    pastPaper: { label: 'Past papers' },
    lecturePresenNote: { label: 'Lecture notes' },
    shortNote: { label: 'Short notes' }
};
export const ICONS = {
    video: { char: '▶', css: 'video-icon', label: 'Play' },
    paper: { char: '▤', css: 'paper-icon', label: 'Paper' },
    notes: { char: '▧', css: 'notes-icon', label: 'Notes' },
    short: { char: '✎', css: 'short-icon', label: 'Pencil' },
    book: { char: '❖', css: 'notes-icon', label: 'Book' },
    star: { char: '★', css: 'short-icon', label: 'Star' },
    link: { char: '↗', css: 'video-icon', label: 'Link' },
    chat: { char: '✉', css: 'paper-icon', label: 'Message' }
};

export const DEFAULTS = {
    about: {
        eyebrow: 'ABOUT THIS PROJECT',
        heroTitle: 'An independent academic learning platform.',
        heroText: 'University Learning Links Management Space (ULLMS) is an independent academic learning platform that organises educational links and resources, simplifies access to study materials, and supports knowledge sharing across academic communities.',
        heroButton: 'See what you can find',
        whyEyebrow: 'WHY IT EXISTS',
        whyTitle: 'One easier place to find study materials.',
        whyText: 'Lecture videos, past papers, lecture notes and short notes can be scattered across different links and conversations. This hub is intended to make those shared learning resources easier for students to browse by category and semester.',
        noticeTitle: 'Independent platform',
        noticeText: 'ULLMS operates independently and is not an official university website.',
        noticeLinkLabel: '',
        noticeLinkUrl: '',
        storyEyebrow: 'OUR STORY',
        storyTitleEn: "Built by a university student, for university students",
        storyEn: "ULLMS began with a simple purpose: to make learning resources easier to access and share.\n\nWhat started as a small collection of useful academic links gradually grew into something more meaningful. Initially, links were organised and shared through simple documents. Later, a Blogger website provided a more convenient way to bring educational resources together.\n\nAs more students began using these resources, the need for a better, more organised platform became clear. A simple effort to help others developed into a vision for a dedicated academic learning space.\n\nThat vision became University Learning Links Management Space (ULLMS).\n\nToday, ULLMS continues to evolve as an independent academic learning platform, built around accessibility, collaboration and continuous improvement. Its purpose is to help students spend less time searching for resources and more time learning, developing their skills and achieving their academic goals.\n\nLooking ahead, ULLMS envisions a future where every student, regardless of their background, location or institution, has the opportunity to access knowledge, discover new possibilities and reach their full potential. By encouraging responsible resource sharing, ULLMS hopes to contribute to a more connected, inclusive and accessible learning environment.\n\nThe journey is still unfolding, and every improvement brings us closer to a future where knowledge is easier to access, learning has fewer barriers, and every student has the opportunity to succeed.\n\nFounder & Developer: Yasith Praharshana Samaranayaka\nDevelopment Organisation: YP Creation Studio",
        storyTitleSi: "විශ්වවිද්‍යාල සිසුවෙකු විසින් විශ්වවිද්‍යාල සිසුන් වෙනුවෙන්",
        storySi: "ULLMS ආරම්භ වූයේ ඉගෙනුම් සම්පත් ලබාගැනීම සහ බෙදාගැනීම පහසු කිරීමේ සරල අරමුණකිනි.\n\nප්‍රයෝජනවත් අධ්‍යයන සබැඳි කුඩා එකතුවකින් ඇරඹුණු මෙම ගමන ක්‍රමයෙන් වර්ධනය විය. මුලින් සරල ලේඛන මඟින් සබැඳි සංවිධානය කර බෙදාගත් අතර පසුව Blogger වෙබ් අඩවියක් මඟින් අධ්‍යයන සම්පත් එක් තැනකට ගෙන ඒම පහසු විය.\n\nවැඩි සිසුන් පිරිසක් මෙම සම්පත් භාවිත කිරීමට පටන් ගැනීමත් සමඟ වඩාත් සංවිධානාත්මක වේදිකාවක අවශ්‍යතාව පැහැදිලි විය. අන් අයට උපකාර කිරීමේ සරල උත්සාහය විශේෂිත අධ්‍යයන වේදිකාවක් පිළිබඳ දැක්මක් බවට පත් විය.\n\nඑම දැක්ම University Learning Links Management Space (ULLMS) ලෙස යථාර්ථයක් විය.\n\nඅද ULLMS ස්වාධීන අධ්‍යයන වේදිකාවක් ලෙස අඛණ්ඩව වර්ධනය වෙයි. සම්පත් සෙවීමට ගතවන කාලය අඩු කර ඉගෙනීමට, කුසලතා වර්ධනයට සහ අධ්‍යයන අරමුණු සපුරා ගැනීමට වැඩි අවස්ථාවක් සැලසීම එහි අරමුණයි.\n\nඅනාගතයේදී සෑම සිසුවෙකුටම තම පසුබිම, ස්ථානය හෝ ආයතනය නොසලකා දැනුම ලබාගැනීමටත් නව අවස්ථා සොයාගැනීමටත් තම හැකියාවන් උපරිමයෙන් වර්ධනය කරගැනීමටත් හැකි පරිසරයක් ULLMS අපේක්ෂා කරයි. වගකීමෙන් යුතුව සම්පත් බෙදාගැනීම දිරිමත් කරමින් සැමට පහසුවෙන් ප්‍රවේශ විය හැකි ඉගෙනුම් පරිසරයක් ගොඩනැගීමට දායක වීම එහි දැක්මයි.\n\nමෙම ගමන තවමත් ඉදිරියට යමින් පවතී. සෑම දියුණුවක්ම දැනුමට ප්‍රවේශ වීම පහසු වන, ඉගෙනීමට ඇති බාධා අඩු වන සහ සෑම සිසුවෙකුටම සාර්ථක වීමට අවස්ථාව ලැබෙන අනාගතයකට අප සමීප කරයි.\n\nආරම්භකයා සහ සංවර්ධකයා: Yasith Praharshana\nසංවර්ධන ආයතනය: YP Creation Studio",
        stepsEyebrow: 'HOW TO USE IT',
        stepsTitle: 'Browse at your own pace.',
        steps: [
            { enabled: true, title: 'Choose a resource', text: 'Open the student library and select videos, past papers, lecture notes, or short notes.' },
            { enabled: true, title: 'Select a semester', text: 'Browse the resources shared for the semester and subject you are studying.' },
            { enabled: true, title: 'Use shared links', text: 'Study materials may open on third-party websites. Check each link before relying on it.' }
        ],
        ctaTitle: 'Ready to find a resource?',
        ctaText: 'Open the library or learn more about the available student services.',
        ctaButton: 'Open student library',
        ctaLink: 'Contact about this project',
        showWhy: true,
        showStory: true,
        showNotice: true,
        showSteps: true,
        showCta: true,
        blocks: []
    },
    services: {
        eyebrow: 'YOUR STUDY TOOLKIT',
        heroTitle: 'Study resources, all in one place.',
        heroText: 'Browse useful learning materials for your subjects. Pick a resource type, choose your semester, and get straight to studying.',
        heroButton: 'Explore the student library',
        heroNote: 'Organised by resource type and semester',
        listEyebrow: 'WHAT YOU CAN FIND',
        listTitle: 'Four ways to support your studies',
        listText: 'Choose the material you need. Available links are grouped by subject inside the student library.',
        showCounts: true,
        items: [
            { enabled: true, icon: 'video', label: 'WATCH & LEARN', title: 'Lecture videos', text: 'Revisit topics and learn at your own pace with lecture playlists and video links.', linkText: 'Browse lecture videos', category: 'lectureVideo', url: '' },
            { enabled: true, icon: 'paper', label: 'PRACTISE & PREPARE', title: 'Past papers', text: 'Find practice papers by subject to help you prepare for upcoming assessments.', linkText: 'Browse past papers', category: 'pastPaper', url: '' },
            { enabled: true, icon: 'notes', label: 'REVIEW THE LESSON', title: 'Lecture notes', text: 'Open shared lecture notes and presentation slides for a quick lesson recap.', linkText: 'Browse lecture notes', category: 'lecturePresenNote', url: '' },
            { enabled: true, icon: 'short', label: 'REVISE THE ESSENTIALS', title: 'Short notes', text: 'Review concise study notes that make it easier to revisit important topics.', linkText: 'Browse short notes', category: 'shortNote', url: '' }
        ],
        accessNote: 'Sign in to browse the library. Your semester can be changed inside each resource section.',
        stepsEyebrow: 'GET STARTED IN THREE STEPS',
        stepsTitle: 'Less searching. More studying.',
        steps: [
            { enabled: true, title: 'Open your library', text: 'Sign in or create a student account to get started.' },
            { enabled: true, title: 'Choose a resource', text: 'Select videos, past papers, lecture notes or short notes.' },
            { enabled: true, title: 'Pick your semester', text: 'Browse the subjects and open a resource link to study.' }
        ],
        ctaEyebrow: 'READY WHEN YOU ARE',
        ctaTitle: 'Your next study session starts here.',
        ctaText: 'Head to the student library and find materials for your semester.',
        ctaButton: 'Go to the student library',
        showCards: true,
        showSteps: true,
        showCta: true,
        blocks: []
    },
    contact: {
        eyebrow: 'GET IN TOUCH',
        heroTitle: 'Help make this student resource hub better.',
        heroText: 'Found a broken link or something that could be clearer? A useful report helps the student maintainer improve this project for everyone.',
        cardEyebrow: 'PROJECT FEEDBACK',
        cardTitle: 'Contact the student maintainer',
        email: '',
        phone: '',
        whatsapp: '',
        telegram: '',
        address: '',
        hours: '',
        emptyText: 'A project contact email has not been published yet. Please check back later; no university contact address is being presented as support for this independent student project.',
        detailText: 'For a broken resource, include the page link, category, semester and subject name. Please do not send your password or other private account information.',
        sideTitle: 'Independent student project',
        sideText: 'This hub was created by a university student for the benefit of fellow students. It is not an official university support channel.',
        links: []
    }
};

// ---- Validation ---------------------------------------------------------------------------------------------

const LIMITS = { short: 120, text: 700, long: 1500, story: 3000, url: 300 };
const MAX_ITEMS = { steps: 8, items: 12, links: 8, blocks: 8 };
const EMAIL = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;

function text(value, max, fallback = '') {
    if (typeof value !== 'string') return fallback;
    // eslint-disable-next-line no-control-regex
    return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').replace(/\r\n?/g, '\n').trim().slice(0, max);
}
const oneLine = (value, max, fallback) => text(value, max, fallback).replace(/\s*\n\s*/g, ' ');
const flag = (value, fallback) => (value === true || value === 'true' || value === 'on') ? true
    : (value === false || value === 'false' || value === 'off') ? false : fallback;

// A link must be https (or a path on this site when allowPath is true). Anything else becomes ''.
export function safeUrl(value, { allowPath = false } = {}) {
    const url = oneLine(value, LIMITS.url, '');
    if (/^https:\/\/[^\s<>"']+$/i.test(url)) return url;
    if (allowPath && /^\/(?!\/)[A-Za-z0-9\-._~/?&=%#]*$/.test(url)) return url;
    return '';
}
const safePhone = value => oneLine(value, 40, '').replace(/[^0-9+\-()\s]/g, '').trim();
const safeEmail = value => { const email = oneLine(value, 120, ''); return EMAIL.test(email) ? email : ''; };

function list(value, key, build) {
    const rows = Array.isArray(value) ? value : [];
    return rows.slice(0, 100).map(build).filter(Boolean).slice(0, MAX_ITEMS[key]);
}
const step = row => {
    const title = oneLine(row?.title, LIMITS.short, '');
    return title ? { enabled: flag(row?.enabled, true), title, text: text(row?.text, LIMITS.text) } : null;
};
// An extra section the admin adds to About or Services: a heading, some text and, if both parts are given, one button.
const block = row => {
    const title = oneLine(row?.title, LIMITS.short, '');
    if (!title) return null;
    return {
        enabled: flag(row?.enabled, true),
        eyebrow: oneLine(row?.eyebrow, LIMITS.short, ''),
        title,
        text: text(row?.text, LIMITS.long),
        buttonText: oneLine(row?.buttonText, 80, ''),
        buttonUrl: safeUrl(row?.buttonUrl, { allowPath: true })
    };
};
// The parts of a page the admin can hide (the top banner always stays: it holds the page's main title).
const SHOW_FLAGS = {
    about: ['showWhy', 'showStory', 'showNotice', 'showSteps', 'showCta'],
    services: ['showCards', 'showSteps', 'showCta']
};
const showFlags = (page, out, input, base) => { for (const key of SHOW_FLAGS[page]) out[key] = flag(input[key], base[key]); };

const CLEANERS = {
    about(input, base) {
        const out = { ...base };
        for (const key of ['eyebrow', 'heroTitle', 'heroButton', 'whyEyebrow', 'whyTitle', 'noticeTitle', 'noticeLinkLabel',
            'stepsEyebrow', 'stepsTitle', 'ctaTitle', 'ctaButton', 'ctaLink']) out[key] = oneLine(input[key], LIMITS.short, base[key]);
        for (const key of ['heroText', 'whyText', 'noticeText', 'ctaText']) out[key] = text(input[key], LIMITS.long, base[key]);
        for (const key of ['storyEyebrow', 'storyTitleEn', 'storyTitleSi']) out[key] = oneLine(input[key], LIMITS.short, base[key]);
        for (const key of ['storyEn', 'storySi']) out[key] = text(input[key], LIMITS.story, base[key]);
        out.noticeLinkUrl = safeUrl(input.noticeLinkUrl);
        out.steps = list(input.steps, 'steps', step);
        out.blocks = list(input.blocks, 'blocks', block);
        showFlags('about', out, input, base);
        return out;
    },
    services(input, base) {
        const out = { ...base };
        for (const key of ['eyebrow', 'heroTitle', 'heroButton', 'heroNote', 'listEyebrow', 'listTitle',
            'stepsEyebrow', 'stepsTitle', 'ctaEyebrow', 'ctaTitle', 'ctaButton']) out[key] = oneLine(input[key], LIMITS.short, base[key]);
        for (const key of ['heroText', 'listText', 'accessNote', 'ctaText']) out[key] = text(input[key], LIMITS.long, base[key]);
        out.showCounts = flag(input.showCounts, base.showCounts);
        out.steps = list(input.steps, 'steps', step);
        out.blocks = list(input.blocks, 'blocks', block);
        showFlags('services', out, input, base);
        out.items = list(input.items, 'items', row => {
            const title = oneLine(row?.title, LIMITS.short, '');
            if (!title) return null;
            const category = Object.hasOwn(CATEGORIES, row?.category) ? row.category : 'custom';
            const url = category === 'custom' ? safeUrl(row?.url, { allowPath: true }) : '';
            return {
                enabled: flag(row?.enabled, true),
                icon: Object.hasOwn(ICONS, row?.icon) ? row.icon : 'book',
                label: oneLine(row?.label, 60, ''),
                title,
                text: text(row?.text, LIMITS.text),
                linkText: oneLine(row?.linkText, 80, 'Open'),
                category,
                url
            };
        });
        return out;
    },
    contact(input, base) {
        const out = { ...base };
        for (const key of ['eyebrow', 'heroTitle', 'cardEyebrow', 'cardTitle', 'sideTitle']) out[key] = oneLine(input[key], LIMITS.short, base[key]);
        for (const key of ['heroText', 'emptyText', 'detailText', 'sideText']) out[key] = text(input[key], LIMITS.long, base[key]);
        out.email = safeEmail(input.email);
        out.phone = safePhone(input.phone);
        out.whatsapp = safeUrl(input.whatsapp);
        out.telegram = safeUrl(input.telegram);
        out.address = text(input.address, 300);
        out.hours = oneLine(input.hours, 160, '');
        out.links = list(input.links, 'links', row => {
            const label = oneLine(row?.label, LIMITS.short, '');
            const url = safeUrl(row?.url, { allowPath: true });
            return label && url ? { label, url } : null;
        });
        return out;
    }
};

// Returns clean content for one page, filling any missing piece from the defaults.
export function cleanContent(key, input) {
    if (!SITE_KEYS.includes(key)) throw new TypeError('Unknown site page.');
    const source = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
    return CLEANERS[key](source, DEFAULTS[key]);
}

// Content saved earlier + defaults for anything missing (a new field added later shows its default).
export function withDefaults(key, saved) {
    return cleanContent(key, { ...DEFAULTS[key], ...(saved && typeof saved === 'object' ? saved : {}) });
}

// The five steps of the story, drawn as a numbered list with theme colours (a list wraps and reads well at 320 px, unlike a wide picture).
// Static text; the Sinhala lines are a draft that a Sinhala speaker should check (plan.md, Question 11).
const JOURNEY = [
    ['Recordings on Google Drive', 'Google Drive හි පටිගත කිරීම්'],
    ['Links in a Word document', 'Word ලේඛනයක සබැඳි'],
    ['Unlisted YouTube playlists', 'YouTube unlisted playlist'],
    ['A Blogger site with a hidden page', 'රහස් පිටුවක් සහිත Blogger අඩවිය'],
    ['The ULLMS website', 'ULLMS වෙබ් අඩවිය']
];
const journeyHtml = () => `<ol class="info-journey" aria-label="How it grew">${JOURNEY.map(([en, si], i) => `<li><span class="info-journey-n" aria-hidden="true">${i + 1}</span><span class="info-journey-text">${en}<small lang="si">${si}</small></span></li>`).join('')}</ol>`;

// ---- Rendering (page body only; the page file adds <html>, nav and footer) --------------------------------------

const e = escapeHtml;
const paragraphs = value => e(value).replace(/\n{2,}/g, '</p><p>').replace(/\n/g, '<br>');

export function serviceHref(item) {
    return item.category === 'custom' ? item.url : `/account/learn?class=${item.category}&amp;semNumber=1`;
}

const shown = list => list.filter(item => item.enabled !== false);
const isLink = url => /^https:/i.test(url);

// One extra section of the About page (same look as the other text sections; the button reuses the bottom box button).
function aboutBlock(item) {
    const button = item.buttonText && item.buttonUrl
        ? `<div class="info-cta-links"><a class="info-button" href="${e(item.buttonUrl)}"${isLink(item.buttonUrl) ? ' target="_blank" rel="noopener noreferrer"' : ''}>${e(item.buttonText)} <span aria-hidden="true">→</span></a></div>` : '';
    return `
            <section class="info-section info-custom">${item.eyebrow ? `
                <p class="info-eyebrow">${e(item.eyebrow)}</p>` : ''}
                <h2>${e(item.title)}</h2>${item.text ? `
                <p>${paragraphs(item.text)}</p>` : ''}${button ? `
                ${button}` : ''}
            </section>`;
}

function aboutNotice(c) {
    const text = c.noticeText || '';
    const label = c.noticeLinkLabel;
    const url = safeUrl(c.noticeLinkUrl);
    const index = label && url ? text.indexOf(label) : -1;
    const content = index < 0 ? e(text)
        : e(text.slice(0, index)) + `<a href="${e(url)}" rel="noopener noreferrer">${e(label)}</a>` + e(text.slice(index + label.length));
    return `<section class="info-highlight"><h2>${e(c.noticeTitle)}</h2><p>${content}</p></section>`;
}

export function renderAboutMain(c) {
    const stepList = shown(c.steps);
    const extra = shown(c.blocks || []).map(aboutBlock).join('');
    const steps = stepList.map((item, index) => `
                    <article class="info-feature"><span aria-hidden="true">${String(index + 1).padStart(2, '0')}</span><h3>${e(item.title)}</h3><p>${e(item.text)}</p></article>`).join('');
    return `<main class="info-page" data-about>
        <section class="info-hero">
            <p class="info-eyebrow">${e(c.eyebrow)}</p>
            <h1>${e(c.heroTitle)}</h1>
            <p>${e(c.heroText)}</p>
            <a class="info-button" href="/services">${e(c.heroButton)} <span aria-hidden="true">→</span></a>
        </section>
        <div class="info-content">${(c.showWhy === false && (c.showSteps === false || !stepList.length)) ? '' : `
            <div class="info-pair">${c.showWhy === false ? '' : `
            <section class="info-section">
                <p class="info-eyebrow">${e(c.whyEyebrow)}</p>
                <h2>${e(c.whyTitle)}</h2>
                <p>${paragraphs(c.whyText)}</p>
            </section>`}${c.showSteps !== false && stepList.length ? `
            <section class="info-section">
                <p class="info-eyebrow">${e(c.stepsEyebrow)}</p>
                <h2>${e(c.stepsTitle)}</h2>
                <div class="info-feature-grid">${steps}
                </div>
            </section>` : ''}
            </div>`}${c.showNotice === false ? '' : aboutNotice(c)}${c.showStory === false ? '' : `
            <section class="info-section info-story" aria-labelledby="story-title">
                <p class="info-eyebrow">${e(c.storyEyebrow)}</p>
                <div class="info-story-switch" role="group" aria-label="Story language" hidden><button type="button" data-story-lang="en" aria-pressed="true">English</button><button type="button" data-story-lang="si" aria-pressed="false" lang="si">සිංහල</button></div>
                <div class="info-story-text" lang="en"><h2 id="story-title">${e(c.storyTitleEn)}</h2><p>${paragraphs(c.storyEn)}</p></div>
                <div class="info-story-text" lang="si"><h2>${e(c.storyTitleSi)}</h2><p>${paragraphs(c.storySi)}</p></div>
                ${journeyHtml()}
            </section>`}${extra}${c.showCta === false ? '' : `
            <section class="info-bottom-cta">
                <div><h2>${e(c.ctaTitle)}</h2><p>${e(c.ctaText)}</p></div>
                <div class="info-cta-links">
                    <a class="info-button" href="/account">${e(c.ctaButton)} <span aria-hidden="true">→</span></a>
                    <a class="info-text-link" href="/contact">${e(c.ctaLink)}</a>
                </div>
            </section>`}
        </div>
    </main>`;
}

// One extra section of the Services page (heading block in the same width as the cards, with a plain text link).
function servicesBlock(item) {
    const link = item.buttonText && item.buttonUrl
        ? `<a class="info-text-link" href="${e(item.buttonUrl)}"${isLink(item.buttonUrl) ? ' target="_blank" rel="noopener noreferrer"' : ''}>${e(item.buttonText)} <span aria-hidden="true">→</span></a>` : '';
    return `
                <section class="services-how services-custom">
                    <div class="services-section-heading">${item.eyebrow ? `
                        <p class="services-eyebrow">${e(item.eyebrow)}</p>` : ''}
                        <h2>${e(item.title)}</h2>${item.text || link ? `
                        <p>${paragraphs(item.text)}${link ? `${item.text ? '<br>' : ''}${link}` : ''}</p>` : ''}
                    </div>
                </section>`;
}

export function renderServicesMain(c, counts = {}) {
    const items = c.items.filter(item => item.enabled && (item.category !== 'custom' || item.url));
    const cards = items.map(item => {
        const icon = ICONS[item.icon] || ICONS.book;
        const count = c.showCounts && item.category !== 'custom' && Number(counts[item.category]) > 0
            ? `<p class="services-count">${Number(counts[item.category])} resource${Number(counts[item.category]) === 1 ? '' : 's'} available</p>` : '';
        const external = item.category === 'custom' && /^https:/i.test(item.url) ? ' target="_blank" rel="noopener noreferrer"' : '';
        return `
                        <article class="services-card" id="category-${e(item.category)}">
                            <span class="services-icon ${icon.css}" aria-hidden="true">${icon.char}</span>
                            ${item.label ? `<p class="services-card-label">${e(item.label)}</p>` : ''}
                            <h3>${e(item.title)}</h3>
                            <p>${e(item.text)}</p>${count}
                            <a href="${serviceHref(item).replace(/"/g, '&quot;')}"${external}>${e(item.linkText)} <span aria-hidden="true">→</span></a>
                        </article>`;
    }).join('');
    const stepList = shown(c.steps);
    const extra = shown(c.blocks || []).map(servicesBlock).join('');
    const steps = stepList.map((item, index) =>
        `<li><span>${String(index + 1).padStart(2, '0')}</span><div><h3>${e(item.title)}</h3><p>${e(item.text)}</p></div></li>`).join('');
    return `<main class="services-page">
                <section class="services-hero">
                    <p class="services-eyebrow">${e(c.eyebrow)}</p>
                    <h1>${e(c.heroTitle)}</h1>
                    <p>${e(c.heroText)}</p>
                    <a class="services-button" href="/account">${e(c.heroButton)} <span aria-hidden="true">→</span></a>
                    ${c.heroNote ? `<div class="services-hero-note"><span aria-hidden="true">✓</span> ${e(c.heroNote)}</div>` : ''}
                </section>${c.showCards === false ? '' : `
                <section class="services-resources" aria-labelledby="resourcesTitle">
                    <div class="services-section-heading">
                        <p class="services-eyebrow">${e(c.listEyebrow)}</p>
                        <h2 id="resourcesTitle">${e(c.listTitle)}</h2>
                        <p>${e(c.listText)}</p>
                    </div>
                    <div class="services-grid">${cards}
                    </div>
                    ${c.accessNote ? `<p class="services-access-note">${e(c.accessNote)}</p>` : ''}
                </section>`}${c.showSteps !== false && stepList.length ? `
                <section class="services-how" aria-labelledby="howTitle">
                    <div class="services-section-heading">
                        <p class="services-eyebrow">${e(c.stepsEyebrow)}</p>
                        <h2 id="howTitle">${e(c.stepsTitle)}</h2>
                    </div>
                    <ol class="services-steps">${steps}</ol>
                </section>` : ''}${extra}${c.showCta === false ? '' : `
                <section class="services-cta">
                    <div><p class="services-eyebrow">${e(c.ctaEyebrow)}</p><h2>${e(c.ctaTitle)}</h2><p>${e(c.ctaText)}</p></div>
                    <a class="services-button" href="/account">${e(c.ctaButton)} <span aria-hidden="true">→</span></a>
                </section>`}
            </main>`;
}

export function renderContactMain(c, envEmail = '') {
    const email = c.email || safeEmail(envEmail);
    const rows = [];
    if (email) rows.push(`<a class="contact-email-link" href="mailto:${e(email)}">${e(email)}</a>`);
    if (c.phone) rows.push(`<p class="contact-row"><span>Phone</span> <a href="tel:${e(c.phone.replace(/[^0-9+]/g, ''))}">${e(c.phone)}</a></p>`);
    if (c.whatsapp) rows.push(`<p class="contact-row"><span>WhatsApp</span> <a href="${e(c.whatsapp)}" target="_blank" rel="noopener noreferrer">Message on WhatsApp</a></p>`);
    if (c.telegram) rows.push(`<p class="contact-row"><span>Telegram</span> <a href="${e(c.telegram)}" target="_blank" rel="noopener noreferrer">Message on Telegram</a></p>`);
    if (c.address) rows.push(`<p class="contact-row"><span>Address</span> ${e(c.address).replace(/\n/g, '<br>')}</p>`);
    if (c.hours) rows.push(`<p class="contact-row"><span>Hours</span> ${e(c.hours)}</p>`);
    const side = c.links.map(link => {
        const external = /^https:/i.test(link.url);
        return `<a href="${e(link.url)}"${external ? ' target="_blank" rel="noopener noreferrer"' : ''}>${e(link.label)} <span aria-hidden="true">${external ? '↗' : '→'}</span></a>`;
    }).join('\n                ');
    return `<main class="info-page">
        <section class="info-hero contact-hero">
            <p class="info-eyebrow">${e(c.eyebrow)}</p>
            <h1>${e(c.heroTitle)}</h1>
            <p>${e(c.heroText)}</p>
        </section>
        <div class="info-content contact-content">
            <section class="contact-card">
                <span class="contact-icon" aria-hidden="true">✉</span>
                <p class="info-eyebrow">${e(c.cardEyebrow)}</p>
                <h2>${e(c.cardTitle)}</h2>
                ${rows.length ? rows.join('\n                ') : `<p class="contact-unavailable">${e(c.emptyText)}</p>`}
                <p class="contact-detail">${e(c.detailText)}</p>
            </section>
            <aside class="contact-side-note">
                <h2>${e(c.sideTitle)}</h2>
                <p>${e(c.sideText)}</p>
                ${side}
            </aside>
        </div>
    </main>`;
}

// ---- Reading + caching ---------------------------------------------------------------------------------------

const CONTENT_TTL_MS = 30 * 1000;       // how long this server instance trusts what it loaded
const COUNTS_TTL_MS = 5 * 60 * 1000;
const REDIS_TTL_SECONDS = 300;
const redisKey = key => `site:content:v2:${key}`;
export { PUBLIC_PAGE_CACHE } from './public-cache.js';

export function createSiteContent({ store, env = process.env }) {
    const loaded = new Map();      // key -> { content, version, expires }
    const pages = new Map();       // key -> { html, version, expires }
    let counts = null;
    const redisOn = () => Boolean(env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN);

    async function readRow(key) {
        if (redisOn()) {
            try {
                const cached = await store.redisCommand('GET', redisKey(key));
                if (cached) {
                    const row = typeof cached === 'string' ? JSON.parse(cached) : cached;
                    if (row && typeof row === 'object') return row;
                }
            } catch { /* Redis is only a speed-up: fall through to the database */ }
        }
        const row = (await store.getSiteContentRow(key)) || { content: null, version: 'default' };
        if (redisOn()) store.redisCommand('SET', redisKey(key), JSON.stringify(row), 'EX', String(REDIS_TTL_SECONDS)).catch(() => {});
        return row;
    }

    async function get(key) {
        const hit = loaded.get(key);
        if (hit && hit.expires > Date.now()) return hit;
        let row;
        try { row = await readRow(key); } catch (error) {
            if (hit) return hit;                              // database hiccup: keep showing the last good copy
            console.error('Site content unavailable, using defaults:', error.code || error.message);
            row = { content: null, version: 'default' };
        }
        const entry = { content: withDefaults(key, row.content), version: String(row.version || 'default'), expires: Date.now() + CONTENT_TTL_MS };
        loaded.set(key, entry);
        return entry;
    }

    async function resourceCounts() {
        if (counts && counts.expires > Date.now()) return counts.value;
        let value = counts?.value || {};
        try { value = await store.getPublicResourceCounts(); } catch (error) { console.warn('Resource counts unavailable:', error.code || error.message); }
        counts = { value, expires: Date.now() + COUNTS_TTL_MS };
        return value;
    }

    // Returns the finished body HTML for a page, rebuilding it only when the content changed or the cache expired.
    async function render(key, build) {
        const entry = await get(key);
        const needsCounts = key === 'services' && entry.content.showCounts && entry.content.showCards !== false;
        const version = entry.version + (needsCounts ? ':' + Math.floor(Date.now() / COUNTS_TTL_MS) : '');
        const page = pages.get(key);
        if (page && page.version === version && page.expires > Date.now()) return page.html;
        const html = build(entry.content, needsCounts ? await resourceCounts() : {});
        pages.set(key, { html, version, expires: Date.now() + 10 * 60 * 1000 });
        return html;
    }

    async function save(key, input, updatedBy) {
        const content = cleanContent(key, input);
        const row = await store.saveSiteContentRow(key, content, updatedBy);
        loaded.delete(key); pages.delete(key);
        if (redisOn()) await store.redisCommand('DEL', redisKey(key)).catch(() => {});
        return { content, version: row?.version };
    }

    async function reset(key, updatedBy) {
        await store.deleteSiteContentRow(key, updatedBy);
        loaded.delete(key); pages.delete(key);
        if (redisOn()) await store.redisCommand('DEL', redisKey(key)).catch(() => {});
    }

    const forget = () => { loaded.clear(); pages.clear(); counts = null; };
    return { get, render, save, reset, forget };
}
