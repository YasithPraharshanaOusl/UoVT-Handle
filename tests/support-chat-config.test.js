// Tests for: where the support chat is kept (MongoDB or the main database) and how the store is wired to it.
// UNIT tests: stub chat backends and a fake database pool, no server. The chat on REAL servers: tests/support-chat-database.test.js (MariaDB, MySQL, PostgreSQL)
// and tests/support-mongo.test.js (MongoDB), both skipped unless their server settings are given.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { supportChatBackend, supportChatChoice, supportChatConnection } from '../lib/support-chat-config.js';
import { createSupportStore } from '../lib/support-store.js';
import { createDatabaseChat } from '../lib/support-chat-database.js';
import { createMongoChat } from '../lib/support-chat-mongo.js';
import { SUPPORT_CHAT_SCHEMA_SQL, SUPPORT_CHAT_TABLES, SUPPORT_CHAT_MIGRATION } from '../lib/support-chat-sql.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = file => readFileSync(join(root, file), 'utf8');

test('the chat backend: MongoDB when its connection string is set, the main database otherwise, an explicit choice wins', () => {
    assert.equal(supportChatBackend({}), 'database', 'a MySQL-only install keeps the chat in MySQL');
    assert.equal(supportChatBackend({ MONGODB_CONNECTION_STRING: 'mongodb://x' }), 'mongodb');
    assert.equal(supportChatBackend({ MONGODB_URI: 'mongodb://x' }), 'mongodb');
    assert.equal(supportChatBackend({ MONGODB_CONNECTION_STRING: 'mongodb://x', SUPPORT_CHAT_DB: 'database' }), 'database');
    assert.equal(supportChatBackend({ SUPPORT_CHAT_DB: 'mongodb' }), 'mongodb');
    assert.equal(supportChatBackend({ SUPPORT_CHAT_DB: ' MongoDB ' }), 'mongodb');
    for (const word of ['database', 'db', 'sql', 'main', 'mysql', 'mariadb', 'postgres', 'postgresql']) assert.equal(supportChatBackend({ SUPPORT_CHAT_DB: word, MONGODB_URI: 'mongodb://x' }), 'database', word);
    assert.equal(supportChatBackend({ SUPPORT_CHAT_DB: 'nonsense' }), 'database', 'a wrong word falls back to the automatic choice');
    assert.equal(supportChatBackend({ SUPPORT_CHAT_DB: 'nonsense', MONGODB_URI: 'mongodb://x' }), 'mongodb');
});

test('the choice is reported as written: unset, understood or unknown', () => {
    assert.equal(supportChatChoice({}), '');
    assert.equal(supportChatChoice({ SUPPORT_CHAT_DB: 'auto' }), '');
    assert.equal(supportChatChoice({ SUPPORT_CHAT_DB: 'Mongo' }), 'mongodb');
    assert.equal(supportChatChoice({ SUPPORT_CHAT_DB: 'sql' }), 'database');
    assert.equal(supportChatChoice({ SUPPORT_CHAT_DB: 'redis' }), 'unknown');
});

test('the chat connection name: main unless a sensible name is given', () => {
    assert.equal(supportChatConnection({}), 'main');
    assert.equal(supportChatConnection({ SUPPORT_CHAT_CONNECTION: ' Chat ' }), 'chat');
    assert.equal(supportChatConnection({ SUPPORT_CHAT_CONNECTION: 'chat_db-2' }), 'chat_db-2');
    assert.equal(supportChatConnection({ SUPPORT_CHAT_CONNECTION: '1; DROP' }), 'main');
});

test('both backends offer exactly the same functions', () => {
    const mongo = Object.keys(createMongoChat()).sort();
    const database = Object.keys(createDatabaseChat({ getPool: () => { throw new Error('not used'); } })).sort();
    assert.deepEqual(database, mongo);
    assert.equal(mongo.length, 46, 'the shared chat API includes pagination, assignment release, handoff closure and staff analytics');
    for (const method of ['countInbox', 'listInboxPage', 'releaseStaffAssignments', 'answerStudentHandoffForConversation', 'closeStudentHandoffForConversation', 'closeHandoff', 'getStaffPerformanceStats']) {
        assert.ok(mongo.includes(method), `missing shared chat method: ${method}`);
    }
});

test('SQL Mine inbox uses positional parameters for stable ID, legacy display name and username', async () => {
    const calls = [];
    const pool = {
        async query(sql, params = []) {
            calls.push({ sql: String(sql), params });
            if (String(sql).includes('SELECT EXISTS (SELECT 1 FROM public.portal_migrations')) return { rows: [{ ready: true }], rowCount: 1 };
            if (String(sql).includes('SELECT migration_id FROM portal_migrations')) return { rows: [{ migration_id: 'support-chat-seed-v1' }, { migration_id: 'support-chat-seed-v2' }], rowCount: 2 };
            if (String(sql).includes('COUNT(*)::INT AS total')) return { rows: [{ total: 1 }], rowCount: 1 };
            if (String(sql).includes('SELECT conversation.*')) return { rows: [], rowCount: 0 };
            return { rows: [], rowCount: 0 };
        }
    };
    const chat = createDatabaseChat({ getPool: () => pool });
    const page = await chat.listInboxPage({
        filter: 'mine', staffKey: 'staff:7', staffName: 'Maya Perera', staffUsername: 'maya',
        page: 1, pageSize: 25
    });
    assert.deepEqual(page, { rows: [], total: 1, page: 1, pageSize: 25, pageCount: 1 });
    const countQuery = calls.find(call => call.sql.includes('COUNT(*)::INT AS total'));
    const listQuery = calls.find(call => call.sql.includes('SELECT conversation.*'));
    for (const query of [countQuery, listQuery]) {
        assert.ok(query.sql.includes('assigned_staff = $1'));
        assert.ok(query.sql.includes('assigned_staff = $2'));
        assert.ok(query.sql.includes('assigned_staff = $3'));
        if (query === listQuery) {
            assert.ok(query.sql.includes('LIMIT $4 OFFSET $5'));
            assert.deepEqual(query.params, ['staff:7', 'Maya Perera', 'maya', 25, 0]);
        }
        assert.deepEqual(query.params.slice(0, 3), ['staff:7', 'Maya Perera', 'maya']);
    }
});

