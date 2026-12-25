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
    assert.match(render({icon_type:'url',icon_value:url}), /^<img.*a=1&amp;b=2.*referrerpolicy="no-referrer".*data-category-icon-fallback="folder"/);
    assert.doesNotMatch(render({icon_type:'url',icon_value:url}), /\sonerror\s*=/i);
    for (const value of ['http://example.com/a','javascript:alert(1)','data:text/html,x','blob:https://example.com/a','//example.com/a','https://example.com/\n','https://example.com/'+ 'a'.repeat(1024)]) assert.deepEqual(normalize({icon_type:'url',icon_value:value}),fallback);
});
test('symbols and legacy fallback', () => {
    assert.equal(normalize({icon_type:'symbol',icon_value:'👩🏽‍💻abc'}).icon_value,'👩🏽‍💻');
    assert.deepEqual(normalize({icon:'▤',icon_value:null}),{icon_type:'symbol',icon_value:'▤'});
    assert.match(render({icon:'<'}), /&lt;/);
    for (const input of [null,{}, {icon:'',icon_value:null}]) assert.deepEqual(normalize(input),fallback);
});

test('size is bounded and applies to all modes', () => {
    for (const input of [{icon_type:'library',icon_value:'folder'},{icon_type:'url',icon_value:'https://example.com/a'}]) {
        assert.match(render(input,{size:24}), /width="24" height="24"/);
        assert.match(render(input,{size:999}), /width="128" height="128"/);
        assert.match(render(input,{size:-1}), /width="16" height="16"/);
    }
    assert.match(render({icon:'A'},{size:24}), /width:24px;height:24px/);
});
