---
name: database-development
description: Design, implement, migrate, secure, troubleshoot, and test ULLMS relational database features for MySQL/MariaDB and PostgreSQL. Use whenever changing tables, columns, indexes, constraints, SQL queries, transactions, database stores, schema setup, migrations, data imports, backups, or database performance.
---

# ULLMS Database Development Skill

Use this skill for **every task that reads, writes, migrates, imports, exports, backs up, restores, or changes relational database data or structure** in ULLMS.

The database layer is a core project boundary. Work must preserve the single-process architecture, relational data model, MySQL/MariaDB and PostgreSQL compatibility, existing data, and the established database abstraction.

## 1. Read the actual database architecture first

Before changing code, inspect the relevant sections of:

- `database/README.md` — supported engines, configuration, SQL dialect, setup files, migrations, tests, and limitations.
- `ARCHITECTURE.md` — request flow, database boundary, stores, schemas, and project structure.
- `database/index.js` — connection pools, query API, transactions, named connections, setup, health, and close.
- `database/config/settings.js` and `database/config/tls.js` — engine selection, settings, credentials, and TLS rules.
- `database/engines/postgres.js` and `database/engines/mysql.js` — driver behavior and result normalization.
- `database/dialect/` — tokenizer-based PostgreSQL-to-MySQL translation and supported syntax.
- `lib/portal-store.js` — the main composition point for database-backed stores.
- The relevant `lib/*-store.js`, `lib/*-schema.js`, and `lib/mysql-queries.js` files.
- `database/install/postgres/` and `database/install/mysql/` — the real schema and upgrade files.
- Relevant database, store, migration, and install-file tests.

Do not rely on an old memory of the schema or a partial code excerpt. Fetch and inspect the current implementation and the exact SQL involved before editing it.

## 2. Preserve the architecture and database boundary

ULLMS has one Node.js application process and one reusable relational database module:

```text
pages / browser
      |
      v
api/* or server-rendered page handlers
      |
      v
lib/*-store.js  +  lib/*-schema.js
      |
      v
lib/portal-store.js
      |
      v
database/index.js
      |
      +-- PostgreSQL (pg pool, native PostgreSQL SQL)
      |
      +-- MySQL / MariaDB (same SQL contract, translated by database/dialect)
```

Rules:

- The `database/` folder is the only application layer allowed to talk directly to a relational database server.
- Database connections and drivers must not be opened from `pages/`, `api/`, components, or browser scripts.
- Feature data access belongs in the appropriate focused store module under `lib/`.
- Add the store to `lib/portal-store.js` using the established factory/composition pattern.
- Keep schema creation/upgrade logic in the appropriate schema module or database install SQL, not scattered inside route handlers.
- API and page code must call store functions rather than assemble SQL.
- Browser JavaScript must call the documented API; it must never connect to MySQL/PostgreSQL or receive database credentials.
- Do not introduce an ORM, a second Node process, an HTTP database microservice, another relational database, or a new primary NoSQL store as a shortcut.
- MongoDB and Redis are optional add-ons for the specific existing features that use them. Structured ULLMS records remain in the relational database.
- Named connections must be explicit and must not silently fall back to the main connection.

The database module is deliberately independent of the rest of the application. Do not make `database/` import `lib/`, `api/`, or `pages/`.

## 3. Supported engines and common SQL dialect

The application uses one SQL contract based on PostgreSQL syntax:

- Numbered parameters: `$1`, `$2`, ...
- `RETURNING`
- `ON CONFLICT`
- `ILIKE`
- PostgreSQL casts and supported expressions.

On PostgreSQL, the underlying `pg` pool is used directly. On MySQL/MariaDB, the application translates supported SQL using the tokenizer-based translator in `database/dialect/`. The translator is not a general PostgreSQL emulator.

Supported engine configuration:

- Explicit `DB_ENGINE=mysql` / `mariadb` or `DB_ENGINE=postgres` / `postgresql` takes precedence.
- Without an explicit engine, the `DATABASE_URL` scheme or supported environment settings determine the engine.
- A fresh local development setup defaults to MySQL/MariaDB for XAMPP/WAMP compatibility.
- Production must have explicit database configuration; never assume the development default is safe for production.
- PostgreSQL/Supabase legacy environment variable names are PostgreSQL inputs only.
- MySQL must not accidentally connect to an old PostgreSQL URL left in the environment.

Never write SQL that works only on PostgreSQL unless you also provide a tested MySQL form using the existing mechanism.

### Before adding a SQL statement

1. Check whether the syntax is in the supported list in `database/README.md`.
2. Search for similar statements already used and tested by the application.
3. Run the statement through the unit-tested translator where relevant.
4. If the query needs unsupported MySQL syntax or semantics, do not guess.
5. Prefer a portable rewrite in the common SQL subset.
6. If an equivalent MySQL statement cannot safely be derived, add a named hand-written form to `lib/mysql-queries.js` using the established `/*mysql:name*/` marker, and register it in the existing overrides/composition path.
7. Add translator tests and real-engine integration tests.