test('the support store takes the chat from the backend the settings choose, and keeps accounts and settings itself', () => {
    const fakeStore = { getPool: () => { throw new Error('not used'); } };
    const chat = { createConversation: () => 'from-stub', listKb: () => [] };
    const stubbed = createSupportStore(fakeStore, { env: {}, chat });
    assert.equal(stubbed.createConversation(), 'from-stub');
    assert.equal(typeof stubbed.createStaff, 'function');
    assert.equal(typeof stubbed.getSettings, 'function');
    assert.equal(typeof stubbed.ownsConversation, 'function');
    assert.equal(createSupportStore(fakeStore, { env: {} }).kind, 'database');
    assert.equal(createSupportStore(fakeStore, { env: { MONGODB_URI: 'mongodb://x' } }).kind, 'mongodb');
    assert.equal(createSupportStore(fakeStore, { env: { MONGODB_URI: 'mongodb://x', SUPPORT_CHAT_DB: 'database' } }).kind, 'database');
});

// What portal_migrations answers once the chat tables and both bot-answer markers (support-chat-seed-v1 and -v2) are in.
const MARKERS = [{ ready: true, done: 1, migration_id: 'support-chat-seed-v1' }, { migration_id: 'support-chat-seed-v2' }];

test('the database backend uses the pool of SUPPORT_CHAT_CONNECTION, the main pool by default', async () => {
    const seen = [];
    const poolNamed = name => ({
        custom: true, // looks like MySQL: tables are checked, not created
        query: async text => { seen.push(name); if (/portal_migrations/.test(text)) return { rows: MARKERS, rowCount: 2 }; return { rows: [], rowCount: 0 }; },
        connect: async () => { throw new Error('no transaction expected'); }
    });
    const store = { getPool: () => poolNamed('main'), getConnectionPool: name => poolNamed(name) };
    await createSupportStore(store, { env: { SUPPORT_CHAT_DB: 'database' } }).listCanned();
    assert.ok(seen.length && seen.every(name => name === 'main'));
    seen.length = 0;
    await createSupportStore(store, { env: { SUPPORT_CHAT_DB: 'database', SUPPORT_CHAT_CONNECTION: 'chat' } }).listCanned();
    assert.ok(seen.length && seen.every(name => name === 'chat'), 'only the chat connection was asked');
});

test('the database backend hands out numbers for ids, although both drivers send BIGINT as text', async () => {
    const row = { id: '7', student_username: 'a', guest_key: null, contact_email: null, category: 'other', subject: '', status: 'bot', priority: '50', assigned_staff: null, unmatched_count: '0',
        last_message_at: new Date(0), last_message_id: '12', first_response_at: null, closed_at: null, created_at: new Date(0), support_rating_score: null };
    const pool = { custom: true, query: async text => (/portal_migrations/.test(text) ? { rows: MARKERS, rowCount: 2 } : { rows: [row], rowCount: 1 }) };
    const chat = createDatabaseChat({ getPool: () => pool });
    const found = await chat.getConversation(7);
    assert.strictEqual(found.id, 7);
    assert.strictEqual(found.last_message_id, 12);
    assert.strictEqual(found.priority, 50);
    assert.equal('support_rating' in found, false, 'an unrated chat has no rating, like the MongoDB document');
    assert.equal(await chat.getConversation('x'), null, 'a made-up id never reaches the database');
    assert.equal(await chat.getConversation(-3), null);
});

test('the chat tables: one list of statements, the same in both PostgreSQL files and in the MySQL install files', () => {
    assert.equal(SUPPORT_CHAT_TABLES.length, 8);
    for (const file of ['supabase/schema.sql', 'database/install/postgres/002-schema.sql']) {
        const text = read(file).replace(/\s+/g, ' ');
        for (const statement of SUPPORT_CHAT_SCHEMA_SQL) assert.ok(text.includes(statement.replace(/\s+/g, ' ')), `${file} is missing: ${statement.slice(0, 70)}`);
        assert.ok(text.includes(`('${SUPPORT_CHAT_MIGRATION}')`), `${file} records ${SUPPORT_CHAT_MIGRATION}`);
    }
    assert.equal(read('supabase/schema.sql'), read('database/install/postgres/002-schema.sql'), 'the two PostgreSQL files are the same file');
    const mysqlSchema = read('database/install/mysql/002-schema.sql');
    for (const table of SUPPORT_CHAT_TABLES) assert.match(mysqlSchema, new RegExp('CREATE TABLE IF NOT EXISTS `' + table + '`'), `MySQL schema has ${table}`);
    assert.match(read('database/install/mysql/003-seed-data.sql'), new RegExp(`'${SUPPORT_CHAT_MIGRATION}'`), 'the MySQL seed records the chat marker');
});

test('every chat table is protected the way the other tables are (row level security statement for each)', () => {
    for (const table of SUPPORT_CHAT_TABLES) assert.ok(SUPPORT_CHAT_SCHEMA_SQL.includes(`ALTER TABLE IF EXISTS public.${table} ENABLE ROW LEVEL SECURITY`), table);
});
