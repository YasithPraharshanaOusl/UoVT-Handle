# Roadmap status (the roadmap, 56 items) — after session 1

Legend: DONE · PARTIAL · TODO

## P0 Quick wins
- B-01 loading feedback: DONE (navigation guards, bfcache handling, cancellation recovery and safety timeout)
- B-02 versioned asset caching: DONE (static middleware sets immutable headers)
- B-03 scheduled backup safety: DONE (no sessions, no discarded dump without Redis, database ping fallback)
- B-11 injected product name: DONE (`APP_NAME`)
- S16 secrets out of zip: DONE in this zip (.gitignore, .env.example). **You must still rotate the keys that were in `_env`.**
- I25 config validated once: DONE
- I14 /healthz: DONE (already existed)
- S28 DEV_EMAIL with real SMTP: PARTIAL — logic + fallback tested with fakes; needs a real SMTP test on staging
- S22 remove legacy Redis import: TODO
- S21 maintenance blocks APIs test: DONE (`lib/maintenance-gate.js`, `tests/maintenance-gate-and-ci.test.js`)

## P1–P6
All TODO except what the earlier update already covered (S1, S3 doc, S4, S5 partly, S25, I24, I22 partly, S23 basic tests).

## New requests
- Rename: DONE
- Mail optional + email required + any domain: DONE (needs staging test)
- Developer SQL console with code suggestions: DONE (needs a check against the real Supabase database)
- Eye-care themes + text size: DONE (visual check in a browser needed)
- Developer UI "international standard" rework (`admin-calm.css` calm UI, overview health cards, backups, audit viewer, bulk throttle clears): PARTIAL — command palette / feature flags remain TODO; `admin-calm.css` and `CTL-10` controls are DONE (`pages/team/develop/security.jsx`, `lib/developer-ui.js`).
- Student editable profile page: DONE in session 2 (`/account/settings`; needs staging test). Richer student UI (pins, search, dashboard, Start-here strip, Smart TV / D-pad support): DONE (`pages/js/dashboard.js`, `pages/js/library.js`, `pages/js/tv-dpad.js`).
- Admin edits About / Services / Contact + cached SSR pages: DONE in session 2. CSV/XLSX resource import, templates/exports (`CTL-09`), resource click analytics, and student announcements: DONE. Admin degree/period scoping (`DEG-01..16`, `UX-01..09`), timed system pause (`CTL-03`), native escalations (`CTL-07`), and people lifecycle + per-student chat blocks (`CTL-02/04/05/06`): DONE (unit-tested; live Postgres & browser verification pending).

## Suggested next session
P2 first (split portal-store.js + tests), as the roadmap advises, or P3 security (CSRF, CSP, session binding) — your choice.

## Session 3
- Student dashboard (basic stats): DONE (/account/dashboard; Pin Board quick access is DONE with five per-user pins and category filtering)
- Student deactivate / delete own account: DONE (needs staging test)
- Rose + Lavender themes: DONE (visual check in a browser needed)

## Added in this release
- Support workspace at `/team` (staff login, inbox, conversation view, saved replies, dashboard, bot answers editor, support→admin escalations, staff accounts). Code: `lib/team.js`, `lib/support-store.js` (accounts table setup in `lib/support-schema.js`).
- Student/guest chat widget (bot first for students, contact-only chat for guests) — `/api/support/*`, `pages/js/support-widget.js` (loaded on first click by `pages/js/site-preferences.js`).
- Security headers: Permissions-Policy, HSTS (HTTPS only), CSP in report-only mode.
- Tests: `tests/support.test.js`.
See `CHANGES.md` (section "Earlier updates") for the full done / not done / future list.

