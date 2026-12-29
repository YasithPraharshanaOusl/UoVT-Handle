import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const css = name => fs.readFileSync(new URL('../pages/css/' + name + '.css', import.meta.url), 'utf8');
test('team directory reads main theme tokens with no fixed palette or fixed text sizes', () => {
    const section = css('team').split('/* ---- Team workspace directory:')[1].split('/* ---- Base styles')[0];
    const hierarchy = css('team-hierarchy');
    const combined = section + hierarchy;
    assert.doesNotMatch(combined, /#[0-9a-f]{3,8}\b|rgba?\(/i);
    assert.doesNotMatch(combined, /font-size:\s*\d+px/);
    assert.match(section, /body\.team-hub-body[^{}]*\{[^}]*var\(--t-bg\)/);
    assert.match(section, /\.team-hub-card\s*\{[^}]*background: var\(--t-surface\);[^}]*color: var\(--t-text\)/);
    assert.match(section, /\.team-hub-brand-mark\s*\{[^}]*background: var\(--t-accent\);[^}]*color: var\(--t-on-accent\)/);
    assert.match(section, /\.team-hub-description\s*\{[^}]*color: var\(--t-muted\);[^}]*font-size: \.9375rem/);
    assert.match(hierarchy, /\.team-hub-group-heading p\s*\{[^}]*color: var\(--t-muted\)/);
    assert.match(section, /outline: 3px solid var\(--t-focus\)/);
    assert.match(hierarchy, /@media \(max-width: 520px\)[\s\S]*?grid-template-columns: 1fr/);
});
