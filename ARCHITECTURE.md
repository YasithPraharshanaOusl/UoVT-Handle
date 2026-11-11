# Architecture guide (read this first)

A one-page map so you can change things without reading the whole project.

## How a request flows

```
browser ──> server.js ──> middleware (gzip, security headers, device block check, rate limit, maintenance mode)
                     ├──> api/*          JSON only (/api/..., /team/admin/api/..., /team/develop/api/...)  ──> lib/portal-store.js
                     └──> lib/page-renderer.js  loads pages/<name>.jsx  (compiled ONCE, then cached)
                                 └──> the page function(req, res) asks lib/portal-store.js for data and calls res.send(html)
```

Every response carries an `X-Request-Id` header (`req.id` in code). Quote it when reporting a problem so the matching log line can be found. `lib/request-context.js` writes the id in front of every `console.error` / `console.warn` line of that request and adds it as `requestId` to every JSON error body (status 500 and above).

**Backend / frontend split.** `api/` is the backend JSON layer. `pages/`, `component/`, `pages/css`, `pages/js` are the frontend.
The browser scripts in `pages/js` talk to the backend only through `/api/...` URLs. `lib/` is shared data/security code used by both.

`.jsx` files here are plain JavaScript functions that return HTML in a template string. There is no React.

## Sign-in sessions (one table)

| Who | Cookie name | Cookie path | Lasts | Where the lifetime is set |
|---|---|---|---|---|
| Student | `sessionToken` | `/` | 24 hours (30 days with "trust this device") | `lib/student-signin.js` (`SESSION_TTL_SECONDS`) |
| Admin | `adminSessionToken` | `/` | 8 hours (30 days with "trust this device") | `pages/team/admin/login.jsx` (`SESSION_TTL_SECONDS`) |
| Support staff | `staffSessionToken` | `/team/support` | 8 hours | `lib/team.js` (`STAFF_TTL`) |
| Developer | `devSessionToken` | `/team/develop` | 2 hours | `lib/developer-auth.js` (`SESSION_TTL_SECONDS`) |

The developer and staff cookies are only sent under their own path. That is why the deep health check also lives at `/team/develop/health`. A test (`tests/session-table.test.js`) fails when a number or name in this table stops matching the code.

## Folders

