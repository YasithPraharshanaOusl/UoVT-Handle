import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSupportGroupStore, supportGroupActor } from '../lib/support-group-store.js';
import { createSupportGroupSchema } from '../lib/support-group-schema.js';
import { handleSupportGroup, renderSupportGroup } from '../lib/support-group-page.js';
import { can } from '../lib/permissions.js';
import { createPageRenderer } from '../lib/page-renderer.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const admin = supportGroupActor({ role:'admin', name:'Admin' });
const manager = supportGroupActor({ role:'manager', id:2, name:'Same name' });
const support = supportGroupActor({ role:'support', id:2, name:'Same name' });
const other = supportGroupActor({ role:'support', id:3, name:'Same name' });
const row = (id, actor=admin, body='Hello team') => ({ id, sender_role:actor.role, sender_key:actor.key, sender_name:actor.name, body, created_at:'2026-12-22T00:00:00Z' });

test('only the three intended roles can use this room; account IDs, not display names, separate read state', () => {
    assert.deepEqual([admin.key, manager.key, support.key, other.key], ['admin','manager:2','support:2','support:3']);
    for (const role of ['student','representative','lecturer','translator','developer','moderator']) {
        assert.equal(supportGroupActor({role,id:1,name:'No access'}), null);
    }
    assert.equal(supportGroupActor({role:'support',name:'No ID'}),null);
    assert.equal(supportGroupActor({role:'manager',id:1,name:'Password reset',mustChange:true}),null);
    assert.equal(can('manager','support.inbox.view'),false);
    assert.equal(can('manager','support.handoffs.review'),false);
});

test('latest and older pages are bounded and sorted; new messages increment independently', async () => {
    const calls=[];
    const pool={ query:async(sql,params) => {
        calls.push({sql,params});
        if (sql.includes('COUNT(*)')) return {rows:[{total:params[0] === 'manager:2' ? '5':'2'}]};
        if (sql.includes('WHERE id >')) return {rows:[row(62,support),row(63)]};
        return {rows:Array.from({length:61},(_,i)=>row(61-i))};
    }};
    const store=createSupportGroupStore({getPool:()=>pool,ensure:async()=>{}});
    const page=await store.list(admin);
    assert.equal(page.messages.length,60); assert.equal(page.messages[0].id,2);
    assert.equal(page.messages.at(-1).id,61); assert.equal(page.hasMore,true);
    assert.equal(page.messages[0].mine,true);
    const older=await store.list(support,{before:62});
    assert.equal(older.messages[0].mine,false); assert.deepEqual(calls.at(-1).params,[62]);
    const updates=await store.list(support,{after:61});
    assert.deepEqual(updates.messages.map(m=>[m.id,m.mine]),[[62,true],[63,false]]);
    assert.deepEqual(await Promise.all([store.countUnread(manager),store.countUnread(support)]),[5,2]);
    assert.match(calls.at(-1).sql,/sender_key <> \$1/);
    assert.ok(calls.every(c=>/portal_support_group_/.test(c.sql)));
});

test('read cursor cannot advance beyond saved messages and never moves backwards', async () => {
    const calls=[];
    const store=createSupportGroupStore({getPool:()=>({query:async(sql,params)=>{
        calls.push({sql,params}); return {rows:sql.includes('MAX(id)')?[{last_id:'7'}]:[]};
    }}),ensure:async()=>{}});
    await store.markRead(manager,99999);
    assert.deepEqual(calls[1].params,['manager:2',7]); assert.match(calls[1].sql,/GREATEST/);
    await store.markRead(manager,0); assert.equal(calls.length,2);
});

test('message sends are serialized and repeated send keys are idempotent', async () => {
    const calls=[]; let saved; let releases=0;
    const client={query:async(sql,params=[])=>{
        calls.push({sql,params});
        if (sql.includes('WHERE sender_key')) return {rows:saved?[saved]:[]};
        if (sql.startsWith('INSERT INTO portal_support_group_messages')) {
            saved=row(4,support,params[3]); return {rows:[saved]};
        }
        return {rows:[]};
    },release(){releases++;}};
    const store=createSupportGroupStore({getPool:()=>({connect:async()=>client}),ensure:async()=>{}});
    const key=randomUUID();
    assert.equal((await store.send(support,{body:'  Hello team  ',clientKey:key})).body,'Hello team');
    assert.equal((await store.send(support,{body:'Hello team',clientKey:key})).id,4);
    assert.equal(calls.filter(c=>c.sql.startsWith('INSERT')).length,1);
    assert.equal(calls.filter(c=>c.sql.includes('FOR UPDATE')).length,2);
    assert.equal(releases,2);
    await assert.rejects(store.send(support,{body:'Different',clientKey:key}),/already used/);
    assert.equal(calls.at(-1).sql,'ROLLBACK');
    const n=calls.length;
    await assert.rejects(store.send(support,{body:'x'.repeat(2001),clientKey:key}),TypeError);
    await assert.rejects(store.send(support,{body:'x',clientKey:'bad'}),TypeError);
    await assert.rejects(store.list({role:'developer',key:'developer:1',name:'Dev'}),TypeError);
    assert.equal(calls.length,n);
});

