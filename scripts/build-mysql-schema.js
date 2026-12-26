// Builds database/install/mysql/002-schema.sql and 003-seed-data.sql from a PostgreSQL database that has database/install/postgres/*.sql loaded.
// Maintainers only: it needs the `pg` package and a throw-away PostgreSQL database (NOT the production one):
//     createdb ullms_ref && psql -d ullms_ref -f database/install/postgres/002-schema.sql
//     REF_DATABASE_URL=postgresql://localhost/ullms_ref node scripts/build-mysql-schema.js
// The MySQL schema is READ from what PostgreSQL really built (columns, keys, indexes, checks), so the two can never describe different tables.
// tests/mysql-schema.test.js checks that both install folders list the same tables and columns.
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'database', 'install', 'mysql');
const url = process.env.REF_DATABASE_URL;
if (!url) { console.error('Set REF_DATABASE_URL to a throw-away PostgreSQL database that has database/install/postgres loaded.'); process.exit(2); }

const SEED_TABLES = ['portal_universities', 'portal_faculties', 'portal_departments', 'portal_degree_courses', 'portal_site_languages', 'portal_resource_categories', 'portal_migrations'];
const LONG_TEXT = new Set(['snapshot', 'content', 'translations', 'body', 'message', 'detail', 'details', 'description']);
const q = name => `\`${name}\``;

const client = new pg.Client({ connectionString: url });
await client.connect();
const rows = async (sql, params = []) => (await client.query(sql, params)).rows;

const tables = (await rows(`SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE' ORDER BY 1`)).map(r => r.table_name);
const columns = await rows(`SELECT table_name, column_name, ordinal_position, data_type, udt_name, character_maximum_length, numeric_precision, is_nullable, column_default, is_identity
    FROM information_schema.columns WHERE table_schema='public' ORDER BY table_name, ordinal_position`);
const constraints = await rows(`SELECT c.conrelid::regclass::text AS table_name, c.conname, c.contype, pg_get_constraintdef(c.oid) AS def,
    (SELECT array_agg(a.attname::text ORDER BY k.ord) FROM unnest(c.conkey) WITH ORDINALITY AS k(attnum, ord) JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.attnum) AS cols,
    c.confrelid::regclass::text AS ref_table,
    (SELECT array_agg(a.attname::text ORDER BY k.ord) FROM unnest(c.confkey) WITH ORDINALITY AS k(attnum, ord) JOIN pg_attribute a ON a.attrelid = c.confrelid AND a.attnum = k.attnum) AS ref_cols,
    c.confdeltype AS del
    FROM pg_constraint c WHERE c.connamespace = 'public'::regnamespace ORDER BY 1, 2`);
const indexes = await rows(`SELECT tablename AS table_name, indexname, indexdef FROM pg_indexes WHERE schemaname='public' ORDER BY 1, 2`);

// ---------- helpers ----------
const clean = text => String(text).replace(/\bpublic\./g, '');
const stripTypeCasts = text => text.replace(/::(?:text|character varying|bigint|integer|smallint|boolean|jsonb|json|date|timestamp with time zone|numeric|name|bpchar)(?:\[\])?/g, '');

