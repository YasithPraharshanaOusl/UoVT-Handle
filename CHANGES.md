## Support chat moved to MongoDB

- `lib/support-store.js` now keeps conversations, messages, the bot knowledge base, canned replies, bot misses and handoffs in MongoDB. Support-team accounts (`portal_staff`) stay in Supabase.
- New: `lib/mongo.js`, `mongodb/support-chat-schema.js`, `npm run setup:support-db`, `tests/support-mongo.test.js` (runs when `MONGODB_TEST_URI` is set).
- `supabase/schema.sql` no longer creates the chat tables. `supabase/drop-support-chat-tables.sql` removes them from an existing database (old chat history is not copied).
- New environment variables: `MONGODB_CONNECTION_STRING`, optional `MONGODB_DB_NAME`, `MONGODB_POOL_MAX`.

# What changed — session 3

## 1. Deactivate or delete own account — `/account/settings` (bottom)
- **Deactivate**: needs the current password, signs the student out everywhere, nothing is deleted. Signing in again with the password reactivates the account automatically (lands on the dashboard with a "welcome back" note).
- **Delete**: needs the current password **and** typing `DELETE`; removes the student row (sessions, reset/verification rows go with it). They can sign up again later.
- An account an **admin** disabled is *not* reactivated by signing in (only self-deactivated ones are). Admin enable/disable clears the self-deactivated flag.
- Both actions are rate limited and written to the security log (`account_deactivated_by_student`, `account_deleted_by_student`).
- New columns on `portal_users`: `self_deactivated_at`, `last_login_at`, `previous_login_at`, `login_count` (schema marker `platform-schema-v5`, created automatically on first request; also appended to `supabase/schema.sql`).

## 2. Student dashboard — `/account/dashboard`
Member-for days, total sign-ins + last visit, number of subjects/links for the current semester (per category, linking to the library), subjects per semester bars, profile-completeness %. No new tables: library numbers come from the existing cached resource list. Link added to the library sidebar and settings page.

## 3. Two new themes: Rose (soft pink) and Lavender (soft purple)
Display panel -> Theme. Pill buttons/tabs, gradient hero, soft shadows. Saved in the browser like the other themes. CSS at the end of `pages/css/theme.css`.

## Tests
`tests/student-self-service.test.js` (7 tests): dashboard, wrong/right password for deactivate and delete, DELETE word, reactivation rules, theme presence. `npm test` = 34 passing. Database SQL for the new functions was **not** run against a real Supabase database (no connection from the sandbox).

---

# What changed — session 2

## 1. Supabase CA certificate is now an environment variable (no file)
- `certs/` folder and the `readFileSync` fallback are removed; `vercel.json` no longer ships it.
- `SUPABASE_DB_CA_CERT` accepts the certificate pasted any way: real new lines, literal `\n`, one line with spaces, with quotes, or just the base64 body (`normalizeCaCertificate()` in `lib/config.js`).
- Startup warns (names only) when the variable is missing for a Supabase URL or does not contain a readable certificate.
- Local development: put the same text in `.env`.

## 2. Student profile & settings — `/account/settings`
- Students can change: **their name** (new `display_name`, shown in the welcome line), university index number, **campus / faculty / department** (new entries still go to admin approval), semester, gender, birthday, telephone, and **password** (current password required, other devices are signed out).
- E-mail is shown but stays read-only (changing it needs re-verification; ask an admin). Link added in the library sidebar.
- New column `portal_users.display_name` (created automatically, also in `supabase/schema.sql`).

## 3. Admin-editable About, Services and Contact pages — Admin > **Site pages**
- Admin edits all text, and adds / removes / reorders: About steps, **Services cards**, Services steps, Contact side links; Contact has e-mail, phone, WhatsApp, Telegram, address, hours (empty = hidden). `CONTACT_EMAIL` env still works as a fallback.
- Services cards are generated from the list: a card either opens a library category (link built automatically) or any https / site address, and can show “N resources available” (counts only, refreshed every 5 minutes).
- Every save is validated in `cleanContent()` (https links only, length limits, max items), escaped on output, and written to the security log. “Reset to original text” restores the defaults.
- New table `portal_site_content` (created automatically).

## 4. Speed: server-rendered, cached public pages
- The finished HTML of About / Services / Contact is kept in memory; content is read memory -> Redis (if configured) -> database, and a database outage still shows the last good copy or the original text.
- These three pages skip the per-visitor device cookie so the host CDN may cache them: `Cache-Control: public, s-maxage=60, stale-while-revalidate=600`. After an admin saves, visitors see the change within about a minute.

## Files
New: `lib/site-content.js`, `lib/site-pages.js`, `pages/team/admin/site.jsx`, `pages/js/site-editor.js`, `pages/css/site-editor.css`, `tests/site-content.test.js`.
Changed: `lib/config.js`, `lib/portal-store.js`, `lib/admin-layout.js`, `server.js`, `pages/about.jsx`, `pages/services.jsx`, `pages/contact.jsx`, `pages/account.jsx`, `pages/js/organization-selector.js`, `pages/css/account.css`, `pages/css/content.css`, `supabase/schema.sql`, `vercel.json`, `.env.example`, `ARCHITECTURE.md`, docs.
Removed: `certs/`.

## Vercel steps
1. Add `SUPABASE_DB_CA_CERT` (Production + Preview) with the certificate text. Remove unused `SUPABASE_URL`, `SUPABASE_HOST`, `SUPABASE_ANON_KEY` if you like (the app ignores them).
2. Redeploy. The first request creates the new table/column automatically.
3. Optional: `CONTACT_EMAIL`.

