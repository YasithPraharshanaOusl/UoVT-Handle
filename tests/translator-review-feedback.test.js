import test from 'node:test';
import assert from 'node:assert/strict';
import { createTranslatorStore } from '../lib/translator-store.js';
import { encodeReviewFeedback, decodeReviewFeedback } from '../lib/translator-review-feedback.js';

const submitted = 'Study with {name}';
const item = { id:15, batch_id:4, phrase_id:7, language_code:'ta', source_text:submitted, draft_text:'படி {name}', revision_no:3 };
function setup({ row = item } = {}) {
    const queries = []; let cleared = 0;
    const client = { async query(sql, params) {
        queries.push({sql,params});
        if (sql.includes('FOR UPDATE')) return {rowCount:row ? 1 : 0, rows:row ? [row] : []};
        if (sql.includes('UPDATE portal_translation_work')) return {rowCount:1,rows:[{id:15}]};
        return {rows:[]};
    }, release(){} };
    return { queries, cleared:()=>cleared, store:createTranslatorStore({getPool:()=>({connect:async()=>client}),ensurePlatformSchema:async()=>{},clearMemo:()=>cleared++}) };
}
const input = { workId:15, expectedRevision:3, reviewer:'admin' };

test('Admin edited approval validates placeholders, publishes the edited wording and records the Admin revision atomically', async () => {
    const {store,queries,cleared} = setup();
    const edited = 'நன்றாகப் படி {name}';
    assert.equal(await store.reviewTranslationWork({...input, decision:'approve',translation:edited,note:'Improved wording'}), true);
    const publish = queries.find(q=>q.sql.includes('INSERT INTO portal_translations'));
    assert.equal(JSON.parse(publish.params[1]).ta,edited);
    assert.match(publish.sql,/COALESCE\(portal_translations.translations/);
    assert.equal(queries.find(q=>q.sql.includes('UPDATE portal_translation_work')).params[5],edited);
    assert.equal(queries.find(q=>q.sql.includes('INSERT INTO portal_translation_revisions')).params[2],edited);
    assert.equal(queries.at(-1).sql,'COMMIT');
    assert.equal(cleared(),1);
});
test('invalid placeholders and stale review revision never publish', async () => {
    const a=setup();
    await assert.rejects(a.store.reviewTranslationWork({...input,decision:'approve',translation:'Tamil no token'}),/placeholder/);
    assert.equal(a.queries.at(-1).sql,'ROLLBACK');
    assert.ok(!a.queries.some(q=>q.sql.includes('INSERT INTO portal_translations')));
    const b=setup();
    assert.equal(await b.store.reviewTranslationWork({...input,expectedRevision:2,decision:'approve',translation:'Other {name}'}),false);
    assert.equal(b.queries.at(-1).sql,'ROLLBACK');
});

test('approval asks the reviewer to recheck a live translation that changed after opening review', async () => {
    const { store, queries } = setup({ row: { ...item, published_text: 'A newer live translation' } });
    await assert.rejects(store.reviewTranslationWork({ ...input, decision: 'approve', expectedPublished: 'Earlier wording' }),
        /currently published translation changed/);
    assert.equal(queries.at(-1).sql, 'ROLLBACK');
    assert.ok(!queries.some(query => query.sql.includes('INSERT INTO portal_translations')));
});
test('returning feedback preserves original draft and published site and records the selected excerpt', async () => {
    const {store,queries,cleared}=setup();
    assert.equal(await store.reviewTranslationWork({...input,decision:'changes_requested',note:'Please correct the verb.',excerpt:'படி',translation:'ignored'}),true);
    assert.ok(!queries.some(q=>q.sql.includes('INSERT INTO portal_translations')));
    const change=queries.find(q=>q.sql.includes('UPDATE portal_translation_work'));
    assert.equal(change.params[1],'changes_requested');
    assert.equal(change.params[5],item.draft_text);
    assert.deepEqual(decodeReviewFeedback(change.params[2]),{note:'Please correct the verb.',excerpt:'படி'});
    const history=queries.find(q=>q.sql.includes('INSERT INTO portal_translation_revisions'));
    assert.equal(history.params[5],change.params[2]);
    assert.equal(queries.at(-1).sql,'COMMIT');
    assert.equal(cleared(),0);
});
test('feedback is backward compatible, constrained by existing database limit and exact to the submission', async () => {
    assert.deepEqual(decodeReviewFeedback('Old plain note'),{note:'Old plain note',excerpt:''});
    assert.equal(encodeReviewFeedback('Please fix','',item.draft_text),'Please fix');
    assert.throws(()=>encodeReviewFeedback('Please fix','unrelated',item.draft_text),/exactly/);
    assert.throws(()=>encodeReviewFeedback('x'.repeat(999),'படி',item.draft_text),/Shorten/);
    const {store,queries}=setup();
    await assert.rejects(store.reviewTranslationWork({...input,decision:'changes_requested',note:'Please fix',excerpt:'not in source'}),/exactly/);
    assert.equal(queries.at(-1).sql,'ROLLBACK');
});
test('saved corrections remain returned until resubmitted', async () => {
    const {readFile}=await import('node:fs/promises');
    const source=await readFile(new URL('../lib/translator-store.js',import.meta.url),'utf8');
    assert.match(source,/status = CASE WHEN status = 'changes_requested' THEN status ELSE 'in_progress' END/);
    assert.match(source,/SET status = 'submitted', submitted_at = NOW\(\), review_note = ''/);
});
test('review screen and translator correction feedback escape flagged text, preserve revision, and use role-specific routes', async () => {
    const {readFile}=await import('node:fs/promises');
    const page=new URL('../pages/team/translator/task.jsx',import.meta.url);
    const code=(await readFile(page,'utf8')).replace(/from '([^']+)'/g,(_,s)=>"from '"+new URL(s,page).href+"'");
    const {default:render}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
    let html;
    await render({query:{},translator:{user:{name:'Team',languages:[{code:'ta',name:'Tamil'}]},task:{id:4,batch_status:'open',title:'Task',language_code:'ta',language_name:'Tamil',phrases:[{...item,status:'changes_requested',review_note:encodeReviewFeedback('Fix <script>','<script>','<script>')}]}}},{send:body=>html=body});
    assert.match(html,/<mark>&lt;script&gt;<\/mark>/);
    assert.match(html,/Fix &lt;script&gt;/);
    assert.doesNotMatch(html,/<mark><script>/);
    assert.doesNotMatch(html,/href="\/team\/admin\//);
    const admin=await readFile(new URL('../pages/team/admin/translation-review.jsx',import.meta.url),'utf8');
    assert.match(admin,/verifyCsrfToken/);assert.match(admin,/expectedRevision: revision/);
    assert.match(admin,/name="translation"/);assert.match(admin,/name="excerpt"/);
});

test('Admin review endpoint enforces authorization and scoped CSRF and passes the edited value and revision', async () => {
    const {readFile}=await import('node:fs/promises');
    const page=new URL('../pages/team/admin/translation-review.jsx',import.meta.url);
    const code=(await readFile(page,'utf8')).replace(/from '([^']+)'/g,(_,s)=>"from '"+new URL(s,page).href+"'");
    const {default:review}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
    const calls=[];
    const store={
        staffCredentials:{currentUsername:async()=> 'admin',mustChange:async()=>false},
        getSession:async(token,role)=>token==='admin-session' && role==='admin'?'admin':null,
        initialize:async()=>{},
        reviewTranslationWork:async args=>{calls.push(args);return true;},
        recordSecurityEvent:async()=>{},
        listSubmittedTranslationWork:async()=>[{...item,batch_title:'Review',translator_name:'Translator',translator_username:'team',draft_text:'<unsafe> {name}'}],
        getSiteLanguages:async()=>[{code:'ta',name:'Tamil'}]
    };
    const security={createCsrfToken:scope=>'token:'+scope,verifyCsrfToken:(value,scope)=>value==='token:'+scope};
    const run=async({cookie='adminSessionToken=admin-session',method='POST',body={}}={})=>{
        const res={code:200,set(){return this;},status(code){this.code=code;return this;},redirect(code,url){this.code=code;this.url=url;return this;},send(html){this.html=html;return this;}};
        await review({method,headers:{cookie},app:{locals:{portalStore:store,security}},body,query:{}},res);
        return res;
    };
    const valid={id:15,revision:3,decision:'approve',translation:'படி {name}',_csrf:'token:translation-review:admin'};
    const unauthed=await run({cookie:'translatorSessionToken=translator',body:valid});
    assert.equal(unauthed.url,'/team/admin/login');
    assert.equal((await run({body:{...valid,_csrf:'wrong'}})).code,403);
    assert.equal(calls.length,0);
    assert.equal((await run({body:valid})).code,303);
    assert.equal(calls[0].expectedRevision,3);
    assert.equal(calls[0].translation,valid.translation);
    const html=(await run({method:'GET'})).html;
    assert.match(html,/&lt;unsafe&gt; \{name\}/);
    assert.match(html,/name="revision" value="3"/);
    assert.match(html,/name="_csrf" value="token:translation-review:admin"/);
});
