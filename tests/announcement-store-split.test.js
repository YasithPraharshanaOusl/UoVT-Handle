import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createAnnouncementStore } from '../lib/announcement-store.js';
import { createPortalStore } from '../lib/portal-store.js';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');

const NAMES = ['getStudentAnnouncements', 'markAnnouncementsRead', 'getAdminAnnouncements', 'createAnnouncement', 'updateAnnouncement', 'deleteAnnouncement', 'setAnnouncementActive',
    'dismissAnnouncement', 'getAnnouncementSettings', 'saveAnnouncementSettings', 'purgeOldAnnouncements', 'getStudentPins', 'pinStudentResource', 'unpinStudentResource'];

function setup(...results) {
    const queries = [];
    let schema = 0;
    const housekeeping = [];
    // The automatic clean-up (read the setting, delete old rows) runs by itself now and then; it is checked in its own tests below.
    const pool = {
        async query(sql, params) {
            if (/FROM portal_system_settings WHERE setting_key|DELETE FROM portal_announcements\s+WHERE keep_forever/.test(sql)) { housekeeping.push({ sql, params }); return { rows: [], rowCount: 0 }; }
            queries.push({ sql, params });
            return results.shift() || { rows: [], rowCount: 0 };
        }
    };
    return { store: createAnnouncementStore({ getPool: () => pool, ensurePlatformSchema: async () => { schema++; } }), queries, housekeeping, schema: () => schema };
}

test('the factory returns the eight functions', () => {
    const { store } = setup();
    assert.deepEqual(Object.keys(store).sort(), [...NAMES].sort());
});

test('a student sees only active, started, not expired and not dismissed announcements, newest first, at most 10', async () => {
    const { store, queries, schema } = setup({ rows: [{ id: 1 }] });
    assert.deepEqual(await store.getStudentAnnouncements('sam'), [{ id: 1 }]);
    const sql = queries[0].sql;
    assert.match(sql, /active = TRUE/);
    assert.match(sql, /starts_at <= NOW\(\)/);
    assert.match(sql, /expires_at IS NULL OR announcement\.expires_at > NOW\(\)/);
    assert.match(sql, /NOT EXISTS/);
    assert.match(sql, /LIMIT 10/);
    assert.deepEqual(queries[0].params, ['sam']);
    assert.ok(schema() >= 1);
});

test('the admin list can hide inactive ones and always stops at 1,000', async () => {
    const all = setup(); await all.store.getAdminAnnouncements();
    const live = setup(); await live.store.getAdminAnnouncements({ includeInactive: false });
    assert.doesNotMatch(all.queries[0].sql, /WHERE active = TRUE/);
    assert.match(live.queries[0].sql, /WHERE active = TRUE/);
    assert.match(all.queries[0].sql, /LIMIT 1000/);
});

test('a new announcement is trimmed and cut to 160 and 2,000 characters, with info as the default', async () => {
    const { store, queries } = setup({ rows: [{ id: 7 }] });
    const saved = await store.createAnnouncement({ title: '  ' + 'T'.repeat(300), message: 'M'.repeat(3000) });
    assert.equal(saved.id, 7);
    const [severity, title, message, expiresAt, createdBy] = queries[0].params;
    assert.equal(severity, 'info');
    assert.equal(title.length, 160);
    assert.equal(message.length, 2000);
    assert.equal(expiresAt, null);
    assert.equal(createdBy, null);
});

test('switching one on or off and dismissing return the row, or null when nothing matched', async () => {
    const made = setup({ rows: [{ id: 3, active: false }] }, { rows: [] }, { rows: [{ announcement_id: 3 }] }, { rows: [] });
    assert.deepEqual(await made.store.setAnnouncementActive(3, false), { id: 3, active: false });
    assert.equal(await made.store.setAnnouncementActive(99, true), null);
    assert.deepEqual(await made.store.dismissAnnouncement(3, 'sam'), { announcement_id: 3 });
    assert.match(made.queries[2].sql, /WHERE id = \$1 AND active = TRUE/);
    assert.equal(await made.store.dismissAnnouncement(99, 'sam'), null);
});

test('pins: the list is five at most, a pin is refused at five, and an unpin returns the row or null', async () => {
    const made = setup({ rows: [{ resource_id: 1 }] }, { rows: [] }, { rows: [{ resource_id: 4 }] }, { rows: [] });
    assert.equal((await made.store.getStudentPins('sam', 2)).length, 1);
    assert.match(made.queries[0].sql, /LIMIT 5/);
    assert.deepEqual(made.queries[0].params, ['sam', 2, null], 'user, department, degree course (empty)');
    assert.equal(await made.store.pinStudentResource('sam', 9, 2), null);
    assert.match(made.queries[1].sql, /capacity\.total < 5/);
    assert.deepEqual(made.queries[1].params, ['sam', 9, 2, null]);
    assert.deepEqual(await made.store.unpinStudentResource('sam', 4), { resource_id: 4 });
    assert.equal(await made.store.unpinStudentResource('sam', 5), null);
});