| Folder / file | What it is | Edit it when you want to… |
|---|---|---|
| `pages/css/tokens.css`, `scripts/check-theme-contrast.js` | **All theme colours** (`--t-*` tokens: Light, Dark, Night and seven tones), the shared spacing, radius, shadow, motion and layer tokens (`--sp-*`, `--r-*`, `--elev-*`, `--dur-*`, `--ease`, `--z-*`), and the check that every theme keeps text readable. `theme.css` only uses them | add or tune a theme (edit its block, then run `npm test`) |
| `server.js` | Middleware, page routes, form POST handlers, `/healthz`, `/sitemap.xml`. Calls `registerApi(app)` | change headers or a page route |
| `lib/support-store.js` | Support team data. Support-team **accounts** stay in Supabase (`portal_staff`); the **chat** (conversations, messages, bot answers, canned replies, misses, handoffs) is in MongoDB | change chat behaviour or retention |
| `lib/support-schema.js` | Support accounts table setup (Supabase side of the support store): `portal_staff` and its unique username index, the `'staff'` session type, Row Level Security, and the later `approval` column, each step guarded by a marker in `portal_migrations` (`support-schema-v1`, `support-schema-v2`). `createSupportSchema({ getPool, ensurePlatformSchema })`; moved out of `support-store.js` unchanged; the store hands both in as small functions that look the real ones up when they run | add a column to `portal_staff` |
| `lib/health.js` | The deep health check behind `/team/develop/health` and `/healthz?deep=1` (developer session): one small question each to Postgres, MongoDB and Redis, with timing; the developer-only call also says whether the admin and the developer still use the `.env` default (`staff`, `warnings`) | add a service to the deep check |
| `lib/permissions.js` | The permission table: which role (student, representative, support, admin, developer) may do which thing, as capability names such as `support.export`. `can(role, capability)` and `isAllowed(role, rolesOrCapability)`; `req.team.allow(res, 'support.export')` in `lib/team.js` asks it. Add a line here first, then guard the page with it | add or change who may do something |
| `lib/speculation.js` | The "fetch the likely next page early" rules (Speculation Rules, prefetch, on hover or press) that `server.js` adds to student and public pages only; the skip list keeps out the API, sign-out, exports, downloads, backups and every `/team` page | change which links are fetched ahead |
| `pages/js/staff-shortcuts.js` | Keyboard shortcuts on staff pages, listed under `?` (`/` jumps to the search box where there is one, `Esc` closes); off while typing in a field. Loaded by `server.js` for staff pages only | add a shortcut (also add it to the list the script draws) |
| `pages/js/developer-session.js`, `pages/css/developer-session.css` | Five minutes before the 2-hour developer session ends a banner counts down and offers "Sign in again" (new tab). Reads the end time from the `devSessionEnds` cookie that `lib/developer-auth.js` sets at sign-in (a time only, not HttpOnly, cleared at sign-out) | change the warning time or wording |
| `lib/inbox-empty.js` | The friendly message (English and Sinhala) when the support inbox list is empty or a search finds nothing | change that wording |
| `pages/js/scroll-memory.js` | Keeps the scroll position of a student page and puts it back on Back / Forward after the page has drawn its content from the API (`window.uovtScroll.restore()`, called by `library.js` and `dashboard.js`) | make another late-drawing page return to where the person was |
| `lib/maintenance-gate.js` | The maintenance middleware: what stays open (staff pages, `/status`, cron, three harmless calls) and what answers 503 | change what maintenance mode blocks |
| `lib/status-page.js`, `pages/status.jsx` | The public `/status` page: three rows (website, accounts and learning resources, support chat) in plain words, no service names or times. `server.js` builds one shared check (`app.locals.statusChecker`) that asks the same questions as the deep health check and keeps the answer for 30 s, so visitors cost the databases at most one small question per half minute per server | change what the status page says |
| `lib/mongo.js` | MongoDB connection (`MONGODB_CONNECTION_STRING`), one shared client per server instance | change the Mongo connection |
| `mongodb/support-chat-schema.js` | Layout, indexes and starting bot answers of the MongoDB support chat database. `npm run setup:support-db` runs it by hand | add a chat field or index |
| `api/index.js` | Registers every API module below, the `/api` index and, last, the JSON 404 / 405 and the JSON error handler | add a new API file |
| `api/registry.js` | **The list of every API route** (one line each: method, address, who, what it does). Feeds the `/api` page, the 404 / 405 answers and the tests | add one line when you add a route |
| `api/guards.js` | `apiNotFound` (404 / 405 as JSON, `Allow` header, OPTIONS 204) and `apiErrors` (bad JSON 400, too large 413, anything else 500, always JSON with a `requestId`, never a stack) | change what an API error looks like |
| `pages/api/index.jsx` | What a person sees at `/api`: every route in a table. `Accept: application/json` or `?format=json` gives the same list as JSON | change the look of the API page |
| `lib/api-validate.js` | Strict readers for request data: `parseId`, `parseFlag`, `cleanString`, `parseBounded` (`Number(...)` is not used on request data) | read a new kind of input |
| `api/public.js` | `/api/departments`, `/api/organization-options`, `/api/translations`, `/api/announcements`, `/api/site-content`, `/api/resource-rating`, `/api/student-pins`, `/api/resource-click`, `/api/announcements/:id/dismiss` | change a student/public JSON endpoint |
| `api/support.js` | `/api/support/*` (status, thread, poll, message, handoff, rate, close) and `/api/support-status` | change the student chat or the bot flow |
| `api/admin.js` | `/team/admin/api/navigation-counts`, `/team/admin/api/stats` | change admin dashboard data |
| `api/developer.js` | `/team/develop/api/*` (stats, health, export, audit/export, backup, schema, query) | change developer exports or the SQL console API |
| `api/cron.js` | `/api/cron/backup` (Vercel Cron) | change scheduled jobs |
| `api/helpers.js` | `PUBLIC_CACHE`, `deploymentInfo()`, `toCsv()` | share a small helper between API files |
| `pages/*.jsx` | Public pages (`index`, `about`, `services`, `contact`, `privacy`, `terms`) | change page wording/layout |
| `pages/account.jsx` | Student sign-up, login, library | change the student experience |
| `lib/student-profile.js` | Student sign-up and profile rules with no page markup: username, index number, university email, telephone and birthday cleaning, the organization name for a "Not listed" request, the whole profile check (`validateStudentProfile`, with its messages) and `isStudentProfileComplete`. Plain functions that read only their arguments; `pages/account.jsx` imports them (pages are bundled, so a page can import from `lib/`). First piece split out of `pages/account.jsx`, unchanged except `export` | change what a student may enter when signing up or editing the profile |
| `lib/student-signin.js` | Student sign-in helpers with no page markup: the `sessionToken` cookie (flags, 24-hour lifetime `SESSION_TTL_SECONDS`), `startSession` (30 days with "trust this device"), reading the signed-in username from a request (and the e-mail-verified rule), `effectiveSettings` (e-mail verification is switched off and admin approval asked for when no mail service works) and `verifyPassword`. They use the request, response and store they are given. Second piece split out of `pages/account.jsx`, unchanged except `export` | change the student session cookie or lifetime, or the mail fallback |
| `lib/team.js` | Router for `/team` and `/team/support/*` only (who is signed in, the staff cookie, old `/admin` redirects). No page HTML | change how staff sign in or how URLs map to files |
| `pages/team/index.jsx` | `/team` front door (Admin / Developer / Support cards) | add a workspace card |
| `pages/team/support/*.jsx` | **One file per support page**: `index` (inbox), `dashboard`, `conversation`, `bot`, `handoffs`, `staff`, `export` (admin chat download), `login`, `signup`, `password`, `logout`. The file name is the URL: `/team/support/bot` = `bot.jsx` | change or add a support screen |
| `component/team-ui.js` | Reusable pieces for the support pages: `Page` (frame + menu), `Flash`, `Notice`, `Card`, `Stat`, `Bubble`, `ActionForm`, `Time`, `back`, `parseRest` | change the look of every support page at once |
| `lib/support-constants.js` | `EMAIL_PATTERN`, `STATUS_LABEL`, `toInt` shared by the API, router and pages | rarely |
| `pages/team/admin/*.jsx` | Admin console pages | change an admin screen |
| `pages/team/develop/*.jsx` | Developer console (`/team/develop`) | change developer tools |
| `component/*.comp.jsx` | Small reusable HTML sections used as `<nav.comp></nav.comp>` / `<footer.comp></footer.comp>` | change shared UI or split a page section into an easy-to-edit file |
| `pages/css/print.css` | Print only (linked with `media="print"` on every page): always light, no controls or navigation, outside link addresses shown. A block that must not print gets `data-no-print` | change what paper shows |
| `pages/css/*.css` | Styles. `admin-polish.css` = admin look (colours at the top in `:root`) | change colours/spacing |
| `pages/manifest.webmanifest`, `public/icons/*.png`, `public/fevicon.png` | Installable-app data: name, scope and three icons (192, 512 and a maskable 512 with a solid background), plus the iPhone touch icon. `server.js` adds the touch-icon link to every page that does not write its own. `tests/app-icons.test.js` checks the real size of each file | change the app name or logo |
| `pages/js/*.js` | Browser scripts (language, theme: auto/light/eye care/sepia/dark/night, text size) | change browser behaviour |
| `api/student.js` | `/api/student/*`: what a signed-in student's pages read (today: `GET /api/student/library`, `GET /api/student/portal`, the menu data, and `GET /api/student/dashboard`, the dashboard numbers). Uses the same sign-in check as the account pages (`getSessionUsername`), `no-store` | add a student read route |
| `lib/library-data.js` | The department's library data (`getLibraryDatabase`, kept 30 s in memory); used by the API and the dashboard | change how the library is read |
| `pages/js/portal-menu.js` | Menu script of the learning, settings and dashboard pages: asks `GET /api/student/portal`, shows a kept copy first, draws the categories, Pin Board and announcements with `textContent`, then tells `library.js` | change the menu, Pin Board or notices on the student pages |
| `pages/js/dashboard.js` | Dashboard page script: asks `GET /api/student/dashboard`, shows a kept copy first, draws the profile card, the number cards, the category cards and the semester bars with `textContent` | change how the dashboard looks or works |
| `lib/dashboard-stats.js` | The dashboard numbers with no markup (`computeDashboardStats`, `buildDashboard`, `formatDashboardDate`); used by the API and by the settings page (device dates) | change a dashboard number or what the dashboard route answers |
| `pages/js/library.js` | Learning library page script: asks `GET /api/student/library`, shows a kept copy first, writes subjects with `textContent`, pin / rating / click calls | change how the library list looks or works |
| `pages/js/site-main.js` | About, Services, Contact: asks `GET /api/site-content?page=`, swaps the finished `<main>` block in, then fires `site-main-ready` (the story switch waits for it); shows a message when the API fails | change how those three pages load |
| `pages/js/public-announcements.js` | Home page notices: asks `GET /api/announcements` and fills the banner with `textContent`; the banner stays hidden when the API fails | change how home notices look or load |
| `pages/js/site-translator.js` | Page translator and language list. Not part of the first page load: `site-preferences.js` fetches it only when the saved language is not English or when the display panel is opened | change how pages are translated |
| `lib/public-cache.js` | Which of the six public pages the CDN may keep (anonymous only) and the `Cache-Control` for them | add a public page or a new session cookie name |
| `lib/session-cache.js` | 45-second memory of "which student is this session token", used only by the read-only chat poll | change how long a session answer is remembered |
| `pages/js/support-widget.js`, `pages/css/support-widget.css` | Student and guest support chat panel. Not part of the first page load: `site-preferences.js` makes the chat button and loads these two files the first time it is pressed | change the student chat look or behaviour |
| `lib/html.js` | `escapeHtml`, `getCookie` | (import these – never copy them into a page) |
| `lib/admin-auth.js` | `isAdminAuthenticated(req, store)` | admin session rules |
| `lib/admin-layout.js` | Admin `<head>` + skip link + top menu (`ADMIN_LINKS`) | add an admin menu item |
| `pages/css/admin-a11y.css` | Admin, developer and support skip link (`.admin-skip-link`) and the screen-reader-only class (`.admin-sr-only`, used for table captions). Developer pages get the skip link from `lib/developer-ui.js` (`#dev-main`), support pages from `component/team-ui.js` (`#main`). It also styles the Show / Hide button and the hint lines of the staff account form (`lib/staff-account-form.js`, tokens only). Every admin page puts `id="admin-main" tabindex="-1"` on its one `<main>`; every table gets a `<caption class="admin-sr-only">` and `scope="col"` headings | add an admin page (copy the `<main>` line) or a table (add a caption) |
| `lib/page-renderer.js` | Compiles + caches pages | rarely |
| `lib/config.js` | Startup warnings for bad environment variables | add a new check |
| `lib/portal-store.js` | **Every database query** | add/change data logic |
| `lib/portal-organization.js` | Campus / faculty / department lookups for sign-up and for approving an organization request (takes the open database client). First piece split out of `portal-store.js` | change how a typed or chosen department is matched, requested or approved |
| `lib/legacy-redis.js` | The old Upstash Redis helpers (settings check, one command, parsing the old database text, old account key). Used only to import legacy data once and to find old accounts; delete it with the import (S22) | remove or change the legacy import |
| `lib/representative-store.js` | Representative workspace queries (access requests, dashboard, video submissions, review, messages). `createRepresentativeStore({ getPool, ensurePlatformSchema, saveResourceInTransaction, clearMemo })` returns the functions; `portal-store.js` spreads them into its API, so callers do not change | change a representative query |
| `lib/inbox-store.js` | Notification and workspace-message (team chat) queries. `createInboxStore({ getPool, ensurePlatformSchema })`; `portal-store.js` unpacks the result, so other store code (security events, user limits) still raises notifications the same way | change a notification or team-chat query |
| `lib/announcement-store.js` | Announcement (banner) queries and the student's five pinned resources. `createAnnouncementStore({ getPool, ensurePlatformSchema })`; `portal-store.js` unpacks the result, so callers and the API list are unchanged | change an announcement or pin query |
| `lib/resource-meta-store.js` | Resource helpful/not-helpful votes, click analytics and the resource categories. `createResourceMetaStore({ getPool, ensurePlatformSchema, clearMemo })`; `portal-store.js` unpacks the result, so callers and the API list are unchanged | change a vote, click-count or category query |
| `lib/translation-store.js` | Translator phrases (list, count, read the language map, save, delete) and the site-language list. `createTranslationStore({ getPool, ensurePlatformSchema, memo, translationSeconds, clearMemo })`; `portal-store.js` unpacks the result, so callers, the cache-clearing wrapper and the API list are unchanged | change a translation or language query |
| `lib/organization-admin-store.js` | Admin queries for universities, faculties and departments (list, add, switch on/off, delete). `createOrganizationAdminStore({ getPool })`; `portal-store.js` unpacks the result, so the cache-clearing wrapper and the API list are unchanged. The request review (`reviewOrganizationRequest`) stays in the store because it uses a transaction and the organization helpers | change a university, faculty or department admin query |
| `lib/session-store.js` | Sign-in session queries (create, look up, the 45-second remembered lookup for read-only polling, list, remove). `createSessionStore({ getPool, ensurePlatformSchema, hashSessionToken, sessionCache })`; `portal-store.js` makes the one session memory (it also clears it) and unpacks the result, so callers and the API list are unchanged | change a session query |
| `lib/maintenance-store.js` | Data retention clean-up (`purgeExpiredData`, in batches), the database size report, the representative chat clean-up and the database ping. `createMaintenanceStore({ getPool, ensurePlatformSchema, clearMemo })`; `portal-store.js` unpacks the result, so callers and the API list are unchanged | change a retention job or the storage report |
| `lib/settings-store.js` | Platform settings (maintenance, feature switches, rate limits), the admin and developer student-account limits and the account capacity. `createSettingsStore({ getPool, ensurePlatformSchema, recordSecurityEvent, createNotification })`; `portal-store.js` unpacks the result after the audit-trail and notification pieces, so callers and the API list are unchanged | change a setting or an account limit |
| `lib/developer-overview-store.js` | The developer overview queries (read only): database size and tables, security overview, hacker hall, system counters and the account list. `createDeveloperOverviewStore({ getPool, ensurePlatformSchema })`; `portal-store.js` unpacks the result into the same names, so callers and the API list are unchanged | change a developer overview page's numbers |
| `lib/admin-dashboard-store.js` | The admin dashboard counters (read only): totals, users per university / faculty / department, 14-day sign-ups, resource analytics, representative counts. `createAdminDashboardStore({ getPool, ensurePlatformSchema, getResourceAnalytics })`; `portal-store.js` builds it after the resource pieces and unpacks `getAdminDashboardStats` under the same name | change the admin dashboard numbers |
| `lib/student-account-store.js` | Student account queries: sign-in lookup (with the old Redis fallback), look-up by university email, profile read and save, account creation with the account-limit check and notices, password change. `createStudentAccountStore({ getPool, ensurePlatformSchema, releaseExpiredAutoLock, resolveOrganization, isRedisConfigured, redisCommand, legacyUserKey, createNotification, hashSessionToken })`; `portal-store.js` unpacks the result into the same names | change how an account is found, created or saved |
| `lib/login-lock-store.js` | Device blocks and the student login lock-out: block / unblock / clear devices, the temporary automatic lock (`AUTO_LOCK_MINUTES`, `AUTO_BLOCK_HOURS` live here), failed-login counting, admin approval of a locked or waiting account. `createLoginLockStore({ getPool, ensurePlatformSchema, recordSecurityEvent })`; `portal-store.js` builds it after the audit-trail piece and before the student account piece (which needs `releaseExpiredAutoLock`) | change how long a lock or device block lasts, or how failures are counted |
| `lib/user-admin-store.js` | Student account administration and self-service: the admin user list (plain and paged), enable / disable, the student's own pause and return, sign-in history, account deletion. `createUserAdminStore({ getPool, ensurePlatformSchema })`; `portal-store.js` unpacks the result into the same names | change the admin student list or an account action |
| `lib/resource-admin-store.js` | Admin resource queries: the resource list (plain and paged), edit details, switch on / off, delete, and which departments can see a resource. `createResourceAdminStore({ getPool, ensurePlatformSchema, validateVisibility })`; `validateVisibility` stays in `portal-store.js` because the resource save uses it too; the result is unpacked into the same names | change the admin resource list or a resource action |
| `lib/developer-console-store.js` | Developer console queries: the table export for backups, the read-only SQL console (READ ONLY transaction, timeout, row cap, masked secrets) and the table / column names for its suggestions. `createDeveloperConsoleStore({ getPool, ensurePlatformSchema })`; it imports the checks from `lib/dev-console.js`; the result is unpacked into the same names | change what the console may run or export |
| `lib/organization-review-store.js` | Organization lists and requests: active departments and the sign-up choices (both kept in memory briefly), pending organization requests, and the admin approve / reject. `createOrganizationReviewStore({ getPool, memo, memoSeconds })`; the memory time is handed in instead of read from the store's constant; the result is unpacked into the same names | change the sign-up university / faculty / department choices or the request review |
| `lib/resource-store.js` | Resource reading and saving: the student resource list for a department (kept in memory briefly), one save inside a transaction (the representative piece uses it too), one save, and the bulk import (1 to 1,000 rows). `createResourceStore({ getPool, memo, memoSeconds, ensureLegacyImport, getResourceCategories, validateVisibility })`; built after the resource meta piece because it reads the categories; the result is unpacked into the same names | change how resources are listed for students, saved or imported |
| `lib/platform-schema.js` | Database schema preparation: `ensurePlatformSchema()` creates / alters the platform tables once per schema version (one cheap `SELECT` on every later start), adds the indexes and range checks, turns on Row Level Security for `PROTECTED_TABLES` and records `PLATFORM_SCHEMA_VERSION` in `portal_migrations`. `createPlatformSchema({ getPool, insertSitePhrases })`; moved out of `portal-store.js` unchanged; the phrase insert comes from the site content piece, which is built later, so the store hands it in as a small function that looks it up when the schema runs. The old Redis import stays in the store | add a column or table, or a database index |
| `lib/developer-login-store.js` | Developer sign-in challenge queries (second step: create, check, fail, consume, delete). `createDeveloperLoginStore({ getPool, ensurePlatformSchema })` | change the developer second-step rules (attempt limit, expiry) |
| `lib/account-token-store.js` | Password reset and email verification queries (one-time tokens, stored only as a hash). `createAccountTokenStore({ getPool, ensurePlatformSchema, hashSessionToken })` | change reset or verification rules |
| `lib/site-content-store.js` | Editable public pages: content rows, their translator phrases, public resource counts. `createSiteContentStore({ getPool, ensurePlatformSchema })` | change how About / Services / Contact are stored |
| `lib/security-event-store.js` | Security audit trail (record an event, read events with filters). `createSecurityEventStore({ getPool, ensurePlatformSchema, createNotification })`; a failure here never breaks a login | change what is logged or how it is read |
| `lib/throttle-store.js` | Request limits and sign-in throttles (counters and block times). `createThrottleStore({ getPool, ensurePlatformSchema })` | change a limit rule or back-off time |
| `lib/hacker-trap.js` | Hacker trap: bait paths, attack strings, escalation (log, delay, jail, device block). Add a bait path to `PROBE_PREFIXES` | change what the trap catches |
| `pages/team/develop/hall.jsx` | Hacker hall page (`/team/develop/hall`) | change the hall layout |
| `lib/security.js` | Device ids, blocks, rate limits, same-origin check | security rules |
| `lib/developer-auth.js`, `lib/developer-ui.js` | Developer console login + layout | developer login |
| `lib/dev-console.js` | Safety rules for the read-only SQL console (allowed statements, hidden tables/columns, suggestions) | change what the console may run |
| `pages/team/develop/console.jsx` | SQL console page (editor, code suggestions, results, CSV) | change the console UI |
| `lib/site-content.js`, `lib/site-pages.js` | Editable About / Services / Contact text: defaults, validation, rendering, memory + Redis cache | when adding a field |
| `lib/ui-config.js` | Runtime app name, short name, mark and workspace labels | reuse the system for another product without changing every template |
| `pages/team/admin/site.jsx`, `pages/js/site-editor.js` | Admin > Site pages editor | when adding a field |
| `lib/mail-service.js` | Sending e-mails (SMTP) | e-mail wording |
| `supabase/schema.sql` | Database tables, indexes, Row Level Security | add a table/column (see below) |
| `docs/DESIGN-SYSTEM.md` | Tokens, themes, templates and the colour rules in one place | a test fails if a token or theme is not described |
| `docs/RUNBOOK.md` | Deploy, check, roll back, cold-start check, backups and the monthly restore drill | a test fails if a cron job or backed-up table is missing from it |
| `tests/*.test.js` | Quick tests (`npm test`) | add a test after fixing a bug |
| `scripts/check-all.js` | `npm run check`: brand lint, theme contrast checker and the tests, one line per step (`--fast` skips the tests) | add a check to the one command |