test('one migration is additive, private, serialized and cached; installed migration runs no DDL', async () => {
    let installed=false, releases=0; const calls=[];
    const query=async(sql)=>{calls.push(sql); if(sql.startsWith('SELECT migration_id')) return {rows:installed?[{}]:[]}; if(sql.startsWith('INSERT INTO public.portal_migrations')) installed=true; return {rows:[]};};
    const pool={query,connect:async()=>({query,release(){releases++;}})};
    const ensure=createSupportGroupSchema({getPool:()=>pool,ensurePlatformSchema:async()=>{}});
    await Promise.all([ensure(),ensure(),ensure()]);
    assert.equal(calls.filter(s=>s.startsWith('CREATE TABLE')).length,2);
    assert.equal(calls.filter(s=>s.includes('ENABLE ROW LEVEL SECURITY')).length,2);
    assert.equal(calls.filter(s=>s.includes('pg_advisory_xact_lock')).length,1);
    assert.equal(releases,1); assert.equal(calls.at(-1),'COMMIT');
    const count=calls.length;
    await createSupportGroupSchema({getPool:()=>pool,ensurePlatformSchema:async()=>{}})();
    assert.equal(calls.length,count+1);
});

test('migration failure rolls back and permits a later retry',async()=>{
    let broken=true, rollback=0;
    const query=async(sql)=>{if(sql.startsWith('CREATE TABLE')&&broken)throw new Error('DDL unavailable'); if(sql==='ROLLBACK')rollback++;return {rows:[]};};
    const pool={query,connect:async()=>({query,release(){}})};
    const ensure=createSupportGroupSchema({getPool:()=>pool,ensurePlatformSchema:async()=>{}});
    await assert.rejects(ensure(),/DDL unavailable/);assert.equal(rollback,1);
    broken=false;await ensure();
});

test('rendered messages and drafts are escaped, role-labelled and history is read-only',()=>{
    const msg={id:1,senderName:'<img src=x>',senderRole:'support',body:'<script>bad</script>',createdAt:'2026-12-22T00:00:00Z',mine:false};
    const props={action:'/team/support/room',actor:admin,messages:[msg],unread:1,hasMore:true,before:0,draft:'</textarea><script>bad</script>'};
    const html=renderSupportGroup(props);
    assert.ok(!html.includes('<script>'));assert.ok(!html.includes('<img src=x>'));
    assert.match(html,/data-role="support"/);assert.match(html,/\?before=1/);
    assert.match(html,/data-room-compose/);assert.match(html,/1 unread/);
    assert.ok(!renderSupportGroup({...props,before:1}).includes('data-room-compose'));
});

test('handler rejects non-members before database access and all roles share the same injected store', async()=>{
    const calls=[]; const roomStore={
        list:async(actor,options)=>{calls.push([actor.key,options]);return{messages:[],hasMore:false};},
        countUnread:async(actor)=>actor.key==='manager:2'?4:0,
        send:async(actor,body)=>{calls.push([actor.key,body]);return{id:1};},
        markRead:async(actor,through)=>calls.push([actor.key,through])
    };
    const response=()=>({statusCode:200,set(){},status(code){this.statusCode=code;return this;},send(body){this.body=body;return this;},json(body){this.body=body;return this;},redirect(code,url){this.statusCode=code;this.url=url;return this;}});
    const invoke=async(user,method,query={},body={})=>{
        const res=response();
        await handleSupportGroup({method,query,body,headers:{accept:'application/json'}},res,{user,store:{},action:'/team/support/room',render:x=>x,roomStore});
        return res;
    };
    const denied=await invoke({role:'developer',id:1,name:'Dev'},'GET',{mode:'updates'});assert.equal(denied.statusCode,403);assert.equal(calls.length,0);
    assert.equal((await invoke({role:'manager',id:2,name:'M'},'GET',{mode:'count'})).body.unread,4);
    assert.equal((await invoke({role:'admin',name:'A'},'GET',{mode:'updates',after:'7'})).statusCode,200);
    assert.deepEqual(calls[0],['admin',{after:7}]);
    const sent=await invoke({role:'support',id:2,name:'S'},'POST',{}, {action:'send',body:'Hi',clientKey:randomUUID()});
    assert.equal(sent.body.message.id,1);assert.ok(sent.body.nextKey);assert.equal(calls[1][0],'support:2');
    await invoke({role:'manager',id:2,name:'M'},'POST',{}, {action:'read',through:'7'});assert.deepEqual(calls[2],['manager:2',7]);
});

test('Support, Manager and Admin navigation no longer expose team group chat routes', async () => {
    const { Page }=await import('../component/team-ui.js');
    const { managementTopbar }=await import('../lib/management-layout.js');
    const { navigation }=await import('../lib/admin-ui.js');
    const page=staff=>Page({title:'Team',staff,body:''});
    assert.ok(!page({role:'support',id:2,name:'S',approval:'approved'}).includes('data-support-group-url'));
    assert.ok(!page({role:'admin',name:'A'}).includes('data-support-group-url'));
    assert.ok(!managementTopbar('dashboard',{role:'manager',name:'M'}).includes('data-support-group-url'));
    assert.ok(!navigation('dashboard').includes('data-support-group-url'));
});

test('old Support and Management team-chat routes redirect to the central chat workspace', async () => {
    const renderer = createPageRenderer({ rootDir: root, watchFiles: false });
    const supportRoom = await renderer.load('team/support/room');
    const managementRoom = await renderer.load('team/management/support-room');
    const response = () => ({
        statusCode: 200,
        status(code) { this.statusCode = code; return this; },
        send(body) { this.body = body; return this; },
        redirect(code, url) { this.statusCode = code; this.url = url; return this; }
    });

    const support = response();
    await supportRoom({ team: { rest: [], staff: { role: 'support', approval: 'approved' } } }, support);
    assert.equal(support.statusCode, 303);
    assert.equal(support.url, '/team/support/chat?conversation=support');

    const management = response();
    await managementRoom({ management: { rest: [] } }, management);
    assert.equal(management.statusCode, 303);
    assert.equal(management.url, '/team/management/chat?conversation=support');
});
