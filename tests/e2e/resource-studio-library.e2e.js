import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { renderLinksPage } from '../../lib/admin-links-page.js';

const repo = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..');
let chromium;
let skipReason = false;
try {
    ({ chromium } = await import('playwright-core').catch(() => import('@playwright/test')));
} catch {
    skipReason = 'Install Playwright and Chromium to run the browser interaction checks.';
}

function libraryHtml(query) {
    const page = Number(query.resourcePage) || 1;
    const status = ['all', 'active', 'inactive', 'broken-only', 'reported', 'duplicate', 'cross-university'].includes(query.resourceStatus)
        ? query.resourceStatus : 'all';
    const resources = Array.from({ length: 25 }, (_, index) => ({
        id: 100 + index, category: 'pastPaper', semester: 2, subject_title: `Fixture resource ${index + 1}`,
        description: `Safe local fixture description ${index + 1}`, created_at: '2026-01-01T08:00:00.000Z', up: 3, down: 1, link_type: 'default', link_label: 'Fixture source',
        link_url: `https://example.test/resource-${index + 1}`, active: true, visible_to_all_departments: false,
        admin_only: false,
        department_ids: index === 0 ? [] : [7],
        department_names: index === 0 ? [] : ['North University → Science → Computing'],
        scope_names: index === 0 ? ['Degree course · BSc Computing', 'Degree course · BSc Engineering'] : [],
        degree_course_ids: index === 0 ? [41, 42] : [], report_count: 0, link_status: 'ok', opens: index + 1
    }));
    let html = renderLinksPage({
        studio: true, resources, departments: [], pickableCourses: [], categories: [{ slug: 'pastPaper', label: 'Past papers' }],
        base: '/team/resource-studio/library',
        filters: { search: query.resourceSearch || '', visibility: 'all', status, cover: 'all', category: '', batch: '', sort: 'newest',
            page, pageSize: 25, total: 50, pageCount: 2, semester: '',
            audience: { level: '', university: '', faculty: '', department: '', course: '', facultyOptions: [], departmentOptions: [], courseOptions: [], manyUniversities: false } }
    });
    html = html
        .replace('<link href="/css/library-cards.css"', '<link href="/css/resource-studio.css" rel="stylesheet"><link href="/css/resource-studio-library.css" rel="stylesheet"><script type="module" src="/js/resource-studio.js"></script><link href="/css/library-cards.css"')
        .replace('<body>', '<body class="rs-studio-shell">')
        .replace('class="admin-container admin-settings-container"', 'class="rs-library admin-container admin-settings-container"');
    return html;
}

