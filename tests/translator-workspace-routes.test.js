import { TRANSLATOR_COOKIE } from '../lib/translator-auth.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerTranslatorTeam } from '../lib/translator-team.js';
import { hashPassword } from '../lib/password-hash.js';
import { createTranslatorStore } from '../lib/translator-store.js';
import { translatorShell } from '../lib/translator-layout.js';
import { createPageRenderer } from '../lib/page-renderer.js';
import { fileURLToPath } from 'node:url';
import { parsePhraseCsv, phraseCsv, similarNumberedPhrases } from '../lib/translator-phrase-batch.js';

const credentials = await hashPassword('TranslatorTest123!');
const token = 'a'.repeat(43);
const csrf = scope => 'csrf:' + scope;
const activeRow = { id: 1, username: 'translator1', display_name: 'Test translator', status: 'active', password_salt: credentials.salt, password_hash: credentials.hash };
const language = { code: 'si', name: 'Sinhala', enabled: true };

function fixture({ row = activeRow, languages = [language], adminMustChange = false, task = null, saved = true, renderPhrases = false } = {}) {
    const calls = [];
    const handlers = [];
    const store = {
        initialize: async () => {},
        staffCredentials: { currentUsername: async () => 'site-admin', mustChange: async () => adminMustChange },
        getSession: async (key, type) => type === 'translator' && key === token ? row.username : type === 'admin' && key === 'admin-token' ? 'site-admin' : null,
        findTranslator: async username => username === row.username ? row : null,
        getTranslatorLanguages: async () => languages,
        listTranslatorTasks: async id => { calls.push(['tasks', id]); return []; },
        getPanelSessions: async () => [],
        getTranslationTaskForTranslator: async (owner, batch) => { calls.push(['task', owner, batch]); return task && Number(task.id) === batch ? task : null; },
        searchTranslatorMemory: async args => { calls.push(['memory', args]); return [{ source:'Learning space', target:'අධ්‍යයන අවකාශය' }]; },
        getSiteLanguages: async () => [language, { code: 'ta', name: 'Tamil', enabled: true }],
        getTranslations: async () => ({ items: [{ id: 9, source_text: 'Learning space', translations: {} }], total: 1 }),
        getTranslationGuide:async () => 'Guide',
        saveTranslationGuide:async (...args) => calls.push(['guide-save',...args]),
        browseTranslationTerms:async (...args) => {calls.push(['term-browse',...args]);return [{source_term:'Study <x>',target_term:'අධ්‍යයනය'}];},
        saveTranslationTerm:async (...args) => calls.push(['term-save',...args]),
        deleteTranslationTerm:async (...args) => calls.push(['term-remove',...args]),
        listMissingPhrases: async (language, filters) => {
            calls.push(['scan',language,filters]);
            return {page:2,pages:3,total:55,counts:{untranslated:55},items:[
                {source_text:'Study',phrase_id:'9',status:'untranslated',translator_id:'123',ignore_reason:'private'},
                {source_text:'Exam',status:'new'}
            ]};
        },
        getTranslationStats: async () => ({ total: 1, translated: 0, pending: 1, percentage: 0 }),
        getTranslatorPhraseWork: async () => null,
        getTranslatorPhraseHistory: async () => [],
        getTranslationSource: async () => 'Learning space',
        writeTranslatorPhrase: async args => { calls.push(['phrase', args]); return { status: 200 }; },
        publishExistingTranslation: async args => { calls.push(['publish', args]); return true; },
        deleteTranslations: async ids => { calls.push(['delete', ids]); return ids.length; },
        saveTranslationDraft: async args => { calls.push(['save', args]); return saved; },
        createSession: async (...args) => calls.push(['session', ...args]),
        touchTranslatorLogin: async () => {},
        recordSecurityEvent: async () => {},
        deleteSession: async (...args) => calls.push(['logout', ...args])
    };
    const security = {
        parseCookies: req => Object.fromEntries((req.headers.cookie || '').split(';').filter(Boolean).map(part => part.trim().split('='))),
        createCsrfToken: csrf,
        verifyCsrfToken: (value, scope) => value === csrf(scope),
        rateLimit: async () => true,
        identify: () => ({ deviceHash: 'test' }),
        appendCookie: (res, value) => { res.cookie = value; },
        isSecureRequest: () => true
    };
    const app = { locals: { portalStore: store, security }, get: (path, handler) => handlers.push({ path, handler, method:'GET' }), all: (path, handler) => handlers.push({ path, handler }) };
    const renderer = createPageRenderer({ rootDir: fileURLToPath(new URL('..', import.meta.url)) });
    registerTranslatorTeam(app, { renderPage: async (page, req, res) => {
        res.page = page; res.translator = req.translator;
        if (renderPhrases && (page.endsWith('phrases') || page.endsWith('style-guide') || page.endsWith('toolkit') || page.endsWith('glossary') || page === 'team/translator/admin')) return (await renderer.load(page))(req, res);
        return res.send('<form method="POST"></form>');
    } });
    async function request(path, { method = 'GET', cookie = '', body = {}, query = {}, headers = {} } = {}) {
        const route = handlers.find(item => (!item.method || item.method === method) && (typeof item.path === 'string' ? item.path === path : item.path.test(path)));
        assert.ok(route, 'route should exist');
        const match = typeof route.path === 'string' ? [] : route.path.exec(path);
        const result = { code: 200, set(key, value) { this[key] = value; return this; }, status(code) { this.code = code; return this; }, redirect(code, location) { this.code = code; this.location = location; return this; }, send(body) { this.body = body; return this; }, json(body) { this.body = body; return this; } };
        await route.handler({ method, params: { 0: match[1] }, headers: { ...headers, cookie }, query, body, app }, result, () => assert.fail('Unexpected fallthrough'));
        return result;
    }
    return { request, calls, store, renderer, app };
}

