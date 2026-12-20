# `database/` — the reusable database module

The only place in ULLMS that talks to a relational database server. It runs **inside the application's own Node.js process**: a query is a function call, there is no second server and no HTTP hop between the app and its database layer. The folder imports nothing from the rest of the app (a test checks this), so it can be copied into another project together with [`package.json`](./package.json) (it needs `pg` and `mysql2`).

```text
database/
├── index.js                 createDatabase(): pools, named connections, health, setup, close
├── cli.js                   node database/cli.js setup | check | describe   (npm run setup:db wraps it)
├── package.json             name, type: module, the two drivers it needs
├── config/
│   ├── settings.js          which engine, which connection, from which settings (env / ullms.conf); never prints a password
│   └── tls.js               TLS options (local hosts without TLS, other hosts verified)
├── engines/
│   ├── postgres.js          the plain `pg` pool (nothing sits between the app and the driver) + create-database helper
│   └── mysql.js             the MySQL / MariaDB pool (mysql2) that answers like the PostgreSQL pool
├── dialect/                 the PostgreSQL -> MySQL translator (a tokenizer, not regular expressions)
│   ├── tokenizer.js         words, numbers, strings, comments, quoted names, $n parameters
│   ├── sql-tokens.js        helpers for finding brackets, expressions, clauses
│   ├── mysql-expressions.js casts, ILIKE, FILTER, intervals, arrays, GREATEST, NULLS LAST, row locks ...
│   ├── mysql-reserved.js    MySQL-only reserved words that get backticks
│   ├── mysql-translator.js  INSERT / UPDATE / DELETE / transactions / savepoints / advisory locks
│   ├── mysql-returning.js   RETURNING (MySQL has none): planned, then done with LAST_INSERT_ID / a read-back inside a transaction
│   └── mysql-bind.js        $n -> escaped values
├── install/
│   ├── mysql/               001-create-database.sql, 002-schema.sql, 003-seed-data.sql
│   └── postgres/            001-create-database.sql, 002-schema.sql
└── utils/
```

## What it gives the app

```js
import { createDatabase } from './database/index.js';
const db = createDatabase();                    // reads DB_ENGINE, DATABASE_URL, DB_HOST ... (or pass { env })
const pool = db.getPool();                      // pool.query(sql, params) -> { rows, rowCount };  pool.connect() -> client { query, release }
await db.query('SELECT * FROM portal_users WHERE username = $1', ['kasun']);
await db.transaction(async client => { await client.query('UPDATE ...'); });   // BEGIN ... COMMIT, ROLLBACK when the work throws
await db.health();  db.describe();  await db.close();
const reports = db.connection('reports');       // another named connection, its own pool
```

**One SQL dialect for the whole app: PostgreSQL's** (`$1` placeholders, `RETURNING`, `ON CONFLICT`, `ILIKE`, `::INT` ...). On PostgreSQL the pool *is* the `pg` pool, untouched, so nothing got slower. On MySQL / MariaDB each statement is translated once, token by token, cached, and then runs as ordinary MySQL; results are normalised to the same `{ rows, rowCount }` shape (BIGINT as text like `pg`, `TINYINT(1)` as boolean, arrays and JSON columns as JS values).

## Which engine runs

| What is set | Engine |
|---|---|
| `DB_ENGINE=mysql` (or `mariadb`) / `DB_ENGINE=postgres` (or `postgresql`) | exactly that (an explicit engine always wins) |
| no `DB_ENGINE`, `DATABASE_URL=mysql://…` | MySQL / MariaDB |
| no `DB_ENGINE`, `DATABASE_URL=postgresql://…` (or `SUPABASE_*`) | PostgreSQL |
| no `DB_ENGINE`, only `DB_PORT=5432` | PostgreSQL |
| nothing at all | **the local MySQL / MariaDB** |

A MySQL install ignores an old Supabase / PostgreSQL URL that is still set (and `npm run setup:db -- describe` and the start-up check say so). `SUPABASE_*` names only ever feed PostgreSQL.

### The local MySQL default (development only)

With nothing configured and `NODE_ENV` not `production`, the connection is `127.0.0.1:3306`, user `root`, **empty password**, database `ullms` — what XAMPP and WAMP give you out of the box. In production nothing is assumed: write the host and database (and user, password) or the start-up check reports "no database".

### Settings

