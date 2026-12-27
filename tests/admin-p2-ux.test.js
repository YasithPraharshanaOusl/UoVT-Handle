import test from 'node:test';
import assert from 'node:assert/strict';
import { validCoverSelection, createResourceCoverStore } from '../lib/resource-cover-store.js';
import { buildResourceFilter } from '../lib/resource-admin-store.js';
import { renderLinkReportTickets } from '../lib/admin-link-reports-page.js';
import { localListControls } from '../lib/admin-list-controls.js';

test('cover filter uses parameterized criteria and manual precedence, shared with bulk list', () => {
    const f=buildResourceFilter({query:'notes',cover:'fallback'});
    assert.match(f.whereSql,/COALESCE\(resource.subject_image_url, ''\) = ''/);
    assert.equal(f.values.at(-1),'fallback');
    assert.match(buildResourceFilter({cover:'manual'}).whereSql,/subject_image_url, ''\) <> ''/);
    assert.deepEqual(buildResourceFilter({cover:"x' OR TRUE"}).values,[]);
});
test('selected retry is bounded, unique, and only valid for selected mode', async () => {
    for (const ids of [[],[0],[1,1],[1,2,3],['1'],null]) assert.equal(validCoverSelection('selected',ids),false);
    assert.equal(validCoverSelection('selected',[2,5]),true);
    assert.equal(validCoverSelection('missing',[2]),false);
    const calls=[];
    const store=createResourceCoverStore({getPool:()=>({query:async(sql,params)=>{
        calls.push({sql,params});
        return sql.startsWith('SELECT id') ? {rows:[{id:2,link_url:'https://example.test/file'}]} : {rowCount:1,rows:[]};
    }}),ensurePlatformSchema:async()=>{},clearMemo:()=>{},resolve:async()=>({status:'fallback',url:'/subject-images/preview-web.svg'})});
    const result=await store.generateResourceCoverBatch({mode:'selected',after:0,selectedIds:[2,5]});
    assert.equal(result.done,true);
    assert.deepEqual(result.items.map(x=>x.status),['fallback','skipped']);
    const select=calls.find(c=>c.sql.startsWith('SELECT id'));
    assert.deepEqual(select.params,[[2,5],2]);
    assert.match(select.sql,/id = ANY\(\$1::BIGINT\[\]\)/);
    assert.match(select.sql,/NOT \(COALESCE\(subject_image_url/);
    assert.match(select.sql,/cover_status IN \('failed', 'unsupported', 'fallback'\)/);
});
test('reports use escaped drawer details and preserve closed state without actions',()=>{
    const ticket={resource_id:5,status:'fixed',subject_title:'<img src=bad>',category:'lectureVideo',semester:2,report_count:1,reporters:[{username:'student'}]};
    const view=renderLinkReportTickets({tab:'closed',tickets:[ticket],counts:{closed:1}});
    assert.match(view,/data-drawer-open="report-5-0"/);
    assert.match(view,/&lt;img src=bad&gt;/);
    assert.doesNotMatch(view,/name="decision"/);
    assert.match(view,/data-p2-search/);
    assert.match(localListControls({label:'<script>',options:[['x','<test>']]}),/&lt;script&gt;/);
});
test('student account-status and campus filters combine without expanding query',async()=>{
    const {createUserAdminStore}=await import('../lib/user-admin-store.js');
    const calls=[];
    const store=createUserAdminStore({getPool:()=>({query:async(sql,params)=>{calls.push({sql,params});return {rows:[]};}}),ensurePlatformSchema:async()=>{}});
    await store.getAdminUsers({scope:'blocked',campusScope:'other'});
    const select=calls.find(x=>x.sql.startsWith('SELECT'));
    assert.match(select.sql,/AND university.is_home = FALSE/);
    assert.equal(select.params[1],'blocked');
    assert.match(select.sql,/LIMIT 1000/);
});
