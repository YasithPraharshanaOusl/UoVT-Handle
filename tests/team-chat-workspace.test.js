import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerTeamChat, visibleConversationKeys, directConversationKey } from '../lib/team-chat.js';
import { messageParts } from '../pages/js/team-chat-links.js';

const supportToken='s'.repeat(43), support2Token='t'.repeat(43), adminToken='a'.repeat(43), managerToken='m'.repeat(43), modToken='o'.repeat(43);
const privateKey=directConversationKey('support:12');
const routes=new Map(), queries=[], rows=[];
let supportActive=true, actorScope;
const bookmarks=new Map(), cursors=new Map(), pins=new Map();
const tokens=new Map([[supportToken,['staff','support1']],[support2Token,['staff','support2']],[adminToken,['admin','admin1']],[managerToken,['manager','manager1']],[modToken,['moderator','moderator1']]]);
const pool={query:async(sql,params=[])=>{
    queries.push({sql,params});
    if(sql.includes('portal_migrations'))return {rows:[{migration_id:params[0]}]};
    if(sql.includes('MAX(sender_name)'))return {rows:rows.filter(r=>r.conversation_key.startsWith('d:')&&r.sender_role!=='admin').map(r=>({...r}))};
    if(sql.includes('INSERT INTO portal_team_chat_reads')){const k=params[0]+':'+params[1];cursors.set(k,Math.max(cursors.get(k)||0,Number(params[2])));return {rows:[]};}
    if(sql.includes('INSERT INTO portal_team_chat_bookmarks')){const v=bookmarks.get(params[0])||new Set();v.add(String(params[1]));bookmarks.set(params[0],v);return {rows:[]};}
    if(sql.includes('DELETE FROM portal_team_chat_bookmarks')){bookmarks.get(params[0])?.delete(String(params[1]));return {rows:[]};}
    if(sql.includes('INSERT INTO portal_team_chat_pins')){pins.set(params[0],params[1]);return {rows:[]};}
    if(sql.includes('DELETE FROM portal_team_chat_pins')){if(pins.get(params[0])===params[1])pins.delete(params[0]);return {rows:[]};}
    if(sql.includes('INSERT INTO portal_team_chat (')){
        rows.push({id:rows.length+1,sender_name:params[0],sender_role:params[1],sender_key:params[2],conversation_key:params[3],body:params[4],reply_to:params[5],created_at:new Date().toISOString()});return {rows:[]};
    }
    if(sql.includes('SELECT id FROM portal_team_chat'))return {rows:rows.filter(r=>Number(r.id)===Number(params[0])&&r.conversation_key===params[1])};
    if(sql.startsWith('SELECT message_id FROM portal_team_chat_bookmarks'))return {rows:params[1].filter(id=>bookmarks.get(params[0])?.has(String(id))).map(message_id=>({message_id}))};
    if(sql.includes('SELECT id, sender_name, body'))return {rows:rows.filter(r=>r.conversation_key===params[0]&&params[1].includes(r.id))};
    if(sql.includes('FROM portal_team_chat_pins p'))return {rows:rows.filter(r=>r.conversation_key===params[0]&&r.id===pins.get(params[0]))};
    if(sql.includes('SELECT id, sender_key'))return {rows:rows.filter(r=>r.conversation_key===params[0]).slice().reverse()};
    if(sql.includes('SELECT DISTINCT ON'))return {rows:[...new Map(rows.filter(r=>params[0].includes(r.conversation_key)).map(r=>[r.conversation_key,r])).values()]};
    if(sql.includes('FROM unnest'))return {rows:params[0].map(conversation_key=>({conversation_key,unread:rows.filter(r=>r.conversation_key===conversation_key&&r.id>(cursors.get(params[1]+':'+conversation_key)||0)&&r.sender_key!==params[2]).length,saved:rows.filter(r=>r.conversation_key===conversation_key&&bookmarks.get(params[1])?.has(String(r.id))).length}))};
    if(sql.includes('RETURNING id'))return {rows:[{id:1,updated_at:new Date()}]};
    return {rows:[],rowCount:0};
}};
const store={initialize:async()=>{},getSession:async(token,type)=>tokens.get(token)?.[0]===type?tokens.get(token)[1]:null,getPool:()=>pool,
    staffCredentials:{currentUsername:async()=> 'admin1',mustChange:async()=>false},
    findModerator:async()=>({id:34,username:'moderator1',display_name:'Mod',status:'active'}),
    getModeratorAccess:async()=>({permissions:[{capability:'support.view',scope:{}}],responsibilities:[{workstream:'support',scope:{},active:true}]}),
};
const security={parseCookies:req=>Object.fromEntries(String(req.headers.cookie||'').split(';').map(x=>x.trim().split('=')).filter(a=>a.length===2)),
    verifyCsrfToken:(value,scope)=>value===scope,createCsrfToken:scope=>scope,rateLimit:async()=>true};