An unsupported query must fail clearly with `UnsupportedSqlError`; never bypass the translator or send half-translated SQL to MySQL.

Do not add DDL (`CREATE`, `ALTER`, `DROP`) to ordinary application store queries. Schema belongs in install files and controlled schema migration code.

## 4. Writing safe queries

- Always use parameterized SQL. Never interpolate usernames, IDs, dates, filters, or request strings into SQL.
- Use the PostgreSQL placeholder form `$1`, `$2` so both engines receive the same contract.
- Never construct identifiers (table names, column names, sort directions) from untrusted input. For unavoidable dynamic identifiers, use a strict allow-list of source-code constants.
- Validate IDs and scalar values before calling the store; use strict helpers such as `lib/api-validate.js` at the boundary.
- Do not assume query parameters are strings or numbers. Reject arrays, objects, booleans, exponent notation, whitespace-padded IDs, unsafe integers, and unexpected types where the contract requires a scalar.
- Select only the columns the caller needs. Avoid `SELECT *` for application-facing reads.
- Return a deliberate, stable data shape from stores. Do not leak raw rows containing password hashes, tokens, private email addresses, audit metadata, or internal columns.
- Use explicit aliases for joined columns so duplicate column names cannot overwrite one another in driver result objects.
- Use deterministic ordering. Add a unique tie-breaker (usually the primary key) to paginated lists.
- Set sensible limits and use pagination for potentially large datasets.
- Avoid N+1 query patterns. Prefer a bounded join or a small set of queries over one query per row.
- Avoid loading unbounded blobs or large JSON values when the caller only needs a summary.
- Be deliberate about NULL, boolean, BIGINT, JSON, array, and date behavior; PostgreSQL and MySQL types are not identical.
- Never assume MySQL's changed-row count has the same meaning as PostgreSQL's. The database layer normalizes `rowCount` to the matched-row contract documented in `database/README.md`.

## 5. Transactions, concurrency, and data integrity

Use the database module's transaction API or the established transaction/client pattern in the relevant store.

- Wrap related writes in one transaction when they must succeed or fail together.
- Commit only after all required changes and validation succeed.
- Roll back on every failure path and always release the client.
- Keep transactions short. Do not hold a database transaction open while waiting for user input, calling email services, making network requests, or performing slow file operations.
- Use row locks, unique constraints, conditional updates, or other database-level guards where two concurrent requests could race.
- Do not rely on a prior page load or client-side check to enforce uniqueness or state transitions.
- Use a database constraint for invariants that must never be violated.
- Handle expected unique, foreign-key, and check-constraint conflicts as domain outcomes; do not expose raw driver messages.
- Use atomic SQL updates for counters, status changes, claims, and quotas.
- Use idempotency or unique keys for retryable jobs and operations where duplicate execution would cause damage.
- Use an explicit transaction for multi-step migrations or writes that must be atomic.
- Preserve correct lock ordering to reduce deadlocks, and retry only when the existing application convention makes the retry safe.

Never delete or overwrite another user's data because an ownership value came from the browser. Ownership and scope must be checked in the store query itself.

## 6. Schema design and naming

Follow the existing `portal_*` table and index naming conventions.

- Use relational foreign keys where they express real ownership and integrity relationships.
- Add primary keys and unique constraints for true identity/uniqueness rules.
- Add indexes for actual filter, join, sort, ownership, and foreign-key lookup patterns.
- Avoid indexes that duplicate an existing leading-column index without a demonstrated query need.
- Use the existing timestamp conventions and UTC behavior.
- Store date-only facts as date-only values instead of pretending they are timestamps.
- Use the correct numeric type and safe bounds for IDs, counters, money-like values, and sequence numbers.
- Store JSON only when the data is genuinely document-shaped or variable. Do not put core relational relationships into a JSON string.
- Be careful with MySQL/MariaDB reserved words, collation, case sensitivity, generated columns, JSON support, and index limits.
- Keep table/column semantics consistent between PostgreSQL and MySQL install files.
- Do not make the schema incompatible with the supported baseline versions: MySQL 8.0+, MariaDB 10.4+, PostgreSQL 14+ (see `database/README.md`).

Before adding a column or table, search the schema and existing migrations to ensure it does not already exist under another name. Update the platform schema version/migration marker only when the established schema mechanism requires it.

## 7. Install files and migrations

The installation system is intentionally different between engines:

### New empty database

