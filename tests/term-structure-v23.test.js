// v2.3: built-in Sinhala for the study-period words and the texts built from them (Semester, Trimester, Quarter ...).
// Run with:  npm test      (no database, no browser)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BUILT_IN_SINHALA, TERM_WORDS, builtInTranslations } from '../lib/site-phrases-si.js';
import { SITE_PHRASES } from '../lib/site-phrases.js';
import { TERM_PRESETS } from '../lib/term-structure.js';
import { createTranslationStore } from '../lib/translation-store.js';
import { registerPublicApi } from '../api/public.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const SINHALA = /[\u0D80-\u0DFF]/;
const count = (text, mark) => text.split(mark).length - 1;

test('every study-period name a degree can choose has a Sinhala word, and so does "Sem" and "Period"', () => {
    for (const preset of TERM_PRESETS) assert.ok(TERM_WORDS[preset.value], preset.value);
    assert.ok(TERM_WORDS.Sem && TERM_WORDS.Period);
    for (const sinhala of Object.values(TERM_WORDS)) assert.match(sinhala, SINHALA);
});

test('every built-in text is Sinhala and keeps the same placeholders as its English text', () => {
    for (const [english, sinhala] of Object.entries(BUILT_IN_SINHALA)) {
        assert.match(sinhala, SINHALA, english);
        assert.doesNotMatch(english, SINHALA, english);
        for (const mark of ['{term}', '{period}']) assert.equal(count(sinhala, mark), count(english, mark), `${english} ${mark}`);
    }
});

test('the built-in texts are translator phrases, so the admin sees and can change them', () => {
    for (const english of Object.keys(BUILT_IN_SINHALA)) assert.ok(SITE_PHRASES.includes(english), english);
});

test('only Sinhala has built-in translations', () => {
    assert.equal(builtInTranslations('si'), BUILT_IN_SINHALA);
    assert.deepEqual(builtInTranslations('en'), {});
    assert.deepEqual(builtInTranslations('fr'), {});
});

test('/api/translations: built-in Sinhala first, a translation saved by the admin replaces it', async () => {
    const routes = new Map();
    const app = { locals: { portalStore: {
        getSiteLanguages: async () => [{ code: 'en', name: 'English' }, { code: 'si', name: 'Sinhala' }],
        getTranslationMap: async () => [{ source_text: 'Current {term}', translated_text: 'අද්මින්ගේ {term}' }, { source_text: 'Home', translated_text: 'මුල' }]
    } }, get: (route, handler) => routes.set(route, handler), post() {}, delete() {} };
    registerPublicApi(app);
    const respond = async locale => {
        let body;
        await routes.get('/api/translations')({ query: { locale } }, { setHeader() {}, json: value => { body = value; return value; }, status() { return this; } });
        return body;
    };
    const si = await respond('si');
    assert.equal(si.translations['Pre-academic (before {period})'], BUILT_IN_SINHALA['Pre-academic (before {period})']);
    assert.equal(si.translations['Current {term}'], 'අද්මින්ගේ {term}');
    assert.equal(si.translations.Home, 'මුල');
    const en = await respond('en');
    assert.equal(en.translations['Current {term}'], 'අද්මින්ගේ {term}'); // a database row is passed on as it is; no built-in text is added for English
    assert.equal(en.translations.Semester, undefined);
});

// The page translator, run against a tiny page: a text node is translated with the map /api/translations would send.
async function translate(map, texts) {
    const source = read('pages/js/site-translator.js');
    const nodes = texts.map(text => ({ nodeType: 3, nodeValue: text }));
    const body = { nodeType: 1, closest: () => null, hasAttribute: () => false, matches: () => false, childNodes: nodes };
    const sandbox = {
        console, Option: class { }, Node: { TEXT_NODE: 3, ELEMENT_NODE: 1 },
        MutationObserver: class { observe() { } disconnect() { } },
        fetch: async url => ({ ok: true, json: async () => (String(url).includes('/api/site-languages')
            ? { languages: [{ code: 'en', name: 'English' }, { code: 'si', name: 'Sinhala' }] }
            : { locale: 'si', translations: map }) }),
        document: { body, documentElement: {}, addEventListener() { }, getElementById: () => null }
    };
    sandbox.window = sandbox;
    vm.runInNewContext(source, sandbox);
    await sandbox.window.ullmsTranslator.setLocale('si', {});
    return nodes.map(node => node.nodeValue);
}