## Recipes

**Add an API endpoint** – add one line to `api/registry.js` (a test fails when a route and the list disagree), then add the route inside a `register...Api(app)` function in `api/` (or create `api/<name>.js`, export `register<Name>Api(app)` and call it from `api/index.js`). Return JSON with `res.json(...)`; never HTML. Use `app.locals.portalStore` for data.

**Add an admin page** – copy `pages/team/admin/translator.jsx`, keep its first 3 `import` lines, change the `adminTopbar('translator')` id, add `{ id, href, label }` to `ADMIN_LINKS` in `lib/admin-layout.js`, and add the name to the `pages` list in `server.js` (`app.all('/team/admin/:action?'`).

**Use an import in a page** – pages are bundled, so `import { escapeHtml } from '../lib/html.js'` works (`../../../lib/...` inside `pages/team/admin`). npm packages and `node:` modules work too.

**Use a component** – add a `component/name.comp.jsx` file that exports a default function returning an HTML template string, then place `<name.comp></name.comp>` in a page. Component files are plain JavaScript; React knowledge is not required. The renderer expands these tags before compiling the page, and automatically notices component edits in development. npm packages and `node:` modules work too.

**Rebrand the whole system** – set `APP_NAME`, `APP_SHORT_NAME`, `APP_BRAND`, `APP_MARK`, `APP_ADMIN_LABEL` and `APP_DEVELOPER_LABEL`. Public navigation, footer, admin navigation and developer workspace identity read those values from `lib/ui-config.js`. npm packages and `node:` modules work too.

