# Database independence: investigation report

> **Update 2026-12-09: option C was built, differently from what is described below.** The app now has its own in-process `database/` module (see `database/README.md`) with two real engines, **MySQL / MariaDB** and **PostgreSQL**, chosen by `DB_ENGINE` (or by the URL protocol when `DB_ENGINE` is empty). A fresh development install with nothing configured connects to local MySQL (`127.0.0.1:3306`, `root`, empty password, database `ullms`); **production assumes nothing**. The application SQL is still written in PostgreSQL dialect; on MySQL / MariaDB a tokenizer-based translator (not regular expressions) rewrites it, emulates `RETURNING`, and a few hot queries have hand-written MySQL versions (`lib/mysql-queries.js`). Results are normalized to `{ rows, rowCount }`, transactions use one connection, and more than one named connection (`DB_CONNECTIONS`) is possible, each with its own engine. The **support chat** no longer needs MongoDB: it lives in the main database by default (`SUPPORT_CHAT_DB=database`), or in MongoDB when `MONGODB_CONNECTION_STRING` is set or `SUPPORT_CHAT_DB=mongodb`. Redis stays optional. Install files are in `database/install/mysql/` and `database/install/postgres/` (`npm run setup:db` picks the engine's files; phpMyAdmin can import them). Verified against real MariaDB 10.11, MySQL 8.0 and PostgreSQL 16 (see `CHANGES.md`); the MongoDB chat backend was **not** run against a real MongoDB in that check. Everything below is the earlier analysis: the sections that say "PostgreSQL only" or "MySQL would mean rewriting almost every store file" describe the state before this change.

> **Update 2026-11-27: option B was chosen and built.** `DATABASE_URL` is read first, `DB_CA_CERT(_FILE)`, `DB_PLAN` and `DB_LIMIT_MB` are the neutral names, every older `SUPABASE_*` name still works (`lib/db-env.js`), the texts say PostgreSQL, and `database/install/postgres/002-schema.sql` is a copy of `supabase/schema.sql`. No table or data was touched. The table below describes the state **before** this change.

Written 2026-11-26. Question: how tied is ULLMS to one database provider, and what would it take to be independent of it?

## Short answer

- **PostgreSQL provider: already independent.** The app talks to Postgres through the plain `pg` driver only. It does not use `supabase-js`, PostgREST, Supabase Auth, Storage or Realtime. Moving from Supabase to Neon, RDS, a VPS or any other PostgreSQL is a **configuration change**, not a code change.
- **PostgreSQL itself: not independent, and it should stay that way.** About 500 query calls in 38 files use PostgreSQL features (below). Moving to MySQL or SQLite would mean rewriting almost every store file.
- **MongoDB (support chat) and Upstash Redis (optional cache / limits)** are separate services with their own switches.

## Evidence

| Check | Finding |
|---|---|
| Driver | `pg` Pool, max 3 connections (`DB_POOL_MAX`, 1 to 20). No ORM. |
| Connection string | `SUPABASE_DB_CONNECTION_STRING`, with `SUPABASE_DB_URL` and **`DATABASE_URL` already accepted** (`lib/portal-store.js`). |
| TLS | `rejectUnauthorized: true`; own CA through `SUPABASE_DB_CA_CERT(_FILE)`; `DB_SSL=off` for local development. A Supabase-specific hint appears only when the host name contains `supabase.co`. |
| Proof of portability | This development environment runs the whole app, including every feature built in this session, on a **stock local PostgreSQL 16**, using the same `supabase/schema.sql` and the automatic migration on start. |
| Supabase-only things | Variable names (`SUPABASE_*`); `SUPABASE_PLAN` (only picks the limits shown on the developer Database page); `SUPABASE_ANON_KEY` is never used (the config check already says so); the folder name `supabase/` and its line in `vercel.json`; 41 `ENABLE ROW LEVEL SECURITY` lines (a safety lock for Supabase's public API; harmless and meaningless on other hosts). |
| Locks / pooler | No advisory locks, `FOR UPDATE` or `SKIP LOCKED`. Safe behind a transaction pooler such as PgBouncer. |
| PostgreSQL features in use (lines in `lib`, `api`, `pages`, `supabase`) | `ON CONFLICT` 60, `RETURNING` 92, `ILIKE` 30, `INTERVAL` 37, `GENERATED ... AS IDENTITY` 29, `JSONB` 12, `ARRAY_AGG` 10, `UNNEST` 7, `DO $$` blocks in the schema. No extensions are required. |
| MongoDB | Used only by the support chat (`lib/mongo.js`). `isMongoConfigured()` decides; without it the support workspace reports itself unavailable and the rest of the site works. |
| Redis | Upstash REST client (`@upstash/redis`), optional: health, site content and backup policy all check "is it configured" first. Not every use was traced in this pass. |
| No database at all | Pages answer a themed 503 with a request id; sign-in refuses instead of accepting (route smoke test). |

## Options

| | What | Risk | Size | My view |
|---|---|---|---|---|
| **A** | Change nothing. Document the move (below). | none | none | **Enough** if you only want freedom from Supabase. |
| **B** | Neutral names: `DATABASE_URL` first, `DB_CA_CERT(_FILE)`, `DB_PLAN`; every old `SUPABASE_*` name keeps working; error texts say "PostgreSQL" not "Supabase PostgreSQL"; a copy of the schema as `database/install/postgres/002-schema.sql`. No table or data touched. | low | small | **Recommended** if you want the code to read as provider-neutral. |
| **C** | A repository layer so another SQL engine can be plugged in. | high | very large (every store file and test) | Not recommended: only worth it if you must leave PostgreSQL. |
| **D** | Move the support chat from MongoDB into PostgreSQL (one dependency less). | medium (data move, chat tests) | medium | Only if you want to drop MongoDB; the repo already has `supabase/drop-support-chat-tables.sql` from the earlier move the other way. |
| **E** | Make Redis replaceable (adapter for plain TCP Redis). | low-medium | small-medium | Only if you leave Upstash. |

## How to move to another PostgreSQL today (option A)

1. Create the new database (PostgreSQL 14 or newer).
2. Set `DATABASE_URL` to its connection string (and `DB_CA_CERT_FILE` if the host needs its own CA; `DB_SSL=off` only on a private network or a local database).
3. Build the tables in the empty database: `npm run setup:db` (or run `database/install/<engine>/002-schema.sql` in any SQL editor, `psql` or phpMyAdmin; safe to run twice). **The app does not create the first tables by itself** (an empty database gives 503 pages with "portal_users does not exist"); it only applies later additions (`platform-schema-v34`) on top of an existing set. Checked 2026-11-27 on a fresh local PostgreSQL: schema file, then the app, gave 200 on every page with the 14 starter departments in place.
4. To keep the data: `pg_dump` the old database and `pg_restore` into the new one before step 3.
5. Check Developer > Database and `/healthz?deep=1`.

## What I need from you

Choose A, B, or B plus D / E. Nothing is changed until you say so.
