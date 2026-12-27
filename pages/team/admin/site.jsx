// Admin > Site pages: edit the text of the public About, Services and Contact pages.
// Saved content goes through cleanContent() in lib/site-content.js before it reaches the database.
import { escapeHtml as e } from '../../../lib/html.js';
import { adminMay, adminUsername } from '../../../lib/admin-auth.js';
import { adminHead, adminTopbar, adminErrorPage } from '../../../lib/admin-layout.js';
import { SITE_KEYS, DEFAULTS, ICONS, CATEGORIES, cleanContent, withDefaults } from '../../../lib/site-content.js';

const TITLES = { about: 'About page', services: 'Services page', contact: 'Contact page' };

// What each page lets the admin edit. type: text | area | url | link | yesno. `rows` = a list the admin can add to / remove from.
// `show` = the saved on/off flag of that part of the page (the Hide / Show button). The top banner has none: it holds the page's main title.
const EXTRA = { title: 'Extra sections (your own)', note: 'Add your own parts to this page. They appear in this order, just above the bottom box. Each one has a title, optional text and an optional button.', fields: [], rows: 'blocks' };

const SCHEMA = {
    about: [
        { title: 'Top of the page', fields: [['eyebrow', 'Small heading'], ['heroTitle', 'Main title'], ['heroText', 'Intro text', 'area'], ['heroButton', 'Button text']] },
        { title: 'Why it exists', show: 'showWhy', fields: [['whyEyebrow', 'Small heading'], ['whyTitle', 'Title'], ['whyText', 'Text', 'area']] },
        { title: 'Our story (English and Sinhala)', show: 'showStory', fields: [['storyEyebrow', 'Small heading'], ['storyTitleEn', 'English title'], ['storyEn', 'English text', 'area'], ['storyTitleSi', 'Sinhala title'], ['storySi', 'Sinhala text', 'area']] },
        { title: 'Notice box', show: 'showNotice', fields: [['noticeTitle', 'Title'], ['noticeText', 'Text', 'area'], ['noticeLinkLabel', 'Link words inside the text (must appear in the text exactly)'], ['noticeLinkUrl', 'Link address (https://...)', 'url']] },
        { title: 'How to use it', show: 'showSteps', fields: [['stepsEyebrow', 'Small heading'], ['stepsTitle', 'Title']], rows: 'steps' },
        EXTRA,
        { title: 'Bottom box', show: 'showCta', fields: [['ctaTitle', 'Title'], ['ctaText', 'Text', 'area'], ['ctaButton', 'Button text'], ['ctaLink', 'Contact link text']] }
    ],
    services: [
        { title: 'Top of the page', fields: [['eyebrow', 'Small heading'], ['heroTitle', 'Main title'], ['heroText', 'Intro text', 'area'], ['heroButton', 'Button text'], ['heroNote', 'Small note under the button']] },
        { title: 'Service cards', show: 'showCards', fields: [['listEyebrow', 'Small heading'], ['listTitle', 'Title'], ['listText', 'Text', 'area'], ['showCounts', 'Show “N resources available” on library cards', 'yesno'], ['accessNote', 'Note under the cards', 'area']], rows: 'items' },
        { title: 'Steps', show: 'showSteps', fields: [['stepsEyebrow', 'Small heading'], ['stepsTitle', 'Title']], rows: 'steps' },
        EXTRA,
        { title: 'Bottom box', show: 'showCta', fields: [['ctaEyebrow', 'Small heading'], ['ctaTitle', 'Title'], ['ctaText', 'Text', 'area'], ['ctaButton', 'Button text']] }
    ],
    contact: [
        { title: 'Top of the page', fields: [['eyebrow', 'Small heading'], ['heroTitle', 'Main title'], ['heroText', 'Intro text', 'area']] },
        { title: 'Contact details (leave a box empty to hide it)', fields: [['cardEyebrow', 'Small heading'], ['cardTitle', 'Title'], ['email', 'E-mail address'], ['phone', 'Phone'], ['whatsapp', 'WhatsApp link (https://wa.me/...)', 'url'], ['telegram', 'Telegram link (https://t.me/...)', 'url'], ['address', 'Address', 'area'], ['hours', 'Available hours (e.g. Weekdays 6pm-9pm)'], ['emptyText', 'Message shown when no contact detail is set', 'area'], ['detailText', 'Advice under the details', 'area']] },
        { title: 'Side box', fields: [['sideTitle', 'Title'], ['sideText', 'Text', 'area']], rows: 'links' }
    ]
};