**Add a database column**
1. Add `ALTER TABLE ... ADD COLUMN IF NOT EXISTS ...` to `supabase/schema.sql` (and run the file in the Supabase SQL editor – it is safe to run again).
2. Add the same statement to `ensurePlatformSchema()` in `lib/platform-schema.js` and change `PLATFORM_SCHEMA_VERSION` (e.g. `v3` → `v4`) in that file **and** the last `INSERT` in `schema.sql` (a test checks that the two match). The app then applies the change itself once per database.
3. Use the column in a function in `lib/portal-store.js`.

**Add a new table** – same as above, and add its name to `PROTECTED_TABLES` in `lib/platform-schema.js` plus an `ENABLE ROW LEVEL SECURITY` line in `schema.sql` (otherwise the public Supabase API can read it).

**Show new data faster/slower** – `MEMO_SECONDS` at the top of `lib/portal-store.js` controls how long departments, translations and resource lists are remembered. Any admin change clears this memory automatically (`CACHE_BREAKERS` at the bottom of the store).

## Speed notes (what makes the site fast)

* Pages are compiled once and reused (before: every request ran esbuild and leaked a module).
* Responses are gzip-compressed. CSS/JS links get `?v=<hash>` so browsers can cache them for a year; editing a file changes the hash automatically.
* `/api/translations`, `/api/departments`, `/api/organization-options` are cached in the server **and** the browser for 60 s.
* **Public pages and the CDN (`lib/public-cache.js`).** Home, About, Services, Contact, Privacy, Terms: no session cookie → `public, s-maxage=60, stale-while-revalidate=300` and no device cookie; any session cookie → `private, no-cache`. Never add per-visitor text to these six pages; put it in a small JSON call. Staff and student private pages stay `no-store` (shared computers: Back after sign-out must not show old data). Allowing the back/forward cache there is an open decision: it needs a session re-check on `pageshow` per role.
* The database is prepared once (`portal_migrations` marker) – a cold start does one `SELECT` instead of ~25 `ALTER/CREATE` statements.
* **Going from page to page:** browsers that support cross-document view transitions cross-fade for 0.18 s (`@view-transition` in `pages/css/loading.css`, off when the person asked for less motion); student and public pages also let the browser fetch a link early when the pointer rests on it (`lib/speculation.js`, never for staff pages); Back / Forward return to the same scroll position on pages that draw late (`pages/js/scroll-memory.js`).
* Use the Supabase **transaction pooler (port 6543)** string on Vercel. `DB_POOL_MAX` (default 3) controls connections per instance.