test('Resource Studio Library Inspector interactions preserve page state and browse long Academic access lists', { skip: skipReason }, async t => {
    const placements = Array.from({ length: 21 }, (_, index) => ({
        id: String(index + 1), university: index % 2 ? 'South University' : 'North University',
        faculty: 'Science', department: 'Computing', degree: 'BSc Computing', degreeId: String(90 + index),
        studyYear: 2, semester: 1, subject: `Module ${index + 1}`, moduleCode: `NET${index + 1}`,
        lecturer: `Lecturer ${index + 1}`, curriculum: 'Core'
    }));
    const app = express();
    app.use(express.static(path.join(repo, 'pages')));
    app.get('/team/resource-studio/library', (req, res) => res.send(libraryHtml(req.query)));
    app.get('/team/admin/api/notifications', (_req, res) => res.json({ total: 0, unread: 0, tasks: [], items: [] }));
    app.get('/team/admin/api/navigation-counts', (_req, res) => res.json({}));
    app.get('/team/admin/api/resource-studio/resources/:id/placements', (req, res) => {
        const q = String(req.query.q || '').toLocaleLowerCase();
        const matching = placements.filter(item => !q || [item.university, item.degree, item.lecturer].some(value => value.toLocaleLowerCase().includes(q)));
        const page = Math.min(Number(req.query.page) || 1, Math.max(1, Math.ceil(matching.length / 5)));
        res.setHeader('Cache-Control', 'no-store');
        res.json({ items: matching.slice((page - 1) * 5, page * 5), total: matching.length, page, pageSize: 5, pageCount: Math.max(1, Math.ceil(matching.length / 5)) });
    });
    const server = app.listen(0, '127.0.0.1');
    t.after(() => server.close());
    await new Promise(resolve => server.once('listening', resolve));
    const browser = await chromium.launch();
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 1366, height: 900 } });
    await page.goto(`http://127.0.0.1:${server.address().port}/team/resource-studio/library?resourcePage=2`);
    const firstRow = page.locator('.am-link-row').first();
    assert.equal(await firstRow.locator('.rs-description-inline').count(), 0, 'the long description is not repeated in the compact list row');
    assert.equal(await firstRow.locator('.rs-row-context').count(), 0, 'the redundant category/period/platform context string is removed');
    assert.equal(await firstRow.locator('.rs-link-title').innerText(), 'Fixture source', 'the link title replaces the description line');
    const titleLine = firstRow.locator('.rs-title-line');
    const titleBox = await titleLine.locator('.rs-inspector-open').boundingBox();
    const infoBox = await titleLine.locator('.rs-metadata-info').boundingBox();
    assert.ok(infoBox.x > titleBox.x && infoBox.y <= titleBox.y + titleBox.height, 'the info control stays alongside the resource title');
    assert.ok(Math.abs((infoBox.y + infoBox.height / 2) - (titleBox.y + titleBox.height / 2)) <= 5, 'the info icon is visually centered against the title');
    assert.ok(infoBox.x - (titleBox.x + titleBox.width) <= 8, 'the info control stays immediately beside the title rather than at the far edge of the row');
    for (const selector of ['.rs-category', '.rs-period', '.rs-platform', '.rs-date', '.rs-clicks', '.rs-rating']) {
        assert.equal(await firstRow.locator(selector).isVisible(), true, `${selector} is visible in the Library row`);
    }
    assert.match(await firstRow.locator('.rs-category').innerText(), /PP/);
    assert.match(await firstRow.locator('.rs-period').innerText(), /2/);
    assert.match(await firstRow.locator('.rs-date').innerText(), /1 Jan 2026/);
    assert.match(await firstRow.locator('.rs-rating').innerText(), /3/);
    assert.match(await firstRow.locator('.rs-rating').innerText(), /1/);
    assert.equal(await firstRow.locator('.rs-visibility-count').innerText(), '×2');
    assert.equal(await firstRow.locator('.rs-access-count').count(), 0);
    assert.match(await firstRow.locator('.rs-visibility-icon').getAttribute('title'), /2 degree programmes selected/);
    const trigger = page.locator('.rs-inspector-open').last();
    await trigger.scrollIntoViewIfNeeded();
    const before = await page.evaluate(() => window.scrollY);
    const activeResource = await trigger.getAttribute('data-resource');
    await trigger.click();
    await page.locator('#link-drawer.is-open').waitFor();
    assert.equal(await page.locator('body').evaluate(node => node.classList.contains('am-drawer-lock')), true);
    await page.locator('[data-placement-list] li').first().waitFor();
    const grantCards = page.locator('[data-access-grant-cards] .rs-inspector-grant-card');
    assert.ok(await grantCards.count() > 0, 'academic access grants render as individual visible cards');
    assert.match(await page.locator('[data-access-grant-count]').innerText(), /segment/);
    const grantGrid = page.locator('[data-access-grant-cards]');
    const gridBox = await grantGrid.boundingBox();
    const firstGrantBox = await grantCards.first().boundingBox();
    assert.ok(firstGrantBox.width >= gridBox.width - 2, 'each access segment card spans the full available drawer width');
    assert.equal(await page.locator('details.rs-inspector-grants').count(), 0, 'access grants are not hidden in a collapsed disclosure');
    assert.match(await page.locator('[data-placement-list]').innerText(), /degree #90/);
    await page.locator('[data-placement-next]').click();
    await page.getByText('2 / 5 · 21 placements').waitFor();
    await page.locator('[data-placement-search]').fill('Lecturer 17');
    await page.waitForFunction(() => document.querySelector('[data-placement-list]')?.textContent.includes('Lecturer 17'));
    assert.match(await page.locator('[data-placement-list]').innerText(), /North University/);
    assert.match(await page.locator('[data-placement-list]').innerText(), /degree #106/);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('#link-drawer')?.classList.contains('is-open'));
    assert.equal(await page.locator('body').evaluate(node => node.classList.contains('am-drawer-lock')), false);
    assert.ok(Math.abs(await page.evaluate(() => window.scrollY) - before) < 2, 'Escape restores the exact list scroll');
    assert.equal(await page.evaluate(id => document.activeElement?.dataset.resource === id, activeResource), true);

    await trigger.click();
    await page.locator('#link-drawer.is-open').waitFor();
    await page.locator('[data-drawer-backdrop="link-drawer"]').click({ position: { x: 10, y: 10 } });
    await page.waitForFunction(() => !document.querySelector('#link-drawer')?.classList.contains('is-open'));
    assert.equal(await page.locator('body').evaluate(node => node.classList.contains('am-drawer-lock')), false);
    assert.ok(Math.abs(await page.evaluate(() => window.scrollY) - before) < 2, 'backdrop close restores the exact list scroll');
    assert.equal(await page.evaluate(() => window.location.search), '?resourcePage=2');
    assert.equal(await page.evaluate(id => document.activeElement?.dataset.resource === id, activeResource), true);

    await page.locator('[data-bulk-row]').first().check();
    assert.equal(await page.locator('[data-bulk-bar]').evaluate(node => node.classList.contains('is-visible')), true);
    assert.match(await page.locator('[data-bulk-count]').innerText(), /1 selected/);
    const reported = page.getByRole('link', { name: 'Reported', exact: true });
    assert.match(await reported.getAttribute('href'), /resourceStatus=reported/);
    await reported.click();
    await page.waitForURL(/resourceStatus=reported/);
    assert.equal(await page.locator('.am-chip-link[aria-current="true"]').innerText(), 'Reported');
    for (const width of [1366, 768, 390]) {
        await page.setViewportSize({ width, height: 844 });
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `no horizontal overflow at ${width}px`);
    }
    await page.locator('.rs-inspector-open').first().click();
    await page.locator('#link-drawer.is-open').waitFor();
    assert.ok(await page.locator('#link-drawer').evaluate(node => node.getBoundingClientRect().width <= window.innerWidth + 1), 'Inspector fits the phone viewport');
});
