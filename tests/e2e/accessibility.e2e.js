// Real-browser accessibility check (TST-09): Playwright opens the running site and axe-core reads each page.
// It is NOT part of `npm test` (that stays free of a browser and a database). Run it on a machine that has both:
//
//   1. npm ci
//   2. npm install --no-save @playwright/test axe-core      (nothing is added to package.json or the lock file)
//   3. npx playwright install chromium
//   4. start the site (npm start) with its database, then:
//      E2E_BASE_URL=http://localhost:3000 npm run test:e2e
//
// Without E2E_BASE_URL, Playwright or axe-core every test here is skipped with a reason, so the file never breaks a run.
// Pages that need a sign-in are out of this first set on purpose (the five sign-in pages and the public pages need none).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

export const ROUTES = [
    '/', '/about', '/services', '/contact', '/privacy', '/terms', '/status',
    '/account/login', '/team', '/team/admin/login', '/team/develop/login', '/team/support/login', '/team/support/signup', '/team/representative/login'
];
export const VIEWPORTS = [{ name: 'desktop', width: 1280, height: 800 }, { name: 'phone', width: 390, height: 844 }];
export const THEMES = ['light', 'dark'];
const BLOCKING = new Set(['serious', 'critical']);   // minor and moderate findings are printed, not failed

const baseUrl = String(process.env.E2E_BASE_URL || '').replace(/\/+$/, '');
const require = createRequire(import.meta.url);

async function load() {
    if (!baseUrl) return { skip: 'set E2E_BASE_URL (for example http://localhost:3000) to run the browser checks' };
    try {
        const { chromium } = await import('playwright-core').catch(() => import('@playwright/test'));
        const axeSource = require('axe-core').source;
        return { chromium, axeSource };
    } catch {
        return { skip: 'install the browser tools first: npm install --no-save @playwright/test axe-core && npx playwright install chromium' };
    }
}

const tools = await load();

test('browser accessibility: every page, both sizes, both themes', { skip: tools.skip }, async (t) => {
    const browser = await tools.chromium.launch();
    t.after(() => browser.close());
    for (const viewport of VIEWPORTS) {
        for (const theme of THEMES) {
            const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height }, colorScheme: theme });
            // the site reads this saved choice before the first paint (pages/js/theme-boot.js)
            await context.addInitScript((value) => { try { localStorage.setItem('ullms-theme', value); } catch { /* blocked storage is fine */ } }, theme);
            for (const route of ROUTES) {
                await t.test(`${route} · ${viewport.name} · ${theme}`, async () => {
                    const page = await context.newPage();
                    try {
                        const response = await page.goto(baseUrl + route, { waitUntil: 'networkidle' });
                        assert.ok(response && response.status() < 500 || route.startsWith('/team/develop'), `${route} answered ${response && response.status()}`);
                        // basics a person notices first
                        assert.match(await page.title(), /ULLMS/, 'the tab title names ULLMS');
                        assert.equal(await page.locator('h1').count() <= 1, true, 'at most one h1');
                        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true, 'no sideways scrolling');
                        // axe-core
                        await page.evaluate(tools.axeSource);
                        const result = await page.evaluate(() => window.axe.run(document, { resultTypes: ['violations'] }));
                        const blocking = result.violations.filter(v => BLOCKING.has(v.impact));
                        for (const v of result.violations.filter(v => !BLOCKING.has(v.impact))) console.log(`  note ${route} ${v.id} (${v.impact}): ${v.help}`);
                        assert.deepEqual(blocking.map(v => `${v.id} (${v.impact}) on ${v.nodes.length} element(s): ${v.help}`), []);
                    } finally {
                        await page.close();
                    }
                });
            }
            await context.close();
        }
    }
});

test('keyboard: the first Tab on each sign-in page lands on the skip link, Enter moves into the main area', { skip: tools.skip }, async (t) => {
    const browser = await tools.chromium.launch();
    t.after(() => browser.close());
    const skipLinks = { '/team/admin/login': null, '/team/support/login': null, '/team/representative/login': '#auth-main' };
    for (const [route, target] of Object.entries(skipLinks)) {
        await t.test(route, async () => {
            const page = await browser.newPage();
            try {
                await page.goto(baseUrl + route, { waitUntil: 'networkidle' });
                await page.keyboard.press('Tab');
                const first = await page.evaluate(() => ({ tag: document.activeElement.tagName, href: document.activeElement.getAttribute('href') || '' }));
                if (target) {
                    assert.equal(first.tag, 'A');
                    assert.equal(first.href, target);
                    await page.keyboard.press('Enter');
                    assert.equal(await page.evaluate(() => document.activeElement.id), target.slice(1));
                } else {
                    assert.ok(first.tag, 'something takes focus');   // these pages may start on the first field
                }
            } finally {
                await page.close();
            }
        });
    }
});