const app={locals:{portalStore:store,security,supportStore:{findStaff:async username=>({id:username==='support1'?12:username==='support2'?13:22,username,role:username.startsWith('support')?'support':'manager',active:supportActive,approval:'approved',display_name:username})}},get:(p,h)=>routes.set(p,h),all:(p,h)=>routes.set(p,h)};
registerTeamChat(app,{renderPage:(page,req,res)=>{assert.equal(page,'team/chat/index');res.rendered=req.teamChat;}});
async function visit(path,cookies={},method='GET',body={},query={}){
    const res={code:200,set(){},status(code){this.code=code;return this;},send(body){this.body=body;return this;},json(body){this.body=body;return this;},redirect(code,location){this.code=code;this.location=location;return this;}};
    await routes.get(path)({headers:{cookie:Object.entries(cookies).map(([k,v])=>k+'='+v).join('; '),accept:'application/json'},method,body,query},res,e=>{throw e;});return res;
}
const sc={staffSessionToken:supportToken},sc2={staffSessionToken:support2Token},ac={adminSessionToken:adminToken},mc={managerSessionToken:managerToken};
test('role hierarchy is least privileged; access requires real moderator workstream and global scope',()=>{
    assert.deepEqual([...visibleConversationKeys('support')],['general','support']);
    assert.ok(visibleConversationKeys('admin').has('translator'));
    assert.ok(!visibleConversationKeys('manager').has('developer'));
    assert.ok(!visibleConversationKeys('manager').has('translator'));
    assert.ok(!visibleConversationKeys('moderator').has('support'));
    const user={responsibilities:[{workstream:'support',active:true,scope:{}}],permissions:[{capability:'support.view',scope:{}}]};
    assert.ok(visibleConversationKeys('moderator',user).has('support'));
    assert.ok(!visibleConversationKeys('moderator',user).has('lecturer'));
    user.responsibilities[0].scope={departmentIds:[1]};
    assert.ok(!visibleConversationKeys('moderator',user).has('support'));
});
test('role routes never fall through to another signed-in role, and legacy route never guesses roles',async()=>{
    assert.equal((await visit('/team/support/chat',ac)).location,'/team/support/login');
    assert.equal((await visit('/team/chat',ac)).location,'/team');
    const page=await visit('/team/support/chat',{...sc,...ac});
    assert.equal(page.rendered.chosen[0],'support');
    assert.equal(page.rendered.activeConversation,'support');
    actorScope=page.rendered.csrf;
    assert.equal((await visit('/team/support/chat',{...sc,...ac},'GET',{}, {view:'messages',conversation:'developer'})).code,403);
    assert.equal((await visit('/team/support/chat-entry',sc)).location,'/team/support/chat');
    assert.equal((await visit('/team/chat',{teamChatSession:'support.'+supportToken})).location,'/team/support/chat');
});
test('direct contact is private per account; Admin can see and reply, Manager cannot',async()=>{
    const page=await visit('/team/support/chat',sc);
    assert.ok(page.rendered.directory.some(r=>r.key===privateKey&&r.kind==='direct'));
    const sent=await visit('/team/support/chat',sc,'POST',{action:'send',conversation:privateKey,body:'Confidential https://example.edu',_csrf:actorScope});
    assert.equal(sent.code,200);
    assert.equal(rows[0].conversation_key,privateKey);
    for(const [path,cookies] of [['/team/support/chat',sc2],['/team/management/chat',mc],['/team/moderator/chat',{moderatorSessionToken:modToken}]]){
        const denied=await visit(path,cookies,'GET',{}, {view:'messages',conversation:privateKey});
        assert.equal(denied.code,403);
    }
    const admin=await visit('/team/admin/chat',ac,'GET',{}, {view:'messages',conversation:privateKey});
    assert.equal(admin.code,200);assert.equal(admin.body.messages[0].body,'Confidential https://example.edu');
    const reply=await visit('/team/admin/chat',ac,'POST',{action:'send',conversation:privateKey,body:'I will review',_csrf:'team-chat:admin:admin1'});
    assert.equal(reply.code,200);
    const owner=await visit('/team/support/chat',sc,'GET',{}, {view:'messages',conversation:privateKey});
    assert.deepEqual(owner.body.messages.map(m=>m.body),['Confidential https://example.edu','I will review']);
    assert.equal(owner.body.messages[0].mine,true);assert.equal(owner.body.messages[1].mine,false);
    assert.ok(!('sender_key' in owner.body.messages[0]));
    assert.equal((await visit('/team/admin/chat',ac,'GET',{}, {view:'messages',conversation:directConversationKey('missing')})).code,404);
});
test('CSRF, unauthorized clear and revoked support account cannot write; reads are bounded',async()=>{
    assert.equal((await visit('/team/support/chat',sc,'POST',{action:'send',conversation:'support',body:'hello'})).code,403);
    assert.equal((await visit('/team/support/chat',sc,'POST',{action:'clear',_csrf:actorScope})).code,403);
    await visit('/team/support/chat',sc,'GET',{}, {view:'messages',conversation:'support',before:'12'});
    const q=queries.findLast(q=>q.sql.includes('SELECT id, sender_key'));
    assert.match(q.sql,/id < \$2/);assert.match(q.sql,/LIMIT 101/);assert.deepEqual(q.params,['support',12]);
    supportActive=false;
    assert.equal((await visit('/team/support/chat',sc,'POST',{action:'send',body:'hello',_csrf:actorScope})).code,401);
    supportActive=true;
});
test('linkification keeps punctuation/text, excludes dangerous schemes and credentials',()=>{
    const parts=messageParts('Open https://example.edu/course?q=1&x=2, then http://example.org. javascript:alert(1) https://user:pass@example.com <script>');
    assert.deepEqual(parts.filter(p=>p.href).map(p=>p.href),['https://example.edu/course?q=1&x=2','http://example.org/']);
    assert.equal(parts.map(p=>p.text).join(''),'Open https://example.edu/course?q=1&x=2, then http://example.org. javascript:alert(1) https://user:pass@example.com <script>');
});
test('chat markup escapes body, links safely and has no account switching UI',async()=>{
    const url=new URL('../pages/team/chat/index.jsx',import.meta.url);
    const source=readFileSync(url,'utf8').replace(/from '(\.{1,2}\/[^']+)'/g,(_,p)=>"from '"+new URL(p,url).href+"'");
    const {default:render}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
    let html;render({teamChat:{user:{name:'Example'},chosen:['support','Support'],messages:[{id:1,sender_name:'<img>',sender_role:'Support',conversation_key:'support',body:'<script> https://example.edu?q=1&b=2',created_at:'2026-12-24T03:00:00Z'}],csrf:'token',endpoint:'/team/support/chat',workspace:'/team/support',activeConversation:'support',conversationTitle:'Support team',conversationDescription:'Role channel',directory:[{key:'support',kind:'channel',label:'Support team'}],conversationSummaries:{},canClear:false}},{send(s){html=s;}});
    assert.match(html,/&lt;script&gt;/);assert.doesNotMatch(html,/<img>/);
    assert.match(html,/href="https:\/\/example.edu\/?\?q=1&amp;b=2" target="_blank" rel="noopener noreferrer"/);
    assert.doesNotMatch(html,/Switch team account|team-chat-account-menu|\/team\/admin\/chat/);
    assert.match(html,/type="module" src="\/js\/team-chat-workspace.js"/);
});

