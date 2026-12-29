import test from 'node:test';
import assert from 'node:assert/strict';
import { applyQueueAction, createMissingPhraseStore } from '../lib/missing-phrases.js';
const reviewer = { role: 'admin', username: 'reviewer' };
const key = 'a'.repeat(64);
test('invalid assignee is rejected before a phrase is registered', async () => {
    const store = { findTranslatorById: async () => null, getMissingPhrases: () => assert.fail('read or write after rejection') };
    const r = await applyQueueAction(store, reviewer, { action: 'assign', key, translator: '123' }, [], 'si');
    assert.equal(r.code, 400);
});
test('unauthorized, unavailable language and excessive bulk selections are rejected', async () => {
    const store = {};
    for (const [user,body,lang,code] of [
        [{role:'translator'}, {action:'add',key}, 'si', 403],
        [reviewer, {action:'add',key}, 'en', 400],
        [reviewer, {action:'add',key:'z'.repeat(64)}, 'si', 400],
        [reviewer, {action:'add',key:Array.from({length:51},(_,i)=>i.toString(16).padStart(64,'0'))}, 'si', 400]
    ]) assert.equal((await applyQueueAction(store,user,body,[],lang)).code,code);
});
test('conflict with vanished row does not return an undefined phrase ID', async () => {
    const store = createMissingPhraseStore({ensurePlatformSchema:async()=>{},getPool:()=>({query:async sql=>({rows:sql.startsWith('SELECT source_text')?[{source_text:'New one'}]:[]})})});
    assert.deepEqual(await store.addMissingPhrase(key,'reviewer'),{id:null,created:false});
});
test('bulk state change counts only rows returned by the database', async () => {
    const keys = [key,'b'.repeat(64)];
    const calls = [];
    const store = {
        getMissingPhrases:async()=>keys.map(key_hash=>({key_hash,status:'new'})),
        setMissingPhraseStates:async(language,states,user)=>{calls.push({language,states,user});return [key]},
        recordSecurityEvent:async()=>{}
    };
    const r = await applyQueueAction(store,reviewer,{action:'ignore',key:keys,reason:'Not needed'},[],'si');
    assert.match(r.message,/^1 of 2 changed/);
    assert.equal(calls.length,1);
    assert.equal(calls[0].states.length,2);
});
test('queue list uses one SQL query for page, total and status counts', async () => {
    const calls = [];
    const result={items:[],total:0,pages:1,page:1,counts:{}};
    const store = createMissingPhraseStore({ensurePlatformSchema:async()=>{},getPool:()=>({query:async (sql,params)=>{calls.push({sql,params});return {rows:[result]}}})});
    assert.deepEqual(await store.listMissingPhrases('si',{size:500,page:99}),result);
    assert.equal(calls.length,1);
    assert.deepEqual(calls[0].params.slice(-2),[100,99]);
});

test('MySQL support is reported as unavailable without touching the database', () => {
    const store = createMissingPhraseStore({ getEngine: () => 'mysql', getPool: () => assert.fail('database accessed') });
    assert.equal(store.missingPhraseQueueSupported(), false);
});