test('legacy entry and unauthenticated workspace link lead to independent login', async () => {
    const { request } = fixture();
    assert.equal((await request('/translate')).location, '/team/translator');
    assert.equal((await request('/team/translator')).location, '/team/translator/login');
    const login = await request('/team/translator/login');
    assert.equal(login.page, 'team/translator/login');
    assert.match(login.body, /csrf:translator-public/);
    assert.equal((await request('/translator/login')).page, 'team/translator/login');
});

test('phrase toolkit renders role-appropriate forms and rejects translator publish, delete, approvals and other languages', async () => {
    const { request, calls } = fixture({ renderPhrases: true });
    const path = '/team/translator/phrases';
    const cookie = 'translatorSessionToken=' + token;
    const query = { language: 'si', phrase: '9' };
    const page = await request(path, { cookie, query });
    assert.match(page.body, /Save draft/);
    assert.match(page.body, /Translation memory and glossary/);
    assert.doesNotMatch(page.body, /\bAdmin\b|\/team\/admin\/|Delete phrase|Tamil|Save and publish/);
    const body = { _csrf: csrf('translator:translator1'), translation: 'ඉගෙනුම් අවකාශය', revision: '0' };
    for (const action of ['publish', 'delete-phrase', 'bulk-delete', 'approve']) {
        assert.equal((await request(path, { method: 'POST', cookie, query, body: { ...body, action } })).code, 403);
    }
    assert.equal((await request(path, { method: 'POST', cookie, query: { ...query, language: 'ta' }, body: { ...body, action: 'save-draft' } })).code, 403);
    assert.equal((await request('/team/admin/translation-review', { cookie })).location, '/team/translator');
    assert.equal(calls.length, 0);
    assert.equal((await request(path, { method: 'POST', cookie, query, body: { ...body, action: 'save-draft' } })).code, 303);
    assert.equal(calls[0][1].translatorId, 1);
});

test('admin phrase tools publish and delete using an admin session, without a translator account', async () => {
    const { request, calls } = fixture({ renderPhrases: true });
    const path = '/team/translator/phrases';
    const cookie = 'adminSessionToken=admin-token';
    const query = { language: 'ta', phrase: '9' };
    const page = await request(path, { cookie, query });
    assert.match(page.body, /Save and publish/);
    assert.match(page.body, /Delete selected/);
    assert.match(page.body, /csrf:translator-workspace-reviewer:site-admin/);
    assert.equal((await request('/team/translator/toolkit', { cookie })).page, 'team/translator/toolkit');
    assert.equal((await request('/team/translator/memory', { cookie, query: { ...query, q: 'Learn' } })).code, 200);
    assert.equal(calls[0][1].admin, true);
    const body = { _csrf: csrf('translator-workspace-reviewer:site-admin'), translation: 'கற்றல் இடம்' };
    assert.equal((await request(path, { method: 'POST', cookie, query, body: { ...body, action: 'publish' } })).code, 303);
    assert.equal((await request(path, { method: 'POST', cookie, query, body: { ...body, action: 'delete-phrase' } })).code, 303);
    assert.deepEqual(calls.slice(1), [['publish', { id: 9, language: 'ta', translation: 'கற்றல் இடம்' }], ['delete', [9]]]);
});