## Conventions

- **Theme attributes on `<html>`:** `data-theme` (light or dark), `data-tone` (palette: none, eyecare, sepia, rose, lavender, ocean, forest, sunset, or warm for Night), `data-warmth="warm"` (the amber low-blue-light layer for Eye care and Night), `data-text-size`, `data-style`. One mapping, in `pages/js/theme-boot.js`, which `server.js` inlines into `<head>` so the right theme shows on the first frame; `site-preferences.js` calls it and never re-implements it.
- **Staff pages get the theme script only.** `/team`, `/team/admin`, `/team/develop`, `/team/support` and `/team/collaboration` (`STAFF_PAGE` in `server.js`) do not load the student chat button, the display-settings panel or the language list. Student, public and representative pages do.
- **Loading screen:** hidden at first paint; a navigation shows the thin top bar at once and the full-screen loader only after 250 ms (then at least 400 ms). Its colours come from the `--t-*` theme tokens. After 8 s it says the load is slow and offers **Cancel** and, for link clicks only, **Retry** (a form is never offered Retry, so nothing is sent twice); an offline browser gets its own sentence. Links to files and data (`/api/…`, `…/export`) and links with `data-no-loading` show no loader. A submitting button keeps its text and width (a ring is drawn over the hidden text; `loading.css`). While loading `<body>` carries `aria-busy`. After a click or a form the next page says "Loaded: <title>" in a polite status line and moves the focus to `<main>` (a flag in `sessionStorage`; not on first visit, reload, back/forward, `#hash` or when the page already set the focus).
- **Error pages:** 404, 500, 503, maintenance, "database unreachable" and failed saves (a short message passed by the caller, escaped) all come from `lib/error-pages.js` (themed, with the request id shown as "Reference" and sent as `X-Request-Id`). A page error is logged as `[request id] message`. The admin's maintenance text is escaped before it is printed.
- **Private areas are `noindex`.** `/team`, `/account`, `/api` and `/healthz` answer with `X-Robots-Tag: noindex, nofollow` (set in `server.js`).
- **Support chat ownership rules** (`pages/team/support/conversation.jsx`): close and reopen check that the chat exists and its state; a chat that belongs to a colleague is only taken over after an explicit confirmation **and a short note**, which is left as an internal note for the colleague. A public reply is held back for 30 seconds when a colleague has just replied ("Send anyway" overrides it); this uses the message time already stored, so it needs no database change.
- **Head tags come from one helper.** `lib/head-meta.js` adds `<meta name="description">` and `<meta name="theme-color">` (light and dark) to every page, and canonical, Open Graph and Twitter tags to the public pages only (`/`, `/about`, `/services`, `/contact`, `/privacy`, `/terms`). `server.js` calls it in the same place that adds the favicon; a tag the page already wrote is never doubled. The canonical address comes from `PUBLIC_BASE_URL`. Do not write these tags by hand in a page.
- **Chat widget loads on demand.** The support button is built by `site-preferences.js`; the panel, its CSS and its code (`support-widget.js`, `support-widget.css`) are fetched on the first press and open straight away. If the download fails the button can be pressed again. The button's own style stays in `theme.css` because it is on every page.
- **Light chat poll.** The widget calls `GET /api/support/poll?after=&cid=&st=&rated=` and the server answers `{ "unchanged": true }` when nothing is new, using one MongoDB query (`pollFromCollections` in `lib/support-store.js`). `last_message_id` on the conversation row tells it the newest public message without reading messages; old rows without the field take one extra query once. `/api/support/thread` stays for pages that still hold an older script.
- **Translator and display panel load on demand.** For a visitor whose saved language is English (the default) `site-preferences.js` makes three buttons and applies theme, size and style; it makes **no** language request and downloads no translator. The display panel is built on the first press of the gear. `site-translator.js` (language list fetched once, translation, restoring English) is fetched only when the saved language is not English or the panel is first opened. `theme-boot.js` stays the only theme mapping.
- **Student session answers are remembered for the poll only.** `portalStore.getSessionCached` keeps a found user for 45 seconds (`lib/session-cache.js`, keyed by the token hash, capped in size, misses never stored). Only `GET /api/support/poll` and the **support-staff** session lookup (`lib/team.js`; the staff row, its `active` flag and role are still read fresh each time) use it. Admin and developer sessions are never remembered. Every write (send, hand-off, close, rate) asks the database fresh. Sign-out, "sign out other devices", disabling a staff member and changing a staff password clear it at once (`store.clearSessionCache()`); a lock or deactivation made by an admin reaches the poll within the window.
- **Independent queries run together; pages are compiled at start-up.** The support conversation page asks for the conversation, its messages and the saved replies in one `Promise.all` (the staff poll: conversation and new messages), so the page waits for the slowest query, not the sum. `server.js` calls `pageRenderer.warmUp()` after the server starts (and on a serverless cold start): all pages compile once in the background (about 0.3 s for 44 pages), a request for a page still compiling joins that compile, and a file that is not a page (an empty `pages/team/page.jsx`) is skipped quietly.
- **Student pages ask independent reads together.** The learning page (`/account/learn`: categories, library data, pins, announcements) and the settings page (categories, signed-in devices) use one `Promise.all` each, after the sign-in and complete-profile checks (so a signed-out or incomplete account starts none of them). The dashboard already did. `/api/translations` stays sequential on purpose: the language list decides which locale is valid before the translation map is read.
- **Load model.** `node tests/load/poll-load.js` simulates 150 open panels with the real wait rule and the real session memory (typical mix: about 12.5 req/s on average and under 3 Postgres session lookups per second; if all 150 are in an active chat at once it is about 50 req/s). `ensurePlatformSchema()` is already one remembered promise (it only asks the database again after a failure).
- **Chat poll pace.** 3 s while someone is in the chat, 10 s while waiting, 30 s when quiet or when no chat is open, each with a random spread of ±20 %; no request and no timer while the tab is hidden or the panel is closed.
- **Browser bar colour and page language follow the saved choices before first paint.** `theme-boot.js` keeps one `<meta name="theme-color" data-uovt-theme-color>` in front of the page's own light and dark tags (Rose, Sepia and the other tones use their own page colour; light and dark use the colours `lib/head-meta.js` wrote) and sets `<html lang>` from the saved language. Staff pages keep their own colours and the `lang` the page wrote; `site-preferences.js` still confirms the language against the real list.
- **Service-worker cache** is named per deploy (`uovt-shell-<deploy id>`), so a release never keeps an old stylesheet. Pages, CSS and JS go to the network first (the cache is only the fallback); fonts and images are answered from the cache first; a page opened offline shows a small themed offline page. `/team/*` and `/api/*` are never intercepted.
- **Raw colours in stylesheets only go down.** `tests/css-colour-ratchet.test.js` fails when a stylesheet has more raw hex colours than `tests/css-colour-baseline.json`; when you move a file to tokens, lower its number there. Write `var(--t-surface, #fff)` (token plus the old colour) in stylesheets that also load on pages without `tokens.css` (the staff pages).
- **Spacing, radius, shadow, motion and layer numbers are tokens too.** New component CSS reads `--sp-*`, `--r-*`, `--elev-*`, `--dur-*`, `--ease` and `--z-*` from `tokens.css` instead of writing numbers; the motion tokens turn to about 0 when the system asks for reduced motion. They hold no colours, and `docs/DESIGN-SYSTEM.md` (section 2.1) describes each one (a test fails when one is missing there).
- **A page file must not import a library that imports an npm package.** Pages are bundled and loaded without the project's `node_modules` (`lib/page-renderer.js`), so `pages/*.jsx` may import only pure helpers (`lib/html.js`, `lib/ui-config.js`, `lib/status-page.js`, …). Anything that needs a package (MongoDB, Postgres, mail) is created in `server.js` or the store and reaches the page through `req.app.locals`. The route smoke test starts the real server and compiles every page, so a breaking import fails there.
- **The API follows one contract** (`tests/api-contract.test.js`): every address under `/api`, `/team/admin/api` and `/team/develop/api` answers JSON, never a page; no session is **401**, a request that is not understood **400**, a missing thing **404**, a wrong method **405** (with `Allow`), a body too large **413**, the database down **503** (and a 503 is never cached). Ids and flags are read with `lib/api-validate.js` (a number or plain digits; `true`, `[5]`, `" 7 "`, `"1e1"` are refused). A download sets its headers only after the audit row is written, so a failure is a JSON error and not a broken file. A browser script reaches data only through a registered API address (a test reads every script and page for the addresses they call). **Pages hold no data (rule for every page we move):** a page is a shell (markup, styles, one script); its data comes from a registered read route that the page script fetches after load and writes with `textContent`. The page then needs no database, so it can be kept at the edge. Done so far: the home page (`/api/announcements` + `pages/js/public-announcements.js`) About, Services and Contact (`/api/site-content?page=` + `pages/js/site-main.js`), and the student learning library (`/api/student/library` + `pages/js/library.js`).
- **Theme colours live only in `pages/css/tokens.css`.** A new theme is a new block there plus its name in `scripts/check-theme-contrast.js`; no other stylesheet may define a palette (a test fails if one does). `--t-text` and `--t-muted` go on `--t-bg`, `--t-surface`, `--t-surface-muted` or `--t-soft`; `--t-on-accent` goes only on `--t-accent`. `tests/theme-tokens.test.js` runs the contrast check (body text at least 4.5:1, large text 3:1).
- **Theme changes fade, page load does not.** Only a user's choice in the display panel calls `uovtTheme.switchTheme()` (class `theme-changing` for 260 ms, colour properties only, one `--t-fade` duration, off with reduced motion). Boot and Auto call `applyTheme()` directly so the first frame has no animation.
- **Brand spelling is UoVT** (capital U, lowercase o, capital V, capital T) in every visible text, title, meta tag and document. Storage keys that start with lowercase `uovt-` (for example `uovt-theme`) are code identifiers, not brand text; do not rename them, or every visitor loses their saved settings. `tests/titles-and-sign-in.test.js` fails when another spelling appears.
- **Page titles** are never written by hand. Every `<title>` calls `pageTitle(page, { space })` from `lib/ui-config.js` and so reads `Page · Space · UoVT` (the space part is left out on student and public pages; at most 60 characters). The same test fails when a `<title>` skips the helper.
- **Staff sign-in pages must draw without the database.** A database call on a sign-in page may fail; the form still appears, and a real sign-in attempt is refused with a 503 until the database is back.

