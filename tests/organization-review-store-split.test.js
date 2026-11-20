import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createOrganizationReviewStore } from '../lib/organization-review-store.js';
import { createPortalStore } from '../lib/portal-store.js';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const NAMES = ['getActiveDepartments', 'getSignupOrganizationOptions', 'getPendingOrganizationRequests', 'reviewOrganizationRequest'];

function setup({ pending = 1 } = {}) {
    const queries = [], clientQueries = [], memoCalls = [];
    let released = 0, idCounter = 0;
    const client = {
        async query(sql, params) {
            clientQueries.push({ sql: sql.trim().split(/\s+/).slice(0, 2).join(' '), params });
            if (/FROM portal_organization_requests\s+WHERE id/.test(sql)) {
                return pending ? { rows: [{ id: 1, university_name: 'Test University', faculty_name: 'Test Faculty', department_name: 'Test Department' }], rowCount: 1 } : { rows: [], rowCount: 0 };
            }
            if (/FROM portal_/.test(sql) && /SELECT id FROM/.test(sql)) return { rows: [{ id: ++idCounter }], rowCount: 1 };
            if (/INSERT INTO/.test(sql)) return { rows: [{ id: ++idCounter }], rowCount: 1 };
            return { rows: [], rowCount: 0 };
        },
        release() { released++; }
    };
    const pool = {
        async query(sql, params) { queries.push({ sql, params }); return { rows: [{ id: 1 }], rowCount: 1 }; },
        async connect() { return client; }
    };
    const store = createOrganizationReviewStore({
        getPool: () => pool,
        memo: async (key, seconds, load) => { memoCalls.push({ key, seconds }); return load(); },
        memoSeconds: 60
    });
    return { store, queries, clientQueries, memoCalls, released: () => released };
}

test('the factory returns exactly the four functions', () => {
    assert.deepEqual(Object.keys(setup().store).sort(), [...NAMES].sort());
});

test('active departments and sign-up choices are kept in memory for the handed-in time', async () => {
    const made = setup();
    assert.deepEqual(await made.store.getActiveDepartments(), [{ id: 1 }]);
    const options = await made.store.getSignupOrganizationOptions();
    assert.deepEqual(Object.keys(options), ['universities', 'faculties', 'departments', 'degreeCourses', 'degreeFieldNames', 'degreeCatalogue']);
    assert.deepEqual(made.memoCalls, [{ key: 'departments', seconds: 60 }, { key: 'signup-options', seconds: 60 }]);
    assert.equal(made.queries.length, 6, 'one for the departments and five for the options (the last two are the degree courses and the degree names students typed)');
});

test('pending requests are one query that counts the waiting students', async () => {
    const made = setup();
    assert.deepEqual(await made.store.getPendingOrganizationRequests(), [{ id: 1 }]);
    assert.match(made.queries[0].sql, /status = 'pending'/);
    assert.match(made.queries[0].sql, /student_count/);
});

test('an unknown or already reviewed request rolls back and returns false', async () => {
    const made = setup({ pending: 0 });
    assert.equal(await made.store.reviewOrganizationRequest(9, true, 'admin'), false);
    assert.deepEqual(made.clientQueries.map(q => q.sql), ['BEGIN', 'SELECT id,', 'ROLLBACK']);
    assert.equal(made.released(), 1);
});

test('rejecting records the decision without creating or moving anything', async () => {
    const made = setup();
    assert.equal(await made.store.reviewOrganizationRequest(1, false, 'admin'), true);
    const update = made.clientQueries.find(q => q.sql === 'UPDATE portal_organization_requests');
    assert.deepEqual(update.params, [1, 'rejected', null, null, null, 'admin']);
    assert.ok(!made.clientQueries.some(q => q.sql === 'UPDATE portal_users'));
    assert.equal(made.clientQueries.at(-1).sql, 'COMMIT');
    assert.equal(made.released(), 1);
});

test('approving moves the waiting students and records the result in one transaction', async () => {
    const made = setup();
    assert.equal(await made.store.reviewOrganizationRequest(1, true, 'admin'), true);
    assert.ok(made.clientQueries.some(q => q.sql === 'UPDATE portal_users'));
    const update = made.clientQueries.find(q => q.sql === 'UPDATE portal_organization_requests');
    assert.equal(update.params[1], 'approved');
    assert.equal(update.params[5], 'admin');
    assert.equal(made.clientQueries[0].sql, 'BEGIN');
    assert.equal(made.clientQueries.at(-1).sql, 'COMMIT');
});

test('the real store still offers all four', () => {
    const store = createPortalStore({ PoolClass: class { } });
    for (const name of NAMES) assert.equal(typeof store[name], 'function', name);
});

test('the store no longer defines them and stays under its lowered limit', () => {
    const store = read('lib/portal-store.js');
    assert.match(store, /from '\.\/organization-review-store\.js'/);
    for (const name of [...NAMES, 'loadActiveDepartments', 'loadSignupOrganizationOptions']) assert.doesNotMatch(store, new RegExp('function ' + name + '\\b'), name);
    const baseline = JSON.parse(read('tests/file-size-baseline.json'));
    const lines = store.split('\n').length - (store.endsWith('\n') ? 1 : 0);
    assert.ok(lines <= (baseline['lib/portal-store.js'] ?? 800));
    assert.ok((baseline['lib/portal-store.js'] ?? 800) < 1132);
});