test('personal phrase CSV round-trips quoted drafts and rejects mixed languages or duplicate phrases', () => {
    const rows = [[9, 'si', 'Go to "Overview"', '=\nසටහන', 3, 2]];
    const csv = phraseCsv(rows);
    assert.match(csv, /"'=/);
    assert.deepEqual(parsePhraseCsv(csv, 'si'), [{ phraseId: 9, expectedSource: 'Go to "Overview"', translation: '=\nසටහන', workId: '3', expectedRevision: 2 }]);
    assert.throws(() => parsePhraseCsv(csv, 'ta'), /selected language/);
    assert.throws(() => parsePhraseCsv(phraseCsv([...rows, ...rows]), 'si'), /appear once/);
    const items = [{ id: 1, source_text: 'Semester 1' }, { id: 2, source_text: 'Semester 2' }, { id: 3, source_text: 'Week 1' }];
    assert.deepEqual(similarNumberedPhrases(items, items[0]), [{ id: 2, source: 'Semester 2', number: '2', original: '1' }]);
});

test('Admin oversight uses Admin authentication without impersonating a Translator', async () => {
    const { request, calls } = fixture();
    const cookie = 'adminSessionToken=admin-token';
    assert.equal((await request('/team/translator', { cookie })).location, '/team/translator/admin');
    assert.equal((await request('/team/translator/admin', { cookie })).page, 'team/translator/admin');
    assert.equal((await request('/team/translator/tasks', { cookie })).location, '/team/translator/login');
    assert.equal((await request('/team/translator/admin', { cookie: 'translatorSessionToken=' + token })).location, '/team/translator');
    assert.equal((await fixture({ adminMustChange:true }).request('/team/translator/admin', { cookie })).location, '/team/admin/login');
    assert.equal((await request('/team/translator/admin')).location, '/team/translator/login');
    assert.equal((await request('/team/translator/admin', { cookie: 'adminSessionToken=invalid' })).location, '/team/translator/login');
    assert.equal(calls.length, 0);
});

test('translator login validates CSRF, credentials and enabled language; creates only a translator session', async () => {
    const { request, calls } = fixture();
    const body = { username: 'translator1', password: 'TranslatorTest123!', _csrf: csrf('translator-public') };
    assert.equal((await request('/team/translator/login', { method:'POST', body: { ...body, _csrf:'bad' } })).code, 403);
    assert.equal((await request('/team/translator/login', { method:'POST', body: { ...body, password:'wrong' } })).code, 401);
    assert.equal((await fixture({ languages:[{ ...language, enabled:false }] }).request('/team/translator/login', { method:'POST', body })).code, 403);
    const response = await request('/team/translator/login', { method:'POST', body });
    assert.equal(response.location, '/team/translator');
    assert.match(response.cookie, /^translatorSessionToken=.+; HttpOnly; Path=\/; SameSite=Strict; Max-Age=28800; Secure$/);
    assert.equal(calls.filter(call => call[0] === 'session').length, 1);
    assert.equal(calls.find(call => call[0] === 'session')[3], 'translator');
});

test('assigned translator reaches dashboard; forced change, revoked language, suspension and ownership are enforced', async () => {
    const cookie = 'translatorSessionToken=' + token;
    const { request, calls } = fixture();
    assert.equal((await request('/team/translator', { cookie })).page, 'team/translator/dashboard');
    assert.equal((await request('/team/translator/tasks', { cookie })).page, 'team/translator/tasks');
    assert.equal((await request('/team/translator/tasks/77', { cookie })).code, 404);
    assert.deepEqual(calls.at(-1), ['task', 1, 77]);
    assert.equal((await request('/team/translator/tasks/0', { cookie })).code, 404);
    assert.equal((await request('/team/translator/tasks/77/extra', { cookie })).code, 404);
    assert.equal((await fixture({ row:{ ...activeRow, must_change_password:true } }).request('/team/translator/tasks', { cookie })).location, '/team/translator/account');
    assert.equal((await fixture({ row:{ ...activeRow, status:'suspended' } }).request('/team/translator/tasks', { cookie })).location, '/team/translator/login');
    assert.equal((await fixture({ languages:[{ ...language, enabled:false }] }).request('/team/translator/tasks', { cookie })).location, '/team/translator/login');
});

test('logout is POST-only and protected by translator-scoped CSRF', async () => {
    const { request, calls } = fixture();
    const cookie = 'translatorSessionToken=' + token;
    assert.equal((await request('/team/translator/logout', { cookie })).code, 405);
    assert.equal((await request('/team/translator/logout', { method:'POST', cookie, body:{ _csrf:'bad' } })).code, 403);
    const response = await request('/team/translator/logout', { method:'POST', cookie, body:{ _csrf:csrf('translator:translator1') } });
    assert.equal(response.location, '/team/translator/login');
    assert.deepEqual(calls, [['logout', token, 'translator']]);
    assert.match(response.cookie, /Max-Age=0/);
});

test('Admin oversight shell has separate navigation and no Translator logout form', () => {
    const admin = translatorShell({ title:'Admin oversight', user:{name:'<Admin>', role:'admin'}, active:'admin', body:'' });
    assert.match(admin, /&lt;Admin&gt;/);
    assert.match(admin, /\/team\/admin\/translators/);
    assert.match(admin, /\/team\/admin\/translation-review/);
    assert.doesNotMatch(admin, /action="\/team\/translator\/logout"/);
    const translator = translatorShell({ title:'Overview', user:{name:'Test'}, body:'' });
    assert.match(translator, /action="\/team\/translator\/logout"/);
    assert.doesNotMatch(translator, /href="\/team\/admin\/translators"/);
});

test('submission aggregate has SELECT, checks enabled language and rolls back when no editable work remains', async () => {
    const queries = [];
    const client = { query:async sql => {
        queries.push(sql);
        if (sql.includes('eligible_count')) {
            assert.match(sql, /^SELECT SUM/);
            assert.match(sql, /language\.enabled = TRUE/);
            return { rows:[{eligible_count:1, empty_count:0}] };
        }
        if (sql.includes('UPDATE portal_translation_work')) {
            assert.match(sql, /language\.enabled = TRUE/);
            return {rowCount:0, rows:[]};
        }
        return {rows:[]};
    }, release(){} };
    const store = createTranslatorStore({getPool:()=>({connect:async()=>client}), ensurePlatformSchema:async()=>{}});
    assert.equal((await store.submitTranslationBatch(1, 2, 'test')).ok, false);
    assert.equal(queries.at(-1), 'ROLLBACK');
});

test('memory endpoint is bounded, read-only and assigned-language scoped', async () => {
    const { request, calls } = fixture();
    const cookie = 'translatorSessionToken=' + token;
    const query = { language:'si', q:' Learning ', kind:'glossary' };
    assert.equal((await request('/team/translator/memory', { query })).code, 401);
    assert.equal((await request('/team/translator/memory', { cookie, query:{ ...query, language:'ta' } })).code, 403);
    assert.equal((await request('/team/translator/memory', { cookie, query:{ ...query, q:'x' } })).code, 400);
    assert.equal((await request('/team/translator/memory', { cookie, query:{ ...query, q:'x'.repeat(121) } })).code, 400);
    assert.equal((await request('/team/translator/memory', { method:'POST', cookie, query })).code, 405);
    const response = await request('/team/translator/memory', { cookie, query });
    assert.equal(response.code, 200);
    assert.deepEqual(response.body.items,[{ source:'Learning space', target:'අධ්‍යයන අවකාශය' }]);
    assert.deepEqual(calls.filter(call => call[0]==='memory'), [['memory',{translatorId:1,language:'si',query:'Learning',kind:'glossary'}]]);
});

const sampleTask = { id:4, batch_status:'open', language_code:'si', language_name:'Sinhala', phrases:[
    { id:15, status:'in_progress', revision_no:3, source_text:'Hello {name}', draft_text:'ආයුබෝවන් {name}' },
    { id:16, status:'assigned', revision_no:0, source_text:'Learn', draft_text:'' },
    { id:17, status:'published', revision_no:2, source_text:'Study', draft_text:'අධ්‍යයනය' }
] };
test('Save & next uses an assigned editable phrase and rejects stale revisions or broken placeholders', async () => {
    const cookie = 'translatorSessionToken=' + token;
    const { request, calls } = fixture({ task:sampleTask });
    const body = { action:'save', workId:'15', revision:'3', nextPhrase:'16', translation:'හෙලෝ {name}', _csrf:csrf('translator:translator1') };
    const bad = await request('/team/translator/tasks/4',{method:'POST',cookie,body:{...body,translation:'හෙලෝ'}});
    assert.equal(bad.code,400);
    const stale = await request('/team/translator/tasks/4',{method:'POST',cookie,body:{...body,revision:'2'}});
    assert.equal(stale.code,409);
    assert.equal(stale.translator.conflict,true);
    assert.equal(stale.translator.unsavedDraft.translation,body.translation);
    assert.equal(calls.filter(call=>call[0]==='save').length,0);
    const response = await request('/team/translator/tasks/4',{method:'POST',cookie,body});
    assert.equal(response.location,'/team/translator/tasks/4?saved=1#phrase-16');
    assert.equal(calls.find(call=>call[0]==='save')[1].expectedRevision,3);
    const invalidNext = await request('/team/translator/tasks/4',{method:'POST',cookie,body:{...body,nextPhrase:'17'}});
    assert.equal(invalidNext.location,'/team/translator/tasks/4?saved=1#phrase-15');
});

test('memory store returns only fixed fields from published corpus and limits lookup', async () => {
    const calls = [];
    const store = createTranslatorStore({ getPool:()=>({query:async (sql,params)=>{
        calls.push({sql,params});return {rows:[{source_text:'Study',target_text:'අධ්‍යයනය',draft_text:'private'}]};
    }}),ensurePlatformSchema:async()=>{} });
    assert.deepEqual(await store.searchTranslatorMemory({translatorId:1,language:'si',query:'Study',kind:'glossary'}),[{source:'Study',target:'අධ්‍යයනය'}]);
    assert.match(calls[0].sql,/portal_translator_languages/);
    assert.match(calls[0].sql,/language\.enabled = TRUE/);
    assert.match(calls[0].sql,/LIMIT 12/);
    assert.doesNotMatch(calls[0].sql,/portal_translation_work/);
    assert.deepEqual(calls[0].params,[1,'si','Study','glossary']);
    assert.deepEqual(await store.searchTranslatorMemory({translatorId:1,language:'si',query:'a'}),[]);
    assert.equal(calls.length,1);
});

test('draft and revision history commit atomically with optimistic revision guard', async () => {
    const queries = [];
    const client = {query:async (sql,params)=>{
        queries.push({sql,params});
        if (sql.includes('UPDATE portal_translation_work')) return {rowCount:1,rows:[{id:15,revision_no:4,draft_text:'draft'}]};
        return {rows:[]};
    },release(){}};
    const store = createTranslatorStore({getPool:()=>({connect:async()=>client}),ensurePlatformSchema:async()=>{}});
    assert.equal(await store.saveTranslationDraft({translatorId:1,batchId:4,workId:15,translation:'draft',actor:'translator1',expectedRevision:3}),true);
    assert.equal(queries[0].sql,'BEGIN');
    assert.match(queries[1].sql,/revision_no = \$5::int/);
    assert.equal(queries[1].params[4],3);
    assert.match(queries[2].sql,/INSERT INTO portal_translation_revisions/);
    assert.equal(queries.at(-1).sql,'COMMIT');
});

test('revision insert error rolls back the draft update', async () => {
    const queries = [];
    const client = {query:async sql=>{
        queries.push(sql);
        if (sql.includes('UPDATE portal_translation_work')) return {rowCount:1,rows:[{id:15,revision_no:4,draft_text:'draft'}]};
        if (sql.includes('INSERT INTO portal_translation_revisions')) throw new Error('test failure');
        return {rows:[]};
    },release(){}};
    const store = createTranslatorStore({getPool:()=>({connect:async()=>client}),ensurePlatformSchema:async()=>{}});
    await assert.rejects(store.saveTranslationDraft({translatorId:1,batchId:4,workId:15,translation:'draft',actor:'translator1',expectedRevision:3}),/test failure/);
    assert.equal(queries.at(-1),'ROLLBACK');
});

test('studio server renderer escapes text, uses revision fields and includes accessible source/target controls', async () => {
    const { readFile } = await import('node:fs/promises');
    const file = new URL('../pages/team/translator/task.jsx',import.meta.url);
    const source = (await readFile(file,'utf8')).replace(/from '([^']+)'/g,(_,specifier)=> "from '"+new URL(specifier,file).href+"'");
    // These server-rendered JSX files contain JS template strings, not JSX syntax.
    const { default: render } = await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
    let html;
    const task = { ...sampleTask, title:'<unsafe title>', phrases:[{...sampleTask.phrases[0],source_text:'A <script> {name}'}, ...sampleTask.phrases.slice(1)] };
    await render({ translator:{user:{name:'Translator',languages:[language,{code:'ta',name:'Tamil'}]}, task, csrfToken:'test'}, query:{} }, {send:body=>{html=body;}});
    assert.match(html,/&lt;unsafe title&gt;/);
    assert.match(html,/A &lt;script&gt; \{name\}/);
    assert.doesNotMatch(html,/<script> \{name\}/);
    assert.match(html,/name="revision" value="3"/);
    assert.match(html,/name="nextPhrase" value="16"/);
    assert.match(html,/data-target[^>]*readonly/);
    assert.match(html,/name="language"><option value="si" selected>Sinhala<\/option><option value="ta">Tamil/);
    assert.match(html,/src="\/js\/translator-studio.js" defer/);
    assert.match(html,/<progress max="3" value="2"/);
    assert.match(html,/data-memory-form/);
});

