import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateCategoryIconInput, renderCategoryIcon } from '../lib/category-icons.js';
import { createResourceMetaStore } from '../lib/resource-meta-store.js';
import { renderOrgPage } from '../lib/admin-org-pages.js';
const read = path => readFileSync(new URL('../'+path,import.meta.url),'utf8');
test('explicit icon source validates instead of silently replacing invalid input', () => {
    for (const [type,value] of [['library','constructor'],['url','http://example.com/a'],['url','https://user:pass@example.com/a'],['symbol','AB'],['symbol',''],['unknown','folder']]) assert.equal(validateCategoryIconInput(type,value),null);
    assert.deepEqual(validateCategoryIconInput('symbol','👩🏽‍💻'),{icon_type:'symbol',icon_value:'👩🏽‍💻'});
    assert.match(renderCategoryIcon({icon_type:'url',icon_value:'https://example.com/a?x=1&y=2'}),/x=1&amp;y=2/);
});
test('invalid writes never query; update is one statement and clears memo after success',async()=>{
    const queries=[];let cleared=0;
    const store=createResourceMetaStore({getPool:()=>({query:async(sql,params)=>{queries.push({sql,params});return {rows:[{slug:'a'}],rowCount:1};}}),ensurePlatformSchema:async()=>{},clearMemo:()=>cleared++});
    assert.equal(await store.addResourceCategory('New icon','',{iconType:'library',iconValue:'no-such-key'}),null);
    assert.equal(await store.updateResourceCategory('a','A name','',false,{iconType:'url',iconValue:'javascript:alert(1)'}),null);
    assert.equal(queries.length,0);
    await store.updateResourceCategory('a','A name','',false,{iconType:'library',iconValue:'folder'});
    assert.equal(queries.length,1);
    assert.deepEqual(queries[0].params,['a','A name','▤','library','folder',false]);
    assert.equal(cleared,1);
});
test('reorder requires all existing slugs before committing and does not clear cache on failure',async()=>{
    let cleared=0;const queries=[];
    const store=createResourceMetaStore({getPool:()=>({query:async(sql,params)=>{queries.push(sql);return {rowCount:0,rows:[]};}}),ensurePlatformSchema:async()=>{},clearMemo:()=>cleared++});
    assert.equal(await store.reorderResourceCategories(['missing']),false);
    assert.match(queries[0],/cardinality/);
    assert.match(queries[0],/NOT EXISTS/);
    assert.equal(cleared,0);
    assert.match(read('lib/mysql-queries.js'),/SELECT slug FROM portal_resource_categories ORDER BY slug FOR UPDATE/);
});
test('actual admin page uses shared icons, drawer source fields, saved label and no inline image handler',()=>{
    const html=renderOrgPage({id:'categories',title:'Document categories',path:'/team/admin/categories',nav:'categories'},{categories:[{slug:'a',label:'My <notes>',icon:'▤',icon_type:'library',icon_value:'file-text',active:true}],pendingRequests:[],message:'',messageType:''});
    assert.match(html,/My &lt;notes&gt;/);
    assert.match(html,/name="icon_type"/);assert.match(html,/name="icon_value"/);
    assert.match(html,/data-icon-key="file-text"/);
    assert.doesNotMatch(html,/onerror=/);
    assert.match(read('pages/js/portal-menu.js'),/createCategoryIcon\(category\)/);
    assert.doesNotMatch(read('pages/js/portal-menu.js'),/sidebarIcons/);
});