- **Files stay under 800 lines.** A new file over 800 lines fails `npm test`; the nine files that are already longer are listed with their length in `tests/file-size-baseline.json` and may not grow (when you split one, lower or remove its line there). Do not add a `unload` listener (it switches off the back/forward cache); `beforeunload` is allowed only for an unsaved-changes warning that does nothing when nothing is unsaved.

## Quota guide (what each feature costs on the free tiers)

Written from the code as it is. Numbers are per event, not measured on the live site; a real measurement on staging (TST-12) should replace the "about" values. Update this table in the same change as any feature that adds a request, a query or stored data.

| Feature | Vercel invocations | Supabase (Postgres) | MongoDB Atlas | Upstash Redis |
|---|---|---|---|---|
| Any page view | 1 (plus 1 per CSS/JS file not served from cache) | 0 to 3 reads; student pages ask them together | 0 | 0 |
| Student chat open, idle | 1 poll per 30 s per open panel (3 s while talking, 10 s while waiting; none in a hidden tab) | 1 session lookup per 45 s per student (remembered) | 1 query per poll | 0 |
| Student sends a chat message | 1 | 1 fresh session lookup | 2 writes | 0 |
| Support agent page | 1 | 1 session lookup per 45 s per agent | 1 to 7 reads | 0 |
| Support agent chat poll | 1 per poll | 0 to 1 | 2 reads, together | 0 |
| Admin or developer page | 1 | 1 session lookup every time (not remembered) plus the page's reads | 0 | 0 |
| Resource import (CSV/XLSX) | 1 | one write per row | 0 | 0 |
| Nightly backup (cron) | 1 per day | full read of the data tables | 0 | writes the copy when Redis is set |
| Nightly maintenance (cron) | 1 per day | deletes of expired rows | deletes of old chats | 0 |
| Public error / 404 page | 1 | 0 | 0 | 0 |

