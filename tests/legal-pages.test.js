// Tests for the Privacy Notice and Terms of use: one source of words and date, every sentence translatable, true retention days.
// Run with:  npm test      (no database, no browser)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createPageRenderer } from '../lib/page-renderer.js';
import { LEGAL_UPDATED, TERMS_VERSION, PRIVACY, TERMS, RETENTION_ROWS } from '../lib/legal-text.js';
import { legalPageHtml } from '../lib/legal-page.js';
import { RETENTION_RULES, getRetentionPolicy } from '../lib/retention.js';
import { SITE_PHRASES } from '../lib/site-phrases.js';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const decode = text => text.replace(/&#39;|&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const mainOf = html => html.slice(html.indexOf('<main'), html.indexOf('</main>'));
const textNodes = html => mainOf(html).split(/<[^>]*>/).map(piece => decode(piece).trim()).filter(Boolean);

test('the last-updated date and the Terms version come from one place', () => {
    assert.equal(TERMS_VERSION, LEGAL_UPDATED.iso);
    assert.match(LEGAL_UPDATED.iso, /^\d{4}-\d{2}-\d{2}$/);
    for (const doc of [PRIVACY, TERMS]) {
        const html = legalPageHtml({ doc, title: 'Privacy' });
        assert.ok(html.includes(`Last updated: ${LEGAL_UPDATED.text}`));
    }
    for (const file of ['pages/privacy.jsx', 'pages/terms.jsx', 'pages/account.jsx']) assert.doesNotMatch(read(file), /29 October 2026|'2026-10-29'/, file);
    assert.match(read('pages/account.jsx'), /import \{ TERMS_VERSION \} from '..\/lib\/legal-text\.js'/);
});

test('every sentence on both pages is in the translator phrase list (numbers in the table are digits only)', () => {
    for (const doc of [PRIVACY, TERMS]) {
        const missing = textNodes(legalPageHtml({ doc, title: 'x' })).filter(text => !/^\d+$/.test(text) && !SITE_PHRASES.includes(text));
        assert.deepEqual(missing, []);
    }
    assert.ok(SITE_PHRASES.includes('Your privacy matters.'));
});

test('the retention table shows the days the project really uses, also after a change', () => {
    const keys = new Set(RETENTION_RULES.map(rule => rule[0]));
    for (const [, key] of RETENTION_ROWS) assert.ok(keys.has(key), key);
    const normal = legalPageHtml({ doc: PRIVACY, title: 'Privacy' });
    assert.match(normal, /<td>Closed support chats<\/td><td>30<\/td>/);
    const changed = legalPageHtml({ doc: PRIVACY, title: 'Privacy', policy: getRetentionPolicy({ RETENTION_SUPPORT_CLOSED_DAYS: '14' }) });
    assert.match(changed, /<td>Closed support chats<\/td><td>14<\/td>/);
    assert.doesNotMatch(legalPageHtml({ doc: TERMS, title: 'Terms' }), /legal-table/);
});

test('the notice covers what the site stores now, and uses the name ULLMS', () => {
    const privacy = textNodes(legalPageHtml({ doc: PRIVACY, title: 'Privacy' })).join(' ');
    for (const word of ['degree course', 'representative', 'support chat', 'Google Fonts', 'device cookie', '24 hours', '30 days', 'two years', 'delete it', 'Supabase', 'MongoDB']) {
        assert.ok(privacy.includes(word), word);
    }
    const terms = textNodes(legalPageHtml({ doc: TERMS, title: 'Terms' })).join(' ');
    for (const word of ['Degree courses', 'Representatives', 'Support chat', 'recorded with your account']) assert.ok(terms.includes(word), word);
    assert.doesNotMatch(privacy + terms, /Student Hub/);
});

test('Privacy and Terms have the top bar and the footer: the component tags are only replaced inside a page file', async () => {
    // lib/page-renderer.js replaces <nav.comp></nav.comp> / <footer.comp></footer.comp> in pages/*.jsx only. Written in lib/legal-page.js
    // they used to reach the browser as unknown elements, so both pages had no navigation and no footer.
    assert.doesNotMatch(read('lib/legal-page.js'), /<(?:nav|footer)\.comp\s*>/, 'a lib file cannot hold a component tag: nothing would replace it');
    const withParts = legalPageHtml({ doc: TERMS, title: 'Terms', nav: '<nav class="navbar">TOP</nav>', footer: '<footer class="site-footer">END</footer>' });
    assert.ok(withParts.indexOf('TOP') > withParts.indexOf('<body>') && withParts.indexOf('TOP') < withParts.indexOf('<main'), 'the top bar comes before the page');
    assert.ok(withParts.indexOf('END') > withParts.indexOf('</main>'), 'the footer comes after the page');
    const renderer = createPageRenderer({ rootDir: fileURLToPath(new URL('..', import.meta.url)), watchFiles: false });
    for (const page of ['privacy', 'terms']) {
        const handler = await renderer.load(page);
        let html = '';
        await handler({ method: 'GET', path: '/' + page, headers: {} }, { setHeader() {}, locals: {}, send: body => { html = body; } });
        assert.match(html, /<nav class="navbar" data-public-nav\b/, `${page} has the top bar`);
        assert.match(html, /<footer class="site-footer" data-public-footer\b/, `${page} has the footer`);
        assert.doesNotMatch(html, /\.comp\s*>/, `${page}: no component tag is left for the browser`);
    }
});

test('links inside sentences point at real pages and the page files set the cache rule themselves', () => {
    const html = legalPageHtml({ doc: TERMS, title: 'Terms' });
    assert.match(html, /<a href="\/privacy">Privacy Notice<\/a>/);
    assert.match(html, /<a href="\/contact">project contact page<\/a>/);
    for (const file of ['pages/privacy.jsx', 'pages/terms.jsx']) assert.match(read(file), /applyPublicCache\(req, res\)/);
});