- MySQL/MariaDB install files live in `database/install/mysql/`.
- PostgreSQL install files live in `database/install/postgres/`.
- The setup CLI runs the files in sorted filename order.
- Never edit a historical migration in a way that changes the meaning of an already-applied migration. Add a new additive migration for existing installations.
- Ensure the initial install produces the same logical schema in both engines.
- Keep starter/seed data repeatable and safe for re-running, using the existing engine-specific convention.

### Existing MySQL/MariaDB databases

MySQL does not automatically receive later application schema changes on startup. When adding a schema change:

1. Add the new numbered SQL file in `database/install/mysql/`.
2. Make it additive and safe for the supported repeatable setup process.
3. Preserve all existing rows and relationships.
4. Update install-file and schema-equivalence tests.
5. Document the exact upgrade path when the user must run it.
6. Do not assume a developer has already imported the new file into their local XAMPP/WAMP database.

### Existing PostgreSQL databases

Later changes may be applied through the application's established runtime schema migration functions, normally in the corresponding `lib/*-schema.js` module and invoked by the platform schema coordinator.

- Use the existing migration marker/version pattern to ensure a migration runs once.
- Do not create a second, competing migration tracker.
- Make the change safe for current installations as well as a fresh database.
- Keep Row Level Security policies, grants, and security boundaries correct where applicable.
- Keep `supabase/schema.sql` synchronized with the canonical PostgreSQL install schema when the project convention requires it.

### Generating MySQL schema

The MySQL base schema is generated from the canonical PostgreSQL schema using the repository's maintainer script and a throw-away reference database. Do not independently hand-edit large generated schema files and allow the two engines to drift.

For details, use `database/README.md` and `scripts/build-mysql-schema.js`.

### Migration safety

- Prefer additive changes: create new table, add nullable/defaulted column, add index, backfill in bounded steps, then enforce stricter constraints only after verifying the data.
- Do not use `DROP TABLE`, `TRUNCATE`, or destructive column replacement to make a test pass.
- Do not silently delete or normalize existing user data.
- For renames, use a compatibility migration or safe backfill plan appropriate to both engines.
- Consider table size and lock duration before adding indexes or constraints in production.
- Make migrations repeatable where the project convention expects it.
- Keep all DDL out of normal API request handlers.

## 8. Store module conventions

- Keep each feature's database methods in a focused `lib/<feature>-store.js`.
- Keep SQL/schema creation in the matching schema module if needed.
- Follow the dependency injection patterns used by `lib/portal-store.js`: pass `getPool`, `ensurePlatformSchema`, `clearMemo`, or the exact existing collaborators required by the store.
- Do not import the global database module from feature stores when the established design injects the pool.
- Keep store methods responsible for data access and database-level ownership checks; keep HTTP status codes and response formatting in the route layer.
- Keep HTML escaping out of SQL and keep API presentation out of the store.
- Memoize only data that is safe to cache and has a clear invalidation rule.
- Invalidate caches after successful writes, deletes, imports, role changes, visibility changes, or any operation that changes the cached result.
- Never cache private user data in a cross-user memo.
- Keep the store's returned API small and purposeful; avoid exposing raw generic query execution to page code.
- Preserve the established error semantics and distinguish missing records, conflicts, unsupported SQL, and unavailable databases.

## 9. Database configuration, secrets, and availability

- Keep credentials in environment variables or the private `ullms.conf` / `.env.local` files as documented.
- Never commit database passwords, connection strings, CA private keys, or backup credentials.
- Never print passwords or full connection URLs in logs, error pages, audit events, or diagnostics.
- Use verified TLS for remote database hosts according to `database/config/tls.js`; only local database hosts use the documented no-TLS local behavior.
- Do not weaken certificate checks to "fix" a connection error.
- Support named database connections only when the feature needs a genuinely separate connection and has explicit settings.
- A named connection must not silently fall back to main DB/local defaults.
- Handle database-not-configured and database-not-ready errors with the established helpful messages.
- Do not create the first tables from an ordinary page request.
- Use the database health/describe commands rather than exposing secret settings.
- Keep health checks bounded and avoid expensive full-table scans.
- Do not return SQL statements, schema internals, connection strings, or driver stack traces to ordinary users.

## 10. Backups, restore, imports, and bulk data

Any task that imports, exports, backs up, restores, cleans up, or bulk-updates data must be treated as potentially destructive.

Before implementation:

1. Identify the exact source and destination.
2. Identify whether IDs, foreign keys, sessions, passwords, tokens, and timestamps must be preserved or regenerated.
3. Define duplicate handling and idempotency.
4. Define rollback and partial-failure behavior.
5. Estimate record count, size, memory use, and database impact.
6. Check permissions and audit requirements.

Rules:

- Never run a destructive backup/restore/import or data cleanup against production without an explicit user-approved scope.
- Never drop, truncate, or overwrite existing tables by default.
- Validate backup integrity and target engine/version before restore.
- Prefer streaming or bounded batches rather than loading an entire large export into memory.
- Use transactions or checkpointed batches where appropriate; be explicit about what happens if the job fails halfway.
- Preserve relational integrity, and validate counts/relationships after import.
- Keep uploaded files outside public static directories and protect them with the appropriate access checks.
- Audit administrative data exports, restores, and bulk changes where the application already has an audit pattern.
- Do not include passwords, session tokens, reset tokens, or secrets in exports.
- Show an accurate completion/failure summary; never say a backup or restore succeeded without checking its result.

## 11. Performance and capacity

Design for the expected ULLMS scale and real query shape.

- Use `EXPLAIN` / `EXPLAIN ANALYZE` appropriately on representative data when available.
- Add an index based on an observed or clearly justified query plan, not guesswork.
- Avoid leading-wildcard searches on large tables unless an appropriate search strategy/index exists.
- Avoid `COUNT(*)` on huge tables on every page load where a cached or bounded summary is sufficient.
- Prefer keyset pagination for very large or frequently changing lists when the UI supports it.
- Use bounded connection pools and explicit query timeouts.
- Keep database work out of repeated per-component render paths.
- Ensure indexes do not grow without bound or impose unnecessary write overhead.
- Measure query latency and returned row counts when investigating performance.
- Keep connection acquisition, transaction length, and pool exhaustion in view.
- Use the existing memo cache only with correct per-user scoping and invalidation.

Do not add Redis/MongoDB as a premature workaround for an inefficient relational query.

## 12. Required testing

Use the correct level of tests and state clearly which level actually ran.

### Unit/static tests (no database server)

Run or add relevant tests such as:

- `tests/database-dialect.test.js` — tokenizer and MySQL SQL translation.
- `tests/database-module.test.js` — pool abstraction, named connections, query contract, transactions, isolation.
- `tests/db-env.test.js` — environment selection and secret-safe configuration.
- `tests/install-files.test.js` — install files, schema table/column consistency, and migration manifests.
- `tests/mysql-queries.test.js` — hand-written MySQL overrides and marker coverage.
- Feature store/schema tests and tests that verify ownership and permission boundaries.

A SQL string matching a unit test is not proof that it executes correctly on a real server.

### Real database integration tests

When test servers are available, use `ULLMS_TEST_SERVERS` with throw-away databases as documented in `database/README.md`. These tests may create and drop only the dedicated `ullms_it_*` databases.

Run the real app stores against both MySQL/MariaDB and PostgreSQL when the change affects common SQL, migrations, transactions, locking, JSON/arrays, generated columns, or any engine-sensitive behavior.

Never point integration tests at a real user database. Never broaden the test script's drop permissions beyond the documented test database prefix.

Without configured test servers, say that real database integration tests were skipped/unavailable; do not call them passed.

### Commands

Run the relevant checks:

```bash
npm test
npm run check
npm run audit
npm run setup:db -- describe
npm run setup:db -- check
```

For schema changes, also verify:

- Fresh install SQL for both supported engines.
- Existing-database upgrade SQL/migration path.
- MySQL schema equivalence and migration order.
- PostgreSQL runtime migration and RLS behavior where applicable.
- Store reads/writes and transaction rollback on the relevant engine(s).

Do not claim a migration has been applied to a live/local database unless it was actually run against that database.

## 13. Reporting and handover

When finishing a database task, state:

- Which tables, columns, indexes, constraints, stores, or queries changed.
- Which engine-specific install/upgrade files changed.
- Whether existing user data is preserved.
- Whether a manual MySQL/MariaDB import or `npm run setup:db` is required.
- Which unit/static tests passed.
- Whether real PostgreSQL and MySQL/MariaDB integration tests ran or were skipped.
- Any remaining migration, backup, deployment, or operational step.

If the project has a local developer database, do not assume it matches the latest repository migration. Tell the user the exact migration file/command needed and never claim local data was upgraded without evidence.

## 14. Completion checklist

- [ ] Current schema, store, and database docs were inspected.
- [ ] All relational access stays behind `database/` and `lib/*-store.js`.
- [ ] PostgreSQL and MySQL/MariaDB compatibility is addressed.
- [ ] All values are parameterized; dynamic identifiers are allow-listed.
- [ ] Ownership, constraints, concurrency, and transaction behavior are enforced at the database/store layer.
- [ ] Indexes support real query patterns and list results are bounded.
- [ ] PostgreSQL and MySQL install/upgrade paths are correct and do not discard existing data.
- [ ] PostgreSQL schema/runtime migration and Supabase schema are synchronized as required.
- [ ] Cache invalidation and audit events are correct.
- [ ] Tests cover the translator, stores, migrations, and supported engines as appropriate.
- [ ] Any skipped real database test or manual migration step is disclosed.