test('read cursors, pins, bookmarks and replies remain account and conversation scoped',async()=>{
    const post=(cookies,body)=>visit('/team/support/chat',cookies,'POST',{conversation:'support',_csrf:'team-chat:support:support1',...body});
    await post(sc,{action:'send',body:'Support update'});
    const id=rows.at(-1).id;
    const before=await visit('/team/support/chat',sc2,'GET',{}, {view:'messages',conversation:'support'});
    assert.equal(before.body.conversations.support.unread,1);
    const read=await visit('/team/support/chat',sc2,'POST',{action:'read',conversation:'support',id:String(id),_csrf:'team-chat:support:support2'});
    assert.equal(read.code,200);
    assert.equal((await visit('/team/support/chat',sc2,'GET',{}, {view:'messages',conversation:'support'})).body.conversations.support.unread,0);
    assert.equal((await post(sc,{action:'bookmark',id:String(id),enabled:'true'})).code,200);
    assert.equal((await visit('/team/support/chat',sc,'GET',{}, {view:'messages',conversation:'support'})).body.messages.find(m=>m.id===id).saved,true);
    assert.equal((await visit('/team/support/chat',sc2,'GET',{}, {view:'messages',conversation:'support'})).body.messages.find(m=>m.id===id).saved,false);
    assert.equal((await post(sc,{action:'bookmark',id:'1',enabled:'true'})).code,404);
    assert.equal((await post(sc,{action:'pin',id:String(id),enabled:'true'})).code,403);
    assert.equal((await visit('/team/admin/chat',ac,'POST',{action:'pin',conversation:'support',id:String(id),enabled:'true',_csrf:'team-chat:admin:admin1'})).code,200);
    assert.equal((await visit('/team/support/chat',sc,'GET',{}, {view:'messages',conversation:'support'})).body.pin.id,id);
    assert.equal((await post(sc,{action:'send',body:'Followup',reply_to:String(id)})).code,200);
    assert.equal((await visit('/team/support/chat',sc,'GET',{}, {view:'messages',conversation:'support'})).body.messages.at(-1).reply.body,'Support update');
    assert.equal((await post(sc,{action:'send',body:'No leak',reply_to:'1'})).code,400);
    assert.equal((await visit('/team/management/chat',mc,'POST',{action:'bookmark',conversation:privateKey,id:'1',enabled:'true',_csrf:'team-chat:manager:manager1'})).code,403);
    assert.equal((await visit('/team/support/chat',sc,'GET',{}, {view:'messages',conversation:'support',q:'x%_y',saved:'1'})).code,200);
    const search=queries.findLast(q=>q.sql.includes('SELECT id, sender_key'));
    assert.match(search.sql,/body ILIKE \$2/);assert.match(search.sql,/account_key=\$3/);
    assert.equal(search.params[1],'%x\\%\\_y%');
});
test('standalone chat preserves the shared theme boot without global layout styles',()=>{
    const server=readFileSync(new URL('../server.js',import.meta.url),'utf8');
    const isolate=server.split('\n').find(l=>l.includes('data-team-chat-shell'));
    assert.match(isolate,/THEME_BOOT_SCRIPT/);assert.match(isolate,/tokens\.css/);
    const css=readFileSync(new URL('../pages/css/team-chat-workspace.css',import.meta.url),'utf8');
    assert.match(css,/system-ui/);assert.match(css,/--tc-surface:var\(--t-surface/);assert.match(css,/data-theme="dark"/);
    const raw=css.replace(/\/\*[\s\S]*?\*\//g,'').replace(/var\(--[a-z-]+,\s*#[0-9a-fA-F]{3,8}\)/g,'var(--x)');
    assert.equal((raw.match(/#[0-9a-fA-F]{3,8}\b(?![\w-])/g)||[]).length,0);
});