const ROWS = {
    steps: { label: 'Steps', add: 'Add step', fields: [['enabled', 'Show on page', 'yesno'], ['title', 'Title'], ['text', 'Text', 'area']] },
    links: { label: 'Links', add: 'Add link', fields: [['label', 'Link text'], ['url', 'Address (https://... or /page)', 'link']] },
    blocks: {
        label: 'Extra sections', add: 'Add a section',
        fields: [['enabled', 'Show on page', 'yesno'], ['eyebrow', 'Small heading'], ['title', 'Title'], ['text', 'Text', 'area'], ['buttonText', 'Button text (optional)'], ['buttonUrl', 'Button address (https://... or /page)', 'link']]
    },
    items: {
        label: 'Cards', add: 'Add card',
        fields: [
            ['enabled', 'Show on page', 'yesno'],
            ['icon', 'Icon', 'select', Object.entries(ICONS).map(([value, icon]) => [value, `${icon.char} ${icon.label}`])],
            ['label', 'Small label'], ['title', 'Title'], ['text', 'Description', 'area'], ['linkText', 'Link text'],
            ['category', 'Opens', 'select', [...Object.entries(CATEGORIES).map(([value, item]) => [value, `Student library: ${item.label}`]), ['custom', 'Another address (below)']]],
            ['url', 'Address when “Another address” is chosen (https://... or /page)', 'link']
        ]
    }
};

function control(name, def, value) {
    const [, label, type = 'text', options] = def;
    const id = 'f_' + name.replace(/[^a-z0-9]/gi, '_');
    let input;
    if (type === 'area') input = `<textarea id="${id}" name="${e(name)}" rows="3" maxlength="1500">${e(value)}</textarea>`;
    else if (type === 'yesno') input = `<select id="${id}" name="${e(name)}"><option value="true"${value !== false ? ' selected' : ''}>Yes</option><option value="false"${value === false ? ' selected' : ''}>No</option></select>`;
    else if (type === 'select') input = `<select id="${id}" name="${e(name)}">${options.map(([v, l]) => `<option value="${e(v)}"${v === value ? ' selected' : ''}>${e(l)}</option>`).join('')}</select>`;
    else if (type === 'link') input = `<input id="${id}" name="${e(name)}" type="text" inputmode="url" autocapitalize="off" spellcheck="false" maxlength="300" value="${e(value)}">`;
    else input = `<input id="${id}" name="${e(name)}" type="${type === 'url' ? 'url' : 'text'}" maxlength="${type === 'url' ? 300 : 160}" value="${e(value)}">`;
    return `<label class="site-field" for="${id}"><span>${e(label)}</span>${input}</label>`;
}

// The Hide / Show button. The saved value sits in a hidden box (true / false); pages/js/site-editor.js flips it.
function toggle(name, on, what) {
    return `<span class="site-toggle" data-toggle-scope><input type="hidden" name="${e(name)}" value="${on ? 'true' : 'false'}"><span class="site-toggle-state" role="status" data-toggle-state>${on ? 'Shown on the page' : 'Hidden from the page'}</span><button type="button" class="site-toggle-button" data-toggle data-what="${e(what)}">${on ? 'Hide' : 'Show'} ${e(what)}</button></span>`;
}

function rowMarkup(listKey, index, row) {
    const def = ROWS[listKey];
    const hasSwitch = def.fields.some(field => field[0] === 'enabled');
    const on = row?.enabled !== false;
    const fields = def.fields.filter(field => field[0] !== 'enabled');
    return `<li class="site-row${on ? '' : ' is-off'}" data-row data-toggle-box>
        <div class="site-row-head"><span draggable="true" data-p2-drag-handle aria-label="Drag to reorder">↕</span><strong data-row-number></strong>
            <span>${hasSwitch ? toggle(`c[${listKey}][${index}][enabled]`, on, 'this') : ''}<button type="button" data-move="-1" aria-label="Move up">↑</button><button type="button" data-move="1" aria-label="Move down">↓</button><button type="button" data-remove class="site-remove">Remove</button></span></div>
        <div class="site-row-fields">${fields.map(field => control(`c[${listKey}][${index}][${field[0]}]`, field, row?.[field[0]] ?? '')).join('')}</div>
    </li>`;
}

function listMarkup(listKey, rows) {
    const def = ROWS[listKey];
    const blank = listKey === 'items' ? { enabled: true, icon: 'book', category: 'custom' } : {};
    return `<div class="site-list" data-list="${listKey}">
        <h3>${e(def.label)}</h3>
        <ol>${rows.map((row, index) => rowMarkup(listKey, index, row)).join('')}</ol>
        <template data-template>${rowMarkup(listKey, '__i__', blank)}</template>
        <button type="button" class="admin-secondary-button" data-add>${e(def.add)}</button>
    </div>`;
}

