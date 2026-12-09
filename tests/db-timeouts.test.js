// Tests for: database query timeout (SPD-11, first part).
// Run with:  npm test      (no database needed)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dbTimeouts } from '../lib/db-timeouts.js';

test('default: 15 s query limit, 10 s to get a connection, 10 s idle', () => {
    assert.deepEqual(dbTimeouts({}), { query_timeout: 15000, connectionTimeoutMillis: 10000, idleTimeoutMillis: 10000 });
});

test('DB_QUERY_TIMEOUT_MS is honoured and kept between 1 s and 120 s; rubbish falls back to the default', () => {
    assert.equal(dbTimeouts({ DB_QUERY_TIMEOUT_MS: '5000' }).query_timeout, 5000);
    assert.equal(dbTimeouts({ DB_QUERY_TIMEOUT_MS: '10' }).query_timeout, 1000);
    assert.equal(dbTimeouts({ DB_QUERY_TIMEOUT_MS: '9999999' }).query_timeout, 120000);
    for (const bad of ['abc', '', '-5', '0', 'NaN']) assert.equal(dbTimeouts({ DB_QUERY_TIMEOUT_MS: bad }).query_timeout, 15000, bad);
});

test('no server side start-up parameter that a transaction pooler could refuse', () => {
    assert.ok(!('statement_timeout' in dbTimeouts({})));
});

test('the pool uses the helper, and the setting is listed in the config help', async () => {
    const store = await readFile(new URL('../database/engines/postgres.js', import.meta.url), 'utf8');
    assert.match(store, /\.\.\.dbTimeouts\(/);
    assert.doesNotMatch(store, /connectionTimeoutMillis: 10000/, 'timeouts live in one place');
    const config = await readFile(new URL('../lib/config.js', import.meta.url), 'utf8');
    assert.match(config, /DB_QUERY_TIMEOUT_MS/);
});
