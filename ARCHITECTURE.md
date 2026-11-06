# Architecture guide (read this first)

A one-page map so you can change things without reading the whole project.

## How a request flows

```
browser ──> server.js ──> middleware (gzip, security headers, device block check, rate limit, maintenance mode)
                     ├──> api/*          JSON only (/api/..., /team/admin/api/..., /team/develop/api/...)  ──> lib/portal-store.js
                     └──> lib/page-renderer.js  loads pages/<name>.jsx  (compiled ONCE, then cached)
                                 └──> the page function(req, res) asks lib/portal-store.js for data and calls res.send(html)
```

**Backend / frontend split.** `api/` is the backend JSON layer. `pages/`, `component/`, `pages/css`, `pages/js` are the frontend.
The browser scripts in `pages/js` talk to the backend only through `/api/...` URLs. `lib/` is shared data/security code used by both.

`.jsx` files here are plain JavaScript functions that return HTML in a template string. There is no React.

## Folders

| Folder / file | What it is | Edit it when you want to… |
|---|---|---|
| `server.js` | Middleware, page routes, form POST handlers, `/healthz`, `/sitemap.xml`. Calls `registerApi(app)` | change headers or a page route |
| `lib/support-store.js` | Support team data. Support-team **accounts** stay in Supabase (`portal_staff`); the **chat** (conversations, messages, bot answers, canned replies, misses, handoffs) is in MongoDB | change chat behaviour or retention |
| `lib/mongo.js` | MongoDB connection (`MONGODB_CONNECTION_STRING`), one shared client per server instance | change the Mongo connection |
| `mongodb/support-chat-schema.js` | Layout, indexes and starting bot answers of the MongoDB support chat database. `npm run setup:support-db` runs it by hand | add a chat field or index |
| `api/index.js` | Registers every API module below | add a new API file |
| `api/public.js` | `/api/departments`, `/api/organization-options`, `/api/translations`, `/api/resource-rating`, `/api/student-pins`, `/api/resource-click`, `/api/announcements/:id/dismiss` | change a student/public JSON endpoint |
| `api/support.js` | `/api/support/*` (status, thread, message, handoff, rate, close) and `/api/support-status` | change the student chat or the bot flow |
| `api/admin.js` | `/team/admin/api/stats` | change admin dashboard data |
| `api/developer.js` | `/team/develop/api/*` (stats, health, export, audit/export, backup, schema, query) | change developer exports or the SQL console API |
| `api/cron.js` | `/api/cron/backup` (Vercel Cron) | change scheduled jobs |
| `api/helpers.js` | `PUBLIC_CACHE`, `deploymentInfo()`, `toCsv()` | share a small helper between API files |
| `pages/*.jsx` | Public pages (`index`, `about`, `services`, `contact`, `privacy`, `terms`) | change page wording/layout |
| `pages/account.jsx` | Student sign-up, login, library | change the student experience |
| `lib/team.js` | Router for `/team` and `/team/support/*` only (who is signed in, the staff cookie, old `/admin` redirects). No page HTML | change how staff sign in or how URLs map to files |
| `pages/team/index.jsx` | `/team` front door (Admin / Developer / Support cards) | add a workspace card |
| `pages/team/support/*.jsx` | **One file per support page**: `index` (inbox), `dashboard`, `conversation`, `bot`, `handoffs`, `staff`, `export` (admin chat download), `login`, `signup`, `password`, `logout`. The file name is the URL: `/team/support/bot` = `bot.jsx` | change or add a support screen |
| `component/team-ui.js` | Reusable pieces for the support pages: `Page` (frame + menu), `Flash`, `Notice`, `Card`, `Stat`, `Bubble`, `ActionForm`, `Time`, `back`, `parseRest` | change the look of every support page at once |
| `lib/support-constants.js` | `EMAIL_PATTERN`, `STATUS_LABEL`, `toInt` shared by the API, router and pages | rarely |
| `pages/team/admin/*.jsx` | Admin console pages | change an admin screen |
| `pages/team/develop/*.jsx` | Developer console (`/team/develop`) | change developer tools |
| `component/*.comp.jsx` | Small reusable HTML sections used as `<nav.comp></nav.comp>` / `<footer.comp></footer.comp>` | change shared UI or split a page section into an easy-to-edit file |
| `pages/css/*.css` | Styles. `admin-polish.css` = admin look (colours at the top in `:root`) | change colours/spacing |
| `pages/js/*.js` | Browser scripts (language, theme: auto/light/eye care/sepia/dark/night, text size) | change browser behaviour |
| `lib/html.js` | `escapeHtml`, `getCookie` | (import these – never copy them into a page) |
| `lib/admin-auth.js` | `isAdminAuthenticated(req, store)` | admin session rules |
| `lib/admin-layout.js` | Admin `<head>` + top menu (`ADMIN_LINKS`) | add an admin menu item |
| `lib/page-renderer.js` | Compiles + caches pages | rarely |
| `lib/config.js` | Startup warnings for bad environment variables | add a new check |
| `lib/portal-store.js` | **Every database query** | add/change data logic |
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
| `tests/*.test.js` | Quick tests (`npm test`) | add a test after fixing a bug |

