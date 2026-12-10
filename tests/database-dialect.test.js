// Tests for: the PostgreSQL -> MySQL / MariaDB statement translator in database/dialect (tokenizer, rewrites, parameter binding).
// UNIT tests: no database server is used. They check the TEXT the translator produces. That this text really runs, and gives the same answers as
// PostgreSQL, is checked by tests/real-database.test.js and tests/support-chat-database.test.js on real servers (ULLMS_TEST_SERVERS).
import test from 'node:test';
import assert from 'node:assert/strict';
import { tokenize } from '../database/dialect/tokenizer.js';
import { compileMysql } from '../database/dialect/mysql-translator.js';
import { bind } from '../database/dialect/mysql-bind.js';
import { UnsupportedSqlError } from '../database/dialect/sql-tokens.js';
import { mustQuote } from '../database/dialect/mysql-reserved.js';

/** The MySQL text of a PostgreSQL statement with its values filled in. */
const mysql = (sql, params = []) => bind(compileMysql(sql).main, params, {});

test('tokenizer: text in quotes and comments is never mistaken for SQL words or parameters', () => {
    const tokens = tokenize("SELECT 'it''s $1 -- not a comment', x /* $2 */ FROM t -- $3\nWHERE a = $1");
    const kinds = tokens.filter(token => token.t !== 'ws').map(token => token.t);
    assert.ok(kinds.includes('string') && kinds.includes('comment') && kinds.includes('param'));
    assert.equal(tokens.filter(token => token.t === 'param').length, 1, 'only the real $1 is a parameter');
    assert.equal(tokens.map(token => token.v).join(''), "SELECT 'it''s $1 -- not a comment', x /* $2 */ FROM t -- $3\nWHERE a = $1", 'nothing is lost or changed');
});

test('parameters: $n become values in the right places, repeated and out of order', () => {
    assert.equal(mysql('SELECT * FROM t WHERE a = $2 AND b = $1 AND c = $2', ['x', 5]), "SELECT * FROM t WHERE a = 5 AND b = 'x' AND c = 5");
    assert.equal(mysql("SELECT '$1', $1 FROM t", ['v']), "SELECT '$1', 'v' FROM t", 'a $1 inside a string stays text');
});

test('values: quotes, backslashes, null, booleans, dates and objects are written safely', () => {
    assert.equal(mysql('SELECT $1', ["O'Brien \\ \"x\""]), "SELECT 'O\\'Brien \\\\ \\\"x\\\"'");
    assert.equal(mysql('SELECT $1, $2', [null, undefined]), 'SELECT NULL, NULL');
    assert.equal(mysql('SELECT $1, $2', [true, false]), 'SELECT true, false');
    assert.equal(mysql('SELECT $1', [new Date('2026-12-01T10:00:00Z')]), "SELECT '2026-12-01 10:00:00.000'", 'dates are written in UTC');
    assert.equal(mysql('SELECT $1', [{ k: 1 }]), "SELECT '{\\\"k\\\":1}'", 'objects and arrays become JSON text');
    assert.equal(mysql('SELECT $1', [10n]), "SELECT '10'");
});

test('names: the public. prefix goes, quoted names become backticks, MySQL-only words are quoted', () => {
    assert.equal(mysql('SELECT * FROM public.portal_users AS u WHERE u.username = $1', ['a']), "SELECT * FROM portal_users AS u WHERE u.username = 'a'");
    assert.equal(mysql('SELECT "Quoted" FROM t'), 'SELECT `Quoted` FROM t');
    assert.equal(mysql('SELECT change, rows, before FROM t'), 'SELECT `change`, `rows`, `before` FROM t');
    assert.equal(mustQuote('CHANGE', false), true);
    assert.equal(mustQuote('USERNAME', false), false);
});

test('operators and functions: ILIKE, casts, FILTER, GREATEST, intervals, NULLS LAST, ANY(list) are rewritten', () => {
    assert.equal(mysql('SELECT * FROM t WHERE n ILIKE $1', ['%a%']), "SELECT * FROM t WHERE n LIKE '%a%'");
    assert.equal(mysql('SELECT x::TEXT, y::INT FROM t'), 'SELECT CAST(x AS CHAR), CAST(y AS SIGNED) FROM t');
    assert.equal(mysql('SELECT COUNT(*) FILTER (WHERE active)::INT AS n FROM t'), 'SELECT CAST(COUNT(CASE WHEN active THEN 1 END) AS SIGNED) AS n FROM t');
    assert.equal(mysql('SELECT GREATEST(a, b) FROM t'), 'SELECT COALESCE(GREATEST(a, b), a, b) FROM t', 'PostgreSQL ignores a NULL argument, MySQL does not');
    assert.equal(mysql("SELECT now() - INTERVAL '1 day' FROM t"), 'SELECT now() - INTERVAL 1 DAY FROM t');
    assert.equal(mysql('SELECT a FROM t ORDER BY a NULLS LAST'), 'SELECT a FROM t ORDER BY (a IS NULL), a ASC');
    assert.equal(mysql('SELECT x FROM t WHERE y = ANY($1)', [[1, 2]]), 'SELECT x FROM t WHERE y IN (1, 2)');
    assert.match(mysql('SELECT x FROM t WHERE y = ANY($1)', [[]]), /IN \(NULL\)/, 'an empty list matches nothing');
});