test('the page translator turns "Trimester 3", sentences with a period word and the sign-up preview into Sinhala', async () => {
    const map = { ...BUILT_IN_SINHALA, 'Choose a collection and semester to explore your study resources.': 'saved by the admin' };
    const out = await translate(map, [
        'Trimester 3', 'Quarter 12', 'Sem 2', 'Year 1', 'Phase 2',
        'Your Trimester 3 library', 'Trimester 3 subjects', 'Current quarter', 'Only trimesters with material',
        'Common (all periods)', 'Common (all semesters) subjects',
        'Pre-academic (before Trimester 1)', 'Choose the quarter you are currently studying, or Pre-academic if you have not started Quarter 1.',
        'Choose a collection and semester to explore your study resources.',
        'Choose a collection and trimester to explore your study resources.',
        'Trimester', 'Home', 'Terms', 'Session expired'
    ]);
    const t = TERM_WORDS;
    assert.deepEqual(out, [
        `${t.Trimester} 3`, `${t.Quarter} 12`, `${t.Sem} 2`, `${t.Year} 1`, 'Phase 2',
        `ඔබේ ${t.Trimester} 3 පුස්තකාලය`, `${t.Trimester} 3 විෂයන්`, `වත්මන් ${t.Quarter}`, `ද්‍රව්‍ය ඇති ${t.Trimester} පමණක්`,
        `පොදු (සියලු ${t.Period})`, `පොදු (සියලු ${t.Semester}) විෂයන්`,
        `පූර්ව අධ්‍යයන (${t.Trimester} 1 ට පෙර)`,
        `ඔබ දැනට හදාරන ${t.Quarter} තෝරන්න, නැතහොත් ${t.Quarter} 1 ආරම්භ කර නොමැති නම් පූර්ව අධ්‍යයන තෝරන්න.`,
        'saved by the admin',
        BUILT_IN_SINHALA['Choose a collection and {term} to explore your study resources.'].replace('{term}', t.Trimester),
        t.Trimester, 'Home', 'Terms', 'Session expired'
    ]);
});

test('a custom name is translated only when the admin translated that name; the number stays', async () => {
    const out = await translate({ ...BUILT_IN_SINHALA, Phase: 'අදියර' }, ['Phase 2', 'Cycle 4']);
    assert.deepEqual(out, ['අදියර 2', 'Cycle 4']);
});

test('the sign-up preview is written as separate text pieces, and the Pre-academic option is rewritten whole', () => {
    const selector = read('pages/js/organization-selector.js');
    assert.match(selector, /'Your library will include:', ' ', 'Pre-academic', ', ', 'Common', ', ', 'and', ' ', label \+ ' 1', ' – ', label \+ ' ' \+ total/);
    assert.match(selector, /option\.value === '9'\) option\.textContent = 'Pre-academic \(before ' \+ label \+ ' 1\)'/);
    assert.doesNotMatch(selector, /replace\(\/\\\(before/);
});

test('the settings page names the period after the student\'s degree; the complete-profile page keeps Semester until a degree is chosen', () => {
    const account = read('pages/account.jsx');
    assert.match(account, /Current \$\{escapeHtml\(termWord\(termLabelOfProfile\(profile\)\)\)\}<\/label>/);
    assert.match(account, /Pre-academic if you have not started \$\{escapeHtml\(termLabelOfProfile\(profile\)\)\} 1\./);
    assert.match(account, /<label for="currentSemester">Current semester<\/label>/);
});

test('the admin Translator page adds the built-in phrases once, and a database that is already prepared still gets them', async () => {
    const inserted = [];
    let schemaChecks = 0;
    const store = createTranslationStore({
        getPool: () => ({ query: async () => ({ rows: [] }) }),
        ensurePlatformSchema: async () => { schemaChecks += 1; },
        memo: async (key, seconds, load) => load(), translationSeconds: 60, clearMemo() { },
        insertSitePhrases: async (database, phrases) => { inserted.push(phrases); }
    });
    await store.addBuiltInPhrases();
    await store.addBuiltInPhrases();
    assert.equal(inserted.length, 1);
    assert.equal(schemaChecks, 1);
    assert.deepEqual(inserted[0], Object.keys(BUILT_IN_SINHALA));
    const failing = createTranslationStore({
        getPool: () => ({}), ensurePlatformSchema: async () => { }, memo: async () => [], translationSeconds: 60, clearMemo() { },
        insertSitePhrases: async () => { throw new Error('database down'); }
    });
    const originalError = console.error;
    console.error = () => { };
    try { await failing.addBuiltInPhrases(); } finally { console.error = originalError; }
    assert.match(read('pages/team/admin/translator.jsx'), /await store\.addBuiltInPhrases\?\.\(\)/);
});
