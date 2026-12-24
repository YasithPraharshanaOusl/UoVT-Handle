import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { registerPublicApi } from '../api/public.js';
import { createPageRenderer } from '../lib/page-renderer.js';
import { createPortalStore } from '../lib/portal-store.js';
import { DEFAULTS } from '../lib/site-content.js';
import { collectSiteContentPhrases, SITE_PHRASES } from '../lib/site-phrases.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('translation catalog includes the default public page copy and a broad set of site UI phrases', () => {
    const defaults = collectSiteContentPhrases(DEFAULTS);
    assert.ok(SITE_PHRASES.length > 200, `expected a broad phrase catalog, got ${SITE_PHRASES.length}`);
    for (const phrase of defaults) assert.ok(SITE_PHRASES.includes(phrase), phrase);
    assert.ok(SITE_PHRASES.includes('Your privacy matters.'));
    assert.ok(SITE_PHRASES.includes('No subjects match your search. Try another word.'));
    assert.ok(SITE_PHRASES.includes('Update your password regularly and review signed-in devices. Changing your password signs out every other device.'));
    assert.ok(SITE_PHRASES.includes('If an account uses that email, a password reset link will be sent. Check your inbox and spam folder.'));
    assert.ok(SITE_PHRASES.includes('Choose a campus, faculty, and department from the lists, or choose “Not listed” to request a new option.'));
});

function createRoutes(store) {
    const routes = new Map();
    const app = {
        locals: { portalStore: store },
        get(path, handler) { routes.set(path, handler); },
        post() {},
        delete() {}
    };
    registerPublicApi(app);
    return routes;
}

function createResponse() {
    return {
        headers: {},
        setHeader(name, value) { this.headers[name] = value; },
        json(value) { this.body = value; return this; },
        status(status) { this.statusCode = status; return this; }
    };
}

test('public language list exposes enabled languages and English default', async () => {
    let includeDisabled;
    const routes = createRoutes({
        async getSiteLanguages(options) {
            includeDisabled = options.includeDisabled;
            const languages = [
                { code: 'en', name: 'English', enabled: true },
                { code: 'si', name: 'Sinhala', enabled: true },
                { code: 'fr', name: 'French', enabled: false }
            ];
            return options.includeDisabled ? languages : languages.filter(language => language.enabled);
        }
    });
    const response = createResponse();
    await routes.get('/api/site-languages')({}, response);

    assert.equal(includeDisabled, false);
    assert.equal(response.headers['Cache-Control'], 'no-store');
    assert.equal(response.body.defaultLanguage, 'en');
    assert.deepEqual(response.body.languages, [
        { code: 'en', name: 'English' },
        { code: 'si', name: 'Sinhala' }
    ]);
});

test('translation API uses an enabled locale and falls back to English for disabled locales', async () => {
    const requested = [];
    const routes = createRoutes({
        async getSiteLanguages() {
            return [{ code: 'en', name: 'English' }, { code: 'si', name: 'Sinhala' }];
        },
        async getTranslationMap(locale) {
            requested.push(locale);
            return [{ source_text: 'Home', translated_text: locale === 'si' ? 'Sinhala home' : 'Home' }];
        }
    });

    const sinhalaResponse = createResponse();
    await routes.get('/api/translations')({ query: { locale: 'si' } }, sinhalaResponse);
    const disabledResponse = createResponse();
    await routes.get('/api/translations')({ query: { locale: 'fr' } }, disabledResponse);

    assert.deepEqual(requested, ['si', 'en']);
    // v2.3: the built-in Sinhala for the study-period words comes with the saved translations; a saved translation is never replaced by it.
    assert.equal(sinhalaResponse.body.locale, 'si');
    assert.equal(sinhalaResponse.body.translations.Home, 'Sinhala home');
    assert.ok(sinhalaResponse.body.translations['Current {term}']);
    assert.deepEqual(disabledResponse.body, { locale: 'en', translations: { Home: 'Home' } });
});

