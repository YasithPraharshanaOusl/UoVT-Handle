// Tests for: representative workspace accessibility pass — skip target, landmarks, table caption and scope.
// Run with:  npm test      (no database, no browser)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const layout = read('pages/team/representative/layout.jsx');
const login = read('pages/team/representative/login.jsx');
const ui = read('component/rep-ui.js');
const css = read('pages/css/representative.css');

test('every representative page starts with a skip link that points at a <main> which can take focus', () => {
    // workspace and the "request access" page (both in layout.jsx), and the sign-in page
    assert.equal((layout.match(/<a class="rep-skip" href="#rep-main">Skip to content<\/a>/g) || []).length, 2);
    assert.equal((layout.match(/<main id="rep-main" tabindex="-1" class="rep-content/g) || []).length, 2);
    assert.doesNotMatch(layout, /<main id="rep-main" class=/, 'no main without tabindex');
    assert.match(login, /<a class="rep-skip" href="#auth-main">Skip to sign in<\/a>/);
    assert.match(login, /<main class="rep-auth-shell" id="auth-main" tabindex="-1">/);
    assert.ok(css.includes('.rep-content:focus, .rep-auth-shell:focus { outline: none; }'), 'no ring around the whole page after the skip link');
});

test('the skip link is hidden until it has focus and then readable', () => {
    assert.match(css, /\.rep-skip, \.sr-only \{ position: absolute; width: 1px; height: 1px;/);
    assert.match(css, /\.rep-skip:focus \{ z-index: 12; width: auto; height: auto;/);
});

test('landmarks: both navigations are labelled, and nothing inside <main> is a loose <aside>', () => {
    assert.match(layout, /<aside class="rep-sidebar" aria-label="Representative navigation">/);
    assert.match(layout, /<nav class="rep-nav" aria-label="Workspace sections">/);
    assert.match(layout, /<nav class="rep-mobile-tabs" aria-label="Main navigation">/);
    assert.doesNotMatch(ui, /<\/?aside\b/, 'an aside inside <main> is not a top-level landmark (axe: landmark-complementary-is-top-level)');
    assert.equal((ui.match(/<section class="rep-panel rep-chat-list" aria-labelledby="rep-chat-list-title">/g) || []).length, 1);
    assert.equal((ui.match(/id="rep-chat-list-title"/g) || []).length, 1);
    assert.match(ui, /<div class="rep-send-aside">/);
});

test('the converted panels keep their theme rule (it used to say aside.rep-panel)', () => {
    assert.match(css, /html\[data-theme\] \.rep-body \.rep-quick-panel, html\[data-theme\] \.rep-body \.rep-chat-list \{ background: var\(--rep-surface\)/);
    assert.match(css, /html\[data-theme\] \.rep-body \.rep-send-aside \{ background: transparent;/);
    assert.doesNotMatch(css, /aside\.rep-(?:panel|send-aside)/);
});

test('the submissions table has a screen-reader caption and column headings with scope', () => {
    const tables = [...ui.matchAll(/<table\b[^>]*>(.*?)<\/thead>/gs)];
    assert.equal(tables.length, 1);
    for (const [, inner] of tables) {
        assert.match(inner, /^<caption class="sr-only">[^<]+<\/caption>/);
        const headings = inner.match(/<th\b[^>]*>/g) || [];
        assert.equal(headings.length, 3);
        for (const heading of headings) assert.equal(heading, '<th scope="col">');
    }
});

test('every heading level in the workspace views stays in order (one h1 per screen, h2 below it)', () => {
    const screens = ui.split('<section class="rep-screen').slice(1);
    assert.ok(screens.length >= 3, 'dashboard, send and chat screens');
    for (const screen of screens) {
        const levels = (screen.match(/<h[1-6]\b/g) || []).map(tag => Number(tag[2]));
        assert.ok(levels.length > 0);
        assert.ok(levels.filter(level => level === 1).length <= 1, 'at most one h1 per screen');
        let previous = 0;
        for (const level of levels) { assert.ok(level <= previous + 1, `a heading jumps from h${previous} to h${level}`); previous = level; }
    }
});

test('every button and link that is only an icon has a name', () => {
    for (const tag of ui.match(/<button\b[^>]*>(?:<svg[^>]*aria-hidden="true"[\s\S]*?<\/svg>)<\/button>/g) || []) {
        assert.match(tag, /aria-label="[^"]+"/, tag.slice(0, 80));
    }
});
