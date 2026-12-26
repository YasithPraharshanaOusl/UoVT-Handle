import test from 'node:test';
import assert from 'node:assert/strict';
import { createResourceCoverStore } from '../lib/resource-cover-store.js';
import { readFileSync } from 'node:fs';

test('admin cover scan holds a DB lease, limits each batch, and never overwrites manual cover', async () => {
    const calls = [];
    let scans=0, cleared=0;
    const store=createResourceCoverStore({
        getPool:()=>({query:async(sql,params)=>{
            calls.push({sql,params});
            if (sql.startsWith('SELECT id')) return {rows:[{id:7,link_url:'https://example.test/a'},{id:9,link_url:'https://example.test/b'}]};
            return {rowCount:1,rows:[]};
        }}),
        ensurePlatformSchema:async()=>{},clearMemo:()=>cleared++,resolve:async()=>{scans++;return {status:'generated',url:'https://i.ytimg.com/vi/abcDEF_1234/hqdefault.jpg'};}
    });
    const result=await store.generateResourceCoverBatch({mode:'missing',after:0});
    assert.equal(scans,2);
    assert.equal(cleared,1);
    assert.equal(result.next,9);
    assert.equal(result.done,false);
    assert.equal(calls.find(c=>c.sql.startsWith('SELECT id')).params[1],2);
    assert.match(calls.find(c=>c.sql.includes('UPDATE portal_resources')).sql,/link_url = \$2.*NOT \(COALESCE\(subject_image_url/s);
    assert.match(calls.at(-1).sql,/setting_value = \$2/);
    await assert.rejects(()=>store.generateResourceCoverBatch({mode:'invalid',after:0}),TypeError);
});
test('another instance with active lease cannot scan', async () => {
    const store=createResourceCoverStore({getPool:()=>({query:async(sql)=>({rowCount:sql.includes('UPDATE')?0:1})}),ensurePlatformSchema:async()=>{},clearMemo:()=>{},resolve:()=>{throw Error('must not scan')}});
    assert.deepEqual(await store.generateResourceCoverBatch({mode:'missing',after:0}),{busy:true});
});
test('automatic images only come from visible rows and reset when a link changes', () => {
    const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
    assert.match(read('lib/resource-store.js'), /row\.automatic_image_url && \(!subject\.autoImage/);
    assert.match(read('lib/resource-admin-store.js'), /automatic_image_url = CASE WHEN link_url IS DISTINCT FROM \$5 THEN NULL/);
    assert.doesNotMatch(read('api/public.js'), /resource-thumbnail/);
});
test('retry unsupported includes fallback without rescanning generated rows', async () => {
    const calls=[];
    const store=createResourceCoverStore({
        getPool:()=>({query:async(sql,params)=>{
            calls.push({sql,params});
            if(sql.startsWith('SELECT id')) return {rows:[{id:5,link_url:'https://t.me/examplechannel'}]};
            return {rowCount:1,rows:[]};
        }}), ensurePlatformSchema:async()=>{},clearMemo:()=>{},
        resolve:async()=>({status:'fallback',url:'/subject-images/preview-telegram.svg'})
    });
    const result=await store.generateResourceCoverBatch({mode:'unsupported',after:0});
    assert.equal(result.items[0].status,'fallback');
    assert.match(calls.find(c=>c.sql.startsWith('SELECT id')).sql,/cover_status IN \('unsupported', 'fallback'\)/);
});
test('failed refresh retains real automatic cover', async () => {
    const calls=[];
    const store=createResourceCoverStore({getPool:()=>({query:async(sql)=>{
        calls.push(sql); if(sql.startsWith('SELECT id')) return {rows:[{id:5,link_url:'https://t.me/examplechannel',automatic_image_url:'https://cdn4.telesco.pe/file/a.jpg'}]};
        return {rowCount:1,rows:[]};
    }}),ensurePlatformSchema:async()=>{},clearMemo:()=>{},resolve:async()=>({status:'fallback',url:'/subject-images/preview-telegram.svg'})});
    assert.equal((await store.generateResourceCoverBatch({mode:'refresh',after:0})).items[0].status,'retained');
    assert.ok(!calls.some(sql=>sql.includes('UPDATE portal_resources')));
});