function editor(key, content) {
    const sections = SCHEMA[key].map((section, index) => {
        const on = !section.show || content[section.show] !== false;
        return `
        <fieldset data-p1-view="site-section-${index}" class="site-section${on ? '' : ' is-off'}"${section.show ? ' data-toggle-box' : ''}><legend>${e(section.title)}</legend>
            ${section.show ? `<div class="site-section-bar">${toggle(`c[${section.show}]`, on, 'this part')}</div>` : ''}
            ${section.note ? `<p class="site-note">${e(section.note)}</p>` : ''}
            ${section.fields.length ? `<div class="site-fields">${section.fields.map(field => control(`c[${field[0]}]`, field, content[field[0]])).join('')}</div>` : ''}
            ${section.rows ? listMarkup(section.rows, content[section.rows] || []) : ''}
        </fieldset>`;
    }).join('');
    return `<form class="site-form" method="POST" action="/team/admin/site" data-site-form>
        <input type="hidden" name="action" value="save"><input type="hidden" name="page" value="${key}">
        <div class="p1-editor-layout" data-p1-views>
            <nav class="p1-view-nav p1-site-nav" aria-label="Page sections">${SCHEMA[key].map((section, index) => `<button type="button" data-p1-tab="site-section-${index}">${e(section.title)}</button>`).join('')}</nav>
            <div class="p1-site-sections">${sections}</div>
        </div>
        <details><summary>Draft content preview</summary><div class="p2-list-controls"><button type="button" class="admin-secondary-button" data-p2-preview-size="desktop">Desktop</button><button type="button" class="admin-secondary-button" data-p2-preview-size="mobile">Mobile</button></div><p class="am-hint">Content preview only — not the published page layout. Unsaved text never leaves this editor.</p><div class="p2-site-preview" data-p2-site-preview></div></details><div class="site-actions"><span data-p1-dirty role="status"></span><button class="admin-button" type="submit">Save ${e(TITLES[key].toLowerCase())}</button>
            <a class="admin-secondary-button" href="/${key}" target="_blank" rel="noopener">View public page ↗</a></div>
    </form>
    <form class="site-reset" method="POST" action="/team/admin/site" onsubmit="return confirm('Put the original text back on this page? Your edits will be lost.')">
        <input type="hidden" name="action" value="reset"><input type="hidden" name="page" value="${key}">
        <button class="admin-danger-button" type="submit">Reset to original text</button>
    </form>`;
}

export default async function(req, res) {
    try {
        const store = req.app.locals.portalStore;
        if (!await adminMay(req, store, 'admin.site.edit')) return res.redirect(302, '/team/admin/login');
        if (req.method !== 'GET' && req.method !== 'POST') return res.status(405).send('Method not allowed.');
        await store.initialize();
        const siteContent = req.app.locals.siteContent;
        const admin = (await adminUsername(req.app.locals.portalStore) || 'admin');

        if (req.method === 'POST') {
            const key = req.body?.page;
            if (!SITE_KEYS.includes(key)) return res.redirect(303, '/team/admin/site?error=page');
            if (req.body?.action === 'reset') {
                await siteContent.reset(key, admin);
                await store.recordSecurityEvent({ eventType: 'site_content_changed', actor: admin, detail: `Admin reset the ${key} page to its original text.` }).catch(() => {});
                return res.redirect(303, `/team/admin/site?page=${key}&saved=reset`);
            }
            await siteContent.save(key, req.body?.c, admin);
            await store.recordSecurityEvent({ eventType: 'site_content_changed', actor: admin, detail: `Admin updated the ${key} page.` }).catch(() => {});
            return res.redirect(303, `/team/admin/site?page=${key}&saved=1`);
        }

        const key = SITE_KEYS.includes(req.query.page) ? req.query.page : 'about';
        const row = await store.getSiteContentRow(key);
        const content = withDefaults(key, row?.content);
        const tabs = SITE_KEYS.map(item => `<a href="/team/admin/site?page=${item}"${item === key ? ' class="active" aria-current="page"' : ''}>${e(TITLES[item])}</a>`).join('');
        const banner = req.query.saved === 'reset' ? 'Original text restored.' : req.query.saved ? 'Saved. Visitors see the change within about a minute.' : '';

        return res.send(`<!DOCTYPE html>
<html lang="en">
<head>
${adminHead('Site pages')}
    <link href="/css/site-editor.css" rel="stylesheet">
</head>
<body>
    ${adminTopbar('site')}
    <main id="admin-main" tabindex="-1" class="admin-container">
        <h1>Site pages</h1>
        <p class="admin-page-intro">Edit what visitors read on the About, Services and Contact pages. On About and Services, every part (and every card or step) has a Hide / Show button, and you can add your own sections or delete cards, steps and links. A hidden part keeps its text, so you can show it again later. The Services cards (and the library links inside them) are built automatically from this list.</p>
        <nav class="admin-subnav" aria-label="Site pages">${tabs}</nav>
        ${banner ? `<div class="admin-alert success" role="status">${e(banner)}</div>` : ''}
        ${editor(key, content)}
    </main>
    <script src="/js/site-editor.js" defer></script>
</body>
</html>`);
    } catch (error) {
        console.error('Site pages admin failed:', error);
        return res.status(503).send(adminErrorPage({ active: 'site', requestId: req.id, message: 'The site pages editor is temporarily unavailable. Please try again later.' }));
    }
}
