import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = file => readFileSync(new URL('../'+file,import.meta.url),'utf8');
const css = file => read('pages/css/'+file+'.css');
test('Lecturer review uses theme tokens for all states including empty and pending cards',()=>{
 const s=css('lecturer-review');
 assert.doesNotMatch(s, /#[\da-f]{3,8}\b|html\[data-theme="dark"\]/i);
 assert.match(s,/\.lr-guidance\{[^}]*background:var\(--t-surface-muted\)/);
 assert.match(s,/\.lr-empty>span\{[^}]*background:var\(--t-success-soft\);color:var\(--t-success-text\)/);
 assert.match(s,/\.lr-state\{[^}]*background:var\(--t-warning-soft\);color:var\(--t-warning-text\)/);
});
test('Manager moderator forms pair themed input and button colours and preserve checkboxes',()=>{
 const s=css('moderator-workspace').split('/* Manager-side controls use')[1];
 assert.match(s,/input:not\(\[type=hidden\]\):not\(\[type=checkbox\]\)/);
 assert.match(s,/background:var\(--t-surface-muted\);color:var\(--t-text\)/);
 assert.match(s,/background:var\(--t-accent\);color:var\(--t-on-accent\)/);
 assert.match(s,/input\[type=checkbox\]\{width:1rem;height:1rem;min-height:0/);
 assert.match(s,/::placeholder\{color:var\(--t-muted\)/);
});
test('Management account icon tiles use themed colours and accessible existing icons',()=>{
 assert.match(css('management-workspace'),/\.mw-account-icon \{ background: var\(--t-soft\); color: var\(--t-accent-dark\);/);
 assert.match(css('management-workspace'),/a\.admin-button \{ background: var\(--t-accent\); border-color: var\(--t-accent\); color: var\(--t-on-accent\)/);
 assert.match(read('pages/team/management/account.jsx'),/managementIcon\('permissions', 22\)/);
 assert.match(read('pages/team/management/account.jsx'),/managementIcon\('account', 22\)/);
});