`DATABASE_URL`, or the parts `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`; `DB_SSL` (`on`/`off`), `DB_CA_CERT` / `DB_CA_CERT_FILE`, `DB_POOL_MAX` (default 3), `DB_QUERY_TIMEOUT_MS`. They can live in real environment variables, `ullms.conf` (section `[database]`, see [`../ullms.conf.example`](../ullms.conf.example)), `.env.local` or `.env`, strongest first.

### More than one database

List names in `DB_CONNECTIONS=reports,archive` and give each its own settings with the same names plus the prefix: `DB_REPORTS_URL`, or `DB_REPORTS_HOST`, `DB_REPORTS_PORT`, `DB_REPORTS_USER`, `DB_REPORTS_PASSWORD`, `DB_REPORTS_NAME`, `DB_REPORTS_ENGINE`, `DB_REPORTS_SSL` ... Each connection has its own pool and may use another engine (`main` on MySQL, `reports` on PostgreSQL). A named connection **never falls back** to the main one or to the local default: if it has no settings of its own, it is "not configured" and says which names to set. The app uses this for `SUPPORT_CHAT_CONNECTION=<name>` (the support chat tables in another database). MongoDB and Redis stay optional extras, never the main database.

## Install files and `npm run setup:db`

`npm run setup:db` reads the settings, **creates the database when it does not exist**, and runs the files of the engine in use, in name order:

| MySQL / MariaDB (`install/mysql`) | PostgreSQL (`install/postgres`) |
|---|---|
| `001-create-database.sql` — `CREATE DATABASE IF NOT EXISTS ullms` (utf8mb4, `utf8mb4_unicode_ci`) | `001-create-database.sql` — the database is created by the command; the file is for a manual `psql` |
| `002-schema.sql` — every table, key, index, check, with `CREATE TABLE IF NOT EXISTS` | `002-schema.sql` — the same tables (identical to `../supabase/schema.sql`), with Row Level Security |
| `003-seed-data.sql` — starter faculties, departments, degree courses, categories, languages (`INSERT IGNORE`) | (the starter rows are inside `002`) |
| `004-flexible-degree-checks.sql` — repeatably upgrades existing degree and semester checks | runtime schema migration |
| `005-management-workspace.sql` — adds the manager role and isolated manager session type on existing MySQL / MariaDB databases | runtime schema migration |

No tables are dropped or truncated, and the commands are safe to repeat; an existing database keeps its data. The MySQL upgrade replaces only named CHECK constraints so older databases accept the expanded plan and semester ranges. **The app never builds the first tables by itself**: on MySQL a missing table gives `PORTAL_DATABASE_NOT_READY` ("run `npm run setup:db`"); on PostgreSQL later additions are applied by the app itself. Other commands: `npm run setup:db -- check` (engine, version, answer time) and `npm run setup:db -- describe` (what is set, never a password).

### With phpMyAdmin (XAMPP / WAMP)

1. Start Apache and MySQL in the XAMPP / WAMP control panel and open phpMyAdmin (`http://localhost/phpmyadmin`).
2. **SQL** tab → paste `database/install/mysql/001-create-database.sql` → **Go**. (Or create a database named `ullms` with collation `utf8mb4_unicode_ci`.)
3. Pick the `ullms` database on the left → **Import** → choose `002-schema.sql` → **Go**; then import `003-seed-data.sql`, `004-flexible-degree-checks.sql` and `005-management-workspace.sql`.
4. In `ullms.conf` / `.env.local` set nothing (the local default is exactly this), or `DATABASE_URL=mysql://root:@127.0.0.1:3306/ullms`, set `ADMIN_USERNAME` / `ADMIN_PASSWORD`, and run `npm run dev`.

Importing again is harmless. If an import stops on a size limit, raise `upload_max_filesize` / `post_max_size` in `php.ini`, or use `npm run setup:db`, which has no such limit.

### Changing the tables later (migrations)

Migrations preserve tables and data. A MySQL upgrade may replace a named CHECK constraint when its accepted range changes; it never drops a table, renames data away, or rewrites stored rows. The MySQL schema files are *generated* from what PostgreSQL really built, so the engines cannot describe different tables: load `install/postgres/002-schema.sql` into a throw-away PostgreSQL database and run `REF_DATABASE_URL=postgresql://… node scripts/build-mysql-schema.js` (maintainers only; it needs `pg`). `tests/install-files.test.js` fails when the two folders list different tables or columns.

## What the MySQL translation covers — and what it refuses