## Recipes

**Add an API endpoint** – add the route inside a `register...Api(app)` function in `api/` (or create `api/<name>.js`, export `register<Name>Api(app)` and call it from `api/index.js`). Return JSON with `res.json(...)`; never HTML. Use `app.locals.portalStore` for data.

**Add an admin page** – copy `pages/team/admin/translator.jsx`, keep its first 3 `import` lines, change the `adminTopbar('translator')` id, add `{ id, href, label }` to `ADMIN_LINKS` in `lib/admin-layout.js`, and add the name to the `pages` list in `server.js` (`app.all('/team/admin/:action?'`).

**Use an import in a page** – pages are bundled, so `import { escapeHtml } from '../lib/html.js'` works (`../../../lib/...` inside `pages/team/admin`). npm packages and `node:` modules work too.

**Use a component** – add a `component/name.comp.jsx` file that exports a default function returning an HTML template string, then place `<name.comp></name.comp>` in a page. Component files are plain JavaScript; React knowledge is not required. The renderer expands these tags before compiling the page, and automatically notices component edits in development. npm packages and `node:` modules work too.

**Rebrand the whole system** – set `APP_NAME`, `APP_SHORT_NAME`, `APP_MARK`, `APP_ADMIN_LABEL` and `APP_DEVELOPER_LABEL`. Public navigation, footer, admin navigation and developer workspace identity read those values from `lib/ui-config.js`. npm packages and `node:` modules work too.

**Add a database column**
1. Add `ALTER TABLE ... ADD COLUMN IF NOT EXISTS ...` to `supabase/schema.sql` (and run the file in the Supabase SQL editor – it is safe to run again).
2. Add the same statement to `ensurePlatformSchema()` in `lib/portal-store.js` and change `PLATFORM_SCHEMA_VERSION` (e.g. `v3` → `v4`) in that file **and** the last `INSERT` in `schema.sql`. The app then applies the change itself once per database.
3. Use the column in a function in `lib/portal-store.js`.

**Add a new table** – same as above, and add its name to `PROTECTED_TABLES` in `lib/portal-store.js` plus an `ENABLE ROW LEVEL SECURITY` line in `schema.sql` (otherwise the public Supabase API can read it).

**Show new data faster/slower** – `MEMO_SECONDS` at the top of `lib/portal-store.js` controls how long departments, translations and resource lists are remembered. Any admin change clears this memory automatically (`CACHE_BREAKERS` at the bottom of the store).

## Speed notes (what makes the site fast)

* Pages are compiled once and reused (before: every request ran esbuild and leaked a module).
* Responses are gzip-compressed. CSS/JS links get `?v=<hash>` so browsers can cache them for a year; editing a file changes the hash automatically.
* `/api/translations`, `/api/departments`, `/api/organization-options` are cached in the server **and** the browser for 60 s.
* The database is prepared once (`portal_migrations` marker) – a cold start does one `SELECT` instead of ~25 `ALTER/CREATE` statements.
* Use the Supabase **transaction pooler (port 6543)** string on Vercel. `DB_POOL_MAX` (default 3) controls connections per instance.

## Environment variables

**Required:** `SUPABASE_DB_CONNECTION_STRING`, `ADMIN_USERNAME`, `ADMIN_PASSWORD`. **Everything else is optional.** Developer console access uses `DEV_USERNAME`, `DEV_PASSWORD`, and `DEV_VERIFY_TOKEN`; `DEV_EMAIL` and `SMTP_*` add e-mail codes. Redis (`UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`) enables shared cache/import features and scheduled backup storage; without Redis, the scheduled cron performs only a database health ping. `SUPABASE_URL`, `SUPABASE_HOST`, and `SUPABASE_ANON_KEY` are not used by the app. Full list: `lib/config.js` and `.env.example`.

Other optional settings include `APP_BASE_URL`, `DB_POOL_MAX`, `LOGIN_MAX_ATTEMPTS`, `SECURITY_HASH_SECRET`, `SUPABASE_PLAN`, and `CRON_SECRET`. For a local database without SSL: `DB_SSL=off` (ignored in production). The server prints `[config]` warnings at startup for common mistakes.

## Running and testing

`npm run dev` · `npm test` · health check: `GET /healthz`.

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