## Not verified here
The sandbox had no network, so `npm install` was impossible: the new tests for config / content / caching ran and pass (8), but the page-compile test and the database SQL were **not** run. Run `npm install && npm test` once, then open /team/admin/site, /account/settings and /services on staging.

---

# Session 1 (earlier)

Name: **UoVT Student Learning Space Handle** (short: **Student Learning Space**).

## Done in this session
**Name** — new name in titles, nav, footer text, e-mails, admin/developer layout, README, package.json (`lib/config.js` holds `APP_NAME` / `APP_SHORT_NAME`).

**E-mail is optional (P0, S28)**
- `lib/mail-service.js`: `isConfigured()`; `SMTP_PASS` accepted as well as `SMTP_PASSWORD`.
- Sign-up no longer fails when SMTP is missing. If an admin asked for e-mail verification but mail is off, the new account is created and **waits for admin approval** instead (`effectiveSettings()` in `pages/account.jsx`, `requireApproval` in `createUser`).
- Developer sign-in: the e-mailed code is used only when `DEV_EMAIL` is set **and** SMTP works. If SMTP is missing or sending fails, sign-in falls back to username + password + `DEV_VERIFY_TOKEN` (the challenge is marked in the database; a blank code is accepted only for such a challenge).
- E-mail address is **required** on the sign-up form and any domain is accepted (UoVT students and other campuses). Wording changed from "university email" to "email address".

**Config (P0, I25, S16)**
- `lib/config.js`: required vs optional variables, trims stray spaces in variable names (`SUPABASE_HOST =`), warns about half-configured SMTP / developer / Redis, `envReport()` lists names only.
- `.env.example`, `.gitignore` (the real `.env` / `_env` must never be zipped or committed).
- Supabase CA certificate: see session 2 (now read from the `SUPABASE_DB_CA_CERT` variable; `certs/` removed).

**Developer console**
- New **SQL console** (`/team/develop/console`): read-only (SELECT / WITH / EXPLAIN / SHOW), one statement, READ ONLY transaction, 5 s timeout, 500-row cap, secret columns hidden, login-secret tables blocked, every query written to the security log. Code suggestions for keywords, tables and columns (context aware), history, example queries, CSV download (formula-safe).
- Rules live in `lib/dev-console.js` (tested).
- System page now reports SMTP as optional.

**Themes and accessibility (all pages)**
- Display panel: Auto (time of day), Light, **Eye care** (warm, low blue light), **Sepia**, Dark, **Night** (dark + warm); text size Normal / Large / Extra large; visible keyboard focus; respects "reduce motion".

**Tests** — `npm test`: 18 tests (config, mail optional, SQL console rules, read-only transaction, console page, developer fallback sign-in).

## NOT done yet (see ROADMAP_STATUS.md)
Almost all of P1–P6 is still open: CSRF tokens, CSP, MFA, multi-admin, audit log, student profile editing page, favourites/search, bulk CSV import, store split, staging/CI, etc. They are planned for the next sessions, one phase at a time.
# What changed — Phase 0 quick fixes

## Loading, caching and scheduled backup safety
- Fixed navigation loading feedback so hash-only links, modified clicks, external/protocol links and cancelled submissions do not leave the loading screen stuck. Back/forward cache restores now hide it, and an 8-second safety timeout restores disabled submit buttons.
- Versioned CSS and JavaScript assets now receive the documented one-year immutable cache header from the static middleware.
- Scheduled Redis backups no longer include `portal_sessions` and therefore do not copy session token material. When Redis is not configured, the cron performs only `SELECT 1` and does not build a discarded student-data dump.
- The injected loading screen now uses `APP_NAME` rather than a hard-coded product name.

Tests for the loading and backup policies are included. `npm test` requires the dependencies from `package.json` to be installed.

## Audit fixes (security review of 6 Nov 2026)
- **Student lock-out is temporary.** 5 wrong passwords pause the account for `AUTO_LOCK_MINUTES` (default 15) and it unlocks by itself. Admin locks never expire. A password reset clears only the automatic lock. Auto device blocks expire after `AUTO_BLOCK_HOURS` (default 2); manual blocks stay.
- **Same login message** for unknown username and wrong password (no attempts-left hint).
- **Password reset** checks the token before scrypt, and `/account/reset-password` is rate limited (20/hour per address).
- **xlsx removed.** Bulk import uses `read-excel-file` (.xlsx) and a built-in CSV reader, with row/column/cell limits. Old binary `.xls` is no longer accepted.
- **Developer SQL console:** secret columns cannot be named (no aliasing), JSON row functions are refused, and output is masked by value shape (long hex) and by JSON key as well as column name.
- **Fail-open removed for sign-in routes:** if the rate-limit database check fails, sign-in/reset routes use a stricter in-memory limit; POSTs to /account and /team return 503 if the device-block check cannot run. General API traffic still fails open.
- **Hacker trap:** at most 20 stored hits per address per minute; query-string payloads no longer count toward blocking a device (only probe paths do).
- **CSRF:** a POST with cookies but no Origin / Sec-Fetch-Site / Referer is refused.
- Admin "trust this device" cookie now lasts 30 days like the server session. `TRUST_PROXY` env sets the proxy hop count.
- Support: bot on/off + greeting are admin-only (server-side); staff escalation page renamed "Support escalations".
- UI: bulk-import visibility controls scoped per form; preferences work with blocked storage; `<html lang>` follows the language; support handoff/close/rating show errors and can be retried; "Connection interrupted" status after repeated poll failures.
- Not done: synchronizer CSRF tokens, enforced CSP (needs nonces), distributed trap jail, live staging penetration test.
