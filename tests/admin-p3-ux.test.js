import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mysqlOverrides } from '../lib/mysql-queries.js';
import { createTranslatorStore } from '../lib/translator-store.js';
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

test('MySQL signup series accepts only bounded ranges and fills missing days', async () => {
    for (const [input, expected] of [[6, 7], [29, 30], [89, 90], ['1; DELETE', 14]]) {
        const calls = [];
        const result = await mysqlOverrides['signups-by-day']({ run: async (...args) => { calls.push(args); return { rows: [] }; } }, [input]);
        assert.equal(result.rows.length, expected);
        assert.ok(result.rows.every(row => row.user_count === 0));
        assert.match(calls[0][0], new RegExp('INTERVAL ' + (expected - 1) + ' DAY'));
    }
});
test('translator workload excludes published/submitted and closed batches from actionable and overdue', async () => {
    const queries = [];
    const store = createTranslatorStore({
        ensurePlatformSchema: async () => {},
        getPool: () => ({ query: async sql => {
            queries.push(sql);
            if (sql.includes('FROM portal_translators')) return { rows: [{ id: 1 }, { id: 2 }] };
            if (sql.includes('FROM portal_translation_work')) return { rows: [{ translator_id: 1, actionable_count: 3, overdue_count: 1 }] };
            return { rows: [] };
        } })
    });
    const rows = await store.listTranslators();
    assert.equal(rows[0].work.overdue_count, 1);
    assert.equal(rows[1].work.overdue_count, 0);
    assert.match(queries[2], /batch.status = 'open' AND work.status IN \('assigned','in_progress','changes_requested'\) AND batch.due_date < CURRENT_DATE/);
});
test('audience presets require explicit apply, validate selected IDs against the current form, and never submit', () => {
    const source = read('pages/js/admin-resource-audience-presets.js');
    assert.match(source, /#resourceForm/);
    assert.match(source, /data-preset-delete/);
    assert.match(source, /some\(id => !available.has\(id\)\)/);
    assert.doesNotMatch(source, /if \(presetSelect.value\) applyPreset/);
    assert.doesNotMatch(source, /\.submit\(|fetch\(/);
});
test('calendar month controls stay in the existing save form and avoid auto-preview requests', () => {
    const page = read('pages/team/admin/special-days.jsx');
    const script = read('pages/js/special-day-admin.js');
    assert.match(page, /id="sd-months"/);
    assert.match(script, /row.hidden = !matches/);
    assert.doesNotMatch(script, /fetch\(|window.open\(/);
    assert.match(read('pages/css/admin-priority.css'), /prefers-reduced-motion: no-preference/);
});
