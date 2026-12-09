// Run with:  npm test
// Editable public pages, the database CA variable and the student settings helpers. No database needed.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeCaCertificate, checkConfig } from '../lib/config.js';
import {
    DEFAULTS, cleanContent, withDefaults, safeUrl, renderAboutMain, renderServicesMain, renderContactMain, createSiteContent
} from '../lib/site-content.js';

const BODY = 'MIIDxTCCAq2gAwIBAgIQAqxcJmoLQJuPC3nyrkYldzANBgkqhkiG9w0BAQUFADBsMQswCQYDVQQGEwJVUzEVMBMGA1UEChMMRGlnaUNlcnQgSW5jMRkwFwYDVQQLExB3d3cuZGlnaWNlcnQuY29tMSswKQYDVQQDEyJEaWdpQ2VydCBIaWdoIEFzc3VyYW5jZSBFViBSb290IENB';
const PEM = `-----BEGIN CERTIFICATE-----\n${BODY.match(/.{1,64}/g).join('\n')}\n-----END CERTIFICATE-----\n`;

test('DB_CA_CERT accepts every way a certificate gets pasted', () => {
    assert.equal(normalizeCaCertificate(PEM), PEM);
    assert.equal(normalizeCaCertificate(PEM.replace(/\n/g, '\\n')), PEM);                      // literal \n (one-line variable)
    assert.equal(normalizeCaCertificate(PEM.replace(/\n/g, ' ')), PEM);                        // newlines turned into spaces
    assert.equal(normalizeCaCertificate(`"${PEM.replace(/\n/g, '\\n')}"`), PEM);               // wrapped in quotes
    assert.equal(normalizeCaCertificate(BODY), PEM);                                           // base64 only
    assert.equal(normalizeCaCertificate('not a certificate'), '');
    assert.equal(normalizeCaCertificate(undefined), '');
});

test('config warns when the database CA variable is missing or unreadable (neutral and older names)', () => {
    const base = { DATABASE_URL: 'postgresql://u:p@aws-0-x.pooler.supabase.com:6543/postgres', ADMIN_USERNAME: 'a', ADMIN_PASSWORD: 'long-enough-password' };
    assert.match(checkConfig(base).join('\n'), /DB_CA_CERT is not set/);
    assert.match(checkConfig({ ...base, DB_CA_CERT: 'oops' }).join('\n'), /readable certificate/);
    assert.doesNotMatch(checkConfig({ ...base, DB_CA_CERT: PEM }).join('\n'), /DB_CA_CERT/);
    // the older names keep working
    const old = { ...base, DATABASE_URL: undefined, SUPABASE_DB_CONNECTION_STRING: base.DATABASE_URL };
    assert.match(checkConfig(old).join('\n'), /DB_CA_CERT is not set/);
    assert.match(checkConfig({ ...old, SUPABASE_DB_CA_CERT: 'oops' }).join('\n'), /readable certificate/);
    assert.doesNotMatch(checkConfig({ ...old, SUPABASE_DB_CA_CERT: PEM }).join('\n'), /DB_CA_CERT/);
    assert.doesNotMatch(checkConfig({ ...old, SUPABASE_DB_CA_CERT_FILE: '/x/ca.pem' }).join('\n'), /DB_CA_CERT/);
});

test('links must be https (or a site path where allowed)', () => {
    assert.equal(safeUrl('https://example.edu'), 'https://example.edu');
    assert.equal(safeUrl('javascript:alert(1)'), '');
    assert.equal(safeUrl('http://insecure.example'), '');
    assert.equal(safeUrl('//evil.example'), '');
    assert.equal(safeUrl('/services', { allowPath: true }), '/services');
    assert.equal(safeUrl('/services'), '');
});

test('cleanContent limits and repairs admin input', () => {
    const c = cleanContent('services', {
        heroTitle: '  New title  ', showCounts: 'false',
        items: [
            { title: 'Timetable', text: 'x'.repeat(5000), category: 'custom', url: 'javascript:alert(1)', icon: 'nope', enabled: 'true' },
            { title: 'Papers', category: 'pastPaper', url: 'https://ignored.example' },
            { title: '' },
            ...Array.from({ length: 30 }, (_, i) => ({ title: 'Extra ' + i, category: 'shortNote' }))
        ]
    });
    assert.equal(c.heroTitle, 'New title');
    assert.equal(c.showCounts, false);
    assert.equal(c.items.length, 12);
    assert.equal(c.items[0].url, '');                 // unsafe link dropped
    assert.equal(c.items[0].icon, 'book');            // unknown icon replaced
    assert.equal(c.items[0].text.length, 700);
    assert.equal(c.items[1].url, '');                 // library cards never carry a custom address
    assert.equal(cleanContent('contact', { email: 'not-an-email', phone: 'call <b>me</b> 077 123' }).email, '');
    assert.equal(cleanContent('contact', { phone: '+94 77 123 4567 abc' }).phone, '+94 77 123 4567');
    assert.throws(() => cleanContent('privacy', {}), TypeError);
});