Limits that matter first: the **function pool** (`DB_POOL_MAX`, default 3, per instance), the **chat poll** (the load model in `tests/load/poll-load.js`: about 12.5 requests per second for 150 open panels, 50 in the worst case) and **Mongo size** (chats are cleared from Admin → Data & storage). A single query waits at most `DB_QUERY_TIMEOUT_MS` (default 15 s) before the page shows the themed error.

## Planned changes

The improvement plan (`plan.md`, kept next to the project) lists every change below. A row flips to Shipped in the same change that ships it.

| Change | Status |
|---|---|
| One token layer for colours, with theme, mode, style, space and occasion switches; CSS split by space | In progress (shipped: `tokens.css` holds every palette and the contrast check runs in `npm test`; still to do: move components from fixed colours to tokens, the style and space switches) |
| Blocking boot script in `<head>`, View Transitions, new loading screen, service-worker strategy | In progress (shipped: cross-fade between pages and prefetch on hover (`@view-transition`, `lib/speculation.js`), `pages/js/theme-boot.js` inline boot script, themed loading screen shown only after 250 ms, service worker installs even when the home page fails, network-first pages and cache-first fonts and images with an offline page; planned: View Transitions) |
| Support chat widget in its own file, cheaper polling, capacity model, chats owned by staff id | In progress (shipped: widget in `pages/js/support-widget.js` loaded on the first press, light `/api/support/poll`; cached session lookup for the poll, adaptive intervals with jitter; left: capacity model, chats owned by staff id) |
| Permission matrix, Team Messaging, incident board, audit log viewer | In progress (shipped: `lib/permissions.js`, the support and team-chat guards, the support menus and buttons, every admin page, route and API through `adminMay()` in `lib/admin-auth.js`, and every developer page and API through `developerAuth.require(req, res, { capability })`; still to do: a per-route role table for the support side, Team Messaging, incident board, audit log viewer) |
| `pageTitle()` helper and the UoVT brand rule | Shipped |
| Browser tests, contrast check and load tests in `tests/e2e` and `scripts/` | In progress (shipped: `scripts/check-theme-contrast.js` and the prepared accessibility file `tests/e2e/accessibility.e2e.js`; it has not been run against a live site yet) |
| Static files from the CDN, pre-compiled pages, deployment region | Planned |
| One staff shell for Admin, Developer and Support | Planned |
| Faculty and department columns, admin manager page, sign-up cascade | Planned |
| Support agent workspace: JSON endpoints, presence, capacity | Planned |
| Founder story (Sinhala and English) and self-hosted fonts | Planned |