test('toolkit and correction workspace enforce translator auth and never route a translator into Admin', async () => {
    const { request } = fixture();
    const cookie = 'translatorSessionToken=' + token;
    assert.equal((await request('/team/translator/toolkit')).location, '/team/translator/login');
    assert.equal((await request('/team/translator/corrections')).location, '/team/translator/login');
    assert.equal((await request('/team/translator/toolkit',{cookie})).page, 'team/translator/toolkit');
    const correction = await request('/team/translator/corrections',{cookie});
    assert.equal(correction.page, 'team/translator/tasks');
    assert.equal(correction.translator.correctionsOnly, true);
    assert.equal((await request('/team/translator/admin',{cookie})).location,'/team/translator');
    const shell = translatorShell({title:'Language toolkit',user:{name:'Test'},active:'toolkit',body:''});
    assert.doesNotMatch(shell,/href="\/team\/admin\//);
    assert.doesNotMatch(shell,/href="\/css\/admin\.css"/);
    assert.match(shell,/href="\/team\/translator\/corrections"/);
    assert.doesNotMatch(shell,/href="\/team\/translator\/(toolkit|missing-phrases)/);
    assert.match(shell,/href="\/team\/translator\/phrases"/);
});

test('missing phrase queue: sign-in, CSRF, reviewer-only changes and assigned languages are enforced', async () => {
    const { request } = fixture({ renderPhrases: true });
    const cookie = `${TRANSLATOR_COOKIE}=${token}`, path = '/team/translator/missing-phrases';
    assert.equal((await request(path)).code, 303);
    const body = { action: 'import' };
    assert.equal((await request(path, { method: 'POST', cookie, body })).code, 403); // no CSRF token
    const signed = await request(path, { method: 'POST', cookie, body: { ...body, _csrf: csrf('translator:translator1') } });
    assert.equal(signed.code, 403); // a Translator is not a Reviewer
    assert.equal((await request(path, { cookie, query: { language: 'ta' } })).code, 403);
});

test('integrated workspace V2 uses real role-specific navigation and search controls', () => {
    const translator = translatorShell({title:'Phrase library', user:{name:'Test <Translator>',username:'test'}, active:'phrases',body:''});
    const reviewer = translatorShell({title:'Phrase library', user:{name:'Reviewer',role:'admin'}, active:'phrases',body:''});
    for (const html of [translator,reviewer]) {
        assert.match(html,/translator-workspace-v2\.css/);
        assert.match(html,/translator-workspace-v2\.js/);
        assert.match(html,/data-command-dialog/);
        assert.match(html,/action="\/team\/translator\/phrases"/);
        assert.match(html,/data-density-toggle/);
        assert.match(html,/data-theme-toggle/);
        assert.match(html,/aria-current="page"/);
        assert.doesNotMatch(html,/Synthetic v2|State: Live Demo|Translator A \(Demo\)/);
    }
    assert.match(translator,/Test &lt;Translator&gt;/);
    assert.doesNotMatch(translator,/href="\/team\/admin\//);
    assert.match(reviewer,/name="workspace" value="reviewer"/);
    assert.match(reviewer,/href="\/team\/admin\/translation-review"/);
});

test('phrase workbench retains the actual editor form and role boundaries', async () => {
    const {request}=fixture({renderPhrases:true});
    const path='/team/translator/phrases', query={language:'si',phrase:'9'};
    const translator=await request(path,{cookie:TRANSLATOR_COOKIE+'='+token,query});
    assert.match(translator.body,/class="trn-workbench"/);
    assert.match(translator.body,/id="translation-workbench"/);
    assert.match(translator.body,/id="translation-helpers"/);
    assert.match(translator.body,/data-phrase-edit/);
    assert.match(translator.body,/name="action" value="save-draft"/);
    assert.doesNotMatch(translator.body,/name="action" value="publish"/);
    const reviewer=await request(path,{cookie:'adminSessionToken=admin-token',query:{...query,workspace:'reviewer'}});
    assert.equal(reviewer.code,200);
    assert.match(reviewer.body,/name="action" value="publish"/);
    assert.doesNotMatch(reviewer.body,/name="action" value="submit-draft"/);
});

test('phrase navigation returns a private role-specific editor fragment', async () => {
    const { request } = fixture({ renderPhrases: true });
    const path = '/team/translator/phrases';
    const headers = { 'x-phrase-view': '1' };
    const query = { language: 'si', phrase: '9' };
    for (const [cookie, action] of [[TRANSLATOR_COOKIE + '=' + token, 'save-draft'], ['adminSessionToken=admin-token', 'publish']]) {
        const page = await request(path, { cookie, query, headers });
        assert.equal(page['Cache-Control'], 'private, no-store');
        assert.match(page.body, /name="_csrf"/);
        assert.match(page.body, /data-phrase-view data-view-owner=/);
        assert.match(page.body, new RegExp('value="' + action + '" data-save-phrase'));
        assert.doesNotMatch(page.body, /<script|data-translator-page=/);
        if (action === 'save-draft') assert.doesNotMatch(page.body, /value="publish"/);
    }
});

test('inline missing list filters by authorized language and omits private fields', async () => {
    const {request,calls} = fixture({renderPhrases:true});
    const path = '/team/translator/missing-phrases';
    const headers = {'x-phrase-queue':'1'};
    const cookie = TRANSLATOR_COOKIE + '=' + token;
    const query = {language:'si',page:'2',q:'Study',status:'untranslated'};
    const result = await request(path,{headers,cookie,query});
    assert.equal(result['Cache-Control'],'private, no-store');
    assert.equal(result.body.owner,'translator:translator1');
    assert.equal(result.body.page,2);
    assert.deepEqual(result.body.items[0],{source:'Study',phrase:'9',status:'Needs translation'});
    assert.equal(result.body.items[1].phrase,null);
    assert.equal(calls.find(c=>c[0]==='scan')[2].q,'Study');
    assert.equal((await request(path,{headers,cookie,query:{language:'ta'}})).code,403);
    assert.equal((await request(path,{headers,query})).code,303);
    const reviewer = await request(path,{headers,query:{...query,workspace:'reviewer'},cookie:'adminSessionToken=admin-token'});
    assert.equal(reviewer.body.owner,'reviewer:site-admin');
});
test('mode controls and scratchpad stay outside phrase fragments, delete is reviewer-only',async () => {
    const {request}=fixture({renderPhrases:true});
    const path='/team/translator/phrases', query={language:'si',phrase:'9'};
    for (const cookie of [TRANSLATOR_COOKIE+'='+token,'adminSessionToken=admin-token']) {
        const {body} = await request(path,{cookie,query});
        assert.equal(body.includes('data-delete-one'),cookie.startsWith('adminSession'));
        for (const option of ['simple','standard','advanced']) assert.ok(body.includes('data-mode="'+option+'"'));
        assert.match(body,/data-open-scratch/);
        assert.match(body,/data-list="missing"/);
        assert.doesNotMatch(body,/More options/);
        const fragment = await request(path,{cookie,query,headers:{'x-phrase-view':'1'}});
        assert.doesNotMatch(fragment.body,/data-mode-controls|pl-scratch/);
    }
});

test('inline guide rejects unassigned languages instead of defaulting to another language',async () => {
    const {request}=fixture({renderPhrases:true});
    const path='/team/translator/style-guide',headers={'x-phrase-guide':'1'},cookie=TRANSLATOR_COOKIE+'='+token;
    assert.equal((await request(path,{headers,cookie,query:{language:'ta'}})).code,403);
    assert.equal((await request(path,{headers,cookie,query:{language:'si'}})).body.guide,'Guide');
});

test('scratch editor is lazy and private for both roles, with a standalone fallback', async () => {
    const {request} = fixture({renderPhrases:true});
    const path='/team/translator/toolkit', headers={'x-scratch-editor':'1'};
    assert.equal((await request(path,{headers})).code,303);
    for (const [cookie,owner] of [[TRANSLATOR_COOKIE+'='+token,'translator:translator1'],['adminSessionToken=admin-token','reviewer:site-admin']]) {
        const query = owner.startsWith('reviewer:') ? {workspace:'reviewer'} : {};
        const result = await request(path,{cookie,query,headers});
        assert.equal(result['Cache-Control'],'private, no-store');
        assert.equal(result.body.owner,owner);
        assert.match(result.body.html,/data-toolkit-source/);
        assert.doesNotMatch(result.body.html,/data-save-phrase|<script/);
        assert.match((await request(path,{cookie,query})).body,/Scratch editor/);
        const html = (await request('/team/translator/phrases',{cookie,query})).body;
        assert.doesNotMatch(html,/id="toolkit-source"/);
        const links = html.match(/<aside class="trn-sidebar"[\s\S]*?<\/aside>/)[0];
        assert.doesNotMatch(links,/missing-phrases|\/toolkit|trn-side-note/);
        assert.match(links,owner.startsWith('reviewer:') ? /translation-review/ : /corrections/);
        assert.equal((html.match(/<nav class="trn-mobile-nav"[\s\S]*?<\/nav>/)[0].match(/<a /g)||[]).length,5);
    }
});


test('language resources retains both roles, assigned languages, old guide URL and protected edits', async () => {
    const {request,calls} = fixture({renderPhrases:true});
    const path = '/team/translator/glossary', guidePath = '/team/translator/style-guide';
    const cookie = TRANSLATOR_COOKIE + '=' + token, admin = 'adminSessionToken=admin-token';
    const query = {language:'si',q:'Study',page:'2'};
    const translator = await request(path,{cookie,query});
    assert.match(translator.body,/Language resources/);
    assert.match(translator.body,/Study &lt;x&gt;/);
    assert.doesNotMatch(translator.body,/data-remove-term|name="source"|Save term|Tamil/);
    assert.deepEqual(calls[0],['term-browse','si','Study',50,50]);
    const reviewer = await request(path,{cookie:admin,query:{...query,workspace:'reviewer'}});
    assert.match(reviewer.body,/data-remove-term/);
    assert.match(reviewer.body,/csrf:translator-workspace-reviewer:site-admin/);
    const sidebar = reviewer.body.match(/<aside class="trn-sidebar"[\s\S]*?<\/aside>/)[0];
    assert.match(sidebar,/Language resources/);
    assert.doesNotMatch(sidebar,/style-guide/);
    const old = await request(guidePath,{cookie:admin,query:{language:'si',workspace:'reviewer'}});
    assert.equal(old.code,303);
    assert.match(old.location,/glossary\?language=si&tab=guide&workspace=reviewer/);
    const read = await request(path,{cookie,query:{language:'si',tab:'guide'}});
    assert.match(read.body,/trn-guide-text[^>]*>Guide/);
    assert.doesNotMatch(read.body,/name="guide"/);
    const editGuide = await request(path,{cookie:admin,query:{language:'si',tab:'guide'}});
    assert.match(editGuide.body,/name="guide"/);
    const edit = {source:'Study',target:'අධ්‍යයනය',action:'save'};
    const post = (route,who,body,language='si') => request(route,{method:'POST',cookie:who,query:{language},body});
    assert.equal((await post(path,cookie,{...edit,_csrf:csrf('translator:translator1')})).code,403);
    assert.equal((await post(path,admin,edit)).code,403);
    const adminCsrf = csrf('translator-workspace-reviewer:site-admin');
    assert.equal((await post(path,admin,{...edit,_csrf:adminCsrf},'fr')).code,403);
    assert.equal((await post(path,admin,{...edit,_csrf:adminCsrf})).code,303);
    assert.deepEqual(calls.at(-1),['term-save','si','Study','අධ්‍යයනය']);
    assert.equal((await post(path,admin,{...edit,action:'remove',_csrf:adminCsrf})).code,303);
    assert.deepEqual(calls.at(-1),['term-remove','si','Study']);
    assert.equal((await post(guidePath,cookie,{guide:'test',_csrf:csrf('translator:translator1')})).code,403);
    const savedGuide = await post(guidePath,admin,{guide:'Use consistent words.',_csrf:adminCsrf});
    assert.equal(savedGuide.code,303);
    assert.match(savedGuide.location,/tab=guide/);
    assert.deepEqual(calls.at(-1),['guide-save','si','Use consistent words.']);
});

test('quick guide is available on both resources and the phrase editor without granting reviewer controls', async () => {
    const {request, store, calls} = fixture({renderPhrases:true});
    store.getTranslationGuide = async () => '';
    store.browseTranslationTerms = async () => [];
    for (const [path,tab] of [['phrases',''],['glossary','terms'],['glossary','guide']]) {
        for (const reviewer of [false,true]) {
            const cookie = reviewer ? 'adminSessionToken=admin-token' : TRANSLATOR_COOKIE+'='+token;
            const {body} = await request('/team/translator/'+path,{cookie,query:{language:'si',tab,...(reviewer?{workspace:'reviewer'}:{})}});
            assert.match(body,/data-open-lr-help/);
            assert.match(body,/lang="si" data-help-copy/);
            assert.match(body,/lang="en" data-help-copy hidden/);
            assert.match(body,/වෙනස්කම් සුරකින්න/);
            const guide = body.match(/<dialog id="lr-help"[\s\S]*?<\/dialog>/)?.[0];
            assert.ok(guide);
            for (const lang of ['si', 'en']) {
                for (const topic of ['translate','tools','resources','shortcuts']) {
                    const id = 'lr-' + lang + '-' + topic;
                    assert.ok(guide.includes('aria-controls="' + id + '-body"'));
                    assert.ok(guide.includes('id="' + id + '-body" aria-labelledby="' + id + '"'));
                }
            }
            assert.match(guide, /<code>\{count\}<\/code>/);
            assert.doesNotMatch(guide, /<form|type="submit"/);
            assert.equal(guide.includes('You are a reviewer'),reviewer);
            assert.equal(guide.includes('Save and publish'),reviewer);
            assert.equal(guide.includes('Save guide'),reviewer);
            assert.equal(guide.includes('Submit for review'),!reviewer);
            if (tab === 'guide') assert.equal(body.includes('data-guide-template'),reviewer);
            if (tab === 'terms') assert.equal(body.includes('name="source"'),reviewer);
        }
    }
    assert.ok(!calls.some(([kind]) => ['term-save','guide-save'].includes(kind)));
});

test('reviewer overview counts all submitted drafts independently of library coverage', async () => {
    const {request,store} = fixture({renderPhrases:true});
    store.countSubmittedTranslations = async () => 235;
    const response = await request('/team/translator/admin',{cookie:'adminSessionToken=admin-token'});
    assert.match(response.body,/235 drafts waiting/);
    assert.match(response.body,/data-open-lr-help/);
    assert.match(response.body,/Review &amp; publish/);
    assert.equal(response['Cache-Control'],'private, no-store');
});

test('review search passes bounded filters to storage and preserves them in navigation and decision forms', async () => {
    const {store,renderer,app} = fixture();
    let args;
    store.listSubmittedTranslationWork = async filters => {
        args = filters;
        return Array.from({length:21},(_,i)=>({id:i+1,batch_id:2,phrase_id:i+2,language_code:'si',revision_no:2,
            batch_title:'Team',translator_username:'test',translator_name:'User',source_text:'Save',draft_text:'සුරකින්න'}));
    };
    const render = await renderer.load('team/admin/translation-review');
    const html = await render({app,method:'GET',headers:{cookie:'adminSessionToken=admin-token'},query:{q:' <save> ',language:'si',page:'3'}},{set(){},send(body){return body;}});
    assert.deepEqual(args,{status:'submitted',language:'si',q:'<save>',limit:21,offset:40});
    assert.equal((html.match(/class="trn-review-decision"/g)||[]).length,20);
    assert.match(html,/language=si&amp;q=%3Csave%3E&amp;page=4/);
    assert.match(html,/page=3" class="trn-review-decision"/);
    assert.doesNotMatch(html,/<save>/);
});
