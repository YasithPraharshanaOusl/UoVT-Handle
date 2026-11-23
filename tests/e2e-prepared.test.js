// Tests for: the browser accessibility test file is prepared (TST-09) and cannot break a normal run.
// Run with:  npm test      (no database, no browser)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const e2e = read('tests/e2e/accessibility.e2e.js');
const pkg = JSON.parse(read('package.json'));

test('npm test does not pick up the browser file; npm run test:e2e does', () => {
    assert.equal(pkg.scripts.test, 'node --test tests/*.test.js');
    assert.equal(pkg.scripts['test:e2e'], 'node --test tests/e2e/*.e2e.js');
    assert.ok(fs.existsSync(path.join(root, 'tests/e2e/accessibility.e2e.js')));
    assert.ok(!fs.existsSync(path.join(root, 'tests/e2e/accessibility.test.js')), 'a .test.js name would be run by npm test');
});

test('no browser package is added to package.json, so npm ci and the lock file stay as they are', () => {
    for (const name of ['playwright', 'playwright-core', '@playwright/test', 'axe-core', 'puppeteer']) {
        assert.ok(!(pkg.dependencies || {})[name] && !(pkg.devDependencies || {})[name], name);
    }
    assert.match(e2e, /npm install --no-save @playwright\/test axe-core/);
});

test('without the address, Playwright or axe-core the tests are skipped with a reason (they never fail a normal run)', () => {
    assert.match(e2e, /if \(!baseUrl\) return \{ skip:/);
    assert.match(e2e, /catch \{\s+return \{ skip:/);
    assert.equal((e2e.match(/\{ skip: tools\.skip \}/g) || []).length, 2);
    assert.doesNotMatch(e2e, /^import .* from '(?:playwright|@playwright\/test|axe-core)'/m, 'the browser packages are loaded only inside load()');
});

test('the file reads the real saved-theme key and checks both sizes and both themes', () => {
    const boot = read('pages/js/theme-boot.js');
    assert.match(boot, /read\('ullms-theme'/);
    assert.match(e2e, /localStorage\.setItem\('ullms-theme', value\)/);
    assert.match(e2e, /THEMES = \['light', 'dark'\]/);
    assert.match(e2e, /width: 1280, height: 800/);
    assert.match(e2e, /width: 390, height: 844/);
});

test('every route in the list is a real page of the site', async () => {
    const { ROUTES } = await import('./e2e/accessibility.e2e.js');
    assert.ok(ROUTES.length >= 12);
    assert.equal(new Set(ROUTES).size, ROUTES.length);
    const pageFor = route => route === '/' ? 'pages/index.jsx' : fs.existsSync(path.join(root, 'pages', route + '.jsx')) ? 'pages' + route + '.jsx'
        : fs.existsSync(path.join(root, 'pages', route, 'index.jsx')) ? 'pages' + route + '/index.jsx' : null;
    const server = read('server.js');
    for (const route of ROUTES) {
        const file = pageFor(route);
        // student sign-in is drawn by pages/account.jsx; every other route has its own page file
        assert.ok(file || route === '/account/login', `${route} has no page file`);
        if (route === '/account/login') assert.match(server, /'\/account\/login'/);
    }
});

test('the first run instructions are written in the README', () => {
    const readme = read('README.md');
    assert.match(readme, /npm run test:e2e/);
    assert.match(readme, /E2E_BASE_URL/);
});
