// Tests for the shared <head> tags: description, theme-color, canonical and Open Graph (public pages only).
// Run with:  npm test      (no database, no browser needed)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildHeadMeta, readTitle, PUBLIC_PAGES, spaceOfPath } from '../lib/head-meta.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const count = (html, pattern) => (html.match(pattern) || []).length;

test('every public page gets one description, one canonical, Open Graph and Twitter tags', () => {
    for (const route of Object.keys(PUBLIC_PAGES)) {
        const html = buildHeadMeta({ pathname: route, title: 'Page · ULLMS', head: '<title>Page · ULLMS</title>', env: {} });
        assert.equal(count(html, /name="description"/g), 1, route);
        assert.equal(count(html, /rel="canonical"/g), 1, route);
        assert.equal(count(html, /property="og:title"/g), 1, route);
        assert.equal(count(html, /name="twitter:card"/g), 1, route);
        assert.equal(count(html, /name="theme-color"/g), 2, route); // light + dark
        assert.ok(PUBLIC_PAGES[route].length <= 160, `${route} description is too long`);
    }
});

test('canonical uses PUBLIC_BASE_URL and has no trailing slash except the home page', () => {
    const env = { PUBLIC_BASE_URL: 'https://example.test/' };
    assert.match(buildHeadMeta({ pathname: '/', env }), /rel="canonical" href="https:\/\/example\.test\/"/);
    assert.match(buildHeadMeta({ pathname: '/about/', env }), /rel="canonical" href="https:\/\/example\.test\/about"/);
});

test('private pages get a description and theme colour but no canonical and no social preview', () => {
    for (const route of ['/team', '/team/admin/login', '/team/develop/login', '/team/support/login', '/account', '/nothing']) {
        const html = buildHeadMeta({ pathname: route, head: '', env: {} });
        assert.equal(count(html, /name="description"/g), 1, route);
        assert.equal(count(html, /name="theme-color"/g), 2, route);
        assert.equal(count(html, /rel="canonical"/g), 0, route);
        assert.equal(count(html, /property="og:/g), 0, route);
    }
});

test('a tag the page already wrote is never added twice', () => {
    const head = '<meta name="description" content="mine"><meta name="theme-color" content="#fff"><link rel="canonical" href="/x"><meta property="og:title" content="t"><meta name="twitter:card" content="summary">';
    const html = buildHeadMeta({ pathname: '/about', head, env: {} });
    assert.equal(count(html, /name="description"/g), 0);
    assert.equal(count(html, /name="theme-color"/g), 0);
    assert.equal(count(html, /rel="canonical"/g), 0);
    assert.equal(count(html, /property="og:title"/g), 0);
    assert.equal(count(html, /name="twitter:card"/g), 0);
});

test('titles are escaped and each space has its own bar colour', () => {
    const html = buildHeadMeta({ pathname: '/about', title: 'A "quoted" <b>title</b>', env: {} });
    assert.ok(!html.includes('<b>'));
    assert.ok(html.includes('&quot;quoted&quot;'));
    assert.equal(spaceOfPath('/team/admin/login'), 'admin');
    assert.equal(spaceOfPath('/team/develop'), 'developer');
    assert.equal(spaceOfPath('/team/support/inbox'), 'support');
    assert.equal(spaceOfPath('/about'), 'public');
    assert.match(buildHeadMeta({ pathname: '/team/admin/login' }), /#f4f6fb/);
    assert.match(buildHeadMeta({ pathname: '/team/develop/login' }), /#0b0f14/);
});

test('readTitle reads the page title back and decodes entities', () => {
    assert.equal(readTitle('<head><title>About &amp; Story · ULLMS</title></head>'), 'About & Story · ULLMS');
    assert.equal(readTitle('<head></head>'), '');
});

test('server.js builds the tags through the helper (one place, no hand-written copies)', () => {
    const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
    assert.match(server, /buildHeadMeta\(/);
    assert.ok(!/name="theme-color"/.test(server));
    assert.ok(!/property="og:/.test(server));
});