test('missing pieces fall back to the original text', () => {
    assert.equal(withDefaults('about', null).heroTitle, DEFAULTS.about.heroTitle);
    assert.equal(withDefaults('about', { heroTitle: 'Mine' }).heroTitle, 'Mine');
    assert.equal(withDefaults('services', { items: [] }).items.length, 0);   // an admin may remove every card
});

test('public pages escape everything and respect admin choices', () => {
    const about = renderAboutMain(cleanContent('about', { heroTitle: '<script>alert(1)</script>', steps: [] }));
    assert.doesNotMatch(about, /<script>/);
    assert.match(about, /&lt;script&gt;/);
    assert.doesNotMatch(about, /info-feature-grid/);   // no steps -> section hidden

    const services = renderServicesMain(withDefaults('services', {
        items: [
            { title: 'Hidden', enabled: 'false', category: 'shortNote' },
            { title: 'Timetable', text: 'Weekly plan', category: 'custom', url: 'https://example.com/plan', linkText: 'Open plan', icon: 'link' },
            { title: 'Videos', category: 'lectureVideo', linkText: 'Watch' }
        ]
    }), { lectureVideo: 12 });
    assert.doesNotMatch(services, /Hidden/);
    assert.match(services, /href="https:\/\/example\.com\/plan"[^>]*rel="noopener noreferrer"/);
    assert.match(services, /href="\/account\/learn\?class=lectureVideo&amp;semNumber=1"/);
    assert.match(services, /12 resources available/);

    const empty = renderContactMain(DEFAULTS.contact, '');
    assert.match(empty, /contact-unavailable/);
    const filled = renderContactMain(cleanContent('contact', { email: 'help@example.com', phone: '077 123 4567', whatsapp: 'https://wa.me/94771234567', links: [{ label: 'Docs', url: '/about' }] }));
    assert.match(filled, /mailto:help@example\.com/);
    assert.match(filled, /tel:0771234567/);
    assert.match(filled, /wa\.me/);
    assert.doesNotMatch(filled, /contact-unavailable/);
    assert.match(renderContactMain(DEFAULTS.contact, 'fallback@example.com'), /fallback@example\.com/);   // CONTACT_EMAIL still works
});

test('a public page is built once and reused until the admin saves', async () => {
    let reads = 0; let saved = null;
    const store = {
        async getSiteContentRow() { reads++; return saved; },
        async saveSiteContentRow(key, content) { saved = { content, version: 'v' + (reads + 1) }; return { version: saved.version }; },
        async deleteSiteContentRow() { saved = null; },
        async getPublicResourceCounts() { return { lectureVideo: 3 }; },
        async redisCommand() { throw new Error('no redis'); }
    };
    const site = createSiteContent({ store, env: {} });
    let builds = 0;
    const build = content => { builds++; return content.heroTitle; };
    assert.equal(await site.render('about', build), DEFAULTS.about.heroTitle);
    await site.render('about', build); await site.render('about', build);
    assert.equal(builds, 1);
    assert.equal(reads, 1);
    await site.save('about', { heroTitle: 'Changed by admin' }, 'admin');
    assert.equal(await site.render('about', build), 'Changed by admin');
    await site.reset('about', 'admin');
    assert.equal(await site.render('about', build), DEFAULTS.about.heroTitle);
});

test('the database being down still shows the page (original text)', async () => {
    const store = { async getSiteContentRow() { throw new Error('db down'); }, async getPublicResourceCounts() { throw new Error('db down'); } };
    const site = createSiteContent({ store, env: {} });
    const html = await site.render('services', (content, counts) => renderServicesMain(content, counts));
    assert.match(html, /Lecture videos/);
});

test('about, services, contact and the admin editor compile', async () => {
    const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
    const { createPageRenderer } = await import('../lib/page-renderer.js');   // needs `npm install` (esbuild)
    const renderer = createPageRenderer({ rootDir: root, watchFiles: false });
    for (const page of ['about', 'services', 'contact', 'team/admin/site', 'account']) {
        assert.equal(typeof await renderer.load(page), 'function', page);
    }
});