// A PostgreSQL expression (from a CHECK or an index) in MySQL words. Only the shapes this schema uses; anything else stops the build.
function expressionToMysql(text, where) {
    let t = stripTypeCasts(clean(text));
    t = t.replace(/\(([a-z_]+)\)\s*=\s*ANY\s*\(\s*\(\s*ARRAY\[([^\]]*)\]\s*\)\s*\)/gi, '$1 IN ($2)');
    t = t.replace(/\(\s*([a-z_]+)\s*=\s*ANY\s*\(\s*ARRAY\[([^\]]*)\]\s*\)\s*\)/gi, '($1 IN ($2))');
    t = t.replace(/([a-z_]+)\s*=\s*ANY\s*\(\s*ARRAY\[([^\]]*)\]\s*\)/gi, '$1 IN ($2)');
    t = t.replace(/\bchar_length\(/gi, 'CHAR_LENGTH(').replace(/\bbtrim\(/gi, 'TRIM(').replace(/\blower\(/gi, 'LOWER(').replace(/\bupper\(/gi, 'UPPER(');
    t = t.replace(/,\s*'g'\)/g, ')').replace(/\bregexp_replace\(/gi, 'REGEXP_REPLACE(');
    t = t.replace(/\bcardinality\(([a-z_]+)\)/gi, 'JSON_LENGTH($1)');
    t = t.replace(/\bjsonb_typeof\(([a-z_]+)\)\s*=\s*'object'/gi, "JSON_TYPE($1) = 'OBJECT'");
    t = t.replace(/\bnum_nonnulls\(([^)]*)\)\s*=\s*(\d+)/gi, (_, list, n) => `(${list.split(',').map(x => `(${x.trim()} IS NOT NULL)`).join(' + ')}) = ${n}`);
    t = t.replace(/\(([a-z_]+)\s*~\s*('[^']*')\)/gi, '($1 REGEXP $2)').replace(/([a-z_]+)\s*~\s*('[^']*')/gi, '$1 REGEXP $2');
    t = t.replace(/([a-z_]+)\s*~~\s*('[^']*')/gi, '$1 LIKE $2');
    t = t.replace(/\\/g, '\\\\');
    if (/::|ANY|ARRAY|jsonb|~/.test(t)) throw new Error(`Cannot convert ${where}: ${t}`);
    return t;
}

const byTable = new Map(tables.map(name => [name, { name, columns: [], pk: [], uniques: [], fks: [], checks: [], indexes: [] }]));
for (const c of columns) if (byTable.has(c.table_name)) byTable.get(c.table_name).columns.push(c);
for (const c of constraints) {
    const table = byTable.get(c.table_name); if (!table) continue;
    if (c.contype === 'p') table.pk = c.cols;
    else if (c.contype === 'u') table.uniques.push({ name: c.conname, cols: c.cols });
    else if (c.contype === 'f') table.fks.push({ name: c.conname, cols: c.cols, ref: c.ref_table.replace(/^public\./, ''), refCols: c.ref_cols, del: { a: 'NO ACTION', r: 'RESTRICT', c: 'CASCADE', n: 'SET NULL', d: 'SET DEFAULT' }[c.del] });
    else if (c.contype === 'c' && !/NOT VALID/.test(c.def)) table.checks.push({ name: c.conname, sql: expressionToMysql(c.def.replace(/^CHECK \(/, '').replace(/\)$/, ''), `${c.table_name}.${c.conname}`) });
}
for (const ix of indexes) {
    const table = byTable.get(ix.table_name); if (!table) continue;
    const head = /^CREATE (UNIQUE )?INDEX (\S+) ON \S+ USING btree \(/.exec(ix.indexdef);
    if (!head) throw new Error(`Cannot read index ${ix.indexdef}`);
    let depth = 1; let at = head[0].length;
    while (at < ix.indexdef.length && depth > 0) { if (ix.indexdef[at] === '(') depth++; else if (ix.indexdef[at] === ')') depth--; at++; }
    const match = [null, head[1], head[2], ix.indexdef.slice(head[0].length, at - 1), (/^ WHERE (.*)$/.exec(ix.indexdef.slice(at)) || [])[1]];
    if (table.uniques.some(u => u.name === ix.indexname) || table.pk.length && ix.indexname === `${ix.table_name}_pkey`) continue;
    if (/_pkey$/.test(ix.indexname)) continue;
    table.indexes.push({ name: ix.indexname, unique: Boolean(match[1]), keys: splitKeys(match[3]), where: match[4] || null });
}

function splitKeys(text) {
    const parts = []; let depth = 0; let current = '';
    for (const ch of text) {
        if (ch === '(') depth++; if (ch === ')') depth--;
        if (ch === ',' && depth === 0) { parts.push(current.trim()); current = ''; } else current += ch;
    }
    if (current.trim()) parts.push(current.trim());
    return parts;
}

// Columns that sit in a key (primary, unique, foreign, index) cannot be unlimited TEXT in MySQL.
const keyed = new Map();
const markKeyed = (table, cols) => cols.forEach(col => keyed.set(`${table}.${col}`, true));
for (const t of byTable.values()) {
    markKeyed(t.name, t.pk); t.uniques.forEach(u => markKeyed(t.name, u.cols)); t.fks.forEach(f => markKeyed(t.name, f.cols));
    for (const f of t.fks) markKeyed(f.ref, f.refCols);
    for (const ix of t.indexes) for (const key of ix.keys) { const plain = /^"?([a-z_0-9]+)"?(?: (?:ASC|DESC))?$/.exec(key); if (plain && !ix.unique) markKeyed(t.name, [plain[1]]); }
}

function mysqlType(table, c) {
    const udt = c.udt_name; const name = c.column_name;
    const isKey = keyed.has(`${table}.${name}`);
    if (c.data_type === 'ARRAY') return { type: 'JSON', json: true };
    if (udt === 'jsonb' || udt === 'json') return { type: 'JSON', json: true };
    if (udt === 'int8') return { type: 'BIGINT' };
    if (udt === 'int4') return { type: 'INT' };
    if (udt === 'int2') return { type: 'SMALLINT' };
    if (udt === 'bool') return { type: 'TINYINT(1)' };
    if (udt === 'timestamptz' || udt === 'timestamp') return { type: 'DATETIME(3)' };
    if (udt === 'date') return { type: 'DATE' };
    if (udt === 'numeric') return { type: 'DECIMAL(38,10)' };
    if (udt === 'float8' || udt === 'float4') return { type: 'DOUBLE' };
    if (udt === 'varchar' || udt === 'bpchar') return { type: `VARCHAR(${Math.min(c.character_maximum_length || 255, 1024)})` };
    if (udt === 'text') {
        if (isKey || (c.column_default && !/^NULL/.test(c.column_default))) return { type: 'VARCHAR(255)' };
        return { type: LONG_TEXT.has(name) ? 'LONGTEXT' : 'TEXT' };
    }
    throw new Error(`No MySQL type for ${table}.${name} (${udt})`);
}

function mysqlDefault(c, type) {
    const d = c.column_default;
    if (d === null || d === undefined) return null;
    if (c.is_identity === 'YES') return null;
    let t = clean(d);
    if (/^now\(\)$/i.test(t) || /^CURRENT_TIMESTAMP/i.test(t)) return 'CURRENT_TIMESTAMP(3)';
    if (/^(true|false)$/i.test(t)) return /^true$/i.test(t) ? '1' : '0';
    if (/^-?\d+(\.\d+)?$/.test(t)) return t;
    if (/^'\{\}'::(jsonb|json)$/.test(t) || /^'\{\}'::.*\[\]$/.test(t)) return type.json ? `(${/\[\]/.test(t) ? "JSON_ARRAY()" : "JSON_OBJECT()"})` : null;
    if (/^'\[\]'::jsonb$/.test(t)) return '(JSON_ARRAY())';
    const m = /^'((?:[^']|'')*)'(?:::[a-z ]+(?:\[\])?)?$/.exec(t);
    if (m) return `'${m[1].replace(/\\/g, '\\\\')}'`;
    if (/^NULL/i.test(t)) return null;
    throw new Error(`Cannot convert default ${d} on ${c.table_name}.${c.column_name}`);
}

// ---------- output ----------
const header = `-- ULLMS database schema for MySQL 8.0+ / MariaDB 10.4+ (XAMPP, WAMP, MySQL Server, a VPS).
-- Generated by scripts/build-mysql-schema.js from the PostgreSQL schema: do not edit by hand, change the generator or the PostgreSQL files and rebuild.
-- Safe to run again: every table is CREATE TABLE IF NOT EXISTS and nothing is dropped.
-- phpMyAdmin: open the "ullms" database -> Import -> choose this file (after 001-create-database.sql).
SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;
`;
const order = [];
const seen = new Set();
const visit = name => { if (seen.has(name)) return; seen.add(name); for (const f of byTable.get(name).fks) if (f.ref !== name) visit(f.ref); order.push(name); };
tables.forEach(visit);

let sql = header;
const notes = [];
for (const name of order) {
    const t = byTable.get(name);
    const lines = [];
    const generated = [];
    for (const c of t.columns) {
        const type = mysqlType(name, c);
        const identity = c.is_identity === 'YES';
        const def = mysqlDefault(c, type);
        let line = `${q(c.column_name)} ${type.type}`;
        line += c.is_nullable === 'NO' || t.pk.includes(c.column_name) ? ' NOT NULL' : ' NULL';
        if (identity) line += ' AUTO_INCREMENT';
        else if (def !== null) line += ` DEFAULT ${def}`;
        if (type.json) line += ` COMMENT 'ullms:json'`;
        lines.push(line);
    }
    // keys: a unique index that has an expression or a condition becomes a hidden generated column (NULL when the condition is false) with a plain unique index on its SHA-1
    t.indexes.forEach((ix, n) => {
        const plainCols = ix.keys.map(key => /^"?([a-z_0-9]+)"?(?: (?:ASC|DESC))?$/.exec(key)?.[1] || null);
        const allPlain = plainCols.every(Boolean);
        const mysqlWhere = ix.where ? expressionToMysql(ix.where.replace(/^\((.*)\)$/, '$1'), `${name}.${ix.name}`) : null;
        const textKey = ix.keys.some(key => { const col = /^"?([a-z_0-9]+)/.exec(key)?.[1]; const c = t.columns.find(x => x.column_name === col); return c?.udt_name === 'text' && !keyed.has(`${name}.${col}`); });
        if (ix.unique && (!allPlain || mysqlWhere || textKey)) {
            const column = `uq_${ix.name.replace(new RegExp(`^${name}_?`), '').slice(0, 40) || n}`;
            const parts = ix.keys.map(key => expressionToMysql(key.replace(/ (ASC|DESC)$/, ''), `${name}.${ix.name}`));
            const valueExpr = `SHA1(CONCAT_WS(CHAR(31), ${parts.join(', ')}))`;
            generated.push(`${q(column)} CHAR(40) GENERATED ALWAYS AS (${mysqlWhere ? `CASE WHEN ${mysqlWhere} THEN ${valueExpr} END` : valueExpr}) VIRTUAL INVISIBLE`);
            lines.push(`UNIQUE KEY ${q(ix.name)} (${q(column)})`);
            notes.push(`${name}.${ix.name}: unique rule kept with the hidden column ${column}`);
            return;
        }
        if (ix.unique) { lines.push(`UNIQUE KEY ${q(ix.name)} (${plainCols.map(q).join(', ')})`); return; }
        const cols = plainCols.filter(Boolean);
        if (!cols.length) { notes.push(`${name}.${ix.name}: not created (an expression index; the case-insensitive column already covers it)`); return; }
        lines.push(`KEY ${q(ix.name)} (${cols.map(q).join(', ')})`);
    });
    for (const u of t.uniques) lines.push(`UNIQUE KEY ${q(u.name)} (${u.cols.map(q).join(', ')})`);
    if (t.pk.length) lines.splice(t.columns.length + generated.length, 0, `PRIMARY KEY (${t.pk.map(q).join(', ')})`);
    // generated columns go after the real ones
    const columnLines = lines.slice(0, t.columns.length).concat(generated);
    const restLines = lines.slice(t.columns.length);
    const fkLines = t.fks.map(f => `CONSTRAINT ${q(f.name)} FOREIGN KEY (${f.cols.map(q).join(', ')}) REFERENCES ${q(f.ref)} (${f.refCols.map(q).join(', ')}) ON DELETE ${f.del}`);
    const seenChecks = new Set();
    const checkLines = t.checks.filter(c => !seenChecks.has(c.sql) && seenChecks.add(c.sql)).map(c => `CONSTRAINT ${q(c.name)} CHECK (${c.sql})`);
    const all = [...columnLines, ...(t.pk.length ? [`PRIMARY KEY (${t.pk.map(q).join(', ')})`] : []), ...restLines.filter(l => !l.startsWith('PRIMARY KEY')), ...fkLines, ...checkLines];
    sql += `\nCREATE TABLE IF NOT EXISTS ${q(name)} (\n    ${all.join(',\n    ')}\n) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;\n`;
}
sql += '\nSET FOREIGN_KEY_CHECKS = 1;\n';

// ---------- seed data ----------
const literal = (value, column) => {
    if (value === null || value === undefined) return 'NULL';
    if (typeof value === 'boolean') return value ? '1' : '0';
    if (typeof value === 'number') return String(value);
    if (value instanceof Date) return `'${value.toISOString().replace('T', ' ').replace('Z', '')}'`;
    if (typeof value === 'object') return `'${JSON.stringify(value).replace(/\\/g, '\\\\').replace(/'/g, "''")}'`;
    return `'${String(value).replace(/\\/g, '\\\\').replace(/'/g, "''")}'`;
};
let seed = `-- Starting data for a new ULLMS database (the home university, the faculties and departments, the degree courses, the languages, the library categories)
-- and the list of schema versions already built in (so the website does not try to run its PostgreSQL migrations).
-- Generated by scripts/build-mysql-schema.js. Safe to run again: rows that exist are left alone.
SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;
`;
for (const name of order.filter(n => SEED_TABLES.includes(n))) {
    let data = await rows(`SELECT * FROM public.${name} ORDER BY 1`);
    if (name === 'portal_resource_categories') data = data.map(({icon_type, icon_value, ...row}) => row);
    if (name === 'portal_migrations') data = data.filter(row => row.migration_id !== 'platform-schema-v42');
    if (!data.length) continue;
    const cols = Object.keys(data[0]);
    const identity = byTable.get(name).columns.filter(c => c.is_identity === 'YES').map(c => c.column_name);
    seed += `\n-- ${name} (${data.length} rows)\n`;
    for (let i = 0; i < data.length; i += 40) {
        const chunk = data.slice(i, i + 40);
        if (name === 'portal_resource_categories') {
            seed += chunk.map(r => `INSERT IGNORE INTO ${q(name)} (${cols.map(q).join(', ')}) SELECT ${cols.map(c => literal(r[c], c)).join(', ')} FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM ${q('portal_removed_categories')} WHERE ${q('slug')} = ${literal(r.slug, 'slug')});\n`).join('');
            continue;
        }
        seed += `INSERT IGNORE INTO ${q(name)} (${cols.map(q).join(', ')}) VALUES\n${chunk.map(r => `    (${cols.map(c => literal(r[c], c)).join(', ')})`).join(',\n')};\n`;
    }
}
seed += '\nSET FOREIGN_KEY_CHECKS = 1;\n';
await client.end();

mkdirSync(out, { recursive: true });
writeFileSync(join(out, '002-schema.sql'), sql);
writeFileSync(join(out, '003-seed-data.sql'), seed);
console.log(`Wrote ${order.length} tables and ${seed.split('INSERT IGNORE').length - 1} seed statements.`);
notes.forEach(note => console.log('  note:', note));