test('arrays and JSON: ARRAY_AGG is marked for the driver, jsonb_build_object becomes JSON_OBJECT', () => {
    const compiled = compileMysql('SELECT ARRAY_AGG(id ORDER BY id) AS ids FROM t');
    assert.equal(compiled.arrays, true, 'the result is turned into a JS array after the query');
    assert.match(bind(compiled.main), /GROUP_CONCAT\(JSON_QUOTE\(CAST\(id AS CHAR\)\) ORDER BY id/);
    assert.equal(compileMysql('SELECT 1').arrays, false);
    assert.equal(mysql("SELECT jsonb_build_object('a', 1)"), "SELECT JSON_OBJECT('a', 1)");
});

test('INSERT: ON CONFLICT DO NOTHING / DO UPDATE become INSERT IGNORE / ON DUPLICATE KEY UPDATE', () => {
    const ignore = compileMysql('INSERT INTO t (a) VALUES ($1) ON CONFLICT DO NOTHING');
    assert.equal(ignore.ignore, true);
    assert.equal(bind(ignore.main, [1]), 'INSERT IGNORE INTO `t`(`a`) VALUES (1)');
    const upsert = compileMysql('INSERT INTO t (a, b) VALUES ($1, $2) ON CONFLICT (a) DO UPDATE SET b = EXCLUDED.b');
    assert.equal(upsert.upsert, true);
    assert.match(bind(upsert.main, [1, 2], { autoIdAssign: '' }), /^INSERT INTO `t`\(`a`, `b`\) VALUES \(1, 2\) ON DUPLICATE KEY UPDATE b = VALUES \(b\)/);
});

test('RETURNING is planned, not sent: the statement itself has no RETURNING', () => {
    const update = compileMysql('UPDATE t SET a = NOW() WHERE id = $1 RETURNING id, a');
    assert.equal(update.kind, 'update');
    assert.ok(update.ret && update.ret.type === 'update' && update.ret.table === 't');
    assert.ok(!update.main.some(part => typeof part === 'string' && /RETURNING/i.test(part)));
    const insert = compileMysql('INSERT INTO t (a) VALUES ($1) RETURNING id');
    assert.ok(insert.ret, 'INSERT ... RETURNING is planned too');
});

test('transactions and locks: BEGIN, SAVEPOINT and the advisory lock have MySQL forms', () => {
    assert.deepEqual(compileMysql('BEGIN').main, ['START TRANSACTION']);
    assert.deepEqual(compileMysql('COMMIT').main, ['COMMIT']);
    assert.equal(compileMysql('SAVEPOINT sp1').action, 'savepoint');
    assert.equal(compileMysql('SAVEPOINT sp1').main[0], 'SAVEPOINT `sp1`');
    assert.equal(compileMysql('ROLLBACK TO SAVEPOINT sp1').main[0], 'ROLLBACK TO SAVEPOINT `sp1`');
    const lock = compileMysql("SELECT pg_advisory_xact_lock(hashtext('ullms-schema'))");
    assert.equal(lock.kind, 'lock');
    assert.equal(lock.name, 'ullms-schema');
    assert.equal(compileMysql('   ').kind, 'noop');
});

test('FOR UPDATE stays, FOR SHARE becomes LOCK IN SHARE MODE (MariaDB has no FOR SHARE)', () => {
    assert.equal(mysql('SELECT x FROM t FOR UPDATE'), 'SELECT x FROM t FOR UPDATE');
    assert.match(mysql('SELECT x FROM t WHERE id = $1 FOR SHARE', [1]), /LOCK IN SHARE MODE$/);
});

test('what cannot be translated is refused in words, never sent half-translated', () => {
    assert.throws(() => compileMysql('CREATE TABLE x (a int)'), UnsupportedSqlError);
    assert.throws(() => compileMysql('DROP TABLE x'), error => error instanceof UnsupportedSqlError && /database\/install/.test(error.message));
    assert.throws(() => compileMysql('TRUNCATE t'), UnsupportedSqlError);
    assert.throws(() => compileMysql('SELECT a FROM t WHERE x = ANY(ARRAY(SELECT 1)) FOR SHARE NOWAIT'), UnsupportedSqlError);
});

test('the same statement text always gives the same translation (the pool keeps one copy per statement)', () => {
    const sql = 'SELECT COUNT(*) FILTER (WHERE a = $1)::INT AS n FROM public.portal_users';
    assert.deepEqual(compileMysql(sql).main, compileMysql(sql).main);
});

test('JSONB_AGG of an object keeps its order and is marked as a list; any other value is refused', () => {
    const text = mysql("SELECT r.id, JSONB_AGG(JSONB_BUILD_OBJECT('u', r.username) ORDER BY r.created_at) AS who FROM t r GROUP BY r.id");
    assert.match(text, /GROUP_CONCAT\(JSON_OBJECT\('u', r\.username\) ORDER BY r\.created_at SEPARATOR ','\)/);
    assert.ok(text.includes('\u0001['), 'marked so the rows are read back as an array');
    assert.throws(() => compileMysql('SELECT JSONB_AGG(x.id) FROM x'), UnsupportedSqlError);
});
