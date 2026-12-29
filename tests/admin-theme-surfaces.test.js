import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const css = name => readFileSync(new URL('../pages/css/'+name+'.css',import.meta.url),'utf8');
test('admin overview, directory tables, list toolbar and native select controls follow theme tokens', () => {
  const patch = css('admin-calm').split('/* Admin content palette:')[1];
  assert.doesNotMatch(patch, /#[\da-f]{3,8}\b(?![\w-])|rgba?\(/i);
  assert.match(patch,/\.admin-stat-card, \.admin-chart-card, \.admin-structure-summary\)\s*\{[^}]*background: var\(--t-surface-muted\)/);
  assert.match(patch,/\.admin-chart-line \{ stroke: var\(--t-accent\)/);
  assert.match(patch,/\.admin-users-table tbody tr\) \{ background: var\(--t-surface\)/);
  assert.match(patch,/\.admin-list-toolbar \{ background: var\(--t-surface\)/);
  assert.match(patch,/select :is\(option, optgroup\) \{ background: var\(--t-surface\); color: var\(--t-text\)/);
});
test('storage has no separate dark palette and preserves semantic usage and danger colours', () => {
  const s=css('admin-storage');
  assert.doesNotMatch(s,/#[\da-f]{3,8}\b(?![\w-])|rgba?\(/i);
  assert.match(s,/--st-soft:var\(--t-surface-muted\)/);
  assert.match(s,/\.st-primary \{[^}]*background:var\(--t-accent\)/);
  assert.match(s,/\.st-danger \{ background:var\(--t-danger-soft\); color:var\(--t-danger-text\)/);
  assert.match(s,/\.st-bar\.is-high span \{ background:var\(--t-danger\)/);
});
