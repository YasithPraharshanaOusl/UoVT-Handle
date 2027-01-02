import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { fileURLToPath } from 'node:url';
import { composerPage } from '../../lib/studio-create.js';

const { chromium } = await import('playwright-core').catch(() => import('@playwright/test')).catch(() => ({}));

test(
    'Studio drawer preserves selection, periods and covers across draft recovery',
    {
        skip: !chromium && 'Install Playwright and Chromium for browser checks.'
    },
    async (t) => {
        const app = express();
        const units = ['North University', 'South University'];
        const nodes = units.flatMap((name, index) => {
            const i = index + 1;
            return [
                { key: 'u:' + i, name, parent: '' },
                { key: 'f:' + i, name: 'Science', parent: 'u:' + i },
                { key: 'd:' + i, name: 'Computing', parent: 'f:' + i },
                { key: 'c:' + i, name: 'BSc IT', parent: 'd:' + i, count: 8, term: 'Semester' }
            ];
        });
        const writes = [];
        app.use(express.json());
        app.use(express.static(fileURLToPath(new URL('../../pages/', import.meta.url))));
        app.get('/team/admin/api/notifications', (req, res) => res.json({ total: 0 }));
        app.get('/team/resource-studio/create', (req, res) =>
            res.send(
                composerPage({
                    nodes,
                    placements: true,
                    lecturers: [],
                    categories: [{ slug: 'video', label: 'Lecture videos' }],
                    by: 'studio-test',
                    pictures: [{ value: '/subject-images/studio-water.webp', label: 'Fluid mechanics' }]
                })
            )
        );
        app.post('/team/resource-studio/create', (req, res) => {
            if (req.body.action === 'check-link') return res.json({ duplicate: null });
            writes.push(req.body);
            res.json({ saved: true, id: 19 });
        });
        const server = app.listen(0, '127.0.0.1');
        t.after(() => server.close());
        await new Promise((resolve) => server.once('listening', resolve));
        const browser = await chromium.launch();
        t.after(() => browser.close());
        for (const width of [1518, 390]) {
            const page = await browser.newPage({ viewport: { width, height: 850 } });
            page.setDefaultTimeout(5000);
            const click = (name) => page.getByRole('button', { name, exact: true }).click();
            const fits = async () =>
                assert.ok(
                    await page.evaluate(
                        () =>
                            document.documentElement.scrollWidth <= innerWidth &&
                            [...document.querySelectorAll('dialog[open] .dbody')].every(
                                (el) => el.scrollWidth <= el.clientWidth
                            )
                    )
                );
            await page.goto('http://127.0.0.1:' + server.address().port + '/team/resource-studio/create');
            await page.fill('#url', 'https://youtu.be/AbCd1234567');
            await page.fill('#title', 'Fluid Mechanics');
            assert.equal(await page.inputValue('#label'), 'Watch lecture');
            await click('Change cover');
            await fits();
            await click('Fluid mechanics');
            await click('Manage access');
            await page.fill('#findAccess', 'BSc IT');
            await page.check('input[value="c:1"]');
            await page.check('input[value="c:2"]');
            await page.fill('#findAccess', '');
            assert.equal(await page.locator('#tree :indeterminate').count(), 2);
            await fits();
            await click('Set placements');
            await page.selectOption('#placement-1-period', '3');
            await page.selectOption('#planCampus', 'u:2');
            assert.equal(await page.locator('.placement').count(), 1);
            await fits();
            await click('Review changes');
            await click('Apply access');
            await click('Manage access');
            await click('Clear selection');
            await click('Cancel');
            assert.equal(await page.locator('.destination').count(), 2);
            await click('Hidden');
            await click('Save draft');
            await click('Start blank');
            await click('Restore draft');
            await page.selectOption('#previewCampus', '1');
            assert.match(await page.innerText('#studentCard'), /SU · Sem 3/);
            await fits();
            await click('Review & add');
            await click('Add to Library');
            await page.getByText('Resource added', { exact: true }).waitFor();
            assert.deepEqual(
                writes.at(-1).rows.map((r) => [r.key, r.period]),
                [
                    ['c:1', 1],
                    ['c:2', 3]
                ]
            );
            assert.equal(writes.at(-1).image, '/subject-images/studio-water.webp');
            assert.equal(writes.at(-1).hidden, true);
            await page.close();
        }
        assert.equal(writes.length, 2);
    }
);