test('the real store still offers all eight', () => {
    const store = createPortalStore({ PoolClass: class { } });
    for (const name of NAMES) assert.equal(typeof store[name], 'function', name);
});

test('the store no longer defines them and stays under its lowered limit', () => {
    const store = read('lib/portal-store.js');
    assert.match(store, /from '\.\/announcement-store\.js'/);
    for (const name of NAMES) assert.doesNotMatch(store, new RegExp('function ' + name + '\\b'), name);
    const baseline = JSON.parse(read('tests/file-size-baseline.json'));
    const lines = store.split('\n').length - (store.endsWith('\n') ? 1 : 0);
    assert.ok(lines <= (baseline['lib/portal-store.js'] ?? 800));
    assert.ok((baseline['lib/portal-store.js'] ?? 800) < 3111);
});

test('the clean-up setting defaults to 180 days and never goes above 180', async () => {
    const fresh = createAnnouncementStore({ getPool: () => ({ query: async () => ({ rows: [] }) }), ensurePlatformSchema: async () => {} });
    assert.deepEqual(await fresh.getAnnouncementSettings(), { autoDeleteDays: 180 });
    const big = createAnnouncementStore({ getPool: () => ({ query: async () => ({ rows: [{ setting_value: '9999' }] }) }), ensurePlatformSchema: async () => {} });
    assert.deepEqual(await big.getAnnouncementSettings(), { autoDeleteDays: 180 });
    const short = createAnnouncementStore({ getPool: () => ({ query: async () => ({ rows: [{ setting_value: '30' }] }) }), ensurePlatformSchema: async () => {} });
    assert.deepEqual(await short.getAnnouncementSettings(), { autoDeleteDays: 30 });
});

test('saving the clean-up setting accepts 1 to 180 days and refuses everything else without writing', async () => {
    for (const bad of [0, 181, 'x', '', -5, 12.5 * 100]) {
        const { store, queries } = setup();
        assert.equal(await store.saveAnnouncementSettings({ autoDeleteDays: bad }), null, String(bad));
        assert.equal(queries.length, 0);
    }
    const { store, queries } = setup();
    assert.deepEqual(await store.saveAnnouncementSettings({ autoDeleteDays: '45' }, 'admin'), { autoDeleteDays: 45 });
    assert.deepEqual(queries[0].params, ['announcement_auto_delete_days', '45', 'admin']);
});

test('the clean-up deletes only announcements that are older than the chosen days and not kept permanently', async () => {
    const calls = [];
    const pool = { async query(sql, params) { calls.push({ sql, params }); return /DELETE/.test(sql) ? { rowCount: 3, rows: [] } : { rows: [{ setting_value: '60' }] }; } };
    const store = createAnnouncementStore({ getPool: () => pool, ensurePlatformSchema: async () => {} });
    assert.equal(await store.purgeOldAnnouncements(), 3);
    const del = calls.find(call => /DELETE/.test(call.sql));
    assert.match(del.sql, /keep_forever = FALSE/);
    assert.match(del.sql, /GREATEST\(created_at, starts_at\) < NOW\(\) - \(\$1::INT \* INTERVAL '1 day'\)/);
    assert.deepEqual(del.params, [60]);
});

test('an announcement can be edited with the permanent flag, and deleted; a missing one gives null / false', async () => {
    const edited = setup({ rows: [{ id: 4 }] }, { rows: [] }, { rowCount: 1, rows: [{ id: 4 }] }, { rowCount: 0, rows: [] });
    assert.deepEqual(await edited.store.updateAnnouncement(4, { title: ' T ', message: 'M', severity: 'warning', keepForever: true }), { id: 4 });
    assert.deepEqual(edited.queries[0].params.slice(0, 6), [4, 'warning', 'T', 'M', null, true]);
    assert.equal(await edited.store.updateAnnouncement(99, { title: 'a', message: 'b' }), null);
    assert.equal(await edited.store.deleteAnnouncement(4), true);
    assert.equal(await edited.store.deleteAnnouncement(99), false);
});

test('reading the lists runs the clean-up at most once every ten minutes', async () => {
    const { store, housekeeping } = setup();
    await store.getAdminAnnouncements(); await store.getStudentAnnouncements('sam'); await store.getAdminAnnouncements();
    assert.equal(housekeeping.filter(call => /FROM portal_system_settings/.test(call.sql)).length, 1);
});