test('translation storage filters and paginates phrases and merges one language at a time', async () => {
    const previousUrl = process.env.SUPABASE_DB_CONNECTION_STRING;
    process.env.SUPABASE_DB_CONNECTION_STRING = 'postgres://translation-test';
    const queries = [];
    class MockPool {
        async query(sql, values) {
            queries.push({ sql, values: [...values] });
            if (sql.includes('FILTER (WHERE')) return { rows: [{ total: 570, translated: 418 }] };
            if (sql.includes('COUNT(*)')) return { rows: [{ total: 570 }] };
            if (sql.includes('INSERT INTO portal_translations')) return { rowCount: 1, rows: [{ id: 1 }] };
            if (sql.includes('DELETE FROM portal_translations')) return { rowCount: values[0].length, rows: [] };
            return { rows: [] };
        }
    }

    try {
        const store = createPortalStore({ PoolClass: MockPool });
        await store.getTranslations({ language: 'si', limit: 25, offset: 0 });
        assert.match(queries[0].sql, /phrase\.source_text !~ U&'\[\\0D80-\\0DFF\]'/);
        assert.deepEqual(queries[0].values, []);
        assert.deepEqual(queries[1].values, [25, 0]);
        assert.match(queries[1].sql, /LIMIT \$1 OFFSET \$2/);

        const result = await store.getTranslations({
            language: 'si', search: 'Home', status: 'missing', limit: 25, offset: 50
        });
        assert.equal(result.total, 570);
        assert.equal(queries.length, 4);
        assert.match(queries[2].sql, /phrase\.source_text ILIKE \$2::text/);
        assert.match(queries[2].sql, /IS NULL/);
        assert.deepEqual(queries[2].values, ['si', '%Home%']);
        assert.match(queries[3].sql, /LIMIT \$3 OFFSET \$4/);
        assert.deepEqual(queries[3].values, ['si', '%Home%', 25, 50]);

        const searched = await store.getTranslations({
            language: 'fr',
            sourceSearch: 'About',
            translationSearch: 'À propos',
            status: 'translated',
            sort: 'recent',
            limit: 50,
            offset: 100
        });
        assert.equal(searched.total, 570);
        assert.match(queries[4].sql, /phrase\.source_text ILIKE \$2::text/);
        assert.match(queries[4].sql, /\(COALESCE\(NULLIF\(phrase\.translations ->> \$1::text/);
        assert.match(queries[5].sql, /ORDER BY phrase\.updated_at DESC, phrase\.id DESC/);
        assert.deepEqual(queries[5].values, ['fr', '%About%', '%À propos%', 50, 100]);

        await store.getTranslations({ language: 'si', status: 'all', sort: 'recent', limit: 10, offset: 0 });
        assert.deepEqual(queries[7].values, [10, 0]);
        assert.match(queries[7].sql, /ORDER BY phrase\.updated_at DESC/);

        assert.deepEqual(await store.getTranslationStats('si'), {
            total: 570, translated: 418, pending: 152, percentage: 73
        });
        assert.match(queries[8].sql, /phrase\.source_text !~ U&'\[\\0D80-\\0DFF\]'/);
        assert.deepEqual(queries[8].values, ['si']);
        assert.equal(await store.deleteTranslations([1, 2, 2, -1, 3]), 3);
        assert.deepEqual(queries[9].values, [[1, 2, 3]]);

        await store.saveTranslation({
            sourceText: 'About us',
            translations: { si: 'අපි ගැන' }
        }, 'admin');
        const save = queries[10];
        assert.match(save.sql, /COALESCE\(portal_translations\.translations, '\{\}'::jsonb\) \|\| EXCLUDED\.translations/);
        assert.deepEqual(JSON.parse(save.values[1]), { en: 'About us', si: 'අපි ගැන' });
        assert.equal(save.values[3], true);

        await store.getTranslationMap('si');
        assert.doesNotMatch(queries[11].sql, /source_text !~/);
    } finally {
        if (previousUrl === undefined) delete process.env.SUPABASE_DB_CONNECTION_STRING;
        else process.env.SUPABASE_DB_CONNECTION_STRING = previousUrl;
    }
});

test('admin translator renders configurable languages and long translation fields', async () => {
    const previousAdmin = process.env.ADMIN_USERNAME;
    process.env.ADMIN_USERNAME = 'admin';
    try {
        const renderer = createPageRenderer({ rootDir: root, watchFiles: false });
        const handler = await renderer.load('team/admin/translations');
        const store = {
            async getSession(token) { return token === 'valid-token' ? 'admin' : null; },
            async initialize() {},
            async getSiteLanguages() {
                return [
                    { code: 'en', name: 'English', enabled: true },
                    { code: 'si', name: 'Sinhala', enabled: false },
                    { code: 'fr', name: 'French', enabled: true }
                ];
            },
            async getTranslationStats() {
                return { total: 570, translated: 350, pending: 220, percentage: 61 };
            },
            async getTranslations(options) {
                this.translationQuery = options;
                return {
                    total: 570,
                    items: [{ id: 1, source_text: 'Home', translations: { en: 'Home', si: '', fr: 'Accueil' } }]
                };
            }
        };
        const response = {
            headersSent: false,
            send(body) { this.body = body; },
            status(code) { this.statusCode = code; return this; },
            redirect(code, path) { this.redirectTo = path; return this; }
        };
        await handler({
            method: 'GET',
            query: { language: 'si', q: 'home', status: 'missing', page: '1', pageSize: '100', sort: 'recent' },
            headers: { cookie: 'adminSessionToken=valid-token' },
            app: { locals: { portalStore: store, security: { createCsrfToken: () => 'test-csrf', verifyCsrfToken: value => value === 'test-csrf' } } }
        }, response);

        assert.match(response.body, /English.*\(default\)/);
        assert.match(response.body, /<html lang="en" translate="no">/);
        assert.match(response.body, /name="language"/);
        assert.match(response.body, /name="translation"/);
        assert.match(response.body, /Needs translation/);
        assert.match(response.body, /Page 1 of 23/);
        assert.match(response.body, /name="status"/);
        assert.equal(store.translationQuery.language, 'si');
        assert.equal(store.translationQuery.status, 'missing');
        assert.equal(store.translationQuery.limit, 25);
        assert.equal(store.translationQuery.sort, 'alphabetical');
        assert.match(response.body, /maxlength="4000"/);
        assert.match(response.body, /<progress max="100" value="61">/);
        assert.equal(store.translationQuery.combinedSearch, 'home');
        assert.doesNotMatch(response.body, /Recently updated|Delete selected|name="sort"|name="pageSize"/);
        assert.match(response.body, /Advanced: open in translator workspace/);
        assert.equal((response.body.match(/aria-label="Phrase pages"/g) || []).length, 1);
    } finally {
        if (previousAdmin === undefined) delete process.env.ADMIN_USERNAME;
        else process.env.ADMIN_USERNAME = previousAdmin;
    }
});

test('translator saves only the selected locale without submitting other language fields', async () => {
    const previousAdmin = process.env.ADMIN_USERNAME;
    process.env.ADMIN_USERNAME = 'admin';
    try {
        const renderer = createPageRenderer({ rootDir: root, watchFiles: false });
        const handler = await renderer.load('team/admin/translations');
        const store = {
            saved: null,
            async getSession() { return 'admin'; },
            async initialize() {},
            async getSiteLanguages() {
                return [
                    { code: 'en', name: 'English', enabled: true },
                    { code: 'si', name: 'Sinhala', enabled: true },
                    { code: 'fr', name: 'French', enabled: true }
                ];
            },
            async getTranslationStats() {
                return { total: 0, translated: 0, pending: 0, percentage: 0 };
            },
            async getTranslationSource() { return 'About us'; },
            async publishExistingTranslation(input) { this.saved = input; return true; },
            async getTranslations() { return { total: 0, items: [] }; }
        };
        const response = {
            headersSent: false,
            send(body) { this.body = body; },
            status(code) { this.statusCode = code; return this; },
            redirect(code, path) { this.redirectTo = path; return this; }
        };
        await handler({
            method: 'POST',
            query: { language: 'si', phrase: '1' },
            body: {
                action: 'save-phrase',
                _csrf: 'test-csrf',
                translation: 'අපි ගැන',
                status: 'missing',
                page: '1'
            },
            headers: { cookie: 'adminSessionToken=valid-token' },
            app: { locals: { portalStore: store, security: { createCsrfToken: () => 'test-csrf', verifyCsrfToken: value => value === 'test-csrf' } } }
        }, response);

        assert.deepEqual(store.saved, {
            id: 1,
            language: 'si',
            translation: 'අපි ගැන'
        });
        assert.equal(response.redirectTo, '/team/admin/translations?language=si&phrase=1&saved=published');
    } finally {
        if (previousAdmin === undefined) delete process.env.ADMIN_USERNAME;
        else process.env.ADMIN_USERNAME = previousAdmin;
    }
});

test('simple admin translation endpoint accepts JSON saves and rejects phrase deletion', async () => {
    const previousAdmin = process.env.ADMIN_USERNAME;
    process.env.ADMIN_USERNAME = 'admin';
    try {
        const renderer = createPageRenderer({ rootDir: root, watchFiles: false });
        const handler = await renderer.load('team/admin/translations');
        const store = {
            deletedIds: null,
            async getSession() { return 'admin'; },
            async initialize() {},
            async getSiteLanguages() {
                return [
                    { code: 'en', name: 'English', enabled: true },
                    { code: 'si', name: 'Sinhala', enabled: true }
                ];
            },
            async getTranslationSource() { return 'Home'; },
            async publishExistingTranslation() { return true; },
            async deleteTranslations(ids) {
                this.deletedIds = ids;
                return ids.length;
            }
        };
        const makeResponse = () => ({
            headersSent: false,
            status(code) { this.statusCode = code; return this; },
            json(body) { this.body = body; return this; },
            send(body) { this.body = body; return this; },
            redirect(code, path) { this.redirectTo = path; return this; }
        });
        const request = body => ({
            method: 'POST',
            query: { language: 'si', phrase: '1' },
            body: { _csrf: 'test-csrf', ...body },
            headers: { cookie: 'adminSessionToken=valid-token', accept: 'application/json' },
            app: { locals: { portalStore: store, security: { createCsrfToken: () => 'test-csrf', verifyCsrfToken: value => value === 'test-csrf' } } }
        });
        const saveResponse = makeResponse();
        await handler(request({
            action: 'save-phrase',
            sourceText: 'Home',
            targetLanguage: 'si',
            translation: 'මුල් පිටුව'
        }), saveResponse);
        assert.equal(saveResponse.statusCode, 200);
        assert.deepEqual(saveResponse.body, { ok: true, message: 'Translation published.' });

        const deleteResponse = makeResponse();
        await handler(request({
            action: 'bulk-delete',
            targetLanguage: 'si',
            phraseIds: ['1', '2', '3']
        }), deleteResponse);
        assert.equal(deleteResponse.statusCode, 400);
        assert.deepEqual(deleteResponse.body, { ok: false, message: 'Unknown translation action.' });
        assert.equal(store.deletedIds, null);

        const tooManyResponse = makeResponse();
        await handler(request({
            action: 'bulk-delete',
            targetLanguage: 'si',
            phraseIds: Array.from({ length: 101 }, (_, index) => String(index + 1))
        }), tooManyResponse);
        assert.equal(tooManyResponse.statusCode, 400);
        assert.equal(tooManyResponse.body.ok, false);
        assert.equal(store.deletedIds, null);
    } finally {
        if (previousAdmin === undefined) delete process.env.ADMIN_USERNAME;
        else process.env.ADMIN_USERNAME = previousAdmin;
    }
});
