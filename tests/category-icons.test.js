import test from 'node:test';
import assert from 'node:assert/strict';
import { CATEGORY_ICON_REGISTRY, normalizeCategoryIconInput as normalize, renderCategoryIcon as render } from '../lib/category-icons.js';
const fallback = {icon_type:'library',icon_value:'folder'};
test('registry keys render local SVG', () => {
    for (const key of Object.keys(CATEGORY_ICON_REGISTRY)) {
        assert.deepEqual(normalize({icon_type:'library',icon_value:key}),{icon_type:'library',icon_value:key});
        assert.match(render({icon_type:'library',icon_value:key}), /<svg.*width="16".*stroke="currentColor"/);
    }
    for (const key of ['forged','__proto__','constructor']) assert.deepEqual(normalize({icon_type:'library',icon_value:key}),fallback);
});
test('HTTPS only and escaped image attributes', () => {
    const url = 'https://example.com/icon.svg?a=1&b=2';
    assert.equal(normalize({icon_type:'url',icon_value:url}).icon_value,url);
    assert.match(render({icon_type:'url',icon_value:url}), /^<img.*a=1&amp;b=2.*referrerpolicy="no-referrer".*onerror=/);
    for (const value of ['http://example.com/a','javascript:alert(1)','data:text/html,x','blob:https://example.com/a','//example.com/a','https://example.com/\n','https://example.com/'+ 'a'.repeat(1024)]) assert.deepEqual(normalize({icon_type:'url',icon_value:value}),fallback);
});
test('symbols and legacy fallback', () => {
    assert.equal(normalize({icon_type:'symbol',icon_value:'👩🏽‍💻abc'}).icon_value,'👩🏽‍💻');
    assert.deepEqual(normalize({icon:'▤',icon_value:null}),{icon_type:'symbol',icon_value:'▤'});
    assert.match(render({icon:'<'}), /&lt;/);
    for (const input of [null,{}, {icon:'',icon_value:null}]) assert.deepEqual(normalize(input),fallback);
});
