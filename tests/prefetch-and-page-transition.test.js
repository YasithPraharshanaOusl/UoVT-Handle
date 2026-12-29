import fs from 'node:fs';
// Tests for: LOAD-10 (cross-fade between pages) and LOAD-12 (prefetch of likely next pages).
// The rules are checked as data, and the real server is asked what a student page and a staff page carry.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { SPECULATION_RULES, SPECULATION_RULES_TAG, SPECULATION_SKIP_PATHS } from '../lib/speculation.js';

const root = new URL('..', import.meta.url).pathname;
const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');

test('speculation rules: prefetch only, moderate eagerness, never API, sign-out, export, download, backup or team pages', () => {
    const rules = SPECULATION_RULES;
    assert.deepEqual(Object.keys(rules), ['prefetch'], 'no prerender: a prerendered page would run its scripts and API calls early');
    assert.equal(rules.prefetch.length, 1);
    assert.equal(rules.prefetch[0].eagerness, 'moderate');
    const conditions = rules.prefetch[0].where.and;
    assert.deepEqual(conditions[0], { href_matches: { pathname: '/*' } });
    const skipped = conditions.filter(c => c.not?.href_matches).map(c => c.not.href_matches.pathname);
    assert.deepEqual(skipped, SPECULATION_SKIP_PATHS);
    for (const needle of ['/api/*', '/*logout*', '/*export*', '/*download*', '/*backup*', '/team/*']) assert.ok(skipped.includes(needle), needle);
    const selector = conditions.find(c => c.not?.selector_matches).not.selector_matches;
    for (const part of ['[download]', 'nofollow', '_blank']) assert.ok(selector.includes(part), part);
});

test('the tag is one script of type speculationrules with valid JSON that cannot close the script early', () => {
    assert.match(SPECULATION_RULES_TAG, /^<script type="speculationrules">.*<\/script>$/s);
    const inner = SPECULATION_RULES_TAG.replace(/^<script type="speculationrules">/, '').replace(/<\/script>$/, '');
    assert.deepEqual(JSON.parse(inner), SPECULATION_RULES);
    assert.ok(!/<\/script/i.test(inner));
});

test('loading.css opts out of cross-document view transitions', () => {
    assert.doesNotMatch(fs.readFileSync(new URL('../pages/css/loading.css', import.meta.url), 'utf8'), /@view-transition\s*\{/);
});

let child; let base = '';
before(async () => {
    child = spawn(process.execPath, ['server.js'], { cwd: root, env: { PATH: process.env.PATH, PORT: '0' }, stdio: ['ignore', 'pipe', 'pipe'] });
    base = await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('server did not start in 20 s')), 20000);
        let text = '';
        child.stdout.on('data', chunk => { text += chunk; const m = /Server running on (http:\/\/localhost:\d+)/.exec(text); if (m) { clearTimeout(timer); resolve(m[1]); } });
        child.on('exit', code => { clearTimeout(timer); reject(new Error('server exited with ' + code)); });
    });
});
after(() => { child?.kill(); });

test('a student or public page carries the speculation rules and the scroll script; the CSP report allows inline speculation rules', async () => {
    const response = await fetch(base + '/account/login');
    const html = await response.text();
    assert.equal((html.match(/<script type="speculationrules">/g) || []).length, 1);
    assert.match(html, /<script src="\/js\/scroll-memory\.js(?:\?v=[^"]*)?" defer><\/script>/);
    const csp = response.headers.get('content-security-policy-report-only') || '';
    assert.match(csp, /script-src[^;]*'inline-speculation-rules'/);
    assert.match(csp, /(?:^|; )script-src-elem 'self'[^;]*static\.cloudflareinsights\.com/);
    assert.match(csp, /(?:^|; )worker-src 'self'(?:;|$)/);
    assert.match(csp, /(?:^|; )connect-src 'self'[^;]*cloudflareinsights\.com/);
    assert.match(csp, /(?:^|; )media-src 'self' https:\/\/ullms-asset\.t3\.tigrisfiles\.io/);
    assert.ok(!csp.includes("'unsafe-eval'"));
    assert.equal(response.headers.get('content-security-policy'), null);
});

test('staff pages never carry the speculation rules or the student scroll script', async () => {
    for (const path of ['/team', '/team/admin/login', '/team/support/login']) {
        const html = await (await fetch(base + path)).text();
        assert.ok(!html.includes('speculationrules'), path);
        assert.ok(!html.includes('scroll-memory.js'), path);
    }
});
