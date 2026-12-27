// Tests for: database/install/postgres and database/install/mysql describe the SAME tables and columns, and the files can be imported by hand (phpMyAdmin, psql).
// UNIT tests: the .sql files are read as text, no server is used. That both folders really build a working database is checked by tests/real-database.test.js
// (it runs database/install/<engine> on each server named in ULLMS_TEST_SERVERS, then runs the app on it).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
// Source files may have Windows (CRLF) or Unix (LF) line endings: the checks below match on \n, so the text is read with LF endings.
const read = file => readFileSync(join(root, file), 'utf8').replace(/\r\n/g, '\n');
const postgres = read('database/install/postgres/002-schema.sql');
const mysql = read('database/install/mysql/002-schema.sql');

/** Text between the brackets that follow `from` (nested brackets and quoted text are respected). */
function bracketBody(text, from) {
    const open = text.indexOf('(', from);
    let depth = 0, quote = '';
    for (let i = open; i < text.length; i++) {
        const c = text[i];
        if (quote) { if (c === quote) quote = ''; continue; }
        if (c === "'" || c === '`') { quote = c; continue; }
        if (c === '(') depth++;
        else if (c === ')' && --depth === 0) return text.slice(open + 1, i);
    }
    throw new Error('unbalanced brackets');
}
function splitTop(body) {
    const parts = []; let depth = 0, quote = '', current = '';
    for (const c of body) {
        if (quote) { current += c; if (c === quote) quote = ''; continue; }
        if (c === "'" || c === '`') { quote = c; current += c; continue; }
        if (c === '(') depth++;
        if (c === ')') depth--;
        if (c === ',' && depth === 0) { parts.push(current.trim()); current = ''; } else current += c;
    }
    if (current.trim()) parts.push(current.trim());
    return parts;
}
const NOT_COLUMN = /^(CONSTRAINT|PRIMARY|UNIQUE|CHECK|FOREIGN|KEY|INDEX|FULLTEXT)\b/i;