## Environment variables

**Required:** `SUPABASE_DB_CONNECTION_STRING`, `ADMIN_USERNAME`, `ADMIN_PASSWORD`. **Everything else is optional.** Developer console access uses `DEV_USERNAME`, `DEV_PASSWORD`, and `DEV_VERIFY_TOKEN`. The admin and developer username/password pairs in `.env` are only the **default**: the first sign-in stores them (hashed) in `portal_staff_credentials` and requires new details (`lib/staff-credentials.js`, `lib/staff-credential-store.js`, `/team/admin/account`, `/team/develop/account`); after that the database row decides and the `.env` password no longer signs in. Deleting a row resets that role to the `.env` default (`npm run reset:staff`, or the developer's reset of the admin on `/team/develop/account`); `DEV_EMAIL` and `SMTP_*` add e-mail codes. Redis (`UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`) enables shared cache/import features and scheduled backup storage; without Redis, the scheduled cron performs only a database health ping. `SUPABASE_URL`, `SUPABASE_HOST`, and `SUPABASE_ANON_KEY` are not used by the app. Full list: `lib/config.js` and `.env.example`.

Other optional settings include `APP_BASE_URL`, `DB_POOL_MAX`, `DB_QUERY_TIMEOUT_MS`, `LOGIN_MAX_ATTEMPTS`, `SECURITY_HASH_SECRET`, `SUPABASE_PLAN`, and `CRON_SECRET`. For a local database without SSL: `DB_SSL=off` (ignored in production). The server prints `[config]` warnings at startup for common mistakes.

## Running and testing

Browser check (optional, not in `npm test`): `tests/e2e/accessibility.e2e.js`, run with `npm run test:e2e` after `npm install --no-save @playwright/test axe-core` and with `E2E_BASE_URL` set; it skips itself without them. New pages with a sign-in or a table should be added to its `ROUTES` list.

`npm run dev` · `npm test` · `npm run check` (everything, one line per step) · health check: `GET /healthz` (cheap), `GET /healthz?deep=1` (developer session, tests the databases).

**Add a support page (like adding a page in Next.js)** – create `pages/team/support/reports.jsx`:

```js
import { Page, Eyebrow } from '../../../component/team-ui.js';
export default async function (req, res) {
    const { staff } = req.team;                       // who is signed in (already checked for you)
    // if (!req.team.allow(res, ['admin'])) return;   // uncomment to make the page admin-only
    res.send(Page({ title: 'Reports', staff, active: 'reports', body: Eyebrow('Support') + '<h1>Reports</h1>' }));
}
```
It is live at `/team/support/reports` with no router change. Add `['/team/support/reports', 'reports', 'Reports']` to the `links` list in `component/team-ui.js` to show it in the menu. Forms: POST to `/team/support/reports/<action>` and read `req.team.rest` (or `parseRest`) in the same file.