- Update 5: bot misses -> "Add answer" link (#8), admin JSON download of all support chats (#14). See `CHANGES.md`, "Earlier updates", section 1e.
- Update 6: security fixes (source disclosure, upload before auth, encoded-slash page access, CSRF source check, staff login limit), hacker trap + hacker hall, dark theme for support pages. See `CHANGES.md`, "Earlier updates", section 1f.

- Chat poll uses a 45-second remembered session lookup and adaptive waits with jitter; the translator and display panel load on demand; `.nvmrc`, `npm run audit` and Dependabot added. See `ARCHITECTURE.md` (conventions) and `CHANGES.md`.

## Session 4 (the improvement plan, see `plan.md`)
- Theme tokens, smooth theme switching, public and student pages on tokens, design-system document: DONE (real-browser check still pending).
- Faster pages: parallel reads, query time limit, edge cache for public pages, server-side paging, session memory for the chat poll: DONE.
- Runbook, README story, `.env.example`: DONE. `.env.example` is now checked by `npm test` (IMP-06).
- `/team/develop/health` and `/healthz?deep=1` (developer session): DONE. Plain `/healthz` stays free.
- One release log: DONE (`CHANGES.md`; the older update report is merged into it).
- Still waiting for you: rotate the keys, the real-browser checks, the *Confirm* lines in `docs/RUNBOOK.md`.
- Developer System page has a live database check button; sign-in session table in `ARCHITECTURE.md` is tested against the code; a test guards against unused files.
- Brand spelling lint and documents-match-code tests for the theme lists (brand lint).
- Route smoke test that runs the real server without a database.
- `npm run check` runs every check with one line per step.
- S21 maintenance blocks APIs: DONE and tested. CI file with audit: DONE. High-severity package fixed.

## Audit against the code (what is really done, read from the files)
Checked item by item; each line names the file that proves it. Status words: DONE, PARTIAL, TODO.
- Same-origin check for forms and API calls (CSRF source check): DONE (`lib/security.js`, `sameOriginGuard`).
- CSP: PARTIAL. It is sent in report-only mode (`server.js`); turning it on needs a clean report period first.
- Developer audit trail with filters and CSV / JSON export: DONE (`pages/team/develop/security.jsx`, including bulk throttle clear & download).
- Backups: DONE for download and the nightly job (`pages/team/develop/database.jsx`, `api/cron.js`). A restore drill is written in `docs/RUNBOOK.md`; it has not been run.
- Developer UI rework: PARTIAL. Done: calm layer (`pages/css/admin-calm.css`), health cards, live check, SQL console, hacker hall, security controls. Not started: command palette, feature flags.
- Bulk approve of students: TODO (bulk import + CSV templates for resources & students are DONE, `pages/team/admin/submit.jsx`, `pages/team/admin/student-import.jsx`).
- Student search, pins, dashboard & Start-here handbooks/timetables: DONE (`pages/account.jsx`, `pages/js/dashboard.js`, `pages/js/library.js`).
- Splitting `lib/portal-store.js`: PARTIAL (422 lines; organization lookups in `lib/portal-organization.js`, old Redis helpers in `lib/legacy-redis.js`, representative queries in `lib/representative-store.js`, notifications and team chat in `lib/inbox-store.js`, developer sign-in challenges in `lib/developer-login-store.js`, password reset and email verification in `lib/account-token-store.js`, editable page content in `lib/site-content-store.js`, the audit trail in `lib/security-event-store.js`, request limits and sign-in throttles in `lib/throttle-store.js`, announcements and pins in `lib/announcement-store.js`, resource votes, clicks and categories in `lib/resource-meta-store.js`, translator phrases and site languages in `lib/translation-store.js`, university / faculty / department admin queries in `lib/organization-admin-store.js`, sign-in sessions in `lib/session-store.js`, retention clean-up, storage report and ping in `lib/maintenance-store.js`, platform settings and account limits in `lib/settings-store.js`; developer overview queries in `lib/developer-overview-store.js`, admin dashboard counters in `lib/admin-dashboard-store.js`, student account queries in `lib/student-account-store.js`, device blocks and the login lock-out in `lib/login-lock-store.js`, the admin user list and account actions in `lib/user-admin-store.js`, admin resource queries in `lib/resource-admin-store.js`, the developer console queries in `lib/developer-console-store.js`, organization lists and request review in `lib/organization-review-store.js`, resource listing, saving and import in `lib/resource-store.js`, schema preparation in `lib/platform-schema.js`; the rest of the store is the pool, the memory, the old Redis import and the list of functions).
- Legacy Redis import (S22): TODO, waits for your answer that the old data is already in Postgres.
