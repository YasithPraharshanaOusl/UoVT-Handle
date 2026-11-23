// Run with:  npm test      (no database, no browser)
// About and Services: the admin hides / shows parts, cards and steps, adds extra sections and deletes them.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULTS, cleanContent, withDefaults, renderAboutMain, renderServicesMain, createSiteContent } from '../lib/site-content.js';

let build = null;
try { ({ build } = await import('esbuild')); } catch { /* esbuild is a dev tool; the page tests skip themselves without it */ }
const skip = !build && 'esbuild is not installed';
async function loadEditor() {
    const out = await build({ entryPoints: [path.join(path.dirname(fileURLToPath(import.meta.url)), '../pages/team/admin/site.jsx')], bundle: true, write: false, format: 'esm', platform: 'node', logLevel: 'error' });
    return (await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'))).default;
}

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('every part is shown by default and the page is the same as before', () => {
    const about = renderAboutMain(withDefaults('about', null));
    for (const part of ['info-hero', 'info-story', 'info-highlight', 'info-feature-grid', 'info-bottom-cta']) assert.ok(about.includes(part), part);
    assert.ok(!about.includes('info-custom'));
    const services = renderServicesMain(withDefaults('services', null), {});
    for (const part of ['services-hero', 'services-resources', 'services-steps', 'services-cta']) assert.ok(services.includes(part), part);
    assert.ok(!services.includes('services-custom'));
});

test('older saved content without the new fields still shows everything', () => {
    const saved = { heroTitle: 'Old title', steps: [{ title: 'One', text: 'a' }] };
    const c = withDefaults('about', saved);
    assert.equal(c.showWhy, true);
    assert.equal(c.steps[0].enabled, true);
    assert.deepEqual(c.blocks, []);
});

test('About: each part can be hidden, the top banner stays', () => {
    const hide = flags => renderAboutMain(cleanContent('about', { ...DEFAULTS.about, ...flags }));
    assert.ok(!hide({ showWhy: 'false' }).includes('WHY IT EXISTS'));
    assert.ok(!hide({ showStory: false }).includes('info-story'));
    assert.ok(!hide({ showNotice: 'false' }).includes('info-highlight'));
    assert.ok(!hide({ showSteps: false }).includes('info-feature-grid'));
    assert.ok(!hide({ showCta: false }).includes('info-bottom-cta'));
    const none = hide({ showWhy: false, showStory: false, showNotice: false, showSteps: false, showCta: false });
    assert.ok(none.includes('<h1>'), 'the main title is always there');
    assert.ok(none.includes('info-hero'));
});

test('Services: each part can be hidden, and counts are not asked for hidden cards', () => {
    const hide = flags => renderServicesMain(cleanContent('services', { ...DEFAULTS.services, ...flags }), {});
    assert.ok(!hide({ showCards: false }).includes('services-grid'));
    assert.ok(!hide({ showSteps: 'false' }).includes('services-steps'));
    assert.ok(!hide({ showCta: false }).includes('services-cta'));
    assert.ok(hide({ showCards: false }).includes('<h1>'));
});

test('a hidden step or card is not drawn, but its text is kept in the saved content', () => {
    const c = cleanContent('about', { ...DEFAULTS.about, steps: [{ title: 'Keep', text: 'k' }, { title: 'Hide me', text: 'h', enabled: 'false' }] });
    assert.equal(c.steps.length, 2);
    assert.equal(c.steps[1].enabled, false);
    const html = renderAboutMain(c);
    assert.ok(html.includes('Keep') && !html.includes('Hide me'));
    assert.ok(html.includes('>01<') && !html.includes('>02<'), 'numbers count the shown steps only');
    const s = cleanContent('services', { ...DEFAULTS.services, steps: [{ title: 'Only', text: 'x', enabled: false }] });
    assert.ok(!renderServicesMain(s, {}).includes('services-how'), 'no shown step, no step section');
});

test('extra sections: added, cleaned, ordered, hidden and deleted', () => {
    const input = { ...DEFAULTS.about, blocks: [
        { title: 'First', text: 'Line one\n\nLine two', buttonText: 'Open', buttonUrl: 'https://example.edu/x' },
        { title: 'Hidden one', text: 'nope', enabled: 'false' },
        { title: '', text: 'no title: dropped' },
        { title: 'Bad link', text: 't', buttonText: 'Go', buttonUrl: 'javascript:alert(1)' },
        { title: 'Site link', buttonText: 'Contact', buttonUrl: '/contact' },
        ...Array.from({ length: 20 }, (_, i) => ({ title: 'More ' + i }))
    ] };
    const c = cleanContent('about', input);
    assert.equal(c.blocks.length, 8, 'at most 8');
    assert.equal(c.blocks[2].buttonUrl, '', 'an unsafe address is dropped');
    const html = renderAboutMain(c);
    assert.ok(html.includes('info-custom'));
    assert.ok(html.indexOf('First') < html.indexOf('Bad link'), 'in the admin order');
    assert.ok(html.indexOf('First') < html.indexOf('info-bottom-cta'), 'above the bottom box');
    assert.ok(html.includes('Line one</p><p>Line two') || html.includes('Line one'), 'text drawn');
    assert.ok(html.includes('href="https://example.edu/x" target="_blank" rel="noopener noreferrer"'));
    assert.ok(html.includes('href="/contact"') && !html.includes('href="/contact" target'));
    assert.ok(!html.includes('Hidden one'), 'a hidden extra section is not drawn');
    assert.ok(!html.includes('javascript:'), 'the unsafe address never reaches the page');
    assert.ok(!html.includes('<a class="info-button" href="">'), 'no button without an address');
    // Delete them all: the admin form sends nothing for the list.
    const gone = cleanContent('about', { ...DEFAULTS.about, blocks: undefined });
    assert.deepEqual(gone.blocks, []);
    assert.ok(!renderAboutMain(gone).includes('info-custom'));
});

test('extra sections are escaped on both pages and work on Services too', () => {
    const blocks = [{ title: '<img src=x onerror=1>', eyebrow: '<b>x</b>', text: '<script>alert(1)</script>', buttonText: '"quoted"', buttonUrl: 'https://a.example/?q="x"' }];
    for (const [page, render] of [['about', renderAboutMain], ['services', renderServicesMain]]) {
        const html = render(cleanContent(page, { ...DEFAULTS[page], blocks }), {});
        assert.ok(!html.includes('<img src=x') && !html.includes('<script>') && !html.includes('<b>x</b>'), page);
        assert.ok(html.includes('&lt;img'), page);
    }
    const services = renderServicesMain(cleanContent('services', { ...DEFAULTS.services, blocks: [{ title: 'Extra', text: 'Hello', buttonText: 'More', buttonUrl: '/contact' }] }), {});
    assert.ok(services.includes('services-custom') && services.indexOf('services-custom') < services.indexOf('services-cta'));
});

// ---- the admin page ---------------------------------------------------------------------------------------------
async function openEditor(page, content) {
    process.env.ADMIN_USERNAME = 'admin';
    const store = {
        initialize: async () => {}, getSession: async () => 'admin', recordSecurityEvent: async () => {},
        getSiteContentRow: async () => (content ? { content, version: '1' } : null)
    };
    let html = '';
    const req = { method: 'GET', query: { page }, headers: { cookie: 'adminSessionToken=abc' }, app: { locals: { portalStore: store, siteContent: {} } } };
    const res = { send: body => { html = body; return res; }, redirect: () => res, status: () => res };
    await (await loadEditor())(req, res);
    return html;
}

test('the About editor has a Hide button for every part, and a way to add sections', { skip }, async () => {
    const html = await openEditor('about', null);
    for (const name of ['showWhy', 'showStory', 'showNotice', 'showSteps', 'showCta']) assert.ok(html.includes(`name="c[${name}]" value="true"`), name);
    assert.ok(!html.includes('name="c[showHero]"'), 'the top banner has no switch');
    assert.ok(html.includes('Extra sections'));
    assert.ok(html.includes('data-list="blocks"') && html.includes('Add a section'));
    assert.ok(html.includes('name="c[steps][0][enabled]" value="true"'), 'a step has its own button');
    assert.ok(html.includes('data-toggle') && html.includes('Hide this part'));
});

test('the Services editor shows a hidden part as hidden, and keeps the cards switch', { skip }, async () => {
    const html = await openEditor('services', { ...DEFAULTS.services, showSteps: false, items: [{ ...DEFAULTS.services.items[0], enabled: false }] });
    assert.ok(html.includes('name="c[showSteps]" value="false"'));
    assert.ok(html.includes('Hidden from the page') && html.includes('Show this part'));
    assert.ok(html.includes('site-section is-off'));
    assert.ok(html.includes('name="c[items][0][enabled]" value="false"') && html.includes('site-row is-off'));
    assert.ok(html.includes('name="c[showCards]" value="true"'));
});

test('address boxes that accept a site path are not browser-checked as https-only', { skip }, async () => {
    const html = await openEditor('services', null);
    assert.ok(!/<input[^>]*type="url"[^>]*name="c\[items\]\[\d+\]\[url\]"/.test(html), 'a card address may be /page');
    assert.ok(/name="c\[items\]\[\d+\]\[url\]"[^>]*>/.test(html));
    const about = await openEditor('about', null);
    assert.ok(/<input[^>]*type="text"[^>]*inputmode="url"[^>]*name="c\[blocks\]\[__i__\]\[buttonUrl\]"|name="c\[blocks\]\[__i__\]\[buttonUrl\]"[^>]*type="text"/.test(about) || about.includes('inputmode="url"'));
    assert.ok(/type="url"[^>]*name="c\[noticeLinkUrl\]"|name="c\[noticeLinkUrl\]"[^>]*type="url"/.test(about), 'https-only boxes keep type=url');
});

test('the editor script flips the hidden value, the wording and the dimming', () => {
    const js = read('pages/js/site-editor.js');
    assert.match(js, /\[data-toggle\]/);
    assert.match(js, /classList\.toggle\('is-off'/);
    const css = read('pages/css/site-editor.css');
    assert.match(css, /\.site-section\.is-off/);
    assert.match(css, /\.site-row\.is-off/);
});

test('saving the form: hidden parts, a hidden step, added and deleted extra sections all reach the saved content', { skip }, async () => {
    process.env.ADMIN_USERNAME = 'admin';
    const rows = new Map(); const events = [];
    const store = {
        initialize: async () => {}, getSession: async () => 'admin', recordSecurityEvent: async e => { events.push(e); },
        getSiteContentRow: async key => rows.get(key) || null,
        saveSiteContentRow: async (key, content) => { const row = { content, version: String(rows.size + 1) }; rows.set(key, row); return row; },
        deleteSiteContentRow: async key => { rows.delete(key); }
    };
    const siteContent = createSiteContent({ store, env: {} });
    const page = await loadEditor();
    const post = async body => {
        const res = { out: '', code: 200, send(t) { this.out = t; return this; }, redirect(code, to) { this.code = code; this.out = to; return this; }, status(c) { this.code = c; return this; } };
        await page({ method: 'POST', body, query: {}, headers: { cookie: 'adminSessionToken=abc' }, app: { locals: { portalStore: store, siteContent } } }, res);
        return res;
    };
    // What the browser sends: a hidden part, one hidden step, two extra sections.
    let r = await post({ page: 'about', action: 'save', c: {
        ...DEFAULTS.about, showStory: 'false', showCta: 'true', steps: [{ enabled: 'true', title: 'Keep', text: 'k' }, { enabled: 'false', title: 'Hide me', text: 'h' }],
        blocks: [{ enabled: 'true', eyebrow: 'NEWS', title: 'Exam week', text: 'Good luck.', buttonText: 'Timetable', buttonUrl: '/services' }, { enabled: 'false', title: 'Later', text: 'x' }]
    } });
    assert.equal(r.code, 303);
    const saved = rows.get('about').content;
    assert.equal(saved.showStory, false);
    assert.equal(saved.steps[1].enabled, false);
    assert.equal(saved.blocks.length, 2);
    const html = await siteContent.render('about', renderAboutMain);
    assert.ok(html.includes('Exam week') && !html.includes('info-story') && !html.includes('Hide me') && !html.includes('Later'));
    // Show the story again and delete both extra sections (the form then sends no blocks at all).
    r = await post({ page: 'about', action: 'save', c: { ...DEFAULTS.about, showStory: 'true', steps: [{ enabled: 'true', title: 'Keep', text: 'k' }] } });
    const html2 = await siteContent.render('about', renderAboutMain);
    assert.ok(html2.includes('info-story') && !html2.includes('Exam week') && !html2.includes('info-custom'));
    assert.equal(events.length, 2);
    // The editor page now shows the saved state.
    const again = await openEditor('about', rows.get('about').content);
    assert.ok(again.includes('name="c[showStory]" value="true"'));
});