Translated by the tokenizer-based rewriter (not by regular expressions, so a `$1` or `--` inside a string or comment is left alone): the `public.` prefix, `"quoted"` names, MySQL-only reserved words (`change`, `before`, `rows` …) in backticks, `ILIKE`, `::type` casts, `COUNT(*) FILTER (WHERE …)`, `INTERVAL '1 day'` and `make_interval` with one unit, `GREATEST` / `LEAST` (PostgreSQL ignores `NULL`), `EXTRACT(EPOCH FROM …)`, `date_trunc`, `jsonb_*` basics, `ARRAY_AGG` / `ANY(list)` / empty arrays, `NULLS FIRST|LAST`, `DISTINCT`, `FOR UPDATE` / `FOR SHARE` (`LOCK IN SHARE MODE` on MariaDB), `INSERT … ON CONFLICT DO NOTHING | DO UPDATE` (`INSERT IGNORE` / `ON DUPLICATE KEY UPDATE`, also partial and functional unique rules through hidden generated columns), `RETURNING` on `INSERT`/`UPDATE`/`DELETE`, `UPDATE`/`DELETE` that read their own table in a subquery (MySQL error 1093), `BEGIN` / `COMMIT` / `ROLLBACK` / savepoints, `pg_advisory_xact_lock` (`GET_LOCK`, released at the end of the transaction), error codes (`1062` → `23505`, `1452` → `23503` …).

Everything else is **refused with an `UnsupportedSqlError` in plain words** (a wrong guess would corrupt data): DDL such as `CREATE` / `ALTER` / `DROP` (schema belongs to the install files), multi-unit `make_interval`, a data-modifying CTE that is not `WITH … INSERT`, and the like. The few statements of the app that PostgreSQL does in one clever statement have a **hand-written MySQL form** in [`../lib/mysql-queries.js`](../lib/mysql-queries.js), chosen by a `/*mysql:name*/` comment at the start of the statement (an ordinary comment on PostgreSQL). A test checks that every marker has a form and every form is used.

MySQL sessions run `READ COMMITTED`, UTC time, `PIPES_AS_CONCAT`, `utf8mb4_unicode_ci`; `rowCount` is the number of rows *matched* (like PostgreSQL), not only changed; `GROUP_CONCAT` may return up to 16 MB (the default 1 KB would cut lists).

## Tests — what is mock and what is real

| Test file | Kind | Needs |
|---|---|---|
| `tests/database-dialect.test.js` | **unit**: the text the translator produces | nothing |
| `tests/database-module.test.js` | **unit** with a *fake* `pg` pool: named connections, pass-through, transactions, folder independence | nothing |
| `tests/install-files.test.js`, `tests/mysql-queries.test.js`, `tests/support-chat-config.test.js`, `tests/db-env.test.js` | **unit**: files read as text, settings, wiring, fake pools | nothing |
| `tests/real-database.test.js` | **integration on real servers**: the app's stores (accounts, tokens, pins, trash, imports, dashboards …) on a throw-away database built from `install/<engine>` | `ULLMS_TEST_SERVERS` |
| `tests/support-chat-database.test.js` | **integration on real servers**: the whole support chat in the database, incl. concurrency of escalations, purge, PostgreSQL self-creating the chat tables, MySQL's "run setup:db" message | `ULLMS_TEST_SERVERS` |
| `tests/support-mongo.test.js` | **integration on a real MongoDB**: the same chat on MongoDB | `MONGODB_TEST_URI` |

```text
ULLMS_TEST_SERVERS="mysql://ullms:PASSWORD@127.0.0.1:3306/,mysql://ullms:PASSWORD@127.0.0.1:3307/,postgresql://postgres:PASSWORD@127.0.0.1:5432/" npm test
```

Use any number of servers (comma separated); the user needs the right to create and drop databases, and only databases named `ullms_it_*` are ever touched. Without these settings the integration tests are reported as **skipped**, never as passed.

## Limits you should know

- The schema is written for MySQL 8.0+ / MariaDB 10.4+ (JSON and generated columns) and PostgreSQL 14+. **Actually run here: MariaDB 10.11, MySQL 8.0.46 and PostgreSQL 16.** Older versions were not run, so treat them as untested.
- MySQL cannot correlate an outer column inside a derived table; SQL that needs it is written with joins instead (and runs on PostgreSQL too).
- The translator is checked against the app's own statements and on real servers; a *new* statement with an unusual PostgreSQL feature may raise `UnsupportedSqlError` the first time it runs on MySQL — add a `/*mysql:name*/` form, or write it in the common subset.
- Free hosted MySQL plans differ in what they allow (`GET_LOCK`, generated columns); a local XAMPP / MariaDB / VPS MySQL allows everything used here.