function postgresTables() {
    const tables = new Map();
    for (const match of postgres.matchAll(/CREATE TABLE IF NOT EXISTS public\.([a-z_]+)\s*\(/g)) {
        const columns = splitTop(bracketBody(postgres, match.index)).filter(part => !NOT_COLUMN.test(part)).map(part => /^"?([a-z_0-9]+)"?/.exec(part)[1]);
        tables.set(match[1], new Set(columns));
    }
    // columns added later by ALTER TABLE ... ADD COLUMN [IF NOT EXISTS] (a database made by an older version gets them this way)
    for (const match of postgres.matchAll(/ALTER TABLE (?:IF EXISTS )?(?:ONLY )?public\.([a-z_]+)\s+([^;]*);/g)) {
        for (const column of match[2].matchAll(/ADD COLUMN (?:IF NOT EXISTS )?([a-z_0-9]+)/g)) tables.get(match[1])?.add(column[1]);
    }
    return tables;
}
function mysqlTables() {
    const tables = new Map();
    for (const match of mysql.matchAll(/CREATE TABLE IF NOT EXISTS `([a-z_]+)`\s*\(/g)) {
        const columns = splitTop(bracketBody(mysql, match.index)).filter(part => !NOT_COLUMN.test(part)).map(part => /^`([a-z_0-9]+)`/.exec(part)[1]).filter(name => !/^uq_/.test(name));
        tables.set(match[1], new Set(columns));
    }
    return tables;
}

test('both install folders build the same tables', () => {
    const a = [...postgresTables().keys()].sort(), b = [...mysqlTables().keys()].sort();
    assert.ok(a.length >= 49);
    assert.deepEqual(b, a);
});

test('both install folders give each table the same columns', () => {
    const pgTables = postgresTables(), myTables = mysqlTables();
    for (const [table, columns] of pgTables) {
        assert.deepEqual([...myTables.get(table)].sort(), [...columns].sort(), `columns of ${table}`);
    }
});

test('both database schemas support degree plans through 24 periods without changing Common or Pre-academic codes', () => {
    assert.match(postgres, /duration_years BETWEEN 1 AND 6/);
    assert.match(postgres, /duration_years \* semesters_per_year <= 24/);
    assert.match(postgres, /current_semester BETWEEN 1 AND 25/);
    assert.match(postgres, /semester BETWEEN 0 AND 25/);
    assert.match(mysql, /duration_years <= 6/);
    assert.match(mysql, /duration_years \* semesters_per_year\) <= 24/);
    assert.match(mysql, /current_semester <= 25/);
    assert.match(mysql, /semester <= 25/);
});

test('the MySQL files are made for phpMyAdmin: database creation first, then tables, nothing is dropped', () => {
    const files = readdirSync(join(root, 'database/install/mysql')).sort();
    assert.deepEqual(files, ['001-create-database.sql', '002-schema.sql', '003-seed-data.sql', '004-flexible-degree-checks.sql', '005-management-workspace.sql', '006-moderator-workspace.sql', '007-lecturer-workspace.sql', '008-translator-workspace.sql', '009-support-group.sql', '010-translator-collaboration.sql', '011-team-chat.sql', '012-category-icons.sql', '013-resource-covers.sql']);
    for (const file of files) {
        const text = read(`database/install/mysql/${file}`);
        assert.ok(!/\bDROP\s+(TABLE|DATABASE|SCHEMA)\b/i.test(text.replace(/--[^\n]*/g, '')), `${file} never drops anything`);
        assert.ok(!/\bTRUNCATE\b/i.test(text.replace(/--[^\n]*/g, '')), `${file} never truncates`);
    }
    assert.match(read('database/install/mysql/001-create-database.sql'), /CREATE DATABASE IF NOT EXISTS `?ullms`?[\s\S]*utf8mb4/i);
    assert.match(mysql, /utf8mb4_unicode_ci/);
    assert.ok(!/CREATE TABLE (?!IF NOT EXISTS)/.test(mysql), 'every CREATE TABLE is IF NOT EXISTS: the file can be imported again');
    assert.ok(!/CREATE TABLE (?!IF NOT EXISTS)/.test(postgres.replace(/--[^\n]*/g, '')));
    assert.match(read('database/install/mysql/003-seed-data.sql'), /INSERT IGNORE INTO/, 'the starter rows can be imported again without duplicates');
    const upgrade = read('database/install/mysql/004-flexible-degree-checks.sql');
    const managementUpgrade = read('database/install/mysql/005-management-workspace.sql');
    const translatorUpgrade = read('database/install/mysql/008-translator-workspace.sql');
    assert.match(managementUpgrade, /portal_staff_role_check[\s\S]*role IN \('admin', 'developer', 'support', 'manager'\)/i);
    assert.match(managementUpgrade, /portal_sessions_session_type_check[\s\S]*session_type IN \('student', 'admin', 'developer', 'staff', 'manager', 'moderator', 'lecturer', 'translator'\)/i);
    assert.match(translatorUpgrade, /portal_sessions_session_type_check[\s\S]*session_type IN \('student','admin','developer','staff','manager','moderator','lecturer','translator'\)/i);
    for (const table of ['portal_translators', 'portal_translator_languages', 'portal_translation_batches', 'portal_translation_work', 'portal_translation_revisions']) assert.ok(translatorUpgrade.includes('CREATE TABLE IF NOT EXISTS `' + table + '`'), 'Translator upgrade includes ' + table);
    assert.match(upgrade, /portal_degree_courses_duration_years_check CHECK \(duration_years IS NULL OR duration_years BETWEEN 1 AND 6\)/);
    assert.match(upgrade, /portal_degree_courses_study_plan_check CHECK \(duration_years IS NULL OR duration_years \* semesters_per_year <= 24\)/);
    assert.match(upgrade, /portal_users_current_semester_check CHECK \(current_semester BETWEEN 1 AND 25\)/);
    assert.match(upgrade, /portal_resources_semester_check CHECK \(semester IS NULL OR semester BETWEEN 0 AND 25\)/);
});

test('the PostgreSQL files are the Supabase file: nothing is dropped, and importing twice is harmless', () => {
    assert.equal(postgres, read('supabase/schema.sql'));
    assert.ok(!/\bDROP\s+(TABLE|DATABASE|SCHEMA)\b/i.test(postgres.replace(/--[^\n]*/g, '')));
});

test('the starter rows of both engines are the same degree courses', () => {
    const seed = read('database/install/mysql/003-seed-data.sql');
    const mysqlCourses = (seed.match(/INSERT IGNORE INTO `portal_degree_courses`[\s\S]*?;\n/) || [''])[0].match(/\('\d+', '\d+', '([^']+)'/g) || [];
    assert.ok(mysqlCourses.length >= 10, 'the starter degree courses are in the MySQL seed');
    for (const row of mysqlCourses) {
        const name = /'\d+', '\d+', '([^']+)'/.exec(row)[1];
        assert.ok(postgres.includes(name.replace(/'/g, "''")), `the PostgreSQL file has the starter degree "${name}"`);
    }
});
