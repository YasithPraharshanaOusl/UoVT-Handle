import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = file => readFileSync(new URL('../'+file,import.meta.url),'utf8');
const css = file => read('pages/css/'+file+'.css');

test('Admin has one themed page canvas rather than an opaque nested dark panel',()=>{
    const admin=css('admin-calm');
    assert.match(admin,/body:has\(> #admin-main\)\s*\{[^}]*background: var\(--t-bg\)/);
    assert.match(admin,/#admin-main\.admin-container\s*\{[^}]*background: transparent;[^}]*border: 0;[^}]*box-shadow: none/);
    assert.match(admin,/body:has\(> #admin-main\) :is\(\.admin-topbar, \.admin-sidebar\)\s*\{[^}]*background: var\(--t-surface\)/);
    assert.match(admin,/\.admin-topbar \.admin-brand, \.admin-topbar \.admin-view-site \{ color: var\(--t-text\); \}/);
    assert.match(admin,/\.admin-sidebar \.admin-sidebar-nav a \{[^}]*color: var\(--t-text/);
    assert.match(admin,/html:is\(\[data-tone="warm"\], \[data-tone="sepia"\]\) body:has\(> #admin-main\)::after \{ content: none; \}/);
});

test('Admin account and review cards use the active palette without touching Management workspace',()=>{
    const management=css('management-workspace');
    assert.match(management,/#admin-main\.mgmt-page\s*\{[^}]*--mw-ink: var\(--t-text\);[^}]*--mw-muted: var\(--t-muted\)/);
    assert.match(management,/#admin-main\.mgmt-page :is\(\.mw-content-card, \.mw-admin-manager-row\)\s*\{[^}]*background: var\(--t-surface\);[^}]*color: var\(--t-text\)/);
    for(const name of ['lecturer-admin','translator-admin']){
        const styles=css(name);
        assert.doesNotMatch(styles,/(?:^|[;{\s])(?:background(?:-color)?|color|border(?:-color)?):[^;}]*#[\da-f]{3,8}\b/i);
        assert.match(styles,/min-height:44px/);
        assert.match(styles,/background:var\(--t-surface-muted\);color:var\(--t-text\)/);
    }
    assert.match(css('translator-admin'),/\.trn-review-guidance\{[^}]*background:var\(--t-surface-muted\)/);
    assert.match(css('translator-admin'),/\.trn-review-empty h2\{color:var\(--t-text\)/);
});

test('Mobile chat keeps the composer in the visible viewport, with horizontal actions and a single focus ring',()=>{
    const styles=css('team-chat-workspace'),script=read('pages/js/team-chat-workspace.js');
    const mobile=styles.split('@media(max-width:760px)')[1];
    assert.match(mobile,/height:var\(--tc-visual-height,100dvh\)/);
    assert.match(mobile,/\.tc-message-actions\{[^}]*flex-direction:row/);
    assert.match(mobile,/\.tc-compose-box textarea,\.tc-edit textarea\{font-size:16px/);
    assert.match(mobile,/\.tc-send\{min-height:44px/);
    assert.match(styles,/\.tc-search:focus-within\{[^}]*outline:2px solid var\(--t-focus\)/);
    assert.match(styles,/\.team-chat-sidebar \.tc-search input:focus-visible\{outline:0\}/);
    assert.match(script,/window\.visualViewport/);
    assert.match(script,/composeStatus\.textContent===composeHint\(!e\.matches\)/);
    assert.match(script,/if\(!mobile\.matches&&event\.key==='Enter'/);
    assert.match(script,/function showConversations\(focusSearch=false\)/);
    assert.match(read('pages/team/chat/index.jsx'),/viewport-fit=cover,interactive-widget=resizes-content/);
});

test('Session cards and sign-in controls use paired theme colours instead of fixed white or navy',()=>{
    const admin=css('admin'), theme=css('theme');
    assert.match(admin,/\.admin-session-row\s*\{[^}]*border: 1px solid var\(--t-border\)[^}]*background: var\(--t-surface-muted\); color: var\(--t-text\)/);
    assert.match(admin,/\.admin-session-row small\s*\{[^}]*color: var\(--t-muted\)/);
    assert.match(admin,/\.admin-status\.is-active\s*\{[^}]*background: var\(--t-success-soft\);[^}]*color: var\(--t-success-text\)/);
    assert.match(admin,/\.admin-form-group label\s*\{[^}]*color: var\(--t-text\)/);
    assert.match(admin,/\.admin-form-group input,\s*\.admin-form-group select\s*\{[^}]*border: 1px solid color-mix\(in srgb, var\(--t-muted\) 75%, var\(--t-border\)\)[^}]*background: var\(--t-surface-muted\);[^}]*color: var\(--t-text\)/);
    assert.match(admin,/\.admin-form-group input::placeholder\s*\{[^}]*color: var\(--t-muted\)/);
    assert.match(admin,/\.admin-form-group select:focus\s*\{[^}]*border-color: var\(--t-accent\);[^}]*outline: 3px solid var\(--t-focus\)/);
    assert.match(admin,/\.admin-secondary-button\s*\{[^}]*border: 1px solid var\(--t-border\)[^}]*background: var\(--t-surface\);[^}]*color: var\(--t-accent-dark\)/);
    assert.doesNotMatch(theme,/html\[data-theme="dark"\]\s+\.(?:admin-form-group\s+(?:input|select|label)|admin-secondary-button)/);
});
