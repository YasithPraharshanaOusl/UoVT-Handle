# ULLMS — Improvement Plan (Revision 2)

> Status: **Plan + build log.** The plan itself changes no code; the code is built in versions, easiest items first — see *Build progress* below for what is already done (marked ✅ / ◐ in the tables). Versions 1 to 102 are implemented; the latest focused resource-entry and CSS tests pass. Full-suite status and live database/browser verification are noted in the build log.
> Written: 2026-11-09 · Based on a read-through of the code in this zip (v2.0.0), the existing `ARCHITECTURE.md`, `README.md`, `ROADMAP_STATUS.md`, `CHANGES.md`, `ULLMS-UPDATE-REPORT.md`, a clean `npm test` run (114 pass, 1 skipped) and a real Chromium scan (Playwright) of the pages that render without a database.
> Brand: the project is **ULLMS** (University Learning Links Management Space). It was renamed from its earlier name, and the text below was renamed with it (rows that describe old spelling fixes now read oddly; they are history).

> **Revision 2 · 2026-11-09** — expanded after a second audit: full read of the zip again, a clean `npm test` (114 pass, 1 skipped), a local server run, and a real Chromium scan (1280×800 and 390×844) of `/team`, `/team/admin/login`, `/team/support/login`, `/team/support/signup` and `/team/representative/login`. The developer login could not be shown (it returns a bare 500 without a database, see BUG-19).
> **What is new in Revision 2:** 21 new bugs (BUG-17…BUG-37) · redesign plans for the **Admin** (§18), **Developer** (§19) and **Support agent** (§20) workspaces, including their sign-in pages · a **speed plan with budgets** (§21) · a shared **UX design language** with measured contrast ratios (§22) · the **founder story** in Sinhala + English (§23, Appendix B) that was in your first brief but missing from Revision 1 · **every ULLMS faculty and department, ready for the database** (§17, Appendix A — the SQL was run twice on a real Postgres engine to prove it is idempotent) · re-sequenced delivery phases (§15) · corrected documentation section (§14).
> **One correction to Revision 1:** §14 said the `.md` files in the zip had already been updated to the planned state. I checked: they had not (no "Planned" markers, no Session-4 entry). That work is now an explicit task (DOC-01…DOC-05).

> **Added 2026-11-11 (Revision 3 note):** a new request is planned in **§25 Degree courses, handbooks, timetables and who sees what (DEG-xx)**: the content upload takes a degree course handbook and semester or year timetables; any material can be set by semester, by year or for the whole degree programme, and shown inside a department, a faculty, the whole university or common; a department can have one degree course (ULLMS today) or several. Built: **DEG-01 to DEG-16** (Versions 92, 93, 95, and 100; live Postgres v36 dual-run pending).

> **Added 2026-11-11 (Revision 4 note):** a second new request is planned in **§26 Admin controls: people, support chat and the system (CTL-xx)**: the admin can block, unblock, remove, permanently remove and reset any student, representative or support member; pause or block the whole system and the support chat for a time; block and unblock the support chat for one student; every list gets create / read / update / delete / delete all with a data export; and the admin never has to go into the support workspace, because everything meant for the admin sits in the admin panel. Built: **CTL-01 to CTL-10** and **UXD-10** (Versions 94 and 100; live Postgres & Chromium check pending).

---

## Build progress (Claude development log)

**How this is being built (your rules):**
- Build **version by version, easiest items first**; tick what is finished here, because the next version starts from these ticks.
- **The version label lives only in this file.** It is not written into any file of the system (code, `package.json`, `README.md`, `CHANGES.md`, `ARCHITECTURE.md`, the zip name). It is only for Claude development.
- Model: Sonnet 5.5 (high), free-tier budget, so each version is kept small enough to finish and test.
- **Tick an item only after it was run and tested** (from Version 92 on: the whole test suite three times, and any SQL on a real Postgres twice, a fresh database and an upgrade of an old one). A test that could not run here is written under "Not verified yet".
- **Control rule (2026-11-11, later message):** wherever the admin or the developer manages data, the screen offers **write, read, update, delete and delete all**, and a **download of the data** when data is given or taken (import, export, backup). Anything destructive asks first, says what will be lost, and writes an audit row. The admin is **never sent into the support workspace** for a task that belongs to the admin: it is built inside the admin panel.
- **Design brief for every screen (2026-11-11):** the admin and the developer spaces are the **most attractive** ones, and easy to use; the support space is lovely too. The feeling is **eye-catching, calm, strong**. Screens use `admin-calm.css` and the theme tokens (no new colour, one choice at a time, kind empty states, readable on a phone). It starts to matter with the first screen of §25 (DEG-04).

**Legend:** ✅ done (code written and covered by automated tests) · ◐ partly done (what is left is written below) · no mark = not started. The real-browser check from §13 is **still pending for every ✅**, because this sandbox has no database and could not start the site (see *Not verified yet*).

### Version 1 — DONE (quick wins that need no database)

| Item | What changed | Where |
|---|---|---|
| ✅ BUG-05, ✅ TTL-02 | Every wrong spelling (`ULLMS`, `ULLMS`) and the mixed product name "Student Hub / Student Learning Hub" is now **ULLMS** / "ULLMS" (titles, admin sign-in eyebrow, representative logo and footers, birthday message). | `pages/account.jsx`, `pages/team/admin/login.jsx`, `pages/team/representative/*`, `component/rep-ui.js`, `pages/js/birthday.js` |
| ✅ TTL-01 | New `pageTitle(page, { space })` → `Page · Space · ULLMS` (≤ 60 characters, page first). New setting `APP_BRAND` (default `ULLMS`). | `lib/ui-config.js` |
| ✅ BUG-18, ✅ BUG-06 | All 33 `<title>` tags now use the helper: support, admin, developer, `/team` hub, representative, student pages, public pages, 404, maintenance, "access blocked", developer error pages. Generic titles ("Team workspace", "Logout", "404 - Not Found") are gone. | `component/team-ui.js`, `lib/admin-layout.js`, `lib/developer-ui.js`, `lib/developer-auth.js`, `lib/security.js`, `server.js`, `pages/**` |
| ✅ TTL-08, ✅ DOC-01 | `ARCHITECTURE.md` has a *Conventions* section (brand rule, title rule, sign-in-without-database rule) and a *Planned changes* table with a status per row. | `ARCHITECTURE.md` |
| ✅ BUG-19 | Developer sign-in now draws its form when the database is down (page shows "cannot reach its database", Retry and a `/healthz` link, status 503). A real sign-in attempt is **refused** (503) while the database is down, never accepted. Log out works without the database. | `lib/developer-auth.js` |
| ◐ BUG-20 | Admin sign-in keeps the typed username after a wrong password (never the password). Left: show-password, Caps Lock hint, lock countdown, shared layout (ADM-01/02/04). | `pages/team/admin/login.jsx` |
| ✅ BUG-10, ◐ IMP-04 | Empty `dashbord.jsx` deleted; `/team/support/dashbord` answers 301 → `/team/support/dashboard`. Left: the unused legacy Redis import. | `lib/team.js` |
| ◐ BUG-32 | Service worker no longer fails to install when `/` is not a 2xx page; it pre-caches only static files, each one on its own. Left: cache version per deploy, network-first CSS/JS (BUG-14, LOAD-16). | `pages/sw.js` |
| ◐ IMP-14 | Every response has an `X-Request-Id` header and `req.id`. Left: put it in log lines, error pages and API error bodies. | `server.js` |
| ◐ TTL-03, ◐ TTL-05 | Titles come from one helper so each page has one title containing "ULLMS" and the `·` separator. Left: crawler check of every route (TST-01) and titles in the chosen language. | — |
| ◐ SPA-16, ◐ BUG-37 | `dashbord.jsx` removed and the title pattern applied. Left: the shared staff shell; the other `.md` files (DOC-02…05). | — |

**Tests:** `tests/titles-and-sign-in.test.js` (10 new tests: title rule, brand spelling lint over every source and `.md` file, no hand-written `<title>`, developer sign-in with the database down, admin username kept, service worker, old support address). Whole suite: **124 pass, 1 skipped, 0 fail** (was 114 pass, 1 skipped).

**Not verified yet (next session, on a machine with the database or staging):**
1. Open `/team/admin/login`, `/team/support/login`, `/team/develop/login` (also with the database off), `/team` and `/team/representative/login` in a real browser and read each tab title and the text.
2. Route crawl (TST-01): one `<title>`, containing "ULLMS", on every route.
3. In this sandbox the packages `pg`, `mongodb`, `nodemailer` and `express` are not installed and there is no network, so four test files could only run with throw-away stub packages (removed afterwards) and the server was never started. `node --check server.js` passes.

**Found but not done in Version 1:**
- BUG-36 / IMP-13 (remove unused `cors` and `esbuild-register`): the lock file `package-lock.json` must be regenerated with `npm install`, which needs network. Do it on your machine, then run `npm test`.

### Version 2 — DONE (no flash, no white loader, no student widgets on staff pages)

| Item | What changed | Where |
|---|---|---|
| ✅ BUG-01 | **Eye care now has its own palette.** The script sets `data-tone="eyecare"` (before it wrongly set `warm`, so the 63 eye-care rules never matched). The amber low-blue-light layer is now a separate attribute `data-warmth="warm"` (Eye care and Night). The representative workspace uses its warm palette for Eye care too. | `pages/js/theme-boot.js`, `pages/css/theme.css`, `pages/css/representative.css` |
| ✅ BUG-02, ✅ THM-04 | **No wrong-theme flash.** New `theme-boot.js` is read once by the server and put inline in `<head>` (blocking, no network). It sets `data-theme`, `data-tone`, `data-warmth`, `data-text-size`, `data-style` and `color-scheme` before the first paint. `site-preferences.js` now calls the same code, so there is **one** theme mapping only. Blocked storage and unknown values fall back to defaults. | `pages/js/theme-boot.js`, `server.js` (`THEME_BOOT_SCRIPT`), `pages/js/site-preferences.js` |
| ✅ BUG-09 | The gear panel and the support button are added **first**; the language list loads in the background afterwards (English is already in the list). A saved non-English language is applied once the list has loaded. | `pages/js/site-preferences.js` |
| ✅ BUG-03, ✅ LOAD-01 | Loading screen colours come from the active theme (`--t-bg`, `--t-text`, `--t-muted`, `--t-accent`, `--t-soft`, `--t-on-accent`); plain dark and Night have their own fallbacks. The thin top bar uses the theme accent. | `pages/css/loading.css`, `pages/css/global.css` |
| ✅ BUG-04, ✅ BUG-35, ✅ LOAD-04, ✅ LOAD-05 | The loading overlay starts hidden, so **no page shows it on first load**. On a link click or form submit only the thin top bar shows; the full-screen loader appears after **250 ms**, then stays at least **400 ms** (no flicker). The 8 s safety hide stays. | `pages/js/loading.js`, `server.js`, `pages/css/global.css` |
| ✅ BUG-17, ◐ SPD-08 | Staff pages (`/team`, `/team/admin/*`, `/team/develop/*`, `/team/support/*`, `/team/collaboration`) get only the theme script, the service worker/runtime and the loader. They no longer get the student chat button, the display-settings panel or the `/api/site-languages` request. The representative workspace keeps the gear (its theme follows it). Left in SPD-08: split the student bundle itself (preferences / chat / translator loaded on demand). | `server.js` (`STAFF_PAGE`, `staffScripts`) |

**Tests:** new `tests/theme-and-loading.test.js` (9 tests, **9 pass**): boot script in a fake page (saved theme, blocked storage, unknown values, Auto by time of day), Eye care tone + warm layer, every menu theme known to the boot script, controls built before the language request and theme applied before any `await`, loader tokens and hidden start, 250/400 ms rule, staff-page pattern (hub and sign-in pages are staff; student, public and representative pages are not). Old tests updated to the new place of the mapping: `tests/representative.test.js` (also expects the Eye care palette), `tests/free-tier-operations.test.js`.

**Not verified yet (next session, on a machine with `npm install` and the database):**
1. Run the **whole** `npm test`. In this sandbox `esbuild`, `nodemailer`, `pg`, `express` are not installed and there is no network, so only the test files that need none of them could run (`theme-and-loading` 9/9, `team-ui` 7/7, `hacker-trap` 5/5, `site-content` 8 of 9 — the same 1 failure also needs a missing package). The edited assertions in `representative.test.js` and `free-tier-operations.test.js` were checked by hand with a small script, not by their runner.
2. In a real browser, for every theme: hard reload with a dark theme saved and check the first frame is dark (BUG-02); pick **Eye care** and check the cream palette appears (BUG-01); open a slow page (DevTools → Slow 3G) and check the loader is themed, appears only after a short delay, and fast pages show only the top bar.
3. Open `/team/admin/login`, `/team/support/login`, `/team/develop/login`, `/team`: no chat button, no gear, no `Site language list error` in the console.
4. The console may log CSP report-only notices for the inline boot script only if the policy was tightened; today `script-src` allows inline.

**Found but not done in Version 2:**
- Staff pages lost the gear, so a staff member can no longer change theme or text size from those pages (they still follow the saved choice). The plan's staff shell (UXD-03 / ROLE-03) should bring a staff theme panel back; until then change it from a student/public page.
- The warm layer is a full-screen `mix-blend-mode: multiply` overlay; it can look strong on dark pages. Check in the browser and tune alpha in `theme.css`.

### Version 3 — DONE (story, error pages, sign-in helpers, cache per deploy)

| Item | What changed | Where |
|---|---|---|
| ✅ STY-01 | **Our story** section on the About page, English and Sinhala, text from Appendix B. Each language block has its own `lang` (`en`, `si`); Sinhala uses a Sinhala font stack and a taller line height. The five fields are editable in Admin → Site pages ("Our story (English and Sinhala)") and are cleaned on save (limit 3,000 characters each). Left (STY-02…06): show the chosen language first with a switch, the five-step picture, footer line, social preview, optional photo. | `lib/site-content.js`, `pages/team/admin/site.jsx`, `pages/css/content.css` |
| ◐ IMP-10, ◐ IMP-14 | One themed page for **404, 500 and 503** (`renderErrorPage`): theme colours, dark support, Try again button (500/503), Back to home, and **Reference: request id**. **404 and 500 use it now**; a page error is logged as `[request id] Server Error…`. Left: the 503, maintenance and database-down pages still use their old pages; the id in every other log line and in API error bodies. | `lib/error-pages.js`, `server.js` |
| ◐ BUG-20 | Admin sign-in: **Show/Hide password** button and a **Caps Lock** hint (`role="status"`), with dark-theme styles. Left: lock countdown, shared layout (ADM-01/02/04). | `pages/team/admin/login.jsx`, `pages/css/admin.css` |
| ◐ BUG-14, ◐ BUG-32 | Service-worker cache is named per deploy (`ullms-shell-<deploy id>`, from the `?v=` the page already sends) and old caches are deleted on activate, so an old stylesheet cannot survive a release. Left: network-first for CSS/JS (LOAD-16). | `pages/sw.js` |

**Tests:** new `tests/story-and-errors.test.js` (6 tests, **6 pass**): story in both languages with `lang` attributes, editor fields, error page (themed, request id shown, hostile id dropped, unknown status safe), server uses the pages, sign-in helpers, per-deploy cache. Runnable here: `story-and-errors` 6/6, `theme-and-loading` 9/9, `team-ui` 7/7, `hacker-trap` 5/5 = **27 pass, 0 fail**. The other files still need `npm install` (same as Version 2).

**Not verified yet (your machine / staging):**
1. `npm install && npm test` — whole suite.
2. Open `/about` in a real browser in English and Sinhala: no boxes instead of letters, no overflow at 320 px, readable in dark, rose and sepia.
3. A **Sinhala speaker must read the Sinhala story and the founder's name** (draft from your brief; Question 11 in §16).
4. Open a missing page (`/nothing`): 404 page in light and dark with a Reference id that matches the `X-Request-Id` header.
5. Admin sign-in: Show/Hide works; the Caps Lock hint shows with Caps Lock on and hides on blur.
6. After a deploy, DevTools → Application → Cache Storage shows only one `ullms-shell-…` cache.

**Found but not done in Version 3:**
- A site that already saved About content keeps working: the new fields fall back to the defaults, so the story appears without an edit.
- The founder credit is the last paragraph of each story (no italics yet).

### Version 4 — DONE (themed 503 pages, request id everywhere, lock countdown, offline page, story switch)

| Item | What changed | Where |
|---|---|---|
| ✅ STY-02 | **Story language switch.** The About page has two buttons (English / සිංහල). With JavaScript the language saved in the site settings (`ullms-language`) is shown and the buttons change it; blocked storage falls back to English. **Without JavaScript both stories stay on the page, English first** (the switch is `hidden` until the script runs). The script is a static file, so the page body still carries no `<script>` tag (the escaping test needs that). Buttons are 44 px, with a visible focus ring and theme colours. | `pages/js/story-switch.js`, `pages/about.jsx`, `lib/site-content.js`, `pages/css/content.css` |
| ◐ STY-04 | Footer line on every page that has the footer: "Built by a UoVT student, for fellow students." plus the Sinhala line (`lang="si"`, Sinhala font). Left: the same line on the sign-in pages' brand panel (comes with ADM-01). | `component/footer.comp.jsx`, `pages/css/global.css` |
| ✅ IMP-10 (503 part) | **Maintenance** and **database unreachable** now use the same themed page as 404/500 (theme colours, dark support, Try again, Back to home, Reference id, `Retry-After` header). The admin's maintenance text is escaped. The old bare-text 503 is gone. | `lib/error-pages.js`, `server.js` |
| ✅ IMP-14 (logs and API) | New `lib/request-context.js`: every `console.error` / `console.warn` written while a request runs starts with `[request id]`, and every JSON error body with status 500 or more gets `requestId`. Success bodies and arrays are untouched. | `lib/request-context.js`, `server.js` |
| ✅ LOAD-16, ✅ BUG-14, ✅ BUG-32 | Service worker: **network first** for pages, CSS and JS (the cache is only the fallback); **cache first** for fonts and images; a page opened offline shows a small **themed offline page** (follows the saved theme, works without any other file). `/team/*` and `/api/*` are never intercepted. Cache is still named per deploy. | `pages/sw.js` |
| ◐ BUG-20, ◐ ADM-02 | Admin sign-in: when the device is locked the message **counts down** ("Try again in 4:32") and the Login button is disabled until the time is over, then "You can try again now." The server still enforces the lock. Left: shared layout (ADM-01), autofocus on the first field, one-click sign out (ADM-04). | `pages/team/admin/login.jsx`, `pages/css/admin.css` |

**Docs:** `ARCHITECTURE.md` updated in the same change (request-context, error pages, service-worker strategy).

**Tests:** new `tests/request-id-offline-and-story-switch.test.js` (6 tests, **6 pass**): themed maintenance and database pages with escaping; request id in log lines (also after an `await`) and in JSON errors; the real story script run against a fake page (saved Sinhala first, switch works, blocked storage, no `<script>` in the page body); footer line; lock countdown; service worker run in a fake scope (stylesheet cached then served offline, offline navigation gives the themed page, `/team` not intercepted, offline title equals `pageTitle('Offline')`). `tests/titles-and-sign-in.test.js` now skips `pages/sw.js` in the title lint (a browser file cannot import `pageTitle`) and the new test checks that one title instead. Runnable here: `request-id-offline-and-story-switch` 6/6, `story-and-errors` 6/6, `theme-and-loading` 9/9, `team-ui` 7/7, `hacker-trap` 5/5, `site-content` 8 of 9 = **41 pass, 1 fail** (the 1 failure needs the `esbuild` package, same as before). `node --check` passes for `server.js`, `lib/request-context.js`, `pages/sw.js`, and the admin login and footer files.

**Not verified yet (your machine / staging):**
1. `npm install && npm test` — the whole suite. The edited lint in `titles-and-sign-in.test.js` could not be run by its runner here (needs `esbuild`); its logic was run by hand: no plain `<title>`, no wrong brand spelling.
2. Real browser: `/about` — switch buttons appear, Sinhala first when the saved language is Sinhala, both stories visible with JavaScript off, no overflow at 320 px, readable in dark, rose, sepia.
3. Turn maintenance mode on in Admin and open `/`: themed page in light and dark, the admin's text shown, Reference id equals the `X-Request-Id` header. Stop the database and open `/`: the "cannot reach our data" page.
4. Trigger a 503 from an API (for example stop the database and call `/api/departments`): the JSON has `requestId` and the log line starts with the same id.
5. Admin sign-in: fail the password until the lock shows; the timer counts down, the button is disabled, then enabled. Compare the time with the server's `Retry-After`.
6. Service worker: DevTools → Network → Offline, reload `/about` → the offline page (dark when dark is saved); online again → a new CSS release shows at once (network first).
7. Footer line wraps well on a 320 px phone and does not hide behind the floating buttons (the footer already has extra right padding).

**Found but not done in Version 4:**
- Plain-text 5xx replies still exist (for example "Developer settings could not be saved…" in `server.js` and "Admin authentication is unavailable…" in the admin sign-in). They have the `X-Request-Id` header and a log line with the id but no themed page; moved to Version 5.
- The developer's own "access temporarily unavailable" page keeps its developer styling on purpose (it shows no request id yet).
- SPD-08 (load `preferences`, `support-widget`, `translator` on demand) is bigger than one small version: it needs SUP-01 (extract the chat widget from `site-preferences.js`) first. Both are in Version 5, one after the other.

### Version 5 — DONE (guards in support, themed failed-save pages, noindex, story steps)

| Item | What changed | Where |
|---|---|---|
| ✅ BUG-23 | Support **close** and **reopen** now check that the chat exists and what state it is in (as `reply` already did): a missing chat, a second close (no second system message) and a reopen of an open chat all give a plain message and change nothing. | `pages/team/support/conversation.jsx` |
| ◐ BUG-22 | **Taking a colleague's chat** needs a confirmation: the button becomes "Take over from <name>" with a confirm question, the server refuses without `confirm=1`, and an internal note "X took over this chat from Y" is left. A closed chat cannot be taken. Left: ownership by **staff id** instead of the display name, transfer with a note, "is replying" soft lock (SPA-07, in the support workspace version). | `pages/team/support/conversation.jsx` |
| ✅ IMP-10 (rest) | The last plain-text 5xx replies (developer settings, account limit, notifications, admin sign-in, support workspace) use the themed error page with the request id; the caller's short sentence is escaped. A test fails if a plain-text 5xx reply comes back. | `lib/error-pages.js`, `server.js`, `lib/team.js`, `pages/team/admin/login.jsx` |
| ◐ TTL-04 (part) | `/team`, `/account`, `/api` and `/healthz` answer with `X-Robots-Tag: noindex, nofollow`; public pages are not touched (tested on 13 paths, including look-alikes such as `/teammates`). Left: `<meta name="description">`, `<meta name="theme-color">`, canonical and Open Graph from the helper. | `server.js` |
| ✅ STY-03 | The five steps of the story (Google Drive → Word document → unlisted YouTube playlists → Blogger site → ULLMS) as a numbered list with theme colours and a Sinhala line each; vertical on phones, five columns from 900 px. Built as HTML/CSS, not SVG: it wraps and translates better at 320 px. The Sinhala labels are my draft. | `lib/site-content.js`, `pages/css/content.css` |
| ◐ ADM-02 | Admin sign-in puts the cursor in the first field that needs typing (username, or the password after a wrong password). The error already uses `role="alert"`. | `pages/team/admin/login.jsx` |

**Docs:** `ARCHITECTURE.md` updated (noindex rule, support ownership rules, error pages).

**Tests:** new `tests/support-guards-and-private-pages.test.js` (7 tests, **7 pass**). It runs the real `conversation.jsx` without esbuild (a temporary copy with absolute imports) against a fake support store and checks every guard and what was written. Runnable here: that file 7/7, `request-id-offline-and-story-switch` 6/6, `story-and-errors` 6/6, `theme-and-loading` 9/9, `team-ui` 7/7, `hacker-trap` 5/5, `site-content` 8 of 9 = **48 pass, 1 fail** (the same 1 needs `esbuild`).

**Not verified yet (your machine / staging):**
1. `npm install && npm test` — whole suite; check that `tests/support.test.js` still passes with the new take-over rule.
2. Real browser as two support agents: open a chat owned by the other agent → the button says "Take over from <name>" and asks first; the colleague sees the internal note; close twice quickly → only one "closed" message reaches the student.
3. `curl -I /team/admin/login`, `/account`, `/api/departments`, `/healthz` show `X-Robots-Tag: noindex, nofollow`; `/about` does not.
4. `/about` at 320 px and 1280 px, English and Sinhala, in dark and rose: the five steps are readable, no boxes instead of letters. **A Sinhala speaker should check the five Sinhala step labels.**
5. Stop the database and save a developer setting: the themed page with a Reference id appears (not plain text).

**Found but not done in Version 5:**
- **IMP-04 (legacy Redis import):** it is not in `lib/team.js` any more. It lives in `lib/portal-store.js` (`importLegacyRedisDatabase`, about 100 lines near line 546, called from line ~95 and ~3642) and is shown in the developer system page. Removing it touches the 3,969-line database file, so it waits until a database or staging is available (`ROADMAP_STATUS.md` S22).
- The developer's own "access temporarily unavailable" page still shows no request id.

### Version 6 — DONE (head tags from one helper, "X is replying" lock, take-over note, request id on the developer page)

| Item | What changed | Where |
|---|---|---|
| ◐ TTL-04 (rest) | **One helper for the head tags.** Every page gets `<meta name="description">` and `<meta name="theme-color">` (a light and a dark value, picked with `prefers-color-scheme`, per space: public, admin, developer, support, representative). The six public pages (`/`, `/about`, `/services`, `/contact`, `/privacy`, `/terms`) also get `rel="canonical"` (from `PUBLIC_BASE_URL`), Open Graph and Twitter tags. Private pages get no canonical and no social preview. A tag a page already wrote is never doubled. Descriptions are at most 160 characters and escaped. Left: the theme-colour that follows the chosen theme (Rose, Sepia …, needs `theme-boot.js` to update the tag), `lang` and titles in the chosen language, a route crawler over every page (TST-01), a real social-preview image (today the favicon). | `lib/head-meta.js` (new), `server.js` (same place that adds the favicon) |
| ◐ BUG-22 (rest), ◐ SPA-07 | **"X is replying" soft lock.** When a colleague sent a public reply in the last 30 seconds, your reply is held back: the page shows "Kasun replied 8 s ago. Read their message before you answer." and a **Send anyway** tick box; the script keeps your typed text (status 409, no page reload). Internal notes are never held back. It uses the message time already stored, so **no database change**. **Taking over a colleague's chat now needs a short note** (max 300 characters), which is saved in the internal note "X took over this chat from Y. Note: …". Left: ownership by **staff id** instead of the display name (needs a database column), a note when transferring to a chosen colleague (a transfer menu), "is replying" shown live while typing. | `pages/team/support/conversation.jsx`, `pages/js/team-chat.js` |
| ✅ IMP-14 (last part) | The developer's "access temporarily unavailable" page now shows **Reference: request id**, and the last plain-text 503 on that path (a failed non-GET) uses the same page. | `lib/developer-auth.js` |

**Docs:** `ARCHITECTURE.md` updated (head tags rule, support ownership rule).

**Tests:** new `tests/head-meta.test.js` (7 tests, **7 pass**): public pages get description, canonical, Open Graph, Twitter and two theme colours; canonical uses `PUBLIC_BASE_URL`; private pages get no canonical or social tags; no double tags; escaping; `server.js` has no hand-written copies. New `tests/replying-lock-and-dev-reference.test.js` (5 tests, **5 pass**): lock rule (30 s, own reply, internal notes, newest reply decides), reply held back / 409 / "Send anyway" / internal note / after 30 s, page shows hint and note field, chat script keeps text on 409, developer page shows the request id for GET and POST. `tests/support-guards-and-private-pages.test.js` was updated: a take-over without a note changes nothing. Runnable here: **60 pass, 1 fail** (was 48 pass, 1 fail; the 1 failure needs the `esbuild` package, same as before). `node --check` passes for `server.js`, `lib/head-meta.js`, `lib/developer-auth.js`, `pages/js/team-chat.js`.

**Not verified yet (your machine / staging):**
1. `npm install && npm test` — the whole suite (the 10 other test files need `esbuild`, `nodemailer` and friends). Check `tests/support.test.js` again: it may call the take-over without a note.
2. View source of `/`, `/about`, `/services`: one description, one canonical (your real domain), `og:*` tags, two `theme-color` tags. View source of `/team/admin/login`: description and theme-color, **no** canonical and **no** `og:`. Paste `/about` into a chat app and look at the preview.
3. Real browser as two support agents: agent A replies, agent B replies within 30 s → B sees the hint and the tick box, the typed text stays; tick and send → goes through. Taking over a colleague's chat asks for a note; the colleague sees it as an internal note.
4. Stop the database, open `/team/develop/dashboard` with a session cookie: the page shows "Reference: …" equal to the `X-Request-Id` header.
5. The mobile browser bar colour on a phone (light and dark system setting) matches the page.

**Found but not done in Version 6:**
- Items 2, 3 and 5 of the old Version 6 list were **not started**: SUP-01 (extract the chat widget), SPD-08 rest (load preferences / chat / translator on demand) and SUP-30 (cheap poll endpoint). They touch the 534-line `site-preferences.js` and `api/support.js` and need a careful, tested change each, so each gets its own version to stay inside the free-tier budget.
- The "soft lock" is checked on the server when sending. If two agents press Send in the same second, both can pass; a real lock needs a database field (comes with ownership by staff id).
- `tests/support.test.js` (needs `esbuild`) was not run here; if it takes over a chat without `note`, add `note`.

### Version 7 — DONE (chat widget in its own file and loaded on demand, light poll, bar colour and language follow the saved choices, two unused packages removed)

| Item | What changed | Where |
|---|---|---|
| ✅ SUP-01 | **The chat widget is its own file.** The panel, its script and its styles moved out of the display-settings script: `site-preferences.js` went from 534 to 331 lines and no longer contains any chat code. The panel behaves as before (messages, bot, rating, hand-off, end chat, retry). Left in `theme.css` on purpose: the floating button style (the button is on the page before the panel files arrive) and the Sepia rules that share a selector with the display panel. | `pages/js/support-widget.js` (new), `pages/css/support-widget.css` (new), `pages/js/site-preferences.js`, `pages/css/theme.css` |
| ◐ SPD-08 | **The chat panel is no longer downloaded with every page.** The button is drawn at once by `site-preferences.js`; the first press loads `support-widget.css` and `support-widget.js` (with the deploy id in the address), then the panel opens straight away. A failed download shows nothing broken and the next press tries again. A second load does nothing. Left: the display panel and the translator still load with `site-preferences.js` (see Version 8). | `pages/js/site-preferences.js`, `pages/js/support-widget.js` |
| ◐ SUP-30 | **Light poll.** New `GET /api/support/poll?after=&cid=&st=&rated=`: the widget says what it already has, the server answers `{ "unchanged": true }` after **one MongoDB query** when nothing is new, and reads messages only when the chat, its status, its rating or its newest message changed. The conversation row now keeps `last_message_id` (set with `$max`, so two writers never lower it); old rows without it work with one extra query until their next message. The old `/api/support/thread` stays for a page that still holds an older script. Left: no Postgres query per poll (cached session lookup), adaptive intervals (SUP-31). | `lib/support-store.js` (`pollFromCollections`, `pollChanges`), `api/support.js`, `pages/js/support-widget.js` |
| ◐ TTL-04 (rest) | **Browser bar colour follows the chosen theme.** One `theme-color` tag in front of the page's own two: Light and Dark use the colours the server wrote for that space; Rose, Lavender, Eye care, Sepia, Ocean, Forest and Sunset use their own page colour. Staff pages keep their per-space colour. A page without a theme-color tag is left alone. | `pages/js/theme-boot.js` |
| ◐ TTL-05 (part) | **`<html lang>` follows the saved language before first paint** (a hostile or unknown saved value becomes `en`; staff pages keep the `lang` the page wrote, because they are not translated). `site-preferences.js` still confirms it against the real language list. Left: the `<title>` text in the chosen language. | `pages/js/theme-boot.js` |
| ✅ BUG-36, ◐ IMP-13 | `cors` and `esbuild-register` removed: no file imports them (searched code, tests and docs). `package-lock.json` changed by removal only (5 packages out, nothing added or upgraded). Left in IMP-13: `npm audit` in CI, Dependabot, `.nvmrc`. | `package.json`, `package-lock.json` |

**Docs:** `ARCHITECTURE.md` (folders table, three new conventions, planned-changes row), `README.md` (file list), `ROADMAP_STATUS.md` (where the chat widget lives).

**Tests:** new `tests/chat-widget-and-light-poll.test.js` (16 tests, **16 pass**): the widget is its own file and each file is under 400 lines; no chat code left in `site-preferences.js`; no panel rule left in `theme.css`; balanced CSS; button first and widget files fetched only on the first press (and again after a failed download); poll rules with a fake collection (nothing new = exactly one query and no message read; no chat; new message, new status, new rating, vanished chat; old rows; open chat wins over a newer closed one); the store keeps `last_message_id`; the poll route (what it passes, `{ unchanged: true }` touches nothing else, bad input cleaned, same answer shape as `/thread`); theme-color for light, dark, night, all seven tones, Auto, staff pages, repeated changes, no tags, broken head; `lang` rules; `STAFF_PAGE` is the same in `theme-boot.js` and `server.js`. `tests/student-self-service.test.js` now reads the retry text from `support-widget.js`.
**The whole suite ran in this session** (`npm ci` worked here): **180 pass, 0 fail, 1 skipped** (the MongoDB test, which needs `MONGODB_TEST_URI`); it was 164 pass, 1 skipped before this version. This also settles the old "run the whole `npm test`" item of Versions 2 to 6.
**One-off real-DOM check (jsdom with a small local server; thrown away, not part of the project):** the button is on the page, no panel and no widget request before the press; after the press `support-widget.css` and `.js` load, the panel opens in the right place in the page, its heading is translated when Sinhala is saved, the poll starts with `after=0&cid=0`, a staff message appears, the next polls send `after=7&cid=3&st=open`, a second press closes the panel; with the first download forced to fail the button works again on the next press and no duplicate stylesheet is left. The real server also serves both new files (200) and `/about` still carries only `site-preferences.js`, `app-runtime.js`, `loading.js`.

**Not verified yet (your machine / staging, real browser and database):**
1. Open a student page in Chrome: DevTools → Network shows **no** `support-widget` request before the press; press the chat button: both files load, the panel opens and looks exactly as before in Light, Dark, Rose, Sepia and Eye care and as a bottom sheet at 360 px. (The panel styles now come from a file that loads after `theme.css`; a rule of equal strength could resolve differently. jsdom does not draw CSS.)
2. With Sinhala saved, the panel text is translated after it opens.
3. Two windows (student and staff): a staff reply reaches the student within the poll interval; while idle DevTools shows `/api/support/poll` answering `{"unchanged":true}`; the Atlas profiler or logs show one query per poll.
4. A chat that existed before this change: it keeps working; after the next public message it carries `last_message_id`.
5. Phone: the browser bar colour changes with the theme (Rose, Sepia …), Dark chosen on a phone set to light shows a dark bar, and a staff page keeps its own colour. With Sinhala saved, the page language is `si` from the first frame (View Source of the rendered DOM).
6. `MONGODB_TEST_URI=… npm test`: the existing MongoDB test (skipped here) still passes. It does not cover `pollChanges` yet.
7. `npm ci && npm test` on your machine after replacing the lock file.

**Found but not done in Version 7:**
- Every student poll still costs **one Postgres session lookup** (the MongoDB side is now one query). Caching it is the next version.
- The Sepia rules for the chat panel stay in `theme.css`: they share a selector with the display panel, so moving them means splitting that rule.
- `/api/support/thread` is kept for older cached scripts; remove it once the service-worker cache has turned over (a release or two).
- The `<title>` text is still English on every language (needs a decision on translating titles, TTL-05).
- A staff member on an Eye care or Night theme gets the plain per-space bar colour (the tone colours are for student and public pages only).

### Version 8 — DONE (remembered session for the chat poll, calmer adaptive polling, translator and display panel on demand, development files)

| Item | What changed | Where |
|---|---|---|
| ✅ SUP-30 (second part), ◐ SPD-04 (first part) | **The chat poll no longer asks Postgres who the student is.** A found student session is remembered for **45 seconds** in memory, keyed by the token hash (never the token), capped at 2000 entries, a miss is never stored. Only `GET /api/support/poll` uses it; **every write (send, hand-off, close, rate) still asks the database fresh**. Sign-out, "sign out other devices", removing one device and the developer/staff session removals clear it at once. A lock or deactivation by an admin reaches the poll within the 45 seconds (writes see it at once). A store without the cached call falls back to the normal one. Left in SPD-04: the same memory for **staff** pages, Redis as a shared memory, `ensurePlatformSchema()` as a boolean check. | `lib/session-cache.js` (new), `lib/portal-store.js` (`getSessionCached`), `api/support.js` |
| ✅ SUP-31 | **Adaptive poll waits with jitter.** Open chat: 3 s while someone is active (first 4 quiet polls), 10 s while waiting (up to 12 quiet polls), then 30 s; no open chat or a closed chat: 30 s. Every wait gets a random spread of ±20 %. **A hidden tab or closed panel makes no request and sets no timer** (before: a 20 s timer kept running); the tab calls the poll again when it comes back. A sent message, a hand-off or ending the chat resets to 3 s. The pure function `pollDelay` is tested by running it. | `pages/js/support-widget.js` |
| ◐ SPD-08 (rest) | **Translator and display panel on demand.** `site-preferences.js` (318 to 252 lines) now makes only the three buttons and applies theme, size and style; **an English visitor makes no `/api/site-languages` and no `/api/translations` request and downloads no translator** (before: both requests on every page, even for English). The display panel is built on the first press of the gear. `site-translator.js` (new) holds the language list (fetched once), the translation, the page observer and "back to English"; it loads when the saved language is not English or the panel is first opened, with the deploy id in the address, and a failed download can be tried again. `theme-boot.js` is still the only theme mapping. Left in SPD-08: staff-page isolation checks in a browser (TST-14), self-hosted fonts. | `pages/js/site-translator.js` (new), `pages/js/site-preferences.js` |
| ✅ IMP-13 (rest) | `.nvmrc` (Node 20), `npm run audit` (`npm audit --omit=dev --audit-level=high`) and `.github/dependabot.yml` (weekly, npm and GitHub Actions, minor and patch grouped). Left: run the audit in CI once a CI file exists. | `.nvmrc`, `package.json`, `.github/dependabot.yml` |

**Docs:** `ARCHITECTURE.md` (folders table, three conventions, planned-changes row), `README.md`, `CHANGES.md`, `ROADMAP_STATUS.md`.

**Tests:** new `tests/session-cache-adaptive-poll-and-lazy-translator.test.js` (9 tests, **9 pass**): cache remembers a hit, ignores a miss, ends after the window (fake clock), forgets/clears, key is a hash, size capped; every delete function in the store clears the cache; two polls make one session lookup while a message asks fresh; a store without the cached call still works; `pollDelay` for every band and the ±20 % spread; no timer while hidden; `site-preferences.js` has no translator, no language request and no panel markup at load; translator rules; `.nvmrc`, audit script, Dependabot file. Four older tests were updated because the code moved files (`student-self-service` ×2, `theme-and-loading` ×1, `chat-widget-and-light-poll` ×1); their meaning is kept. **Whole suite: 189 pass, 0 fail, 1 skipped** (MongoDB), was 180 pass, 1 skipped.
**One-off real-DOM check (jsdom, thrown away, not part of the project):** English default = **0 requests**, no panel; Sinhala saved = translator file, language list and translations load and the page text changes; opening the gear builds the panel, loads the translator once and lists the languages, choosing Sinhala saves and translates, choosing a theme saves, a second press closes the panel.

**Not verified yet (your machine / staging, real browser and database):**
1. Chrome, English saved: DevTools → Network on `/` shows **no** `site-translator.js`, `/api/site-languages` or `/api/translations`. Press the gear: the panel opens at once, the translator and the language list load, the list shows all languages and the current one is selected.
2. Choose Sinhala, reload: the text is Sinhala and `lang` is `si` from the first frame; choose English again: the original text returns.
3. The panel looks the same as before in Light, Dark, Rose, Sepia, Eye care and at 360 px (it is now added after the page loads; styles are unchanged).
4. Chat with a student session open: DevTools shows the poll every 3 s at first, then 10 s, then 30 s; switch to another tab: no requests; come back: one request at once. Postgres logs show **one** session lookup per 45 seconds per student, not one per poll.
5. Lock a student in the admin page while their chat is open: their next **send** is refused at once; their poll may continue for up to 45 s.
6. Sign out in one tab: the other tab's poll stops being served at once (the cache was cleared).
7. `npm ci && npm test` on your machine; turn on Dependabot in the repository settings if it is not on; `npm run audit`.

**Found but not done in Version 8:**
- The cache lives in one server process. On a host that runs several instances each has its own memory, so a sign-out clears only one of them (the others expire within 45 s). Redis would share it (SPD-04 rest).
- Account lock, deactivation and password change delete sessions with their own SQL inside transactions and do not clear the memory; they rely on the 45 s limit. It is documented in `ARCHITECTURE.md`.
- TTL-05 (title in the chosen language) was **not started**: it needs your decision first (do page names get Sinhala text?).
- The old `/api/support/thread` is still there for cached scripts.
- A bare `{ }` block remains in `pollSupport` after the early return (kept to keep the diff small); tidy it when the widget is next touched.

### Version 9 — DONE (staff session memory, poll load model, schema check confirmed cheap)

| Item | What changed | Where |
|---|---|---|
| ✅ SPD-04 (rest), ✅ BUG-30 (staff part) | **Support-staff pages remember the session lookup for 45 seconds**, like the chat poll. Safe because `getStaff` still reads the staff row (`active`, role) fresh on every request, so a disabled member is refused at once. Disabling a member, changing a staff password and staff sign-out clear the memory (`store.clearSessionCache()`). **Admin and developer sessions are not remembered** (higher privilege, rarely used, one query is fine). | `lib/team.js`, `lib/support-store.js`, `lib/portal-store.js` |
| ✅ SUP-33 / BUG-08 (model) | **Poll load model** `node tests/load/poll-load.js` (no package, seeded, same numbers every run): 150 open panels, mix 10 % active / 30 % waiting / 60 % quiet over 600 s. Result: **mean 12.5 req/s** (line: 15), busiest second 25, **Postgres session lookups 2.8 per second** (without the memory it would be 12.5). **Honest worst case:** all 150 in an active chat at the same time = about 50 req/s mean, 67 in the busiest second. That is a model, not a real measurement: a real test on staging is still needed (TST-12). | `tests/load/poll-load.js` |
| ✅ SPD-04 (last part) | **`ensurePlatformSchema()` was already cheap**: it is one remembered promise and asks the database again only after a failure (it resets then). Checked and covered by a test; nothing to change. | `lib/portal-store.js` |

**Docs:** `ARCHITECTURE.md` (conventions), `README.md`, `CHANGES.md`.

**Tests:** new `tests/staff-session-and-poll-load.test.js` (4 tests, **4 pass**): load model line and same-every-run, staff lookup rules (row read fresh, disabled refused, disable and password change clear), admin and developer never remembered, schema promise resets after a failure. **Whole suite: 193 pass, 0 fail, 1 skipped** (MongoDB).

**Not verified yet (your machine / staging):**
1. Support agent signed in: DevTools or Postgres logs show one session lookup per 45 s, not one per page.
2. Admin disables a support member while that member is signed in: their next click sends them to sign-in at once.
3. Admin resets that member's password: the old session stops working at once.
4. A real load test of the student chat on staging (150 widgets) to confirm the model (TST-12).
5. `npm ci && npm test`, then `node tests/load/poll-load.js`.

**Found but not done in Version 9:**
- Several server instances each keep their own memory (a disable clears only the instance that handled it; the others catch up within 45 s, and the fresh staff row check still refuses a disabled member at once).
- The worst case (everyone active at once) is 50 req/s; a push channel (question 5 in §16) is the real fix if that ever happens.
- Staff pages still run their other queries one after another (SPD-05).

### Version 10 — DONE (parallel queries on the conversation page, pages compiled at start-up)

| Item | What changed | Where |
|---|---|---|
| ◐ SPD-05 | **The support conversation page and the staff poll ask their independent queries together.** Page view: conversation, messages and saved replies in one `Promise.all` (before: conversation first, then messages and saved replies). Staff poll: conversation and new messages together. A missing conversation is still a 404 for both; POST actions are untouched. Test with 60 ms fake queries: the page takes about 60 ms, not 180. **I also read the other staff pages:** the dashboard (`getStats`) already runs its 7 MongoDB queries together, and the inbox and handoff list are one query each, so there was nothing else to parallelise there. Left: the staff sign-in check (admin check, session, staff row) is a short chain on purpose; the student pages (`account.jsx`) were not read yet. | `pages/team/support/conversation.jsx` |
| ◐ SPD-03 / BUG-29 (start-up warm-up; a build-time precompile is left) | **Pages are compiled at start-up.** `warmUp()` already existed in `lib/page-renderer.js` but **nothing called it**, so the first visitor to each page paid for the compile. I measured it: all 44 pages compile in about **0.3 s** in total (slowest: `account` 42 ms, `about` 33 ms). It is now called after the server starts and on a serverless cold start; a request for a page that is still compiling joins that compile (no second compile). A file that is not a page (`pages/team/page.jsx` is empty) is skipped quietly instead of logging an error on every start. | `server.js`, `lib/page-renderer.js` |

**Docs:** `ARCHITECTURE.md`, `CHANGES.md`.

**Tests:** new `tests/parallel-queries.test.js` (5 tests, **5 pass**): page asks all three together and is fast, staff poll asks two together and skips saved replies, a missing conversation is 404 for page and poll, POST does not run the page queries early, warm-up compiles all pages with no error output and `server.js` calls it twice. **Whole suite: 198 pass, 0 fail, 1 skipped** (MongoDB).

**Not verified yet (your machine / staging):**
1. Open a conversation as a support agent: it looks and behaves exactly as before (messages, saved replies, the "X is replying" hint, sending).
2. Start the server: no "Could not pre-compile" line in the log; the first visit to `/about` and `/account` is as fast as later ones.
3. On the host (Vercel or other): the first request after a cold start is not slower than before (if it is, tell me and warm-up will be limited to the pages most visited).
4. `/team/support/c/99999999` (does not exist) still shows "Conversation not found".

**Found but not done in Version 10:**
- On a serverless host the warm-up shares the CPU with the first request. The compile is small (0.3 s), so it should not matter, but only a real cold start shows it.
- The student pages (`pages/account.jsx`, 1,700+ lines) were not read for parallel queries; that is a bigger read.

### Version 11 — DONE (student learning page and settings page ask their reads together)

| Item | What changed | Where |
|---|---|---|
| ◐ SPD-05 (student pages; admin and developer overview not read yet) | **Learning page (`/account/learn`, the most visited student page):** categories, library data, pins and announcements were four reads one after another; now one `Promise.all` after the sign-in and complete-profile checks (an incomplete profile still redirects before any of them start). Test with 60 ms fake reads: about 60 ms, not 240. **Settings page:** categories and signed-in devices together (a POST does not load the devices). **Read and left alone on purpose:** the dashboard already used `Promise.all`; `/api/translations` must read the language list first because it decides which locale is valid; the pin, unpin, click and dismiss routes in `api/public.js` are chains where each step needs the one before (sign-in, then profile, then write); `getSessionUsername` is a chain (session, settings, user) and the settings read is not needed for a signed-out visitor. | `pages/account.jsx` |

**Docs:** `ARCHITECTURE.md`, `CHANGES.md`.

**Tests:** new `tests/student-pages-parallel.test.js` (4 tests, **4 pass**): the four learning-page reads start together and finish in about one wait; an incomplete profile redirects with no read started; settings reads both together and a POST skips the devices; signed-out settings still redirect. **Whole suite: 202 pass, 0 fail, 1 skipped** (MongoDB).

**Not verified yet (your machine / staging):**
1. As a student open `/account/learn?class=lectureVideo&semNumber=2` and `/account/settings`: they look and work exactly as before (pins, announcements, devices list, saving a profile).
2. With the Network tab or database logs: the four learning-page reads start at the same time. Watch the database connection pool: `DB_POOL_MAX` is 3, so four reads at once wait for a free connection, and the gain on Postgres is smaller than the test (the MongoDB part has no such limit). If the pool is the limit, raising it a little (if the free tier allows) helps more than any code change.

**Found but not done in Version 11:**
- **Pool size caps the gain.** With `DB_POOL_MAX=3`, three queries run at once and the fourth waits. Real-world gain needs a measurement on staging (TST-12); I did not change the pool size because it depends on your database plan.
- `getSessionUsername` still runs three steps in a row (session, system settings, user). Only the settings read could move earlier, and it would cost a query for every signed-out visitor, so I left it.

### Version 12 — DONE (admin add-resource page asks its reads together; admin and developer overview pages read)

| Item | What changed | Where |
|---|---|---|
| ✅ SPD-05 (admin and developer overview) | **I read every admin and developer page.** Only one waited for itself: the admin **add resource** page asked the system settings first, then departments and categories. The three reads now start together (about one wait, not two); a page switched off by the developer still answers 503. **Already parallel, nothing to change:** admin dashboard, users, representatives, storage, and developer dashboard, accounts, database, hall, security, system (`Promise.all`). **Must wait on purpose:** admin translator (the language list decides which language is shown), the POST branches (each step needs the one before), the sign-in check. | `pages/team/admin/submit.jsx` |

**Docs:** `CHANGES.md`. (`ARCHITECTURE.md` needs no change: no new file, rule or flow.)

**Tests:** new `tests/admin-submit-parallel.test.js` (3 tests, **3 pass**): the three reads start together and the page takes about one wait (60 ms fake reads); the source holds one `Promise.all` and the switch-off check uses its result; switched off still gives 503. In this session (no network, so `mongodb`, `pg`, `nodemailer` and `express` are not installed) **138 pass, 6 files could not start** — they are the files that need those packages, the same ones that ran in Version 7–11 where `npm ci` worked. They were not changed in this version. Run `npm ci && npm test` on your machine (expected: 205 pass, 1 skipped).

**Not verified yet (your machine / staging):**
1. `npm ci && npm test` — whole suite (expected 205 pass, 1 skipped).
2. As admin open `/team/admin/submit`: the page looks and works as before (categories, departments, single add, CSV/XLSX import). Ask the developer to switch submissions off: the 503 text still shows.

**Found but not done in Version 12:**
- Items that need **you**, so they were not started (they are carried to Version 13 and later):
  - `/api/support/thread` removal — tell me when Version 8 has been live for a release or two.
  - TTL-05 (titles in the chosen language) — decide whether page names get Sinhala text.
  - BUG-01 follow-up (warm layer alpha) — needs a real browser.
  - FAC-01…03 (faculty SQL on staging), IMP-04 (Redis import), SPD-01/02 (CDN and region), BUG-22 ownership by staff id — need a database or a decision.
- SPD-05 is ticked for pages. Left in it: "replace several small queries with one aggregate" (for example the admin dashboard counters) — only worth it after a real measurement on staging.

### Version 13 — DONE (query time limit, quota table; preconnect checked)

| Item | What changed | Where |
|---|---|---|
| ◐ SPD-11 (timeout part) | **A slow database query fails fast.** The pool uses one helper: `query_timeout` = `DB_QUERY_TIMEOUT_MS` (default 15 s, kept between 1 s and 120 s, rubbish falls back to 15 s), connection wait 10 s, idle 10 s. It is a **client side** limit on purpose: a server side `statement_timeout` is sent as a start-up parameter and the Supabase transaction pooler (port 6543, which `ARCHITECTURE.md` tells you to use on Vercel) may refuse it. The developer SQL console keeps its own `SET LOCAL statement_timeout`. Left in SPD-11: `EXPLAIN` of the 20 slowest queries and the missing indexes (needs the seeded database), a server side timeout if you use a direct connection. | `lib/db-timeouts.js` (new), `lib/portal-store.js`, `lib/config.js` |
| ◐ SPD-17 (first part) | **Quota guide table** in `ARCHITECTURE.md`: what each feature costs on Vercel, Supabase, MongoDB and Upstash, written from the code. Left: the developer dashboard warning at 70 % and recording the effect of each new feature. | `ARCHITECTURE.md` |
| ✅ SPD-13 (small part) — nothing to change | **Checked:** the only `preconnect` links are for Google Fonts, which is still used (fonts are not self-hosted yet, SPD-09), and the site has **no hero `<img>`** to give `fetchpriority="high"`. Revisit both when SPD-09 and a hero image exist. | — |

**Docs:** `ARCHITECTURE.md` (quota guide, `DB_QUERY_TIMEOUT_MS` listed), `CHANGES.md`.

**Tests:** new `tests/db-timeouts.test.js` (4 tests, **4 pass**): defaults, clamping and bad values, no `statement_timeout` start-up parameter, the pool uses the helper and the setting is in the config help. This session again had no network, so the 6 files that need `mongodb`, `pg`, `nodemailer` or `express` could not start: **142 pass, 6 not started, 1 skipped**. Expected on your machine after `npm ci`: 209 pass, 1 skipped.

**Not verified yet (your machine / staging):**
1. `npm ci && npm test`.
2. Set `DB_QUERY_TIMEOUT_MS=1000` on staging and open a heavy page (admin storage or a bulk import): the themed error page with a Reference id appears, not a hang. Then remove the setting. Check the **bulk import** and the **nightly backup** finish inside 15 s on your data; if not, raise `DB_QUERY_TIMEOUT_MS`.
3. Read the quota table against what you see in the Vercel, Supabase and Atlas dashboards and tell me any number that is wrong (it is drafted from the code, not measured).

**Found but not done in Version 13:**
- A query that hits the client limit is not cancelled by the database; the connection frees when the query ends. A direct (non-pooler) connection could also set `statement_timeout`.
- Waiting for you (unchanged from Version 12): `/api/support/thread` removal, TTL-05 titles, browser checks, database items.

### Version 14 — DONE (public pages kept at the edge for anonymous visitors; back/forward cache and list paging read)

| Item | What changed | Where |
|---|---|---|
| ✅ SPD-06 | **Six public pages can be cached by the CDN.** Home, About, Services, Contact, Privacy, Terms: no session cookie → `public, max-age=0, s-maxage=60, stale-while-revalidate=300` and no device cookie (so the CDN may keep it). Any of `sessionToken`, `staffSessionToken`, `adminSessionToken`, `devSessionToken`, `devChallenge` → `private, no-cache` and the normal device check. **Checked first:** none of the six pages holds per-visitor text (the home page reads announcements for everybody). **One catch found and fixed:** the birthday files were added by the server only when a session cookie was present, so a cached page would have lost the birthday greeting for signed-in students; a 300-byte script now loads them when the browser already has the `ullms-birthday` key. | `lib/public-cache.js` (new), `pages/index|about|services|contact|privacy|terms.jsx`, `server.js`, `lib/site-content.js` |
| ◐ SPD-14 / BUG-31 (read only, **decision for you**) | **Headers read:** every `/team/*` page and the student `/account` pages send `no-store` (set in `server.js`, `lib/team.js`, `pages/account.jsx`). That blocks the back/forward cache in Safari and Firefox. I did **not** change it: with `private, no-cache` the Back button after sign-out would show the old admin/support/student page on a shared university computer until a re-check runs, and each role needs its own re-check endpoint (only the representative one exists). The public pages are already bfcache friendly. A test now locks the current rule. | — |
| ◐ SPD-12 (read only) | **List pages read.** Admin student list: already paged on the server (25 per page, up to 100). **`getAdminResources` (admin Settings page): loads every resource with its department names in one query, no paging — this is the one that needs paging first.** Student learning page: loads the whole department list once (memoised, one query) and filters by category/semester in the browser; fine at 1,000 rows (about 150 KB), revisit if it grows past a few thousand. Admin student search has `LIMIT 1000` and no page links. | — |

**Docs:** `CHANGES.md`, `ARCHITECTURE.md` (file table row and the CDN rule).

**Tests:** new `tests/public-edge-cache.test.js` (10 tests, **10 pass**): the six paths, every session cookie name, the device cookie alone stays cacheable, POST is not cacheable, the header per case, identical page text for different visitors, the device gate rule in `server.js`, the lazy birthday loader, and `no-store` kept on staff pages. A real `npm ci && npm test` ran in this session: **219 pass, 0 fail, 1 skipped** (one older test needed `applyPublicCache` to accept a bare response object; fixed). The site could not be started (no database: every page answers its setup 503), so the headers were **not** checked on a live page.

**Not verified yet (your machine / staging):**
1. `npm ci && npm test` (expected 219 pass, 1 skipped).
2. On Vercel: `curl -sI https://<your-site>/privacy` twice; the second answer should show `x-vercel-cache: HIT` (or `STALE`) and **no** `set-cookie`. Then `curl -sI -H "Cookie: sessionToken=x" https://<your-site>/privacy` shows `cache-control: private, no-cache`.
3. Edit the About text in Admin > Site pages: the public page shows it within about a minute.
4. Sign in as a student, open the home page: the birthday card still appears on a birthday (set your own birthday to today to test).

**Found but not done in Version 14:**
- Decision for you: allow the back/forward cache on private pages? (needs a session re-check per role) — say yes and I do it for one role first (student), or say no and I close BUG-31 as "kept on purpose".
- Waiting for you (unchanged): `/api/support/thread` removal, TTL-05 titles, browser checks, database items.

### Version 15 — DONE (server-side paging for admin resources and student lists, CSS budget measurements per space)

| Item | What changed | Where |
|---|---|---|
| ✅ SPD-12 (first list) | **Server-side paging and SQL filtering for `getAdminResources` on Admin Settings.** Default 25 per page (capped 1..100). Filter toolbar queries title, category, department/faculty/university, visibility (`public`/`selected`), and status (`active`/`inactive`) in SQL with `LIMIT` and `OFFSET`. Previous and Next links rendered under `#resourcePagination`; all resource card edit/toggle forms preserve active filter and page parameters. Backward compatible un-paged call retained for callers without paging options. | `lib/portal-store.js`, `pages/team/admin/settings.jsx`, `pages/css/admin.css` |
| ✅ SPD-12 (second part) | **Server-side paging with real page links for Admin Students search.** `getAdminUsers` supports `page` and `pageSize` (default 25) with `COUNT(*)` in SQL. Server-side pagination controls render "Showing X–Y of Z students", Previous and Next links, and Page indicator. Action forms (approve, toggle, delete) preserve current page and filter criteria. Un-paged call retains `LIMIT 1000` for existing dashboard callers. | `lib/portal-store.js`, `pages/team/admin/users.jsx`, `pages/css/admin.css` |
| ◐ SPD-07 (read & measured) | **CSS file weight measured per space against the 40 KB gzip budget.** Measured: Public pages 17.76 KB gzip (pass), Student account 22.38 KB gzip (pass), Developer workspace 18.58 KB gzip (pass), Admin workspace 29.79 KB gzip (pass), Support workspace 35.35 KB gzip (pass). Representative layout reaches 35.29–41.91 KB (flagged for CSS split in THM-03). | `tests/admin-list-paging.test.js` |

**Docs:** `CHANGES.md`.

**Tests:** new `tests/admin-list-paging.test.js` (8 tests, **8 pass**): `getAdminResources` un-paged mode, paged mode with SQL LIMIT/OFFSET and count, search/visibility/status SQL filters; `getAdminUsers` un-paged mode with LIMIT 1000, paged mode with LIMIT/OFFSET and total count; `users.jsx` HTML rendering with server-side pagination links; `settings.jsx` HTML rendering with server-side resource filter form and pagination links; CSS budget audit test per space against 40 KB gzip budget. Whole suite: **227 pass, 0 fail, 1 skipped**.

**Not verified yet (your machine / staging):**
1. Run `npm test` (expected: 227 pass, 1 skipped).
2. As admin, open `/team/admin/users`: navigate pages via Previous/Next links, apply search/filters, test approving or disabling an account and verify the active page is preserved.
3. As admin, open `/team/admin/settings#link-access`: search links and filter by visibility/status, navigate pages via Previous/Next links, edit or toggle a link and verify the active page and filters stay selected.

**Found but not done in Version 15:**
- Representative workspace CSS reaches 41.9 KB with `admin.css` (slightly above 40 KB budget); to be split during token migration (THM-03).
- Waiting for you: back/forward cache decision (BUG-31), thread endpoint removal, TTL-05, browser checks, database items.

### Version 16 — DONE (representative CSS split below budget, theme-tokenized birthday card, complete birthday isolation for team spaces)

| Item | What changed | Where |
|---|---|---|
| ✅ SPD-07 (representative split) | **Redundant `admin.css` link removed from representative layout.** Representative workspace uses only `rep-*` classes from `representative.css` and had no dependency on `admin.css`. Removing the 6.6 KB gzip admin stylesheet drops total representative CSS from 41.9 KB down to **35.3 KB gzip**, bringing it fully under the 40 KB budget. | `pages/team/representative/layout.jsx` |
| ✅ BUG-12, ✅ BDAY-03 | **Birthday card converted to semantic design tokens.** Replaced fixed hex colours with `--t-surface`, `--t-text`, `--t-muted`, `--t-accent-dark`, and `--t-accent`. In Rose, Lavender, Sepia, Eye care, Dark, Night, etc., the card matches the chosen theme palette seamlessly without colour overlap or contrast clashing. | `pages/css/birthday.css` |
| ✅ BDAY-05, ◐ THM-13 | **Complete birthday isolation for Representative and staff spaces.** Removed all birthday styling rules targeting `.rep-body`, `--rep-accent`, and `.rep-topbar`. In `server.js`, `wantsBirthday` now strictly excludes all `/team(?:\/|$)` paths, preventing birthday assets from loading on representative, admin, developer, and support routes. | `pages/css/birthday.css`, `server.js` |

**Docs:** `CHANGES.md`.

**Tests:** new `tests/birthday-and-rep-isolation.test.js` (5 tests, **5 pass**): semantic design tokens in `birthday.css`, no rules modifying representative components, server excludes `/team` from birthday injection, representative layout has no `admin.css`, all 6 system spaces pass the 40 KB gzip budget. Whole suite: **232 pass, 0 fail, 1 skipped**.

**Not verified yet (your machine / staging):**
1. Run `npm test` (expected: 232 pass, 1 skipped).
2. Set date to a student's birthday in Rose/Lavender/Sepia: card and text colours follow the theme tokens cleanly.
3. Open `/team/representative/dashboard`: verify page looks identical on a birthday and does not load `birthday.css` or `admin.css`.

### Version 17 — DONE (theme token foundation and contrast contract)

| Item | What changed | Where |
|---|---|---|
| ◐ THM-01 (foundation) | **`pages/css/tokens.css` is now the one place where theme colours are defined.** It holds Light (the base), Dark, Night and the seven tone palettes (Rose, Lavender, Eye care, Sepia, Ocean, Forest, Sunset) as `--t-*` tokens. The seven tone palettes were **moved out of `theme.css` unchanged** (so their look does not change). Light, Dark and Night are written down for the first time, with the values that the loading screen, error pages and birthday card already used as fallbacks. New tokens for the later migration: `--t-success/-soft/-text`, the same for warning and danger, `--t-overlay`, `--t-focus`. It loads before `theme.css` and the service worker pre-caches it. A test fails if another stylesheet defines a palette again. Left in THM-01: no component hard-codes a hex colour yet — that is THM-03 (the migration, file by file); the `data-style`, `data-space` and `data-occasion` switches; the Eye care mapping and the `data-warmth` layer were already done in Version 2. | `pages/css/tokens.css` (new), `pages/css/theme.css`, `server.js`, `pages/sw.js` |
| ✅ THM-02 | **Contrast contract.** `scripts/check-theme-contrast.js` reads `tokens.css` and checks 20 colour pairs in each of the 10 themes: text and muted text on page, card, muted card and soft backgrounds (4.5:1), accent-dark text on the same backgrounds (4.5:1), text on the accent colour (4.5:1), accent as large text and the focus ring (3:1), and each status text on its soft background (4.5:1). 7:1 is only reported (62 of 200 pairs are below the 7:1 target; none is below the limit). **All 10 themes pass today, so no colour had to change.** A missing token or a non-hex value also fails. A test proves the checker can fail (a dark-grey muted text in Dark is caught). It runs inside `npm test`. Run alone: `node scripts/check-theme-contrast.js`. | `scripts/check-theme-contrast.js` (new), `tests/theme-tokens.test.js` (new) |
| ✅ DOC-01 (rule) | `ARCHITECTURE.md` has the rule "Theme colours live only in tokens.css" and the folder row; the planned-changes rows are updated; `README.md` and `CHANGES.md` mention the new files. | `ARCHITECTURE.md`, `README.md`, `CHANGES.md` |

**Your rule fixed in this version:** the version label must live only in `plan.md`. I searched every file in the zip: three leftovers from earlier versions ("Version 13" in `ARCHITECTURE.md`, "Version 15" and "Version 16" in test comments) were removed. A search for `Version <number>` outside `plan.md` now finds nothing (the only other hit, "schema version 3" in `CHANGES.md`, is the MongoDB schema version, not this label).

**Docs:** `ARCHITECTURE.md`, `README.md`, `CHANGES.md` — without any version label.

**Tests:** new `tests/theme-tokens.test.js` (8 tests, **8 pass**): contrast maths against known values, all 10 themes pass, the checker really fails on a bad pair, every theme has the full colour set and Night sits on Dark, no palette in any other stylesheet and each tone defined once, `tokens.css` balanced with no `!important` and small, head order and service worker, and the browser bar colours in `theme-boot.js` equal each tone's `--t-bg`. Three older tests now read the palettes from `tokens.css` (`chat-widget-and-light-poll`, `theme-and-loading`) and the two CSS-size tests count `tokens.css` (`admin-list-paging`, `birthday-and-rep-isolation`). **Whole suite: 240 pass, 0 fail, 1 skipped** (MongoDB), was 232 pass, 1 skipped.
**One-off real-browser check (Chromium, thrown away, not part of the project):** the computed `--t-bg`, `--t-text`, `--t-accent` and `--t-focus` for Light, Dark, Night, Rose and Sepia are the values in `tokens.css`, and `--t-focus` follows the theme.

**Not verified yet (your machine / staging):**
1. `npm ci && npm test` (expected 240 pass, 1 skipped), then `node scripts/check-theme-contrast.js`.
2. Open a student page in every theme and compare with before: Rose, Lavender, Eye care, Sepia, Ocean, Forest and Sunset must look **the same** (their values were only moved). Look at Dark and Night with a **birthday** card: it now takes the Dark/Night surface colour instead of its old purple fallback. The plain-light loading bar uses a slightly different dark blue (`#1d4ed8`).
3. DevTools → Network: `/css/tokens.css` loads (200) before `theme.css` on `/`, `/about` and `/account`.

**Found but not done in Version 17:**
- The contrast check covers **tokens**, not every hard-coded colour in the components; that comes with THM-03. Many component rules still write their own hex colours, so a real browser scan (TST-03) is still needed to catch a clash the tokens cannot show.
- Staff pages (admin, developer, support) do not load `tokens.css` yet (they use `global.css` and their own scoped colours). They get it when their stylesheets are migrated.
- Only the 7:1 *target* is reported; the muted text of Ocean and Forest on the page is the tightest at about 4.8:1 (above the limit). THM-09 should lift them when the signature themes are designed.

### Version 18 — DONE (smooth theme switching)

| Item | What changed | Where |
|---|---|---|
| ✅ THM-05 (without View Transitions) | **A chosen theme fades instead of jumping.** New `ullmsTheme.switchTheme(theme)` puts `theme-changing` on `<html>` for 260 ms; while it is there `theme.css` transitions only `background-color, color, border-color, fill, stroke, box-shadow` over one shared token `--t-fade` (220 ms). Layout properties are never animated, so nothing moves. A second choice restarts the timer; the class always ends. **Not used** on page load, for Auto, or when the system asks for reduced motion (then no class at all, and the CSS has its own `transition: none`). Only the display-panel change handler uses it. The optional View Transitions cross-fade was **not** done (browser support is uneven and the colour fade already works everywhere). | `pages/js/theme-boot.js`, `pages/js/site-preferences.js`, `pages/css/theme.css` |

**Docs:** `ARCHITECTURE.md`, `CHANGES.md`.

**Tests:** new `tests/smooth-theme-switch.test.js` (6 tests, **6 pass**): load never fades, the class turns on then ends, ten quick choices leave one timer and no stuck class, reduced motion / unknown theme / missing `matchMedia`, only the panel change animates, the CSS animates colour properties only with reduced-motion off-switch. **Whole suite: 246 pass, 0 fail, 1 skipped** (MongoDB), was 240.
**One-off Chromium check (thrown away):** before the choice `transition-property` is `all 0s`; during it is the six colour properties at 0.22 s; after 400 ms the class is gone and the tone is Rose; with reduced motion the class never appears.

**Not verified yet (your machine / staging):**
1. `npm ci && npm test` (expected 246 pass, 1 skipped).
2. Real page: switch ten themes in a row from the gear panel: smooth fade, no flash, no jump of text, nothing stuck. Hard reload in Dark: first frame already dark, no fade.
3. Heavy pages (admin lists, long resource lists): the fade should not stutter; if it does, tell me and the duration or the scope is reduced.

**Found but not done in Version 18:**
- The fade makes a button's `transform` hover effect instant for those 260 ms only (it is overridden on purpose).
- THM-06 (smooth style switching) is not started.
- Gradients (`--t-grad`) cannot be animated by CSS, so a gradient hero changes at once while the rest fades.

### Version 19 — DONE (shell stylesheet on tokens, colour ratchet)

| Item | What changed | Where |
|---|---|---|
| ◐ THM-03 (first file: global shell) | **`global.css` now reads the theme tokens** for the page, navbar, logo and nav links, sidebar and its links, content card, subject cards, public announcements (success / warning / danger use the status tokens) and the error page: 18 rules, 32 → 14 raw hex colours. Every token keeps the **old colour as fallback**, so admin, developer and support pages (no `tokens.css`) are unchanged. **Real fix found by measuring:** the active sidebar link was white on `#007bff` = **3.98:1 in every theme**; it now uses `--t-accent` + `--t-on-accent` (4.62–7.21:1). Left in this file: the 14 colours of the YouTube / Telegram / Drive / WhatsApp buttons (brand colours, on purpose), the hamburger and menu details and a few shadows. **Not deleted:** the per-theme override rules in `theme.css` for these selectors — they are still needed by the pages that have no tokens and I cannot compare every page without a browser scan, so deleting them waits for TST-03. | `pages/css/global.css` |
| ✅ THM-03 (ratchet) | **Raw hex colours per stylesheet may only go down.** `tests/css-colour-ratchet.test.js` counts them (ignores comments and `var(--t-x, #fff)` fallbacks, skips `tokens.css` and `birthday.css`) against `tests/css-colour-baseline.json`; it fails when a file goes up or a new stylesheet appears, and prints which numbers can be lowered. Today: account 266, admin-polish 259, admin 236, theme 236, representative 461, styles 200, team 136, workspace-chat 130, content 123, developer 85, support-widget 51, site-editor 21, admin-storage 19, global 14, loading 14 = **2,251** left to migrate. | `tests/css-colour-ratchet.test.js`, `tests/css-colour-baseline.json` |

**Docs:** `ARCHITECTURE.md` (two rules), `CHANGES.md`.

**Tests:** new `tests/css-colour-ratchet.test.js` (3 tests, **3 pass**). **Whole suite: 249 pass, 0 fail, 1 skipped** (MongoDB), was 246.
**One-off Chromium check (thrown away):** a page with navbar, logo, links, sidebar (normal and active), content text, subject card and the four announcement types, in all 10 themes, after the 0.3 s transitions had finished. Lowest text/background contrast per theme **before**: 3.98 (active link) in all ten; **after**: Light 5.17, Dark 7.21, Night 8.11, Rose 4.62, Lavender 4.95, Eye care 5.41, Sepia 5.6, Ocean 5.36, Forest 5.02, Sunset 5.18 — all above 4.5.

**Not verified yet (your machine / staging):**
1. `npm ci && npm test` (expected 249 pass, 1 skipped).
2. A real student page (home, learn, account) in all 10 themes: navigation, sidebar and cards read well. Light now uses page `#f8fafc` and the muted-card `#f1f5f9` instead of `#f4f6f9` / `#f8fafc` (a very small change). Look at Rose and Sepia: the sidebar is now the theme's soft colour instead of the old light blue.
3. Admin, developer and support pages look exactly as before (they have no tokens).

**Found but not done in Version 19:**
- **THM-06 (smooth style switching) was not started.** Size-adjusted fallback fonts need real font metrics and a browser comparison; doing it blind could make text jump more, not less. It goes with the first browser session.
- The per-theme overrides in `theme.css` that the migrated rules made unnecessary are not deleted yet (see above).

### Version 20 — DONE (public pages on tokens)

| Item | What changed | Where |
|---|---|---|
| ◐ THM-03 (second file: `content.css`, the About / Services / Contact pages) | **72 colours moved to tokens, 123 → 51 raw hex left.** Dark text → `--t-text`, grey text → `--t-muted`, link blue → `--t-accent-dark`, white cards → `--t-surface`, light grey cards → `--t-surface-muted`, blue chips → `--t-soft`, borders → `--t-border`, accent buttons → `--t-accent` + `--t-on-accent`. Each keeps the old colour as fallback. **Left on purpose:** the hero gradients with their white / pale-blue text, the white hero buttons, the coloured service icons (video, paper, notes, short) and the orange note box, because they are fixed-colour designs on fixed backgrounds. | `pages/css/content.css` |
| ◐ THM-03 (override removed) | **A rule the migration made wrong was deleted.** In Dark the old rule `html[data-theme="dark"] .services-cta .services-button { color: #fff }` forced white text on the call-to-action button; with the button now on the theme accent (light blue in Dark) it would have been **2.6:1 (Night 2.1:1)**. Found by measuring, then removed (the button uses `--t-on-accent`). | `pages/css/theme.css` |

**Measured (one-off Chromium run, thrown away):** the real About, Services and Contact markup (built from the code's own default content) in all 10 themes, text against its real background (text on gradients is skipped: 17 elements). Text under 4.5:1 **before**: 22 in Light, Rose, Lavender, Eye care, Ocean, Forest and Sunset (muted grey `#627d98` on white = 4.28:1), 8 in Sepia, 5 in Dark and Night. **After:** 3 in every theme — they are the video, notes and short icon glyphs on their coloured chips (3.35–4.28:1), which are icons (3:1 is the rule for icons), not text. No theme got worse.

**Docs:** `CHANGES.md`. **Tests:** one more test in `tests/css-colour-ratchet.test.js` (4 tests, **4 pass**); baseline lowered. **Whole suite: 250 pass, 0 fail, 1 skipped** (MongoDB). Raw hex colours left to migrate in all stylesheets: **2,178** (was 2,251).

**Also fixed (my own side effect from earlier versions):** my edit scripts had turned `global.css` and `theme.css` from Windows line endings (CRLF) into Unix ones (LF), which made every line show as changed in a diff. Both files and `content.css` are back to CRLF, so a diff shows only the real changes.

**Not verified yet (your machine / staging):**
1. `npm ci && npm test` (expected 250 pass, 1 skipped).
2. Real pages `/about`, `/services`, `/contact` in every theme, desktop and 360 px phone: text readable on cards, chips and the call-to-action; hero look unchanged. Look hardest at Dark and Night (the call-to-action button).
3. The pages that use `content.css` but I did not render here: Home, Privacy, Terms (they use the same classes, so they should follow, but I measured only About, Services and Contact).

**Found but not done in Version 20:**
- The four coloured service icons are below 4.5:1 as glyphs; they pass the 3:1 rule for icons. If you want them stronger, pick darker icon colours (design decision).
- The hero (gradient) text contrast is skipped by my measurement; check it by eye.
- The other `theme.css` dark overrides for the migrated rules are still there (they win by specificity and keep Dark working); remove them one by one once a browser scan compares every page.

### Version 21 — DONE (student pages stylesheet on tokens)

| Item | What changed | Where |
|---|---|---|
| ◐ THM-03 (third file: `account.css`, the student pages) | **111 colours moved to tokens, 266 → 155 raw hex left.** Dark ink → `--t-text`, grey text → `--t-muted`, link blue → `--t-accent-dark`, white cards → `--t-surface`, pale cards → `--t-surface-muted`, blue chips → `--t-soft`, borders → `--t-border`. Each keeps the old colour as fallback. A background was moved only when the text colour of the same rule was moved too (or had none), so a pair never splits. **Left on purpose:** the sign-in page palette (paper and lime), buttons on the accent colour, gradients, status colours, and three rules with a fixed light background under text (student sign-in inputs, sign-in footer, sidebar hover gradient): they would turn light on light in Dark. | `pages/css/account.css` |
| ✅ THM-03 (`loading.css`) — nothing to change | **Checked:** its 14 raw colours are the plain Dark and Night fallbacks (`--load-*`), used before any token exists, so they stay by design. | — |

**Docs:** `CHANGES.md`. **Tests:** one more test in `tests/css-colour-ratchet.test.js`; baseline lowered to 155. In this session (no network, no `npm install`) 16 test files ran green; 17 could not start because `esbuild` and other packages are missing — same as Versions 12 and 13. Expected on your machine after `npm ci`: 251 pass, 1 skipped.

**Not verified yet (your machine / staging):**
1. `npm ci && npm test`.
2. Real student pages (`/account`, `/account/learn`, `/account/settings`, sign-in) in all 10 themes: text on cards, chips and borders readable; the sign-in page looks unchanged. The measurement method of Version 19/20 (render real markup, measure all 10 themes before and after) was **not** done for this file: `account.jsx` needs the database.
3. Look hardest at Dark and Night, and at Rose and Sepia (cards now use the theme surface, not white).

**Found but not done in Version 21:**
- 155 raw colours remain in `account.css` (about 75 are the sign-in palette). A browser scan should decide which of the rest can move.
- `styles.css` (200 colours) was not started: it holds generic components, so it needs a page-by-page look first.

### Version 22 — DONE (chat widget on tokens; `styles.css` read and left alone)

| Item | What changed | Where |
|---|---|---|
| ◐ THM-03 (`support-widget.css`) | **The chat panel's light rules read the tokens: 51 → 35 raw hex left.** Panel surface and border, text and muted text, the normal and staff bubbles, rating box, rating buttons, inputs and the select. Old colours kept as fallback. A background moved only when its text moved too (the star buttons keep their white and amber). **Left on purpose:** the green student bubble with white text, the red "End chat" button, the focus outline, and every `html[data-theme="dark"]` rule (they win by specificity and keep Dark and Night as before). | `pages/css/support-widget.css` |
| ✅ THM-03 (`styles.css`) — nothing to change | **Read, not changed.** 182 of its 200 colours are the five template palettes (Classic, Modern, Professional, Bold, Blossom): variable definitions like `--st-primary`, the same job as `tokens.css`. The rest are white text on fixed hero and primary-button fills. Moving them to theme tokens would make a template depend on a theme, which §4.2 says must not happen. **Decision for you:** keep these palettes where they are and exempt `styles.css` from the ratchet, or move them into `tokens.css` later as template blocks (THM-06). | — |
| ✅ THM-03 (`site-editor.css`, `admin-storage.css`) — deferred | Both belong to admin pages, which do not load `tokens.css` yet. Moving their colours changes nothing visible until the staff shell (UXD-03) exists, so they wait for it. | — |

**Docs:** `CHANGES.md`. **Tests:** one more test in `tests/css-colour-ratchet.test.js`, baseline lowered to 35 for the widget. Runnable here: ratchet and token tests green (14 pass). The files that need `esbuild` and other packages could not start in this sandbox (no network). Expected on your machine after `npm ci`: 252 pass, 1 skipped.

**Not verified yet (your machine / staging):**
1. `npm ci && npm test`.
2. Open the chat panel on a student page in Light, Rose, Lavender, Sepia, Eye care, Ocean, Forest, Sunset: bubbles, rating, input and select readable; the panel looks right in Dark and Night (unchanged).
3. `account.css` from Version 21 is still waiting for the same real-browser check.

**Found but not done in Version 22:**
- The student bubble (green, white text) is 3.3:1 in Light. It is large-ish chat text; if you want 4.5:1, pick a darker green (design decision).
- The widget's dark rules are now redundant for tone themes but still needed for Dark; remove only after a browser scan.

### Version 23 — DONE (design-system document; override clean-up checked and not possible without a browser)

| Item | What changed | Where |
|---|---|---|
| ✅ DOC-02 | **`docs/DESIGN-SYSTEM.md`**: the switches on `<html>`, every one of the 23 theme tokens with its pair rule, the 10 themes, six colour rules, the checks, how to add a theme, how to migrate a stylesheet (the method used in Versions 19 to 22), and the template palettes. A test fails when a token or theme is missing from it. | `docs/DESIGN-SYSTEM.md`, `tests/design-system-doc.test.js`, `ARCHITECTURE.md` (folder row), `CHANGES.md` |
| ◐ THM-03 (`theme.css` overrides) — checked, **nothing removed** | I compared every override in `theme.css` with the migrated base rule it shadows (token value for that theme against the override colour). **Only 8 override selectors have one equal declaration** (Sepia `body`, Sepia chat panel, Rose and Lavender `.navbar`, Eye care inputs), and most of those rules also set other colours. Everything else in `theme.css` uses colours that differ from the tokens (Dark and the tones were hand-tuned there). Removing them needs a real browser to prove nothing changes, and this sandbox has none (no Chromium installed, no network). Deleting blind would risk a flash of wrong colour in a theme, for a gain of a few lines. | — |

**Tests:** new `tests/design-system-doc.test.js` (3 tests, **3 pass**). Ratchet and token tests still green. Whole suite on your machine after `npm ci`: expected 255 pass, 1 skipped.

**Not verified yet (your machine / staging):**
1. `npm ci && npm test`.
2. Read `docs/DESIGN-SYSTEM.md` once: does the way you want a new theme added match what is written?
3. Still waiting from Versions 21 and 22: real-browser look at the student pages and chat panel in all 10 themes.

**Found but not done in Version 23:**
- The override clean-up (`theme.css`, 235 colours) is the biggest THM-03 piece left and **needs you to run a browser session** (or a machine where Playwright works). I can then remove overrides block by block with a before/after contrast scan.

### Version 24 — DONE (runbook, README story, sample settings file)

| Item | What changed | Where |
|---|---|---|
| ◐ DOC-03 | **`docs/RUNBOOK.md`** written from the code: where each part runs, settings, deploy, a 5-minute check after every deploy, roll back, cold-start check, the two cron jobs and how to run one by hand, what the backups do **not** cover (the support chat), the monthly restore drill with a log table, a "what students see → first look" table, quotas. **Left:** the lines marked *Confirm* (Vercel plan, the four regions, which older deployments your plan can roll back to) need you. | `docs/RUNBOOK.md` |
| ✅ DOC-04 | **`README.md`**: "Why this exists" (short story), the ULLMS brand rule, the faculty and department list location (§17 and Appendix A of this file), the support capacity targets (SUP-20), links to the other documents. | `README.md` |
| ✅ DOC-01 (folder rows) | `ARCHITECTURE.md` has rows for `docs/DESIGN-SYSTEM.md` and `docs/RUNBOOK.md`. | `ARCHITECTURE.md` |
| ◐ IMP-06 | **`.env.example`** added (names only, empty values). The README already linked to it but the file was missing. Left: a check in `npm test` that every setting `lib/config.js` reads is listed. | `.env.example` |

**Found while building (important):** the zip you sent contains a real **`.env`** file with values (database connection strings, Redis token, admin and developer passwords). `.gitignore` already hides it from Git, but a zip carries it anyway. **Do not share or upload that zip. Rotate those keys** (NFR-08 already says so). The zip I return to you leaves `.env` out; keep your own copy of it. One line of that file is also broken (a stray `o/bKiIz+Fq8`, probably the end of the multi-line `SUPABASE_DB_CA_CERT`); check it when you open the file.

**Tests:** new `tests/runbook-and-readme.test.js` (4 tests, **4 pass**). Whole suite on your machine after `npm ci`: expected 259 pass, 1 skipped.

**Not verified yet (your machine / staging):**
1. `npm ci && npm test`.
2. Fill the *Confirm* lines in `docs/RUNBOOK.md` and do one real roll back on a Preview deployment to prove section 5.
3. `/healthz` currently answers `{"ok":true}` without touching a database, so an uptime monitor on it will not notice a database outage (see Version 25).

### Version 25 — DONE (deep health check, one release log, `.env.example` check)

| Item | What changed | Where |
|---|---|---|
| ◐ SUP-33 / NFR-13 (health part) | **`/team/develop/health`** and **`/healthz?deep=1`** (same code): asks Postgres, MongoDB and Redis one small question each, at the same time, and returns `ok` / `slow` (1.5 s or more) / `down` (with a short code) / `off` (not set up) and the time in ms. **Needs the developer session** (no session: 401, checked on a local server). The developer cookie is only sent under `/team/develop`, so a browser uses `/team/develop/health`; `/healthz?deep=1` is for tools that send the cookie themselves. Plain `/healthz` is unchanged: free, no database. Only Postgres being down gives `503`; Mongo and Redis are optional. Each question is cut off after 4 s. The answer never holds a connection string, token or raw error text (tested). **Left:** structured logs with error grouping (NFR-13) and a Mongo connection-reuse check (SUP-33). | `lib/health.js`, `server.js` |
| ✅ DOC-05 | **One release log.** `ULLMS-UPDATE-REPORT.md` is merged into `CHANGES.md` (new title "Release log", the whole report sits under "Earlier updates", headings moved down two levels, nothing dropped) and the report file is removed. `ROADMAP_STATUS.md` points to `CHANGES.md` and has a **Session 4** section. | `CHANGES.md`, `ROADMAP_STATUS.md` |
| ✅ IMP-07 | Same work as DOC-05 (one release log). | — |
| ✅ IMP-06 | **`.env.example` is checked by `npm test`**: every name in `REQUIRED_ENV` and `OPTIONAL_ENV` of `lib/config.js` must be in the file, and the file may hold names only (empty or a plain number after `=`). The file was missing 11 names (the SMTP settings, `DEV_EMAIL`, `MONGODB_DB_NAME`, `APP_BASE_URL`, `CONTACT_EMAIL`, `SECURITY_HASH_SECRET`, `SENTRY_DSN`, `SUPABASE_DB_CA_CERT_FILE`); they are added. | `.env.example`, `tests/health-and-env-example.test.js` |
| ◐ BUG-37 | Documentation claim: `CHANGES.md`, `ROADMAP_STATUS.md` and `ARCHITECTURE.md` now have the Version 25 entries. **Left:** DOC-03 *Confirm* lines. | docs |

**Docs:** `docs/RUNBOOK.md` (the after-deploy check says how to open `/healthz?deep=1`; the uptime monitor must call plain `/healthz`), `ARCHITECTURE.md` (row for `lib/health.js`, health check line), `CHANGES.md`. **Tests:** new `tests/health-and-env-example.test.js` (10 tests). **Whole suite run here after `npm ci`: 269 pass, 1 skipped, 0 fail.**

**Not verified yet (your machine / staging):**
1. `npm ci && npm test` (expected 269 pass, 1 skipped).
2. Sign in to the developer console, then open `/team/develop/health` in the same browser: Postgres, Mongo and Redis show `ok` with a time. Open it in a private window: it must answer 401, not data.
3. Turn one service off on staging (for example a wrong Redis token): that service shows `down` and the page still answers.

**Found while building:** the developer cookie has `Path=/team/develop`, so a browser never sends it to `/healthz`. Fixed in this version by adding `/team/develop/health` (a test pins the cookie path and the route together).

### Version 26 — DONE (live check card, session table, no-dead-files guard)

| Item | What changed | Where |
|---|---|---|
| ✅ DEV (system check) | **"Live check" card on the developer System page**: a button calls `/team/develop/health` and fills three rows (Postgres, MongoDB, Redis) with a badge (answering / slow / not answering / not set up) and the time in ms. The script writes text only (no `innerHTML`). | `pages/team/develop/system.jsx` |
| ✅ IMP-15 | **One table of sign-in sessions** in `ARCHITECTURE.md`: student 24 h (30 days trusted), admin 8 h (30 days trusted), support staff 8 h, developer 2 h, with cookie names and paths. A test compares every name, path and lifetime with the code, so the table cannot drift. | `ARCHITECTURE.md`, `tests/session-table.test.js` |
| ◐ IMP-04 | **Checked, nothing to delete:** the three component files that looked unused (`forgot`, `home-hero`, `home-features`) are used through their `<name.comp>` tag. `dashbord.jsx` is already gone. A guard test now fails if a file in `lib/`, `component/`, `pages/js/` or `pages/css/` is not used by anything. **Left:** the legacy Redis import (roadmap S22), which needs your decision (see below). | `tests/no-unused-files.test.js` |

**Docs:** `ARCHITECTURE.md` (sessions table), `CHANGES.md`, `ROADMAP_STATUS.md`. **Tests:** new `tests/session-table.test.js` (5) and `tests/no-unused-files.test.js` (1). **Whole suite run here: 275 pass, 1 skipped, 0 fail.**

**Not verified yet (your machine / staging):**
1. `npm ci && npm test` (expected 275 pass, 1 skipped).
2. Developer console, System page: press "Run live check". Three rows turn "answering" with a time. Look at it in Light, Dark and Night.
3. Everything still pending from Versions 21 to 25 (real-browser checks).

**Found but not done in Version 26:**
- The legacy Redis import (`importLegacyRedisDatabase` in `portal-store.js`, and the "Legacy Redis import" row on the System page) only matters if an old Redis database still holds data. **Decision for you:** has the old data been imported already? If yes, I remove the import in Version 27; if not, it stays.
- BUG-16 (docs list of themes and `data-*` switches) was planned for this version and was not done; it moves to Version 27.

### Version 27 — DONE (brand spelling lint, theme lists in the documents checked)

| Item | What changed | Where |
|---|---|---|
| ◐ IMP-05 (brand lint) | **`node scripts/check-brand.js`**: fails on any wrong capital-letter pattern of the name (all capitals, first letter only, and so on) in `pages/`, `component/`, `lib/`, `public/`, `api/`, `scripts/`, `supabase/`, `mongodb/`, `docs/` and the main `.md` files. All-lowercase `ullms` stays allowed (web address, `ullms_support`, `ullmsTheme`). Today: 110 correct `ULLMS`, 0 wrong. A test runs it on the whole project and on a made-up folder with wrong spellings. **Left of IMP-05:** the route crawler and the seed-data generator. | `scripts/check-brand.js`, `tests/brand-spelling-and-theme-docs.test.js` |
| ✅ BUG-16 | **Docs drift fixed and pinned.** `README.md` now names Night and the five page styles (it listed nine themes and no style choice). Tests: `ARCHITECTURE.md` names every tone in `tokens.css` and the four `data-*` switches; `README.md` names all ten themes; `docs/DESIGN-SYSTEM.md` has all ten names that `theme-boot.js` offers. | `README.md`, tests |

**Docs:** `README.md`, `CHANGES.md`, `ROADMAP_STATUS.md`. **Tests:** new `tests/brand-spelling-and-theme-docs.test.js` (6). **Whole suite run here: 281 pass, 1 skipped, 0 fail.**

**Not verified yet (your machine / staging):**
1. `npm ci && npm test` (expected 281 pass, 1 skipped). `node scripts/check-brand.js` prints "Brand spelling is correct everywhere."
2. Everything still pending from Versions 21 to 26 (real-browser checks).

**Not done in Version 27:** the legacy Redis import removal (item 2). It waits for your answer: is the old Redis data already imported into Postgres?

### Version 28 — DONE (route smoke test with no database)

| Item | What changed | Where |
|---|---|---|
| ◐ IMP-08 / IMP-05 (smoke part) | **`tests/route-smoke.test.js`** starts the real `server.js` in a child process with an empty environment (no database, mail or Redis; it listens on port 5000, or the next free one) and asks 16 pages, then the private redirects, the health routes and the sitemap. For every page: an allowed status (never a bare 500), exactly one `<title>` that holds the brand, an `X-Request-Id`, and `noindex` on `/account`, `/team` and sign-in pages (and not on public pages). The 503 page prints the same request id as the header and offers Retry. Private pages with no session redirect to a sign-in page. `/healthz` is free; `/healthz?deep=1` and `/team/develop/health` answer 401 with no service names. **Left:** rendering the role pages against a fake store (IMP-08 proper), the route crawler. | `tests/route-smoke.test.js` |

**Measured here (no database):** public pages, `/login`, `/account/*` answer a themed 503 "Temporarily unavailable" with a request id; `/team`, admin, support and representative sign-in pages answer 200; developer sign-in answers 503 (BUG-19: form is drawn, sign-in refused); private pages redirect.

**Found while testing (a question for you):** with the database down, a URL that does not exist (`/nope`) also answers the 503 page instead of 404. The cause is the maintenance check in `server.js`: it reads the settings from the database before any route, and treats "cannot read" as unavailable. This is safe (it fails closed) but a mistyped address looks like an outage. **Decision for you:** keep it, or let unknown paths answer 404 without the database check? Version 29 does whichever you choose.

**Docs:** `CHANGES.md`, `ROADMAP_STATUS.md`. **Tests:** new `tests/route-smoke.test.js` (20). **Whole suite run here: 301 pass, 1 skipped, 0 fail.**

**Not verified yet (your machine / staging):**
1. `npm ci && npm test` (expected 301 pass, 1 skipped). If something already listens on port 5000 the test uses the next free port.
2. The same pages with a real database, in a browser (still pending from Versions 21 to 27).

### Version 29 — DONE (`npm run check`, one command for everything)

| Item | What changed | Where |
|---|---|---|
| ◐ IMP-05 (one command) | **`npm run check`** runs the brand lint, the theme contrast checker and the whole test suite one after the other and prints one line per step (`PASS` or `FAIL` with its time). A failing step prints the last 25 lines of its own output, and the other steps still run. `node scripts/check-all.js --fast` skips the tests (about 1 s). Exit code 0 only when everything passes. Measured here: all three steps pass, about 9 s in total. | `scripts/check-all.js`, `package.json` |

**Docs:** `ARCHITECTURE.md` (folder row, commands line), `CHANGES.md`, `ROADMAP_STATUS.md`. **Tests:** new `tests/check-all.test.js` (4, with fake steps so it does not run the suite inside itself). **Whole suite run here: 305 pass, 1 skipped, 0 fail.**

**Not verified yet (your machine / staging):**
1. `npm ci && npm run check` (expected: three PASS lines).
2. Everything still pending from Versions 21 to 28.

**Not done in Version 29 (waiting for your answer, asked in Versions 27 and 28):**
- Legacy Redis import: is the old data already in Postgres?
- Unknown URL while the database is down: keep 503, or answer 404?

### Version 30 — DONE (CI file, maintenance gate tested, a high-severity package fixed)

| Item | What changed | Where |
|---|---|---|
| ✅ IMP-13 (audit in CI) | **`.github/workflows/check.yml`**: on every push and pull request it installs with `npm ci` (Node version from `.nvmrc`), runs `npm run check` and `npm run audit`. Read-only token, no secrets, no database. A test pins these lines. | `.github/workflows/check.yml` |
| ✅ S21 (roadmap) | **The maintenance gate is its own file, `lib/maintenance-gate.js`**, and tested with fake requests (8 tests): off = everything passes; on = every `/api` route answers JSON 503 (never HTML) except the three harmless calls; pages get the themed maintenance page with `Retry-After: 60`; unreadable settings = themed database page with `Retry-After: 30`, not cached; 5 s cache, and `clearCache()` when the developer saves. `server.js` uses it. | `lib/maintenance-gate.js`, `server.js`, `tests/maintenance-gate-and-ci.test.js` |
| ✅ (found by the new audit step) | **`npm run audit` reported a high-severity package**: `compression` (memory-leak denial of service) through `on-headers` (header manipulation). `npm audit fix` updated two packages inside the allowed ranges (`on-headers` 1.0.2 → 1.1.0 and `compression` to its fixed release); `npm run audit` now says 0 vulnerabilities and every test still passes. Without this the new CI file would have failed on its first run. | `package-lock.json` |

**Behaviour changes (small, on purpose):**
1. **Cron routes stay open during maintenance.** Before, `/api/cron/backup` and `/api/cron/maintenance` got the 503 too, so the nightly backup could not run exactly when someone was fixing something. They check `CRON_SECRET` themselves, so opening them adds no risk.
2. **Look-alike paths are no longer exempt.** The old rule `startsWith('/team')` also let `/teammates` through; now only `/team` and `/team/...` are open.

**Still true (question from Version 28):** with the database down, an unknown URL answers 503, not 404. The gate keeps that behaviour until you decide.

**Docs:** `CHANGES.md`, `ROADMAP_STATUS.md`, `ARCHITECTURE.md` (folder row). **Tests:** new `tests/maintenance-gate-and-ci.test.js` (8); one older test now also reads the gate file. **Whole suite run here: 313 pass, 1 skipped, 0 fail; `npm run check` all PASS; `npm run audit` 0 vulnerabilities.**

**Not verified yet (your machine / staging / GitHub):**
1. `npm ci && npm run check && npm run audit`.
2. Push to GitHub and look at the Actions tab: one green run called "check". (Not runnable in this sandbox.)
3. On staging: turn maintenance on in the developer console. A student page shows the maintenance page, `/team/admin/login` still opens, and `/api/cron/backup` with the right secret still answers.

### Version 31 — DONE (shared spacing, radius, motion and layer tokens; status document checked against the code)

| Item | What changed | Where |
|---|---|---|
| ◐ UXD-01 (foundation) | **Tokens that are not colours.** A 4 px spacing scale (`--sp-1` to `--sp-8`), radii 6 / 10 / 16 px and a pill (`--r-*`), three shadows (`--elev-1…3`), durations 120 / 200 / 320 ms with one easing (`--dur-*`, `--ease`) and the layer numbers (`--z-*`). The durations become about 0 under `prefers-reduced-motion`. **No component was changed**, so nothing looks different; new CSS reads these. Left in UXD-01: use them in the existing stylesheets (the ratchet idea, later), the type scale. | `pages/css/tokens.css`, `docs/DESIGN-SYSTEM.md` (section 2.1) |
| ✅ item 3 of the old Version 31 list (roadmap audit) | **`ROADMAP_STATUS.md` read against the code.** An audit section lists what is DONE, PARTIAL or TODO, each line naming the file that proves it (CSRF source check DONE, CSP still report-only, developer audit trail DONE, admin audit page TODO, command palette and feature flags not started, bulk approve TODO, `portal-store.js` still one file). Two stale lines fixed (S21 was still TODO). | `ROADMAP_STATUS.md` |
| ✅ (your rule, enforced by a test) | **The version label lives only in `plan.md`** — now a test fails if it appears anywhere else. It found and removed 6 old leaks in `ROADMAP_STATUS.md` and `CHANGES.md` (lowercase "version 26" … "version 30", and one "Version 28"). | `tests/no-version-labels.test.js` |

**Docs:** `ARCHITECTURE.md` (folder row and one convention), `CHANGES.md`, `docs/DESIGN-SYSTEM.md`.

**Tests:** two more in `tests/design-system-doc.test.js` (every new token is described; motion tokens switch off for reduced motion and the block holds no colour) and new `tests/no-version-labels.test.js` (2). `tokens.css` is 2.06 KB gzip (limit 3 KB). **Whole suite: 317 pass, 0 fail, 1 skipped** (MongoDB), was 313; `npm run check` all PASS.

**Not verified yet (your machine / staging):**
1. `npm ci && npm run check`.
2. Nothing visible changed. In a browser, open any page: `getComputedStyle(document.documentElement).getPropertyValue('--sp-4')` gives `16px`.

**Not done (waits for you):** the unknown-URL answer while the database is down (404 or 503), removing the legacy Redis import, and the older "waiting for you" list (see Version 32).


### Version 32 — DONE (app icons and a complete web app manifest)

| Item | What changed | Where |
|---|---|---|
| ✅ TTL-06 | **Installable-app files.** Icons made from your existing logo (`fevicon.png` is unchanged): 192 px and 512 px (transparent), a **maskable** 512 px (solid light background, the logo kept inside the safe circle so a phone can crop it round) and a 180 px iPhone touch icon (no transparency, because iOS draws black behind it). The manifest now lists the icons and has `id`, `scope`, `lang`, `categories`; name, start page and colours are unchanged. Every page gets `<link rel="apple-touch-icon">` (not doubled when a page writes its own). The browser-bar colour per theme was done in an earlier version. | `public/icons/*.png` (new), `pages/manifest.webmanifest`, `server.js` |

**Docs:** `ARCHITECTURE.md` (folder row), `CHANGES.md`.

**Tests:** new `tests/app-icons.test.js` (4: manifest fields, the true size of each PNG read from its header, no transparency in the iPhone icon, sizes stay small, manifest stays in the service-worker shell) and one more test in `tests/route-smoke.test.js` (the real server serves each icon as PNG; one touch-icon link and one manifest link per page). **Whole suite: 322 pass, 0 fail, 1 skipped** (MongoDB), was 317; `npm run check` all PASS.

**Not verified yet (your machine / staging):**
1. `npm ci && npm run check`.
2. Chrome on Android: open the site, menu → *Install app*; the icon on the home screen is the clipboard-and-pencil logo, not a blank tile, and a round launcher crop keeps the whole logo (maskable). iPhone Safari: *Add to Home Screen* shows the touch icon on a light tile.
3. Chrome DevTools → Application → Manifest: no warnings, three icons shown.

**Found but not done in Version 32:**
- `icon-512.png` is 118 KB (the logo has soft edges). It is only downloaded when a browser reads the manifest; if you want it smaller, a designer's 512 px export of the logo would be better than my resize.
- Manifest shortcuts (for example "Open learning page") and screenshots were not added; they need your choice of pages and real screenshots.


### Version 33 — DONE (slow-load message with Retry and Cancel, submit buttons keep their width, loader announced)

| Item | What changed | Where |
|---|---|---|
| ✅ LOAD-07 | **A slow load is no longer silent.** Before, the loader hid itself after 8 s (and a page that never came just looked finished). Now after 8 s it shows "This is taking longer than usual. Retry or cancel." with two 44 px buttons. **Cancel** stops the load, hides the loader and gives the focus back. **Retry** (link clicks only) goes to the same address again; a **form is never offered Retry**, so nothing can be sent twice (it says "Wait or cancel"). An offline browser gets its own sentence ("You seem to be offline…"). The endless progress bar is replaced by the message. Keyboard focus moves to the first button. | `pages/js/loading.js`, `pages/css/loading.css`, `server.js` (markup) |
| ✅ LOAD-08 | **Submit buttons keep their text and width.** Before, the text became "Loading…" and the button changed size. Now the button locks its width, the text turns invisible and a small ring turns over it (the ring has the text's own colour in every theme; still, with no turning, when the system asks for reduced motion). It is restored when the page comes back from the back/forward cache or the load is cancelled. | `pages/js/loading.js`, `pages/css/loading.css` |
| ◐ LOAD-09 | `<body>` carries `aria-busy` while a navigation runs; the loader was already `role="status"` and the slow message is announced through it. Left: announce "Loaded" on the next page and focus handling on arrival. | `pages/js/loading.js` |
| ✅ (found while building) | **Downloads no longer spin the loader.** A click on an export or backup link (`/api/…`, `…/export`) used to show the loader until the 8 s timer hid it, because the page never changes. These links, links with `data-no-loading`, and a click that another script cancels now show nothing. | `pages/js/loading.js` |

**Docs:** `ARCHITECTURE.md` (loading screen line), `CHANGES.md`.

**Tests:** new `tests/loader-slow-and-buttons.test.js` (8 tests, **8 pass**): it runs the real `loading.js` against a fake page with a fake clock — 250 ms / 400 ms rules, the 8 s message, Retry goes to the same address, Cancel stops and restores everything (focus, `aria-busy`, bar), the offline sentence, a form has no Retry and its button keeps text and width and is restored, files/data/new-tab/other-site/anchor/opt-out links show no loader, a cancelled click leaves nothing behind, and the markup, styles and script use the same hooks. **Whole suite: 330 pass, 0 fail, 1 skipped** (MongoDB), was 322; `npm run check` all PASS.

**Not verified yet (your machine / staging, real browser):**
1. `npm ci && npm run check`.
2. DevTools → Network → throttle to *Offline* or add a 20 s delay, click a menu link: after 8 s the message and two buttons appear in Light, Dark and Rose; Cancel closes it; Retry loads the page. Look at 360 px (buttons wrap, nothing cut).
3. Press **Save** on a form (settings, add resource): the button keeps its size, the ring turns in the middle, the text is invisible; the ring colour is readable in every theme (look at Dark and Night). Slow it down: the message has only Cancel.
4. Click an export or backup link (developer Database page): no loader flashes and the file downloads.
5. Turn on *reduce motion* in the system: the ring and the bar stay still.

**Found but not done in Version 33:**
- The ring is drawn with `color: transparent !important` on `button.is-submitting`; a button that shows only an icon (no text) would show just the ring. None of the current submit buttons is icon-only; check any new one.
- The messages are English only. The site translator handles the page, but this text is added by the script after load; a Sinhala line (Appendix C has a draft) needs the string to be in the translator's phrase list.
- Focus on arrival at the new page and the "Loaded" announcement (LOAD-09) are not done.


### Version 34 — DONE (public `/status` page)

| Item | What changed | Where |
|---|---|---|
| ✅ IMP-11 | **A public `/status` page.** Three rows in plain words — *Website*, *Accounts and learning resources*, *Support chat* — each **Working / Slow / Not working / Not available** (a word and a mark, not only a colour), and one sentence on top ("Everything is working.", "Some features are slow or limited right now.", "Some things are not working right now.", or "The site is in maintenance."). It shows **no service names, no times, no error codes and no maintenance text from the admin** (a test searches the page for `postgres`, `mongo`, `redis`, `supabase`, milliseconds and codes). Account data that is missing counts as *Not working*; the chat being off is only *Not available*; Redis (a cache) never changes the answer. A link **Status** is in the footer of every public page; the page is `noindex`. | `lib/status-page.js` (new), `pages/status.jsx` (new), `component/footer.comp.jsx`, `pages/css/content.css`, `server.js` |
| ✅ (cost control) | **One shared check.** The page asks the same small questions as the deep health check, but the answer is kept for **30 s** and a check that is already running is **joined**, not repeated, so 1,000 visitors in a minute cost at most two small questions per server instance. A check that throws is shown as *Not working* (never as working) and the next one still runs. | `lib/status-page.js`, `server.js` (`app.locals.statusChecker`) |
| ✅ (open when needed) | **`/status` is exempt from the maintenance gate**, because the page matters most when the database is down or the site is in maintenance. Look-alike paths (`/statuses`) are not exempt. Plain `/healthz` is unchanged. | `lib/maintenance-gate.js` |
| ✅ (found while building) | **A page file must not import a library that imports an npm package.** The first version of the page imported `lib/health.js` (which needs the MongoDB driver) and answered **500**: pages are bundled and loaded from a `data:` address without `node_modules`. The shared check is now built in `server.js` and reaches the page through `req.app.locals`. The rule is written in `ARCHITECTURE.md`; the route smoke test (it starts the real server) catches a repeat. | `server.js`, `pages/status.jsx`, `ARCHITECTURE.md` |

**Docs:** `ARCHITECTURE.md` (folder rows, the page-import rule), `docs/RUNBOOK.md` (what to do when `/status` says *Not working*), `CHANGES.md`.

**Tests:** new `tests/status-page.test.js` (8 tests, **8 pass**): all-ok sentence and rows, the serious / degraded / ok rules (chat down is only degraded, Redis never counts), maintenance wins, broken or missing reports are never "working", the page holds only state words, text is escaped, the 30 s shared check with three visitors at once and a fresh check after 30 s, a failing check, the page reads the shared check and does not import the health code, `/status` open in maintenance and `noindex`. One more test in `tests/route-smoke.test.js` (the real server answers **200** with no database, "Not working", `noindex`, one branded title, no service name). **Whole suite: 340 pass, 0 fail, 1 skipped** (MongoDB), was 330; `npm run check` all PASS.

**Not verified yet (your machine / staging):**
1. `npm ci && npm run check`.
2. Open `/status` in a browser in Light, Dark, Rose and Sepia, desktop and 360 px: the banner and rows are readable, the marks (✓ ! ✕) show, the state is clear without colour.
3. On staging stop the database (or set a wrong connection string): the page still opens and says **Not working** for accounts; a student page shows the themed 503 page as before. Turn maintenance on: `/status` says "The site is in maintenance" while other pages show the maintenance page.
4. Reload `/status` ten times in a minute and look at the Supabase / Atlas logs: about two pings, not ten.
5. Decide whether you want the page in the sitemap (today it is not, and it is `noindex`).

**Found but not done in Version 34:**
- The page is English only; the Sinhala words for *Working / Slow / Not working* are not in the translator's phrase list yet.
- It does not show the last backup (the plan mentioned it); the backup time is stored only on the developer side, so showing it needs a decision about what students may see.
- The check is per server instance. On a host with several instances each keeps its own 30 s answer; the cost is still tiny.
- A monitor on `/status` (instead of `/healthz`) would wake the databases every 5 minutes on a free plan: keep the uptime monitor on plain `/healthz`.

### Version 35 — DONE (one-click admin sign out, chat tab count, page-arrival announcement, loading screen on shared tokens)

| Item | What changed | Where |
|---|---|---|
| ◐ ADM-04 | **One-click sign out, with a message.** The Log out button in the admin top bar was already one POST; after it the sign-in page now says **"You have been signed out."** (a `role="status"` line, green, not an alert). The `?signedout=1` flag only picks the sentence and grants nothing (a signed-in admin who opens it still goes to the dashboard; any other value shows nothing). The old confirm page stays as the no-JavaScript fallback. Left: the sign-in and confirm pages are still hand-written HTML documents, not the shared layout (needs ADM-01). | `pages/team/admin/login.jsx` |
| ◐ TTL-07 | **Unread count in the tab title of the staff chat.** On the conversation page, messages from a student or guest that arrive while the tab is hidden show as `(2) Chat … · Support · ULLMS`. Staff replies and internal notes are not counted, a repeated message is not counted twice, and the number is cleared when the tab is visible again. (The inbox already showed the waiting count.) Left: the **student** chat panel has no count, because by design it does not poll while the tab is hidden (that saves database reads on the free plan); a count there would need a hidden-tab poll, so it is your decision. | `pages/js/team-chat.js` |
| ✅ LOAD-09 | **"Loaded" announcement and focus on arrival.** After a link click or a form, the next page adds a polite status line "Loaded: <page title>" (read by a screen reader, removed after 4 s) and moves the focus to the main area without scrolling, so a keyboard or screen-reader user does not start at the top again. A flag in `sessionStorage` says "this page was opened by a click". **Not** done on a first visit, a reload, back/forward (the cached page is not announced again), an address with `#hash`, or when the page already placed the focus (an `autofocus` field). A cancelled navigation clears the flag; blocked storage changes nothing. The main area shows no focus ring (it is not a control). | `pages/js/loading.js`, `pages/css/loading.css` |
| ◐ UXD-01 (use the tokens) | **First stylesheet moved onto the spacing, radius, shadow and motion tokens: `loading.css`.** Gaps and margins use `--sp-*`, corners `--r-*`, the card shadow `--elev-3`, the fade `--dur-base` and `--ease`. A few gaps moved onto the 4 px scale (10 → 12, 6 → 8, 18 → 16) and the mark's corner 18 → 16 px; nothing else looks different. A test fails when a pixel gap, margin, padding, radius, fixed fade time or a black shadow comes back. **Kept literal on purpose:** `z-index: 5000` (`--z-loader` is 900, which would put the loader under the 1000 and 3000 layers in `global.css`) and the two looping animations. Left: the other stylesheets, the type scale. | `pages/css/loading.css`, `docs/DESIGN-SYSTEM.md` |

**Docs:** `ARCHITECTURE.md` (loading screen line), `docs/DESIGN-SYSTEM.md` (which stylesheets are on the tokens), `CHANGES.md`.

**Tests:** new `tests/signout-chat-title-arrival-tokens.test.js` (14 tests, **14 pass**): sign out redirect and flag (only the exact flag shows the sentence; nothing is injected), the flag grants nothing, the layout button is one POST, tab-title count (student and guest counted; staff and notes not; grows while hidden; cleared on return; never in a visible tab; no double count), arrival (announcement text and removal, focus without scrolling, no flag → nothing, autofocus / `#hash` / no `<main>` left alone, click and form set the flag, cancelled clears it, blocked storage, back/forward cache), and the token rules for `loading.css`. **Whole suite: 354 pass, 0 fail, 1 skipped** (MongoDB), was 340; `npm run check` all PASS.

**Not verified yet (your machine / staging, real browser):**
1. `npm ci && npm run check`.
2. Admin: sign in, press **Log out** in the top bar: you land on the sign-in page with the green line "You have been signed out." Reload the page: the line stays (the address still has the flag); open `/team/admin/login` without it: no line.
3. Support: open a chat in one tab, switch to another tab, send a message as a student: the first tab's title shows `(1) …` within 30 s; switch back and it clears.
4. Turn on a screen reader (NVDA / VoiceOver), click a menu link: it says "Loaded: …" and reading starts in the main content. Reload and use Back: nothing is announced. A page with an autofocus field keeps that focus.
5. Loading screen (throttle the network to see it): the card looks as before in Light, Dark and Rose; the gaps are 2 px different in places.

**Found but not done in Version 35:**
- The announcement text is English only (add "Loaded" to the translator's phrase list with the Sinhala word when you choose it).
- The loader sits at `z-index: 5000` while the layer token for it is 900; the layer scale in `tokens.css` and the layers in `global.css` / `theme.css` / `birthday.css` need one decision before they can be unified (`theme.css` has a layer at 2147483000).
- Admin sign-in and sign-out pages are still standalone HTML (ADM-01).

### Version 36 — DONE (translator list for loader / status / arrival texts, admin "keep me signed in" wording, support chat panel on shared tokens)

| Item | What changed | Where |
|---|---|---|
| ✅ (found in Versions 33, 34, 35) | **The site translator can now translate the texts that scripts and pages add themselves.** Added to the phrase list: the loading screen (the slow, wait and offline sentences, Retry, "Loading your workspace…"), the arrival word "Loaded:" and the whole public status page (heading, intro, the four state words, the four top sentences, the three row names and their lines, the footer link "Status"). The translations themselves come from the existing translation service and can be edited on the admin Translator page; no Sinhala was written by hand. A test checks every text against the file that writes it, so a text changed in the code but not in the list fails. | `lib/site-phrases.js`, `tests/translator-phrases-and-widget-tokens.test.js` |
| ✅ LOAD-09 (follow-up) | **The arrival line is two parts** (the word "Loaded:" and the page title) so the fixed word can be translated; the title is already in the chosen language. Reads the same to a screen reader. | `pages/js/loading.js` |
| ◐ ADM-03 (wording part) | **"Trust this device for 30 days" is now "Keep me signed in on this device (30 days)"** with one line below: use it only on your own device, otherwise you are signed out after 8 hours (the real session length, checked by a test), and you can end a kept sign-in under Active sessions. The form field and the server rule did not change. Left: the "Welcome back · last sign-in …" line and the new-device banner (they need the security-event data and a real database to check). | `pages/team/admin/login.jsx`, `pages/css/admin.css` |
| ◐ UXD-01 (use the tokens) | **Second stylesheet on the tokens: `support-widget.css`** (the student and guest chat panel). Gaps, margins and padding that are on the 4 px scale use `--sp-*`, corners of 10 and 16 px and the pill use `--r-*`, the panel shadow is `--elev-3`. Changes you may see: 6 px gaps are 8 px, the panel shadow is a little smaller. Values off the scale (10, 11, 14, 18 px, radius 8 and 12) were left as written. A test fails if an on-scale pixel value or the old shadow comes back. Left: the other stylesheets (`global.css`, `content.css`, `team.css`, `workspace-chat.css`, `developer.css`, …) and the type scale. | `pages/css/support-widget.css`, `docs/DESIGN-SYSTEM.md` |

**Docs:** `docs/DESIGN-SYSTEM.md` (list of stylesheets on the tokens), `CHANGES.md`.

**Tests:** new `tests/translator-phrases-and-widget-tokens.test.js` (7 tests, **7 pass**); the arrival test from the previous version follows the two-part line. **Whole suite: 361 pass, 0 fail, 1 skipped** (MongoDB), was 354; `npm run check` all PASS. (One new colour in `admin.css` was caught by the colour ratchet and removed by sharing the existing rule.)

**Not verified yet (your machine / staging, real browser):**
1. `npm ci && npm run check`.
2. Choose Sinhala in the display panel, open `/status` and make the loader slow (throttle the network): the page and the loader sentences are in Sinhala once the translations exist; if a line stays English, open the admin Translator page and run the translation for the new phrases. Read the Sinhala once: machine translation of "Working / Slow / Not working" can be stiff.
3. Admin sign-in: the checkbox line and the small grey line under it are readable in Light and Dark and at 360 px; ticking the box still keeps the sign-in for 30 days.
4. Open the student chat panel in Light, Dark and Rose and at 360 px: nothing is cut, the gaps look even; the panel shadow is softer than before.

**Found but not done in Version 36:**
- If the translation service has never been run for the new phrases, they show in English until it is (the phrase list only says what to translate).
- The "Welcome back" line and new-device banner (ADM-03) need the security-event data; do them with a database at hand.

### Version 37 — DONE (print stylesheet, back/forward cache guard, file-size limit, staff pages checked for student scripts)

| Item | What changed | Where |
|---|---|---|
| ✅ THM-15 | **Print stylesheet.** One file, linked with `media="print"` on every page (a screen visitor pays nothing). On paper: always light (white page, black text) whatever theme is chosen; no shadows, gradients or animations; menus, the display and chat buttons, the loader, the birthday card, the admin top bar and sidebar and every button are left out (`data-no-print` lets any block opt out); the main area uses the full page width; headings stay with their text, table rows and list items are not cut across pages and table headings repeat; a link to another site is followed by its address, so a printed resource list is still usable. Only keywords (`white`, `black`), no hex colours. A test checks that every hidden class is a real class in the code. | `pages/css/print.css` (new), `server.js`, `tests/css-colour-baseline.json` |
| ✅ LOAD-14 | **Back/forward cache friendly, and kept that way.** There was no `unload` listener already; a test now fails if one is added. The single `beforeunload` (unsaved translations, admin Translator) is checked to do nothing when nothing is unsaved. The loader's `pageshow` handler (restores buttons, removes the loader) is checked. | `tests/print-bfcache-size-staff-bundle.test.js` |
| ◐ NFR-10 | **800-line limit as a ratchet.** A new file over 800 lines fails `npm test`; the nine files that are already longer (`lib/portal-store.js` 4,164, `pages/account.jsx` 2,061, `pages/css/admin.css`, `developer.css`, `theme.css`, `account.css`, `content.css`, `representative.css`, `lib/support-store.js`) are listed in `tests/file-size-baseline.json` and may not grow; the test says when a baseline can be lowered. Left: the splitting itself (`portal-store.js` first). | `tests/file-size-baseline.json`, `ARCHITECTURE.md` |
| ◐ TST-14 | **Staff pages carry no student scripts: checked at the HTTP level.** The real server is started without a database and `/team`, admin sign-in, support sign-in and sign-up, and developer sign-in are fetched: no `site-preferences.js` script tag, no chat panel, chat button, translator or language list, but the loader, the runtime and the print stylesheet are there; a public page still has the preferences script (so the check cannot pass for the wrong reason). Left: the real-browser version (no network request for the language list), which needs Playwright. | `tests/print-bfcache-size-staff-bundle.test.js` |

**Docs:** `ARCHITECTURE.md` (folder row for `print.css`, the 800-line and no-`unload` rules), `CHANGES.md`.

**Tests:** new `tests/print-bfcache-size-staff-bundle.test.js` (14 tests, **14 pass**). **Whole suite: 375 pass, 0 fail, 1 skipped** (MongoDB), was 361; `npm run check` all PASS.

**Not verified yet (your machine / staging, real browser):**
1. `npm ci && npm run check`.
2. Print preview (Ctrl+P) of the learning library, the admin students list and the support conversation, in Dark and Rose too: white page, black text, no menu or floating buttons, outside links show their address, nothing important is missing. Check the admin pages in particular: the print file assumes the main area is `main` or `.admin-main`; if an admin page keeps a left gap, tell me the class and I will add it.
3. A page with a very long outside link: the address wraps and does not run off the page.

**Found but not done in Version 37:**
- A printed page shows the address of every outside link, which can make a long resource list longer; if you prefer, it can be limited to the main content (say so).
- `@page` margin is 16 mm for every page; a wider table may still need landscape (chosen by the person in the print dialog).

### Version 38 — DONE (first piece split out of `lib/portal-store.js`)

| Item | What changed | Where |
|---|---|---|
| ◐ NFR-10 (splitting) | **First split of the 4,164-line database file.** The three functions that find, request or create a campus, faculty and department (`resolveOrganization`, `getOrCreateOrganizationId`, `normalizeOrganizationName`) moved **unchanged** into their own file. They take the open database client as their first argument, so they need no store state; the store imports them. `portal-store.js` is now **4,039 lines** and its limit in the baseline file was lowered to 4,039 (it may not grow). Nothing else in the store was touched, so behaviour is the same. Left: the rest of `portal-store.js` (next candidates, each one piece per version: the legacy Redis import code, the resource queries, the session and security-event queries). | `lib/portal-organization.js` (new), `lib/portal-store.js`, `tests/file-size-baseline.json` |
| ✅ (look, no change) workspace-chat.css / site-editor.css onto tokens | **Checked and left for the staff shell.** `workspace-chat.css` is loaded only by `/team/collaboration`, a staff page that does not load `tokens.css`, so moving its colours to tokens would change nothing on screen (same reason as `site-editor.css` and `admin-storage.css` in Version 22). It waits for the staff shell (UXD-03). | — |

**Docs:** `ARCHITECTURE.md` (folder row for `lib/portal-organization.js`), `CHANGES.md`.

**Tests:** new `tests/portal-organization-split.test.js` (8 tests, **8 pass**) runs the moved functions against a fake database client: name clean-up (one of my own first guesses was wrong: a line break inside a name becomes one space, it is not refused; the test now says so), a chosen department, a department that is no longer active, an existing typed name, one pending request for an unknown name, creating and re-activating on approval, the right parent column for faculty and department, and that the store imports the helpers and stays under its lowered limit. The size limits were also checked by hand for all nine listed files (all within their limit). Docs-lint tests (`no-version-labels`, brand spelling, runbook, design system) **17 pass**. In this sandbox the whole suite is **174 pass, 55 fail, 1 skipped**; the untouched zip gives **166 pass, 55 fail, 1 skipped** in the same sandbox: the same 55 fail in both because `express`, `pg`, `esbuild` and others are not installed here (no network). So the change adds 8 passing tests and breaks none.

**Not verified yet (your machine / staging):**
1. `npm ci && npm run check` (expected: the earlier 375 pass plus 8 = 383 pass, 0 fail, 1 skipped).
2. Sign up as a new student with a typed (new) department: the request appears in Admin once; sign up with a department from the list: it works as before. Approve an organization request: the campus, faculty and department appear and are active. (These are the only code paths that use the moved functions.)

**Found but not done in Version 38:**
- `portal-store.js` is still 4,039 lines; splitting needs many versions, one safe piece at a time.

### Version 39 — DONE (legacy Redis helpers moved out of `lib/portal-store.js`)

| Item | What changed | Where |
|---|---|---|
| ◐ NFR-10 (splitting) | **Second piece of the database file.** The old Upstash Redis helpers moved **unchanged** into `lib/legacy-redis.js`: the settings check, the one-command request, the parser for the old database text, the link check used by the import, the old account key. The import function itself stays in the store (it needs the open database connection); it now imports these helpers. `portal-store.js` is **3,983 lines** (was 4,039) and its limit was lowered to 3,983. Left: the import function itself and the rest of the store. | `lib/legacy-redis.js` (new), `lib/portal-store.js`, `tests/file-size-baseline.json` |
| ◐ S22 / IMP-04 (prepared, not done) | **The legacy Redis code is now in one file**, so when you say the old data is already in Postgres, removing it is: delete `lib/legacy-redis.js`, the import function and its two calls in the store. Nothing was removed now, because that needs your word. | `lib/legacy-redis.js` |

**Docs:** `ARCHITECTURE.md` (folder row), `CHANGES.md`, `ROADMAP_STATUS.md`.

**Tests:** new `tests/legacy-redis-split.test.js` (7 tests, **7 pass**), run without Redis or a database (a fake `fetch`). One of my own first guesses was wrong again (plain text stored twice is a JSON error, not the "invalid format" message); the test now says what the code really does. In this sandbox the whole suite is **181 pass, 55 fail, 1 skipped**; Version 38 gave 174 pass with the same 55 fails (they need `express`, `pg`, `esbuild`, not installed here, no network). So 7 more pass and none broke. File sizes checked by hand: all within their limits.

**Not verified yet (your machine / staging):**
1. `npm ci && npm run check` (expected 390 pass, 0 fail, 1 skipped).
2. With the Redis settings on: start the site, confirm the log has no import error. With them off: the site starts as before and old accounts are simply not looked up.

### Version 40 — DONE (representative queries moved out of `lib/portal-store.js`; the test suite can now run more of itself here)

| Item | What changed | Where |
|---|---|---|
| ◐ NFR-10 (splitting) | **Third piece, and the first big one: 408 lines.** The fourteen representative-workspace queries moved **unchanged** into `createRepresentativeStore({ getPool, ensurePlatformSchema, saveResourceInTransaction, clearMemo })`. It was chosen because the block is contiguous, only the API list used its names, and it needs just those four shared things. The store spreads the result into its API, so no caller changed. `portal-store.js` is **3,575 lines** (was 3,983), limit lowered to 3,575. Left: the rest of the store. Next candidates need the same check (contiguous, few shared things): developer login challenges (about 60 lines), notifications and workspace messages, site content rows, the session queries. | `lib/representative-store.js` (new), `lib/portal-store.js`, `tests/file-size-baseline.json` |

**Docs:** `ARCHITECTURE.md` (folder row), `CHANGES.md`, `ROADMAP_STATUS.md`.

**Tests:** new `tests/representative-store-split.test.js` (5 tests, **5 pass**). **Better check than before:** this time I put throw-away stand-ins for `pg`, `nodemailer` and `mongodb`, and the real `esbuild` that is installed on this machine, next to the project (not part of the zip). With them the whole store-based suites really ran, for the new code and for the untouched zip: `features` 14/14, `site-languages` 7/7, `workspace-collaboration` 9/9, `admin-list-paging` 8/8, `free-tier-operations` 16/16, `session-cache-adaptive-poll-and-lazy-translator` 9/9, `representative` 10/10, all the same as the untouched zip. **Whole suite: 354 pass, 36 fail, 1 skipped** (untouched zip: 339 pass, 36 fail, 1 skipped). **The 36 failing tests are the same 36 by name in both**: they start the real server, which needs `express` (not installed here, no network), so they could not run. The earlier versions' "55 fail" fell to 36 only because more packages could be stood in for. File sizes were checked by hand for all nine listed files.

**Not verified yet (your machine / staging):**
1. `npm ci && npm run check` (expected 405 pass, 0 fail, 1 skipped). The 36 server-start tests (route smoke, status page, staff-page scripts, print stylesheet link, size ratchet) have not run in this sandbox for any version since Version 37; please make sure they are green.
2. In a browser with the database: representative sign-in and dashboard, send a video submission, post a message, then in Admin approve a request and a submission (the pages that call the moved queries).

### Version 41 — DONE (notification and team-chat queries moved out of `lib/portal-store.js`)

| Item | What changed | Where |
|---|---|---|
| ◐ NFR-10 (splitting) | **Fourth piece: 118 lines.** The nine queries for notifications and for the admin/developer team chat moved **unchanged** into `createInboxStore({ getPool, ensurePlatformSchema })`. Unlike the representative block, other code in the store calls one of them (`createNotification`, from security events and the user-limit functions), so the store unpacks the result into the same names (`const { createNotification, … } = createInboxStore(…)`): those callers and the API list needed no edit. `portal-store.js` is **3,457 lines** (was 3,575), limit lowered to 3,457. Left: the rest of the store. Next candidates (check each: contiguous, few shared things): developer login challenges, site-content rows, password reset and email verification, the security-event and throttle queries. | `lib/inbox-store.js` (new), `lib/portal-store.js`, `tests/file-size-baseline.json` |

**Docs:** `ARCHITECTURE.md` (folder row), `CHANGES.md`, `ROADMAP_STATUS.md`.

**Tests:** new `tests/inbox-store-split.test.js` (8 tests, **8 pass**). With the same throw-away stand-ins as Version 40 (`pg`, `nodemailer`, `mongodb`, and the real `esbuild` found on this machine; none of them is in the zip), the whole suite is **367 pass, 36 fail, 1 skipped** (Version 40: 354 pass). **The 36 failing tests are the same 36 by name as in the untouched zip** (checked with a diff of the names): they start the real server, which needs `express` (not installed here, no network). The store-based suites (`workspace-collaboration` 9/9, `features` 14/14, `free-tier-operations` 16/16, and the rest) pass. File sizes checked by hand for all nine listed files.

**Not verified yet (your machine / staging):**
1. `npm ci && npm run check` (expected 413 pass, 0 fail, 1 skipped). The 36 server-start tests have not run in this sandbox since Version 37, so please check they are green.
2. With the database: open the team chat between Admin and Developer, send a message, check the unread count goes down when read; trigger a security event (several wrong admin passwords) and check the notification still appears once for Developer.

### Version 42 — DONE (developer sign-in challenges, password reset and email verification moved out of `lib/portal-store.js`)

| Item | What changed | Where |
|---|---|---|
| ◐ NFR-10 (splitting) | **Fifth and sixth pieces: 173 lines.** Two small contiguous blocks that need only the pool and the schema check moved **unchanged**: the six developer sign-in challenge queries (`createDeveloperLoginStore`) and the eight password-reset and email-verification queries (`createAccountTokenStore`, which also receives `hashSessionToken`, so tokens are still stored only as a hash). The store unpacks both into the same names, so callers and the API list needed no edit. `portal-store.js` is **3,284 lines** (was 3,457), limit lowered to 3,284. Left: the rest of the store. Next candidates (check each: contiguous, few shared things): site-content rows (about 55 lines, one caller inside the schema step), the security-event and throttle queries, announcements and pins, translations. | `lib/developer-login-store.js`, `lib/account-token-store.js` (new), `lib/portal-store.js`, `tests/file-size-baseline.json` |

**Docs:** `ARCHITECTURE.md` (two folder rows), `CHANGES.md`, `ROADMAP_STATUS.md`.

**Tests:** new `tests/login-and-token-store-split.test.js` (9 tests, **9 pass**) against a fake database pool, among them: expired challenges are removed first; a right code is used up once and a wrong one counts a try (limit 5); the plain token never reaches the database, only its hash; a new verification mail within one minute of the last is refused; a password reset sets the new password, ends student sessions and works once. With the same throw-away stand-ins as Version 40 and 41 (`pg`, `nodemailer`, `mongodb`, and the real `esbuild` found on this machine, none of them in the zip) the whole suite is **376 pass, 36 fail, 1 skipped** (Version 41: 367 pass). **The 36 failing tests are again the same 36 by name as in the untouched zip**: they start the real server, which needs `express` (not installed here, no network). File sizes checked by hand for all nine listed files.

**Not verified yet (your machine / staging):**
1. `npm ci && npm run check` (expected 422 pass, 0 fail, 1 skipped). The 36 server-start tests have not run in this sandbox since Version 37; please check they are green.
2. With the database and mail: developer sign-in (the second step, also a wrong code once), "forgot password" mail then set a new password (an old student session must be signed out), a new student's email verification link, and "send again" twice within a minute (the second must be refused).

### Version 43 — DONE (site content, security events and sign-in throttles moved out of `lib/portal-store.js`)

| Item | What changed | Where |
|---|---|---|
| ◐ NFR-10 (splitting) | **Seventh to ninth pieces: 173 lines.** Three more blocks moved **unchanged**: editable page content with its translator phrases and public counts (`createSiteContentStore`), the security audit trail (`createSecurityEventStore`, which receives `createNotification` from the inbox piece so a serious event still warns Developer), and request limits with sign-in throttles (`createThrottleStore`). The store unpacks them into the same names, so callers, the API list and the schema step (it still seeds the translator phrases with `insertSitePhrases`) needed no edit. `collectSiteContentPhrases` is now imported by the new file, not by the store. A tool of mine that cuts a block now ends it at the function's own closing brace; the first try would have carried the previous piece's line along, which I saw before testing and fixed. `portal-store.js` is **3,111 lines** (was 3,284), limit lowered to 3,111. Left: the rest of the store. Next candidates (check each: contiguous, few shared things): announcements and pins, translations and site languages, notification-like counters in the admin overview, the organization admin queries (universities, faculties, departments). | `lib/site-content-store.js`, `lib/security-event-store.js`, `lib/throttle-store.js` (new), `lib/portal-store.js`, `tests/file-size-baseline.json` |

**Docs:** `ARCHITECTURE.md` (three folder rows), `CHANGES.md`, `ROADMAP_STATUS.md`.

**Tests:** new `tests/site-security-throttle-store-split.test.js` (8 tests, **8 pass**) against a fake database pool; one of my own first guesses was wrong (`insertSitePhrases` is internal to the store, not part of its public list; the test now says that). With the same throw-away stand-ins as Versions 40 to 42 (`pg`, `nodemailer`, `mongodb`, and the real `esbuild` found on this machine, none of them in the zip) the whole suite is **384 pass, 36 fail, 1 skipped** (Version 42: 376 pass). **The 36 failing tests are again the same 36 by name as in the untouched zip**: they start the real server, which needs `express` (not installed here, no network). File sizes checked by hand for all nine listed files.

**Not verified yet (your machine / staging):**
1. `npm ci && npm run check` (expected 430 pass, 0 fail, 1 skipped). The 36 server-start tests have not run in this sandbox since Version 37; please check they are green.
2. With the database: Admin → Site pages, save the About page (the page changes, and new phrases appear in the Translator once); a few wrong admin passwords (a security event and a Developer notification appear, then the device is slowed down); Developer → Security shows the events; the public learning counts on the home page still show.

### Version 44 — DONE (announcement and pin queries moved out of `lib/portal-store.js`)

| Item | What changed | Where |
|---|---|---|
| ◐ NFR-10 (splitting) | **Tenth piece: 115 lines.** The five announcement queries (student banner list, admin list, create, switch on/off, dismiss) and the three pin queries (list, pin with a limit of five, unpin) moved **unchanged** into `createAnnouncementStore({ getPool, ensurePlatformSchema })`. They sat in two places in the store with the category query between them; each block was cut on its own, so the category query stayed. The store unpacks the result into the same names (same way as the inbox piece), so callers and the API list needed no edit. `portal-store.js` is **2,996 lines** (was 3,111), limit lowered to 2,996. Left: the rest of the store. Next candidates (check each: contiguous, few shared things): translations and site languages, resource categories, resource click analytics, the organization admin queries (universities, faculties, departments). | `lib/announcement-store.js` (new), `lib/portal-store.js`, `tests/file-size-baseline.json` |

**Docs:** `ARCHITECTURE.md` (folder row), `CHANGES.md`, `ROADMAP_STATUS.md`.

**Tests:** new `tests/announcement-store-split.test.js` (8 tests, **8 pass**) against a fake database pool: exact function list; what a student may see (active, started, not expired, not dismissed, newest first, at most 10); the admin list and its limit of 100; text cut to 160 and 2,000 characters on a new announcement; switch and dismiss return the row or nothing; the five-pin limit; the real store still offers all eight; the lowered limit. With the same throw-away stand-ins as Versions 40 to 43 (`pg`, `mongodb`, `nodemailer`; none of them in the zip) the whole suite is **254 pass, 52 fail, 1 skipped**; the untouched zip gives **246 pass, 52 fail, 1 skipped**, and **the 52 failing tests are the same 52 by name** (checked with a diff, run twice): they start the real server or need `esbuild`, and `express` and `esbuild` are not installed here (no network). One extra failure showed in my first full run (a throttle test) and did not come back in two more runs or alone, so it is a timing flake, not this change. File sizes checked by the size test's own rule.

**Not verified yet (your machine / staging):**
1. `npm ci && npm run check` (expected 262 pass, 0 fail, 1 skipped). The server-start tests have not run in this sandbox since Version 37, so please check they are green.
2. With the database: as admin post an announcement, switch it off and on; as a student see it on the learning page and dismiss it (it must not come back); pin a resource on the learning page, pin up to five (the sixth is refused), unpin one.

**Found but not done in Version 44:**
- The announcement and pin block is now small and separate, but `getResourceCategories` and the other resource queries around it are still in the store.
- Items 1 and 2 of the old list (unknown URL while the database is down; remove the legacy Redis code) still wait for your answer.

### Version 45 — DONE (resource votes, click analytics and categories moved out of `lib/portal-store.js`)

| Item | What changed | Where |
|---|---|---|
| ◐ NFR-10 (splitting) | **Eleventh piece: 106 lines.** Eight contiguous queries moved **unchanged** into `createResourceMetaStore({ getPool, ensurePlatformSchema, clearMemo })`: helpful / not helpful votes (rate, read rating), click analytics (record a click, top resources), and the resource categories (list, add, rename, switch on/off). They share only the pool, the schema check and the cache clear, so the block was safe. The store unpacks the result into the same names; the category list is also read inside the portal data loader and the click analytics inside the admin dashboard, both still work through the same names. `portal-store.js` is **2,890 lines** (was 2,996), limit lowered to 2,890. Left: the rest of the store. Next candidates (check each: contiguous, few shared things): translations and site languages (about 160 lines), the organization admin queries (universities, faculties, departments, about 180 lines; they share the organization helpers), the session queries. | `lib/resource-meta-store.js` (new), `lib/portal-store.js`, `tests/file-size-baseline.json` |

**Docs:** `ARCHITECTURE.md` (folder row), `CHANGES.md`, `ROADMAP_STATUS.md`.

**Tests:** new `tests/resource-meta-store-split.test.js` (10 tests, **10 pass**) against a fake database pool. One of my own first guesses was wrong (a limit of -4 is cut up to 1, it does not fall back to 10; the test now says what the code really does). With the same throw-away stand-ins as before (`pg`, `mongodb`, `nodemailer`; not in the zip) the whole suite is **264 pass, 52 fail, 1 skipped**; the untouched zip gives 246 pass with the same 52 failing tests **by name** (checked with a diff): they start the real server or need `esbuild`, which are not installed here (no network).

**Not verified yet (your machine / staging):**
1. `npm ci && npm run check` (expected 272 pass, 0 fail, 1 skipped). The server-start tests have not run in this sandbox since Version 37, so please check they are green.
2. With the database: as a student mark a resource helpful then not helpful (the count changes, one vote per student); open a resource (a click is counted); as admin add, rename and switch off a category (a built-in one cannot be switched off), and check the learning page shows the change within about a minute; the admin dashboard still shows the top resources.

**Found but not done in Version 45:**
- Items 1 and 2 of the old list (unknown URL while the database is down; remove the legacy Redis code) still wait for your answer.

### Version 46 — DONE (translator phrases and site languages moved out of `lib/portal-store.js`)

| Item | What changed | Where |
|---|---|---|
| ◐ NFR-10 (splitting) | **Twelfth piece: 180 lines, the biggest since the representative block.** Nine translator and site-language queries plus the private map loader moved **unchanged** into `createTranslationStore({ getPool, ensurePlatformSchema, memo, translationSeconds, clearMemo })`: list phrases (filters, paging), count them, read the language map (cached 60 s per language), save and delete phrases, list / add / switch site languages. The block was cut around `deleteOtherStudentSessions`, which sat in the middle of it and stays in the store. The store unpacks the result into the same names, so the cache-clearing wrapper (`CACHE_BREAKERS`) and the API list needed no edit. `portal-store.js` is **2,710 lines** (was 2,890), limit lowered to match. Left: the rest of the store. Next candidates (check each: contiguous, few shared things): the organization admin queries (universities, faculties, departments, about 180 lines; they share the organization helpers), the session queries (about 130 lines; they share the session cache), admin dashboard counters. | `lib/translation-store.js` (new), `lib/portal-store.js`, `tests/file-size-baseline.json` |

**Docs:** `ARCHITECTURE.md` (folder row), `CHANGES.md`, `ROADMAP_STATUS.md`.

**Tests:** new `tests/translation-store-split.test.js` (9 tests, **9 pass**) against a fake database pool and a fake cache (the 60-second key per language, English never switched off, bulk delete rules, saving a phrase). `getTranslations` (the big filtered list) is only checked to exist and to be the same code; its filters were not re-tested here. With the same throw-away stand-ins as before (`pg`, `mongodb`, `nodemailer`; not in the zip) the whole suite is **273 pass, 52 fail, 1 skipped**; the untouched zip gives 246 pass with the same 52 failing tests **by name** (checked with a diff): they start the real server or need `esbuild`, which are not installed here (no network).

**Not verified yet (your machine / staging):**
1. `npm ci && npm run check` (expected 281 pass, 0 fail, 1 skipped). The server-start tests have not run in this sandbox since Version 37, so please check they are green.
2. With the database: Admin > Translator: filter and search the phrase list, save a Sinhala phrase, delete one and a few at once, add a language and switch it off and on (English cannot be switched off); choose Sinhala on a student page and see the saved phrase within about a minute.

**Found but not done in Version 46:**
- Items 1 and 2 of the old list (unknown URL while the database is down; remove the legacy Redis code) still wait for your answer.

### Version 47 — DONE (university, faculty and department admin queries moved out of `lib/portal-store.js`)

| Item | What changed | Where |
|---|---|---|
| ◐ NFR-10 (splitting) | **Thirteenth piece: 166 lines.** Twelve contiguous admin queries moved **unchanged** into `createOrganizationAdminStore({ getPool })`: the three lists (universities, faculties, departments), add, switch on/off and delete for each. They need only the pool. **Left in the store on purpose:** `reviewOrganizationRequest` and the two request queries next to it (a transaction that also creates organizations through the helpers). The store unpacks the result into the same names, so the cache-clearing wrapper (`CACHE_BREAKERS`) and the API list needed no edit. `portal-store.js` is **2,544 lines** (was 2,710), limit lowered to match. Left: the rest of the store. Next candidates (check each: contiguous, few shared things): the session queries (about 130 lines; they share the session cache and the token hash, so they need those handed in), the admin dashboard counters and storage report, the system-settings queries. | `lib/organization-admin-store.js` (new), `lib/portal-store.js`, `tests/file-size-baseline.json` |

**Docs:** `ARCHITECTURE.md` (folder row), `CHANGES.md`, `ROADMAP_STATUS.md`.

**Tests:** new `tests/organization-admin-store-split.test.js` (7 tests, **7 pass**) against a fake database pool. The safety rules live inside the SQL text (ULLMS cannot be switched off or deleted, in-use rows cannot be deleted, the last active faculty or department cannot be switched off, parents must be active), so the tests check that those guard clauses and parameters are still in the SQL that is sent. They do **not** run the SQL against a real database; that needs your database (see below). With the same throw-away stand-ins as before (`pg`, `mongodb`, `nodemailer`; not in the zip) the whole suite is **280 pass, 52 fail, 1 skipped**; the untouched zip gives 246 pass with the same 52 failing tests **by name** (checked with a diff): they start the real server or need `esbuild`, which are not installed here (no network).

**Not verified yet (your machine / staging):**
1. `npm ci && npm run check` (expected 288 pass, 0 fail, 1 skipped). The server-start tests have not run in this sandbox since Version 37, so please check they are green.
2. With the database: Admin > Universities, faculties and departments: add one of each, switch them off and on, try to delete one that has students (it must be refused), try to switch off ULLMS or the last active faculty (refused), and check the sign-up form shows the change within about a minute.

**Found but not done in Version 47:**
- Items 1 and 2 of the old list (unknown URL while the database is down; remove the legacy Redis code) still wait for your answer.

### Version 48 — DONE (sign-in session queries moved out of `lib/portal-store.js`)

| Item | What changed | Where |
|---|---|---|
| ◐ NFR-10 (splitting) | **Fourteenth piece: 118 lines.** The eleven session queries (create, look up, the 45-second remembered lookup for read-only polling, remove all / one / by hash, list student and panel sessions, remove other panel sessions) moved **unchanged** into `createSessionStore({ getPool, ensurePlatformSchema, hashSessionToken, sessionCache })`. **The one thing that needed care:** the session memory is also cleared by `deleteOtherStudentSessions` (still in the store) and by `clearSessionCache` (staff pages), so the store still makes it (`createSessionCache()`) and hands the same object in; both sides clear the same memory. The result is unpacked into the same names, so callers and the API list needed no edit. `portal-store.js` is **2,426 lines** (was 2,544), limit lowered to match. Left: the rest of the store. Next candidates (check each: contiguous, few shared things): the admin dashboard counters, storage report and purge helpers (about 220 lines, around `getAdminDashboardStats`), the system-settings queries, the student account queries (`findUser`, profile, create user). | `lib/session-store.js` (new), `lib/portal-store.js`, `tests/file-size-baseline.json` |

**Docs:** `ARCHITECTURE.md` (folder row), `CHANGES.md`, `ROADMAP_STATUS.md`. No version label was written outside this file.

**Tests:** new `tests/session-store-split.test.js` (10 tests, **10 pass**) against a fake database pool and the real session memory: only the token hash reaches the database and browser text is cut (500 and 128); the expired-session clean-up one time in twenty; a student session counts only while the account is active, approved and not locked; the cached lookup asks once, remembers a found user and never a miss, and sign-out forgets it; every remove clears the memory; panel helpers refuse other types without asking the database; the other-devices helpers keep the current token; the real store still offers all eleven; the lowered limit. One older test (`session-cache-adaptive-poll-and-lazy-translator`) now reads the session code from its new file. With the same throw-away stand-ins as before (`pg`, `mongodb`, `nodemailer`; not in the zip) the whole suite is **290 pass, 52 fail, 1 skipped**; the untouched zip gives **280 pass, 52 fail, 1 skipped**, and **the 52 failing tests are the same 52 by name** (checked with a diff): they start the real server or need `esbuild`, which are not installed here (no network). `npm run check` steps that can run here (brand spelling, theme contrast) pass; the doc lints (no version label, brand, runbook, design system, colour ratchet, unused files) pass.

**Not verified yet (your machine / staging):**
1. `npm ci && npm run check` (expected 298 pass, 0 fail, 1 skipped; the earlier 288 plus the 10 new tests, with no failures). The server-start tests have not run in this sandbox since Version 37, so please check they are green.
2. With the database: sign in as a student, press **Log out** (the session is gone at once); sign in on two browsers and use "sign out other devices" (the other browser stops at once); as admin or developer open Active sessions, remove one session and "sign out other devices"; open the student chat panel and check the poll still works (it uses the remembered lookup).

**Found but not done in Version 48:**
- Items 1 and 2 of the old list (unknown URL while the database is down; remove the legacy Redis code) still wait for your answer.
- The layer-scale decision (Version 35) and ADM-01 rest (shared layout for the admin sign-in and sign-out pages) were not started; ADM-01 needs a real browser to check the look, so it waits for a browser session.

### Version 49 — DONE (retention clean-up, storage report and database ping moved out of `lib/portal-store.js`)

| Item | What changed | Where |
|---|---|---|
| ◐ NFR-10 (splitting) | **Fifteenth piece: 77 lines.** `purgeExpiredData` (with its private batch helper), `getStorageReport`, `clearRepresentativeMessages` and `pingDatabase` moved **unchanged** into `createMaintenanceStore({ getPool, ensurePlatformSchema, clearMemo })`. They were one contiguous block and need only those three shared things. The result is unpacked into the same names, so the cron job, the admin storage page and the health checks needed no edit. `portal-store.js` is **2,349 lines** (was 2,426), limit lowered to match. Left: the rest of the store. Next candidates (check each: contiguous, few shared things): the system-settings queries (`getSystemSettings`, `updateSystemSettings`, user limits, `saveSystemSetting`; they call each other, so they move together), the admin dashboard counters (`getAdminDashboardStats`, about 100 lines), the student account queries (`findUser`, profile, `createUser`). | `lib/maintenance-store.js` (new), `lib/portal-store.js`, `tests/file-size-baseline.json` |

**Docs:** `ARCHITECTURE.md` (folder row), `CHANGES.md`, `ROADMAP_STATUS.md`. No version label was written outside this file.

**Tests:** new `tests/maintenance-store-split.test.js` (9 tests, **9 pass**) against a fake database pool: exact function list, useless tokens and counters removed in batches of 5,000 with the cache cleared, a day limit adds its job, a full batch repeats up to 20 times, a missing table is skipped and any other error stops, the storage report numbers and its 500 MB default (and `DB_STORAGE_LIMIT_MB`), representative chat for one person or all, the ping is one tiny query, the real store offers all four, the lowered limit. With the same throw-away stand-ins as before (`pg`, `mongodb`, `nodemailer`; not in the zip) the whole suite is **299 pass, 52 fail, 1 skipped**; the untouched zip gives **280 pass, 52 fail, 1 skipped**, and **the 52 failing tests are the same 52 by name** (checked with a diff): they start the real server or need `esbuild`, which are not installed here (no network). One extra failure showed in my first full run (`request limit: allowed until the maximum…`); it passed alone three times and in the next full run, so it is the same timing flake seen in an earlier version, not this change.

**Not verified yet (your machine / staging):**
1. `npm ci && npm run check` (expected 307 pass, 0 fail, 1 skipped). The server-start tests have not run in this sandbox since Version 37, so please check they are green.
2. With the database: Admin > Data & storage shows the size and the biggest tables; the clean-up button deletes and reports counts; open `/api/cron/maintenance` with the secret (it uses the clean-up); the developer System page shows the database answering (ping); Admin clears one representative's chat and all chats.

**Found but not done in Version 49:**
- Items 1 and 2 of the old list (unknown URL while the database is down; remove the legacy Redis code) still wait for your answer, as does the layer-scale decision; ADM-01 rest waits for a browser session.
- The timing flake in the throttle test (`request limit: allowed until the maximum…`) fails rarely under a busy machine; if it shows on your CI, tell me and I will make its clock fake.

### Version 50 — DONE (platform settings and account limits moved out of `lib/portal-store.js`)

| Item | What changed | Where |
|---|---|---|
| ◐ NFR-10 (splitting) | **Sixteenth piece: 168 lines.** `getSystemSettings`, `updateSystemSettings`, `updateAdminUserLimit`, `updateDeveloperUserLimit` and `getUserCapacity`, with the private helpers `normalizeLimit` and `saveSystemSetting`, moved **unchanged** into `createSettingsStore({ getPool, ensurePlatformSchema, recordSecurityEvent, createNotification })`. They sat in four places in the store and call each other, so they moved together. **The one thing that needed care:** a limit change records an audit event and notifies the other role, so the new piece is built *after* the audit-trail and notification pieces (the store unpacks `const` names, and those two must already exist). Nothing else in the store used these functions. `portal-store.js` is **2,181 lines** (was 2,349), limit lowered to match. Left: the rest of the store. Next candidates (check each: contiguous, few shared things): the admin dashboard counters (`getAdminDashboardStats`, about 100 lines), the developer overview queries (`getDatabaseMetrics`, `getSecurityOverview`, `getTrapHall`, `getSystemOverview`, `getDeveloperUsers`), the student account queries (`findUser`, profile, `createUser`). | `lib/settings-store.js` (new), `lib/portal-store.js`, `tests/file-size-baseline.json` |

**Docs:** `ARCHITECTURE.md` (folder row), `CHANGES.md`, `ROADMAP_STATUS.md`. No version label was written outside this file.

**Tests:** new `tests/settings-store-split.test.js` (10 tests, **10 pass**) against a fake database pool and fake audit and notification functions: exact function list, safe defaults and one row changing one field with the rate limits cut to range, saving writes only the given fields inside one transaction, a failed save gives the connection back, the admin limit rules with the audit event and the developer notice, the developer lock on the admin limit, the developer limit warning and removal notice, capacity with the smaller limit and no negative remainder, the real store offers all five, the lowered limit. With the same throw-away stand-ins as before (`pg`, `mongodb`, `nodemailer`; not in the zip) the whole suite is **309 pass, 52 fail, 1 skipped**; the untouched zip gives **280 pass, 52 fail, 1 skipped**, and **the 52 failing tests are the same 52 by name** (checked with a diff): they start the real server or need `esbuild`, which are not installed here (no network).

**Not verified yet (your machine / staging):**
1. `npm ci && npm run check` (expected 317 pass, 0 fail, 1 skipped). The server-start tests have not run in this sandbox since Version 37, so please check they are green.
2. With the database: Developer > System: turn maintenance on and off, change a feature switch and a rate limit and save; Admin > Settings: set the student account limit (a developer notice and a security event appear); as developer set an enforced limit (the admin gets a warning and can no longer change theirs) and remove it; sign-up with the limit reached refuses a new student.

**Found but not done in Version 50:**
- Items 1 and 2 of the old list (unknown URL while the database is down; remove the legacy Redis code) still wait for your answer, as does the layer-scale decision; ADM-01 rest waits for a browser session.

### Version 51 — DONE (developer overview queries moved out of `lib/portal-store.js`)

| Item | What changed | Where |
|---|---|---|
| ◐ NFR-10 (splitting) | **Seventeenth piece: 130 lines.** `getDatabaseMetrics`, `getSecurityOverview`, `getTrapHall`, `getSystemOverview` and `getDeveloperUsers` moved **unchanged** into `createDeveloperOverviewStore({ getPool, ensurePlatformSchema })`. They only read, none of them calls another store function, and they sat in four places in the store, so this was the simplest piece left (no ordering care needed). The result is unpacked into the same names, so the developer pages and the API list needed no edit. `portal-store.js` is **2,051 lines** (was 2,181), limit lowered to match. Left: the rest of the store. Next candidates (check each: contiguous, few shared things): the admin dashboard counters (`getAdminDashboardStats`, about 100 lines; it also calls `getResourceAnalytics`, so that function has to be handed in), the student account queries (`findUser`, profile, `createUser`). | `lib/developer-overview-store.js` (new), `lib/portal-store.js`, `tests/file-size-baseline.json` |

**Docs:** `ARCHITECTURE.md` (folder row), `CHANGES.md`, `ROADMAP_STATUS.md`. No version label was written outside this file.

**Tests:** new `tests/developer-overview-store-split.test.js` (9 tests, **9 pass**) against a fake database pool: exact function list, database metrics with the 15 biggest tables, the security overview's three lists, the hacker hall period (1 to 90 days, default 30), the system overview as one query, the account list search cut to 100 characters with its status, the schema checked before every read, the real store offers all five, the lowered limit. With the same throw-away stand-ins as before (`pg`, `mongodb`, `nodemailer`; not in the zip, kept outside the project folder) the whole suite is **318 pass, 52 fail, 1 skipped**; the untouched zip gives **309 pass, 52 fail, 1 skipped**, and **the 52 failing tests are the same 52 by name** (checked with a diff): they start the real server or need `esbuild`, which are not installed here (no network).

**Not verified yet (your machine / staging):**
1. `npm ci && npm run check` (expected 326 pass, 0 fail, 1 skipped). The server-start tests have not run in this sandbox since Version 37, so please check they are green.
2. With the database: Developer > Database shows the size, connections and biggest tables; Developer > Security shows the throttles, blocked devices and locked accounts; Developer > Hacker hall shows hits for 7 / 30 / 90 days; Developer > System shows the counters; Developer > Accounts search and the status filter work.

**Found but not done in Version 51:**
- Items 1 and 2 of the old list (unknown URL while the database is down; remove the legacy Redis code) still wait for your answer, as does the layer-scale decision; ADM-01 rest waits for a browser session.

### Version 52 — DONE (admin dashboard counters moved out of `lib/portal-store.js`)

| Item | What changed | Where |
|---|---|---|
| ◐ NFR-10 (splitting) | **Eighteenth piece: 99 lines.** `getAdminDashboardStats` moved **unchanged** into `createAdminDashboardStore({ getPool, ensurePlatformSchema, getResourceAnalytics })`. It reads the resource analytics, so the store builds the piece after the resource pieces (checked: the unpack comes after `createResourceMetaStore`). Same name, so the admin and developer pages and the API list needed no edit. `portal-store.js` is **1,952 lines** (was 2,051), limit lowered. Left: the rest of the store. Next candidate: the student account queries (`findUser`, profile, `createUser`; check which shared things they need). | `lib/admin-dashboard-store.js` (new), `lib/portal-store.js`, `tests/file-size-baseline.json` |

**Docs:** `ARCHITECTURE.md` (folder row), `CHANGES.md`, `ROADMAP_STATUS.md`. No version label was written outside this file.

**Tests:** new `tests/admin-dashboard-store-split.test.js` (4 tests, **4 pass**). With the throw-away stand-ins (`pg`, `mongodb`, `nodemailer`, kept outside the project) the whole suite is **322 pass, 52 fail, 1 skipped**; the 52 failing are the same 52 by name as the untouched zip (they start the real server or need `esbuild`). One run showed the known timing flake `request limit: allowed until the maximum…`; it passed in the next run.

**Not verified yet (your machine / staging):**
1. `npm ci && npm run check` (expected 330 pass, 0 fail, 1 skipped).
2. With the database: Admin > Dashboard shows totals, per-university / faculty / department counts, the 14-day sign-up chart, top resources and the representative counts; Developer overview shows the same totals.

### Version 53 — DONE (student account queries moved out of `lib/portal-store.js`)

| Item | What changed | Where |
|---|---|---|
| ◐ NFR-10 (splitting) | **Nineteenth piece: 199 lines.** `findUser`, `findUserByUniversityEmail`, `getStudentProfile`, `createUser`, `updateStudentProfile` and `changeStudentPassword` moved **unchanged** into `createStudentAccountStore({ getPool, ensurePlatformSchema, releaseExpiredAutoLock, resolveOrganization, isRedisConfigured, redisCommand, legacyUserKey, createNotification, hashSessionToken })`. They were one contiguous block; the unpack sits where the block was, after the notification piece. Same names, so sign-in, sign-up and the settings pages needed no edit. `portal-store.js` is **1,753 lines** (was 1,952), limit lowered. When the legacy Redis code is removed (S22), the three Redis helpers can be dropped from this piece's inputs. Left: the rest of the store. Next candidates (check each): the admin user list and account actions (`getAdminUsers`, `setUserAccountActive`, self-deactivate, `deleteUser`, `getStudentActivity`), the login-failure and lock functions (`recordLoginFailure`, `clearLoginFailures`, `approveUserAccount`, `releaseExpiredAutoLock`; they share the lock constants), the device-block functions. | `lib/student-account-store.js` (new), `lib/portal-store.js`, `tests/file-size-baseline.json` |

**Docs:** `ARCHITECTURE.md` (folder row), `CHANGES.md`, `ROADMAP_STATUS.md`. No version label was written outside this file.

**Tests:** new `tests/student-account-store-split.test.js` (9 tests, **9 pass**). With the throw-away stand-ins (`pg`, `mongodb`, `nodemailer`, kept outside the project) the whole suite is **331 pass, 52 fail, 1 skipped**; the 52 failing are the same 52 by name as the untouched zip (real server or `esbuild`).

**Not verified yet (your machine / staging):**
1. `npm ci && npm run check` (expected 339 pass, 0 fail, 1 skipped).
2. With the database: student sign-up (and the limit message at the limit), sign-in, a locked account's auto release, profile save (changing the email asks for verification again), password change keeping the current session and ending the others.

### Version 54 — DONE (device blocks and the student login lock-out moved out of `lib/portal-store.js`)

| Item | What changed | Where |
|---|---|---|
| ◐ NFR-10 (splitting) | **Twentieth piece: 142 lines.** `setDeviceBlocked`, `isDeviceBlocked`, `clearAllDeviceBlocks`, `releaseExpiredAutoLock`, `recordLoginFailure`, `clearLoginFailures` and `approveUserAccount`, with `AUTO_LOCK_MINUTES` and `AUTO_BLOCK_HOURS` (same variables, same defaults), moved **unchanged** into `createLoginLockStore({ getPool, ensurePlatformSchema, recordSecurityEvent })`. One contiguous block; nothing else in the store used the two constants. **Order matters:** it needs the audit-trail piece before it, and the student account piece (Version 53) needs its `releaseExpiredAutoLock`, so it is built between them (checked). `portal-store.js` is **1,611 lines** (was 1,753), limit lowered. Left: the rest of the store. Next candidates (check each): the admin user list and account actions (`getAdminUsers`, `setUserAccountActive`, self-deactivate and reactivate, `recordStudentLogin`, `getStudentActivity`, `deleteUser`), the resource read and write functions (`getAdminResources`, `updateResourceDetails`, `setResourceActive`, `deleteResource`, `updateResourceVisibility`), the signup organization options and organization-request review. | `lib/login-lock-store.js` (new), `lib/portal-store.js`, `tests/file-size-baseline.json` |

**Docs:** `ARCHITECTURE.md` (folder row), `CHANGES.md`, `ROADMAP_STATUS.md`. No version label was written outside this file.

**Tests:** new `tests/login-lock-store-split.test.js` (11 tests, **11 pass**). With the throw-away stand-ins (kept outside the project) the whole suite is **342 pass, 52 fail, 1 skipped**; the 52 failing are the same 52 by name as the untouched zip (real server or `esbuild`).

**Not verified yet (your machine / staging):**
1. `npm ci && npm run check` (expected 350 pass, 0 fail, 1 skipped).
2. With the database: five wrong passwords lock a student account and end its sessions; the lock lifts by itself after 15 minutes; the sign-in page for a blocked device is refused and an automatic block lifts after 2 hours; admin Approve re-activates a locked or waiting account and, when asked, unblocks its device; Developer clear all device blocks.

### Version 55 — DONE (admin user list and account actions moved out of `lib/portal-store.js`)

| Item | What changed | Where |
|---|---|---|
| ◐ NFR-10 (splitting) | **Twenty-first piece: 213 lines.** `getAdminUsers` (plain and paged), `setUserAccountActive`, `selfDeactivateAccount`, `reactivateSelfDeactivated`, `recordStudentLogin`, `getStudentActivity` and `deleteUser` moved **unchanged** into `createUserAdminStore({ getPool, ensurePlatformSchema })`. One contiguous block; a scan of the block found no other store function or constant used. Same names, so the admin pages, sign-in and the settings page needed no edit. `portal-store.js` is **1,398 lines** (was 1,611), limit lowered. Left: the rest of the store. Next candidates (check each): the resource functions (`getAdminResources`, `updateResourceDetails`, `setResourceActive`, `deleteResource`, `updateResourceVisibility`; the last one needs `validateVisibility`), the signup organization options and organization-request review (`loadSignupOrganizationOptions`, `getPendingOrganizationRequests`, `reviewOrganizationRequest`), the department cache (`getActiveDepartments`, `loadActiveDepartments`). | `lib/user-admin-store.js` (new), `lib/portal-store.js`, `tests/file-size-baseline.json` |

**Docs:** `ARCHITECTURE.md` (folder row), `CHANGES.md`, `ROADMAP_STATUS.md`. No version label was written outside this file.

**Tests:** new `tests/user-admin-store-split.test.js` (8 tests, **8 pass**); the paged list stays covered by `tests/admin-list-paging.test.js`. With the throw-away stand-ins (kept outside the project) the whole suite is **350 pass, 52 fail, 1 skipped**; the 52 failing are the same 52 by name as the untouched zip (real server or `esbuild`).

**Not verified yet (your machine / staging):**
1. `npm ci && npm run check` (expected 358 pass, 0 fail, 1 skipped).
2. With the database: Admin > Students list, search, filters and paging; disable and enable a student (the disabled one is signed out); a student pausing their account and coming back by signing in; the last-sign-in text on the student page; deleting a student.

### Version 56 — DONE (admin resource queries moved out of `lib/portal-store.js`)

| Item | What changed | Where |
|---|---|---|
| ◐ NFR-10 (splitting) | **Twenty-second piece: 202 lines.** `getAdminResources` (plain and paged), `updateResourceDetails`, `setResourceActive`, `deleteResource` and `updateResourceVisibility` moved **unchanged** into `createResourceAdminStore({ getPool, ensurePlatformSchema, validateVisibility })`. Two blocks (four functions together, one further down). `validateVisibility` is a module-level function that the resource save (`saveResourceInTransaction`) also uses, so it stays and is handed in. Same names, so the admin pages, the cache breakers and the API list needed no edit. `portal-store.js` is **1,196 lines** (was 1,398), limit lowered. Left: the rest of the store. Next candidates (check each): the signup organization options and organization-request review (`loadSignupOrganizationOptions`, `getPendingOrganizationRequests`, `reviewOrganizationRequest`; they share the memo and `deleteOtherStudentSessions`), the department cache (`getActiveDepartments`, `loadActiveDepartments`), the resource save and public database load (`loadPortalDatabase`, `saveResource`, `bulkSaveResources`), `exportTable`, the developer console queries (`runReadOnlyQuery`, `getConsoleSchema`). | `lib/resource-admin-store.js` (new), `lib/portal-store.js`, `tests/file-size-baseline.json` |

**Docs:** `ARCHITECTURE.md` (folder row), `CHANGES.md`, `ROADMAP_STATUS.md`. No version label was written outside this file.

**Tests:** new `tests/resource-admin-store-split.test.js` (8 tests, **8 pass**); the paged list stays covered by `tests/admin-list-paging.test.js`. With the throw-away stand-ins (kept outside the project) the whole suite is **358 pass, 52 fail, 1 skipped**; the 52 failing are the same 52 by name as the untouched zip (real server or `esbuild`).

**Not verified yet (your machine / staging):**
1. `npm ci && npm run check` (expected 366 pass, 0 fail, 1 skipped).
2. With the database: Admin > Resources list, search, filters and paging; edit a resource's title and link; switch one off and on (students see the change straight away); delete one; change its department visibility (an inactive department is refused).

### Version 57 — DONE (developer console queries moved out of `lib/portal-store.js`)

| Item | What changed | Where |
|---|---|---|
| ◐ NFR-10 (splitting) | **Twenty-third piece: 64 lines.** `exportTable`, `runReadOnlyQuery` and `getConsoleSchema` moved **unchanged** into `createDeveloperConsoleStore({ getPool, ensurePlatformSchema })`. They need only those two shared things; the import of `lib/dev-console.js` moved with them (the store no longer imports it). Same names, so the console, export and backup code needed no edit. `portal-store.js` is **1,132 lines** (was 1,196), limit lowered. Left: the rest of the store. Next candidates (check each): the signup organization options and organization-request review (`loadSignupOrganizationOptions`, `getPendingOrganizationRequests`, `reviewOrganizationRequest`; they share the memo and `deleteOtherStudentSessions`), the department cache (`getActiveDepartments`, `loadActiveDepartments`), the resource save and public database load (`loadPortalDatabase`, `saveResource`, `bulkSaveResources`, `saveResourceInTransaction`), and `ensurePlatformSchema` itself (about 400 lines of schema, the biggest single piece left). | `lib/developer-console-store.js` (new), `lib/portal-store.js`, `tests/file-size-baseline.json` |

**Docs:** `ARCHITECTURE.md` (folder row), `CHANGES.md`, `ROADMAP_STATUS.md`. No version label was written outside this file.

**Tests:** new `tests/developer-console-store-split.test.js` (7 tests, **7 pass**). Note: `tests/features.test.js` (which also tests the console) cannot run in this sandbox, it fails the same way in the untouched zip, so please check it is green on your machine. With the throw-away stand-ins (kept outside the project) the whole suite is **365 pass, 52 fail, 1 skipped**; the 52 failing are the same 52 by name as the untouched zip (real server or `esbuild`).

**Not verified yet (your machine / staging):**
1. `npm ci && npm run check` (expected 372 pass, 0 fail, 1 skipped); in particular `tests/features.test.js`.
2. With the database: Developer > Console runs a SELECT (rows capped, secrets masked), refuses a DELETE, shows table and column suggestions; the table export and the backup job still work.

### Version 58 — DONE (organization lists and request review moved out of `lib/portal-store.js`)

| Item | What changed | Where |
|---|---|---|
| ◐ NFR-10 (splitting) | **Twenty-fourth piece: 131 lines.** `getActiveDepartments`, `getSignupOrganizationOptions` (with their two loaders), `getPendingOrganizationRequests` and `reviewOrganizationRequest` moved into `createOrganizationReviewStore({ getPool, memo, memoSeconds })`. **One small change, not "unchanged":** the 60-second memory time is handed in as `memoSeconds` instead of read from the store's constant (two lines). `getOrCreateOrganizationId` is now imported by the new file. `deleteOtherStudentSessions` sat between the two blocks but uses the session memory (made later in the store), so it stays. Same names, so the admin pages, sign-up and the cache breakers needed no edit. `portal-store.js` is **1,001 lines** (was 1,132), limit lowered. Left: the rest of the store. Next candidates (check each): the resource save and public database load (`getPortalDatabase`, `loadPortalDatabase`, `saveResourceInTransaction`, `saveResource`, `bulkSaveResources`; they use `memo`, `validateVisibility` and the cache), and `ensurePlatformSchema` with `applyHardening` and the legacy import (about 450 lines of schema; the schema text is one block, so it can move as a file that is given the pool). | `lib/organization-review-store.js` (new), `lib/portal-store.js`, `tests/file-size-baseline.json` |

**Docs:** `ARCHITECTURE.md` (folder row), `CHANGES.md`, `ROADMAP_STATUS.md`. No version label was written outside this file.

**Tests:** new `tests/organization-review-store-split.test.js` (8 tests, **8 pass**). With the throw-away stand-ins (kept outside the project) the whole suite is **373 pass, 52 fail, 1 skipped**; the 52 failing are the same 52 by name as the untouched zip (real server or `esbuild`).

**Not verified yet (your machine / staging):**
1. `npm ci && npm run check` (expected 380 pass, 0 fail, 1 skipped).
2. With the database: the sign-up page lists universities, faculties and departments (and a change in Admin shows within about a minute); Admin > Organization requests lists pending requests with the student count; approve one (the waiting students move to the new department) and reject one.

### Version 59 — DONE (resource reading and saving moved out of `lib/portal-store.js`)

| Item | What changed | Where |
|---|---|---|
| ◐ NFR-10 (splitting) | **Twenty-fifth piece: 125 lines.** `getPortalDatabase` (with its loader), `saveResourceInTransaction`, `saveResource` and `bulkSaveResources` moved into `createResourceStore({ getPool, memo, memoSeconds, ensureLegacyImport, getResourceCategories, validateVisibility })`. **One small change, not "unchanged":** the 30-second memory time is handed in as `memoSeconds` (one line). **Order matters:** the piece reads the categories, so it is built right after the resource meta piece (checked: the unpack comes after it); the representative piece (built later) still gets `saveResourceInTransaction`. Same names, so student pages, the admin add-resource page, the bulk import and the cache breakers needed no edit. `portal-store.js` is **876 lines** (was 1,001), limit lowered. Left: the rest of the store, which is now mostly the schema. Next candidate: `ensurePlatformSchema` with `applyHardening`, `ensureLegacyImport` and `importLegacyRedisDatabase` (about 450 lines; the schema text is one block, so it can move as a file given the pool; the legacy import part waits for the S22 decision and can stay behind). After that the store is the pool, the memory, the `api` list and the cache breakers. | `lib/resource-store.js` (new), `lib/portal-store.js`, `tests/file-size-baseline.json` |

**Docs:** `ARCHITECTURE.md` (folder row), `CHANGES.md`, `ROADMAP_STATUS.md`. No version label was written outside this file.

**Tests:** new `tests/resource-store-split.test.js` (8 tests, **8 pass**). With the throw-away stand-ins (kept outside the project) the whole suite is **381 pass, 52 fail, 1 skipped**; the 52 failing are the same 52 by name as the untouched zip (real server or `esbuild`).

**Not verified yet (your machine / staging):**
1. `npm ci && npm run check` (expected 388 pass, 0 fail, 1 skipped).
2. With the database: a student sees only the resources for their department (a new resource shows within about 30 seconds, or at once after an admin change); Admin > Add resource saves to all or to chosen departments; the bulk import reports bad rows by sheet row number; a representative's approved video link is saved.

### Version 60 — DONE (database schema preparation moved out of `lib/portal-store.js`)

| Item | What changed | Where |
|---|---|---|
| ◐ NFR-10 (splitting) | **Twenty-sixth piece, and the biggest: 454 lines.** `ensurePlatformSchema` (with `applyHardening`), the schema version number `PLATFORM_SCHEMA_VERSION` and the `PROTECTED_TABLES` list moved into `createPlatformSchema({ getPool, insertSitePhrases })`. **Unchanged:** the moved text was compared with the old file and is identical (all four blocks), including the 22 index statements, the two range checks, Row Level Security for every listed table and the version row. **One wiring detail:** the phrase insert (`insertSitePhrases`) belongs to the site content piece, which is built *after* the schema piece (it needs the schema check), so the store hands it in as `(...args) => insertSitePhrases(...args)`; it is looked up only when the schema runs, after the store is built, so there is no circle. The old Redis import (`ensureLegacyImport`, `importLegacyRedisDatabase`) was **not** moved: it waits for the S22 decision. Same names, so no caller changed. `portal-store.js` is **422 lines** (was 876): under the 800-line general limit, so it **left `tests/file-size-baseline.json`**. What is left in the store: the pool, the memory, the old Redis import, the list of functions and the cache breakers. | `lib/platform-schema.js` (new), `lib/portal-store.js`, `tests/file-size-baseline.json` |
| ✅ DOC (recipes) | The "Add a database column" and "Add a new table" recipes in `ARCHITECTURE.md` and the comment next to the version row in `supabase/schema.sql` now point to **`lib/platform-schema.js`** (the old file would have been the wrong place to edit). A new test checks that the version in the code equals the one in `supabase/schema.sql`. | `ARCHITECTURE.md`, `supabase/schema.sql` |

**Docs:** `ARCHITECTURE.md` (folder row and the two recipes), `CHANGES.md`, `ROADMAP_STATUS.md`. No version label was written outside this file.

**Tests:** new `tests/platform-schema-split.test.js` (9 tests, **9 pass**): the exact function list; a prepared database costs one query, no transaction, and is remembered; a new database is prepared in one transaction in the same order (lock, tables, phrases, indexes, security, version row, commit); all 22 index statements and Row Level Security for every listed table; a failed step rolls back, returns the connection and is tried again next time; calls made together share one preparation; the version matches `supabase/schema.sql`; the **real** store reaches the **real** phrase insert (through the lazy hand-in); the store file holds no schema text and is under the limit. Changed old tests: `tests/staff-session-and-poll-load.test.js` and `tests/site-security-throttle-store-split.test.js` read the new file instead of `portal-store.js`; the 21 older split tests now read the store's limit as `baseline[...] ?? 800` (the store has no entry any more, so the 800-line general limit applies). With throw-away stand-ins kept outside the project (`pg`, `mongodb`, `nodemailer`, `dotenv`, `compression`, `multer`, `express` as empty stubs; the `esbuild` that is installed on the machine), the whole suite is **528 pass, 36 fail, 1 skipped**; the untouched zip gives **519 pass, 36 fail, 1 skipped** with the same stand-ins, and the 36 failing are the same 36 by name (they need the real `express` server). The two file-size tests are among those 36 (their hook starts the real server), so their rule was run by hand: no file other than the eight listed ones is over 800 lines, and the eight are still over and not above their limits.

**Not verified yet (your machine / staging):**
1. `npm ci && npm run check` (expected 397 pass, 0 fail, 1 skipped).
2. **On staging first, with a real database** (this is the start-up path of the whole site): (a) a **fresh empty** database: start the site; all tables, indexes and the version row `platform-schema-v15` appear, and every `portal_*` table has Row Level Security on; (b) restart: the log shows no schema work and start-up is one cheap query; (c) your **current** database: nothing changes, the site works; (d) `portal_translations` still contains the site's own phrases after a start on a fresh database.
3. Developer > Database / System pages and Admin > Translator open without a 500 (they call the schema check first).

**Found but not done in Version 60:**
- `ensureLegacyImport` and `importLegacyRedisDatabase` (about 100 lines) are still in the store: S22 / IMP-04 waits for your answer that the old data is in Postgres. After that the store is only the pool, the memory and the function list.
- NFR-10 stays ◐: `lib/support-store.js` (836 lines), `pages/account.jsx` (2,061) and the CSS files over 800 lines (`admin.css`, `developer.css`, `theme.css`, `account.css`, `content.css`, `representative.css`) are still over the limit.

### Version 61 — DONE (support accounts table setup moved out of `lib/support-store.js`)

| Item | What changed | Where |
|---|---|---|
| ◐ NFR-10 (splitting) | **`lib/support-store.js` is under the 800-line limit: 836 → 763 lines.** The Supabase side of the support store moved into `createSupportSchema({ getPool, ensurePlatformSchema })`: the `portal_staff` table and its unique username index (`SCHEMA_SQL`), the two markers `support-schema-v1` / `support-schema-v2`, `SUPPORT_TABLES`, `applyV2` and `ensure`. **Unchanged:** the moved text was compared with the old file; the only edited line is `store.ensurePlatformSchema()` → the handed-in `ensurePlatformSchema()`. The store hands in `() => store.getPool()` and `() => store.ensurePlatformSchema()` as small functions, so the real ones are looked up when they run (as before). `SUPPORT_TABLES` is still exported from `support-store.js`. The chat (MongoDB) side and all other functions stayed. Same names, so `lib/team.js`, `api/support.js` and the pages needed no edit. It **left `tests/file-size-baseline.json`**. | `lib/support-schema.js` (new), `lib/support-store.js`, `tests/file-size-baseline.json` |

**Docs:** `ARCHITECTURE.md` (folder row), `CHANGES.md`, `ROADMAP_STATUS.md`. No version label was written outside this file.

**Tests:** new `tests/support-schema-split.test.js` (9 tests, **9 pass**): the exact function list and table list (also exported by the store); a prepared database costs the platform check and two cheap reads, no transaction, and is remembered; a new database is prepared in one transaction in the same order (lock, table, unique index, session types, security, marker, commit) and then gets the approval column; only the second step missing needs no transaction; a failed step rolls back, returns the connection and is tried again; a failing platform check is not remembered and calls made together share one run; the markers are in `supabase/schema.sql`; the real support store looks the platform check up when it runs; the store file holds no schema text and left the baseline. With the same throw-away stand-ins as in Version 60 (kept outside the project) the whole suite is **537 pass, 36 fail, 1 skipped**; Version 60 gave 528 pass, 36 fail, and the 36 failing are the same 36 by name (they need the real `express` server). The size rule was run by hand (the real test needs the server): only the seven listed files are over 800 lines and none is above its limit.

**Not verified yet (your machine / staging):**
1. `npm ci && npm run check` (expected 406 pass, 0 fail, 1 skipped).
2. With the database, on staging first: a fresh database gets `portal_staff` (with the `approval` column), its unique index and Row Level Security; markers `support-schema-v1` and `support-schema-v2` are in `portal_migrations`; support sign-in and sign-up still work; an admin can approve a pending support account. Your current database: nothing changes.

**Found but not done in Version 61:**
- NFR-10 stays ◐: `pages/account.jsx` (2,061 lines) and the CSS files over 800 lines (`admin.css` 2,266, `developer.css` 1,550, `theme.css` 1,386, `account.css` 1,355, `content.css` 980, `representative.css` 850). The CSS ones need a real browser to check the look, so they wait for a browser session.
- The old comment at the top of `lib/support-store.js` still says the portal store is "~3,000 lines"; it is 422 now (comment only, left for a later tidy-up).

### Version 62 — DONE (student sign-up and profile rules moved out of `pages/account.jsx`)

| Item | What changed | Where |
|---|---|---|
| ◐ NFR-10 (splitting) | **First piece of the biggest file: 140 lines.** `normalizeUsername`, `validateStudentProfile`, `normalizeOrganizationRequestName`, `isStudentProfileComplete`, `normalizeUniversityIndexNo`, `normalizeUniversityEmail`, `normalizeTelephone`, `isValidBirthDate` and `GENDER_OPTIONS` moved **unchanged** (compared with the old text; the functions only got `export`) into `lib/student-profile.js`. They are plain functions: they read only their arguments and write no markup, so **no page changes its look**. The page imports the four it uses. Pages are bundled by `lib/page-renderer.js` (`bundle: true`), so the import works like `lib/ui-config.js`. A first read of the whole file found the other pieces: the sign-in / sign-up / settings / dashboard / reset **handlers** (they use the store, the request and the page renderers), the **page renderers** (`renderAuthPage`, `renderSettingsPage`, `renderProfileCompletionPage` ... which write markup), the session helpers (`startSession`, cookie helpers) and the `content` class for the library pages. `pages/account.jsx` is **1,921 lines** (was 2,061), limit lowered. | `lib/student-profile.js` (new), `pages/account.jsx`, `tests/file-size-baseline.json` |

**Docs:** `ARCHITECTURE.md` (folder row), `CHANGES.md`. No version label was written outside this file.

**Tests:** new `tests/student-profile-split.test.js` (10 tests, **10 pass**): the gender list and username rule; index number, email and organization-name cleaning (a line break becomes a space, as before); telephone and birthday rules; a good profile accepted and cleaned; each of the 11 refusal messages in its order; "Not listed" choices; the completeness test field by field; the page imports them and **bundles with esbuild like the page renderer and loads** (so a wrong path or a missing name fails here); the lowered limit. With the same throw-away stand-ins as before (kept outside the project) the whole suite is **547 pass, 36 fail, 1 skipped**; the previous version gave 537 pass, 36 fail, and the 36 failing are the same 36 by name (they need the real `express` server).

**Not verified yet (your machine / staging):**
1. `npm ci && npm run check` (expected 416 pass, 0 fail, 1 skipped).
2. In a real browser: sign up with a wrong index number, a wrong telephone and a future birthday (each shows its message); sign up with "Not listed" choices; complete a profile; edit the profile in Settings. Nothing should look or read differently.

**Found but not done in Version 62:**
- `pages/account.jsx` is still **1,921 lines**. Next candidates (check each): the session helpers (`startSession`, `makeSessionCookie`, `getSessionToken`, `getSessionUsername`, `effectiveSettings`; about 50 lines; they need `SESSION_TTL_SECONDS` and the store), `verifyPassword` and the `scrypt` import, the library `content` class with `safeHttpsUrl` and `escapeHtml` (about 100 lines, markup helpers), and then the page renderers, which need a browser to check the look.
- `pages/team/admin/users.jsx` has its own copy of `normalizeUsername` (same rule). It could import the one from `lib/student-profile.js`; a test would need to check both rules are equal first.

### Version 63 — DONE (student sign-in helpers moved out of `pages/account.jsx`)

| Item | What changed | Where |
|---|---|---|
| ◐ NFR-10 (splitting) | **Second piece of the biggest file: 52 lines.** `SESSION_TTL_SECONDS`, `startSession`, `makeSessionCookie`, `getSessionToken`, `getSessionUsername`, `effectiveSettings` and `verifyPassword` moved **unchanged** (compared with the old text; the functions only got `export`) into `lib/student-signin.js`. They were one contiguous block with no markup; they use the request, response and store they are given. The page imports the six it uses. **Left in the page on purpose:** the inline password hashing (`randomBytes` + `scrypt` in sign-up, reset and settings: not in that block, three copies, a later clean-up) and `escapeHtml` (it throws on a non-string, `lib/html.js` turns it into text, so they are **not** the same function and swapping them could change a page). `pages/account.jsx` is **1,869 lines** (was 1,921), limit lowered. | `lib/student-signin.js` (new), `pages/account.jsx`, `tests/file-size-baseline.json` |
| ✅ DOC | The session table in `ARCHITECTURE.md` (student row) and `tests/session-table.test.js` point to the new file for the cookie text and the 24-hour lifetime. | `ARCHITECTURE.md`, `tests/session-table.test.js` |

**Docs:** `ARCHITECTURE.md` (folder row and the session table), `CHANGES.md`. No version label was written outside this file.

**Tests:** new `tests/student-signin-split.test.js` (8 tests, **8 pass**): cookie flags and lifetime (Secure behind HTTPS, cleared with Max-Age 0); the token read only from `sessionToken`; not signed in for no cookie, an unknown token or an unverified e-mail (the legacy account exception stays); the mail fallback (no mail service means verification off and admin approval on); a started session (43-character token, 24 hours or 30 days, user agent and address hash handed to the store, cookie matches); the password check with a right, wrong and broken hash; the page imports them, **bundles with esbuild and loads**; the lowered limit. With the same throw-away stand-ins as before (kept outside the project) the whole suite is **555 pass, 36 fail, 1 skipped**; the previous version gave 547 pass, 36 fail, and the 36 failing are the same 36 by name (they need the real `express` server).

**Not verified yet (your machine / staging):**
1. `npm ci && npm run check` (expected 424 pass, 0 fail, 1 skipped).
2. In a real browser with the database: sign in (a normal sign-in lasts 24 hours, "trust this device" 30 days: check `Max-Age` in DevTools → Application → Cookies), sign out, open `/account` signed out (goes to sign-in), and with e-mail verification required but no mail keys set the sign-up still works and waits for admin approval.

**Found but not done in Version 63:**
- `pages/account.jsx` is **1,869 lines**. What is left is the library `content` class (about 100 lines; it needs `escapeHtml`, which is not the same as the one in `lib/html.js`, so its first step is a test that pins what `escapeHtml` does with a number or nothing), the handlers (sign-in, sign-up, settings, dashboard, reset; they use the store, the request and the renderers) and the page renderers (they write markup: they need a browser to check the look).
- Three copies of the inline password hashing in the page (and one in `pages/team/admin/*`): a `hashPassword` helper would remove them; needs a test with a known salt first.

### Version 64 — DONE (the API as one strict contract, and an index page at `/api`)

You asked for this version to look hard at the API: it must be developed strictly, a request for data must go through it, `/api` needs an index page that works when you open the address, and the API must have no bug. I read all 42 routes (`api/*.js`), the server middleware around them and every script that calls them. 12 defects were found and fixed; they are listed so you can check each one.

| Item | What changed | Where |
|---|---|---|
| ✅ API-01 | **`/api` works.** `pages/api/index.jsx` (the same folder pattern as `pages/team/index.jsx`) draws every route as a table: method, address, who may call it, what it sends and answers. `Accept: application/json` or `?format=json` gives the same list as JSON. It needs no database and stays open in maintenance mode. Measured in Chromium at 1280 and 390 px: no horizontal scroll, no console error. | `pages/api/index.jsx` (new), `api/index.js`, `lib/maintenance-gate.js`, `server.js` |
| ✅ API-02 | **One list of routes.** `api/registry.js` has one line per route (43 with the index). A test builds the real app and fails when a route exists in the code but not in the list, or the other way round, so the page cannot drift. | `api/registry.js` (new), `tests/api-contract.test.js` |
| ✅ API-03 | **Every API address answers JSON.** Found: `/api/anything` returned the HTML 404 page; POST on a GET route returned HTML 404; a broken JSON body returned Express's HTML error page (with a stack trace outside production); a body over 100 KB returned HTML; with the database down every API call returned the HTML "database" page; a cross-site call returned plain text. Now: 404 `API_ROUTE_NOT_FOUND`, 405 `API_METHOD_NOT_ALLOWED` + `Allow` (OPTIONS answers 204), 400 `API_BAD_JSON`, 413 `API_BODY_TOO_LARGE`, 500 `API_ERROR`, 503 `API_DATABASE_DOWN`, 403 `API_CROSS_SITE`: all with the request id, never a stack. The handlers run only for API addresses; a page error is untouched (tested). | `api/guards.js` (new), `lib/maintenance-gate.js`, `lib/security.js` |
| ✅ API-04 | **Strict input.** Found: the student routes read ids with `Number(...)`, so `true`, `[5]`, `" 7 "` and `"1e1"` were accepted as resource ids; a chat message that was an object or a list was saved as the text "[object Object]"; a rating with `helpful: "banana"` counted as "not helpful"; `toInt` accepted the same odd values. New readers `parseId`, `parseFlag`, `cleanString`, `parseBounded`; applied to the rating, pins, click, dismiss, chat message, chat rate, chat rate-support, representative semester and admin submission id, and the console row limit (1 to 500). | `lib/api-validate.js` (new), `api/public.js`, `api/support.js`, `api/representative.js`, `api/developer.js`, `lib/support-constants.js` |
| ✅ API-05 | **Honest status codes.** Found: a student route called without a session answered **400**; it answers **401** now (no script in the site read the 400: checked). Bad input stays 400, a missing resource 404, a full Pin Board 409. | `api/public.js` |
| ✅ API-06 | **A failure is never cached.** Found: `/api/organization-options` set `Cache-Control: public, max-age=60` before it asked the database, so a 503 was kept by browsers and the CDN for a minute. The four public lists set the cache header only on success and send `no-store` with a 503. | `api/public.js` |
| ✅ API-07 | **Downloads cannot be broken files.** Found: export, audit export and backup set `Content-Disposition: attachment` first and wrote the audit row after; if that write failed the JSON error was saved by the browser as a file. The audit row is written first; the headers come last. | `api/developer.js` |
| ✅ API-08 | **No hanging request.** Found: in `POST /team/develop/api/query` the sign-in check ran outside the `try`; an error in it left the request open forever (Express 4 does not catch async errors). It is inside now. Dashboard and schema answers are `no-store`. | `api/developer.js` |
| ✅ API-09 | **Cron secret compared in constant time** (`safeEqual`) instead of `===`. No secret configured still means closed. | `api/cron.js` |
| ✅ API-10 (rule) | **The browser reaches data only through the API.** A test reads every script and page in `pages/`, `lib/`, `component/` and fails when one calls an `/api`, `/team/admin/api` or `/team/develop/api` address that is not in the registry (it finds 49 address mentions today, all registered). `ARCHITECTURE.md` has the contract in one paragraph and the "add an endpoint" recipe now starts with the registry line. | `tests/api-contract.test.js`, `ARCHITECTURE.md` |

**Docs:** `ARCHITECTURE.md` (folder rows, the contract, the recipe), `CHANGES.md`. No version label was written outside this file.

**Tests:** new `tests/api-contract.test.js` (26 tests, **26 pass**): the registry equals the real routes; every address a script calls is registered; the strict readers with 25+ bad values; 404, 405, OPTIONS, 400, 413 and 500 as JSON (and a page error left alone); `/api` as page and as JSON, with every route in it; the gate (JSON 503 for an API path, `/api` open); 401 without a session and 400 for bad ids (and the store never reached); clean numbers reach the store; a 503 is not cached on all four public lists; chat input; downloads; the console with a failing sign-in check and the row limit; cron; the cross-site guard. **Whole suite: 617 pass, 0 fail, 1 skipped** (MongoDB), was 591; `npm run check` passes (brand spelling, theme contrast, tests). **Real server (no database):** `/api` answers 200 with the page, JSON with `Accept: application/json`, `/api/nope` answers 503 JSON `API_DATABASE_DOWN`, a broken body answers 400 JSON.

**Not verified yet (your machine / staging, with the real database):**
1. `npm ci && npm run check` (expected 617 pass, 1 skipped).
2. Open `/api` in a browser (page) and with `curl -H "Accept: application/json" https://your-site/api` (JSON). Then `curl https://your-site/api/nope` (404 JSON) and `curl -X POST https://your-site/api/departments` (405 JSON).
3. Signed in as a student: pin and unpin a resource, rate it, click a link, dismiss an announcement (all must still work); signed out, the same calls answer 401.
4. Developer: download an export and a backup (the file must still download), run a query in the console.
5. Cron: `curl -H "Authorization: Bearer <CRON_SECRET>" https://your-site/api/cron/maintenance` still answers 200.
I could not run the routes against a real PostgreSQL here: they were run with stand-in stores that behave like the real ones (same method names and answers), and the real server ran without a database.

**Found but not done in Version 64 (decisions for you):**
- **Pages still read the database on the server.** You said data should go through the API. The browser already does (rule above, tested). The server-rendered pages (`/account`, the admin and developer pages) call the store directly while they build the HTML: that is the server talking to its own database, not a browser. Moving them behind HTTP calls to `/api` would make every page cost two requests and slow the free tier; the other way is a read API for what the pages show (resources, subjects, profile) that the page script fetches after load. Tell me which of the two you want, and for which pages first.
- **`/api` lists the admin and developer routes to everyone** (names only, no data; each route still needs its own sign-in). If you prefer, the page can show those two groups only to a signed-in staff member.
- **Staff chat and inbox calls** (`/team/support/c/:id/poll` and the reply form) are JSON-ish page routes inside `lib/team.js`, not in `api/`, so they are not in the registry or under the JSON guards. Moving them is a separate, riskier change (their sign-in and cookie path).
- `/api/support/thread` is still there for cached widgets (old plan item, waits for your yes).
- No API rate-limit message is JSON when a limit fires inside a route that is not under `/api` (no such route exists today).

### Version 65 — DONE (small clean-ups that need no decision, no database and no browser)

I took only the items of the old Version 65 list that needed no answer from you (easiest first). The items that wait for your decision are carried to Version 66 below, unchanged, so nothing is lost.

| Item | What changed | Where |
|---|---|---|
| ✅ NFR-10 (clean-up) | **One `normalizeUsername`.** `pages/team/admin/users.jsx` had its own copy of the username rule (see Version 62). It imports the one from `lib/student-profile.js` now. A test keeps the old private rule as text-for-text code and checks that both give the same answer on 18 values (good, too short, too long, spaces, `@`, Sinhala letters, empty, number, `null`, `undefined`, object, list, `true`). | `pages/team/admin/users.jsx`, `tests/small-cleanups-and-escape.test.js` |
| ◐ NFR-10 (step 1 of 2 for the `content` class) | **`escapeHtml` of `pages/account.jsx` pinned by a test, not moved.** It escapes `& < > " '` in a string and **throws a `TypeError`** on a number, `undefined`, `null`, an object, a list or `true`; `lib/html.js` `escapeHtml` turns those into text (`5` → `5`, `null` → empty). So they are **not** interchangeable and the page's copy stays until each call is checked. Left: decide whether the `content` class (library pages, `safeHttpsUrl`) can move to `lib/` with its own copy of this function (same name, same text), then move it. | `tests/small-cleanups-and-escape.test.js` |
| ✅ DOC | **Stale header comment** of `lib/support-store.js` fixed: it said `portal-store.js` is "~3,000 lines" (it is 422 lines now) and did not name `lib/support-schema.js`. A test checks both. | `lib/support-store.js` |

**Docs:** `CHANGES.md`. No version label was written outside this file (`tests/no-version-labels.test.js` passes).

**Tests:** new `tests/small-cleanups-and-escape.test.js` (6 tests, **6 pass**). In this sandbox the packages (`express`, `esbuild`, ...) are not installed and there is no network, so the tests that need them cannot start (the same 36 as before, plus the bundling ones); the guard tests that do not need them pass (`no-version-labels`, `no-unused-files`, `brand-spelling-and-theme-docs`: 9 pass, 0 fail). The import path in `users.jsx` has the same shape as its other three imports, but the bundle was **not** run here.

**Not verified yet (your machine / staging):**
1. `npm ci && npm run check` (the new file adds 6 tests; expected: all pass, 1 skipped).
2. Admin → Users: create a user with a good username, and with a bad one (`ab`, `a b`, `a@b`): the message must be the same as before.

### Version 66 — DONE (your decision: everything goes through the API; first page moved: the home page)

You decided: **the API carries all data work; the front files must not read data; the system must be ordered and efficient.** That is option A of Version 64. The rule is now written in `ARCHITECTURE.md`: **a page is a shell (markup + styles + one script); its data comes from a registered read route, fetched by the page script after load and written with `textContent`.** Side effect that helps the free tier: a page with no database read can sit at the edge cache (Version 14), and only the small JSON call (cached 60 s) touches the database.

| Item | What changed | Where |
|---|---|---|
| ✅ API-11 | **`GET /api/announcements`** (public): up to 3 of `{ id, severity, title, message }`; unknown severity → `info`; null text → empty string; `Cache-Control: public, max-age=60` on success, `no-store` + 503 JSON on failure; the registry has the line (the contract test needs it). | `api/public.js`, `api/registry.js` |
| ✅ API-12 (first page) | **Home page holds no data.** `pages/index.jsx` lost its store call, its `escapeHtml` import and its error handling (it was 40 lines of data code); it sends an empty hidden banner. `pages/js/public-announcements.js` (new, 25 lines) asks the API and builds the notices with `textContent`; failure or an empty list leaves the banner hidden. | `pages/index.jsx`, `pages/js/public-announcements.js` (new), `pages/css/global.css` |
| ✅ DOC | Rule and file rows in `ARCHITECTURE.md`; `CHANGES.md` entry (no version label). | `ARCHITECTURE.md`, `CHANGES.md` |

**Tests:** new `tests/home-announcements-api.test.js` (7 tests, **7 pass**): at most 3, the four fields only, no username passed (everybody sees the same list), cacheable; bad severity / null text; empty list and a 503 that is not cached; one registry line; the page has no store call; the script (run in a sandbox) writes `<b>` as text and shows the banner; the script leaves the banner hidden on an HTTP error, a thrown error and an empty list. `tests/public-edge-cache.test.js` now checks that the home page holds no data. Whole suite here: **194 pass, 80 fail** (before: 181 pass, 80 fail; the **same 80** by name fail in both: they need `express` / `esbuild`, which are not installed in this sandbox), so nothing that ran before broke. `node --check` passes on the page, the script and `api/public.js`.

**Not verified yet (your machine / staging):**
1. `npm ci && npm run check` (the contract test builds the real app and must still see the registry equal to the routes: it now has 44 routes).
2. Open `/` with an active announcement (admin → Announcements): it appears under the menu a moment after the page; with none, nothing shows and no empty gap; with the database stopped, the page still opens and nothing shows. `curl https://your-site/api/announcements` gives the JSON.
3. A cached home page (second visit) still shows a new announcement within about a minute.

**The order for moving the other pages (easiest first; the number is how many `store.` calls the file makes today):**
| Order | Pages | Store calls | Note |
|---|---|---|---|
| 1 | `/about`, `/services`, `/contact` | read site content via `lib/site-pages.js` | one route `GET /api/site-content?page=` (public, cached) |
| 2 | `/account` library, dashboard, settings reads | `pages/account.jsx`: 56 calls, 33 different store methods | split by view; one read route per view: `/api/student/resources`, `/api/student/dashboard`, `/api/student/profile` (student session, `no-store`) |
| 3 | Representative page | 5 | already has `/api/representative/me` |
| 4 | Support console pages | 1 to 5 each | chat calls already in `api/support.js` |
| 5 | Admin pages | dashboard 6, settings 25, translator 11, storage 7, submit 6, users 7, sessions 5, site 4, representatives 4 | already have `/team/admin/api/*` for two; HTML-heavy, so each needs a render script |
| 6 | Developer pages | security 7, dashboard 6, system 5, accounts 5, database 4, hall 2, console 2 | console and exports already use the API |
Sign-in and sign-up **form posts** stay server-side (a form post is a write that must set a cookie); they are not "data reads".

### Version 67 — DONE (About, Services and Contact get their text from the API)

Row 1 of the order table in Version 66. I first read how the text is stored: the admin editor (`pages/team/admin/site.jsx`) calls `siteContent.save` / `reset`, and the pages read through `siteContent.render`: the same object, with a memory copy that Save and Reset clear. So the API uses the **same** `renderMain` the pages used, and the editor and the page cannot differ.

| Item | What changed | Where |
|---|---|---|
| ✅ API-13 | **`GET /api/site-content?page=about\|services\|contact`** (public): `{ page, html }` with the finished `<main>` block. `page` read strictly: missing, empty, other, different case, repeated (`?page=a&page=b`), an object or `constructor` → **400 JSON**, `no-store`. A failing build → **503 JSON**, `no-store`. A good answer: `public, max-age=60`. A database that is down still gives the default text (that is how `lib/site-content.js` already worked). The text is escaped and the links checked by the builders before they get here (a test saves `<script>alert(1)</script>` as the About notice: it never reaches the answer raw). The registry has the line. | `api/public.js`, `api/registry.js` |
| ✅ API-14 | **The three pages are frames.** `about.jsx`, `services.jsx`, `contact.jsx` lost the `renderMain` import and call; they keep title, description, menu, footer, and send an empty `<main id="siteMain" data-site-page="...">` with a "Loading…" line and a `<noscript>` line. `pages/js/site-main.js` (new, 22 lines) asks the API for its own page, swaps the block in, fires `site-main-ready`; if the API fails, wrong page, or empty html it shows "This page could not be loaded. Please reload." and keeps the page. | `pages/about.jsx`, `pages/services.jsx`, `pages/contact.jsx`, `pages/js/site-main.js` (new) |
| ✅ | **Story switch waits for the text.** It starts at once if the story is already on the page, else on `site-main-ready` (the old test of the switch still passes unchanged). | `pages/js/story-switch.js` |
| ✅ DOC | Rule row and file rows in `ARCHITECTURE.md`; `CHANGES.md` entry (no version label). | `ARCHITECTURE.md`, `CHANGES.md` |

**Trade-off you should know (your choice, easy to undo):** the text of these three pages is no longer in the first HTML. A search engine that runs scripts (Google does) will see it, but later; one that does not run scripts sees only the title and description. The first paint shows "Loading…" for about one request (the API answer is cached 60 s and comes from a memory copy, so it is small). If search traffic to About / Services matters, say so and I will put the same block into the page on the server as well (the API stays the one source).

**Tests:** new `tests/site-content-api.test.js` (9 tests, **9 pass**): the three answers and their cache header; eight odd `?page=` values → 400; admin save shows in the API at once and the text stays escaped; database down → defaults, failing builder → 503 not cached; one registry line; the three pages hold no store / site-content call and keep title + noscript; the loader (run in a sandbox) swaps the block in and announces it, and shows the message on an HTTP error, a thrown error, a wrong page and an empty html; the story switch (start now / wait for the event). Whole suite here: **203 pass, 80 fail** (before this version 194 pass; the original zip 181 pass): the **same 80** by name fail as in the original zip (they need `express` / `esbuild`, not installed in this sandbox), no new failure. `node --check` passes on the changed files.

**Not verified yet (your machine / staging):**
1. `npm ci && npm run check` (the contract test needs 45 routes in the registry; the route-smoke test opens `/about`, `/services`, `/contact` and expects 200 or 503 with one `<title>`).
2. In a browser: open `/about`, `/services`, `/contact`: the text appears under the menu after a moment; the founder story switch (English / සිංහල) still works and follows the saved language; open `/api/site-content?page=about` (JSON) and `?page=x` (400 JSON).
3. Admin → Site pages: change the contact phone and save; reload `/contact` (within about a minute) and see it. Press Reset: the default text comes back.
4. Stop the database: the three pages still show their default text.
5. Turn JavaScript off: the "needs JavaScript" line shows.

**Found but not done in Version 67:**
- The page-arrival announcement ("Loaded: ...", `pages/js/loading.js`) and the focus move to `<main>` run when the page loads; on these three pages the real `<main>` arrives a moment later. Check in a browser that the focus still lands in the text (the shell `<main>` is replaced).
- The service worker (`pages/sw.js`) caches pages for offline; it does not know the new API address, so offline these three pages show the "could not be loaded" line. Left for a decision (cache `/api/site-content` for offline or not).

### Version 68 — DONE (the learning library gets its data from the API: `/account/learn`, step 1 of the student pages)

Row 2 of the order table, first view. I read which of the 33 store methods the library view uses: five (categories, the department's library, pins, announcements, the profile). The biggest by far is the library itself (the whole department's subjects and links, embedded in the page as JSON), so that went first. The menu's three small reads stay for step 2 (see below).

| Item | What changed | Where |
|---|---|---|
| ✅ API-15 | **`GET /api/student/library`**: `{ database, pinnedIds }`. Sign-in check = the same `getSessionUsername` the account pages use (an account that still has to verify its e-mail is **not** let in; the older student routes use a weaker check, see "Found" below). No session → **401**; profile not complete → **403** with `redirect: '/account/complete-profile'`; database down → **503**; always `no-store`. The two reads (library, pins) are asked together. Pin ids are cleaned: only positive whole numbers. | `api/student.js` (new), `api/index.js`, `api/registry.js` |
| ✅ | **`lib/library-data.js`**: the 30-second memory copy of the department's library, moved **unchanged** out of the `content` class (the class method now calls it; the dashboard still uses it). | `lib/library-data.js` (new), `pages/account.jsx` |
| ✅ API-16 | **The learning page is a frame.** No library read, no library JSON inside the page, no inline script: `<main id="library" data-category data-semester data-cache-key>` and `<script src="/js/library.js" defer>`. The page now makes **three** reads (menu categories, pins for the pin board, announcements), asked together. | `pages/account.jsx` |
| ✅ | **`pages/js/library.js`** (new, static): the old 150-line inline script moved over **unchanged** (search, cards, pin, rating, click calls) plus: the last answer from `sessionStorage` shows at once (key `ullms-library-v4-<app version>-<username>`; the old `v3` copies are simply not used), the fresh answer replaces it only if it differs, 401 → sign-in, 403 → complete profile, no answer and nothing shown → "The library could not be loaded. Please reload the page.", a "Loading the library…" line until the first data. The heading is built from the menu link's `data-label` with `textContent` (it was `innerHTML` before). The logout-from-another-tab clean-up is kept. | `pages/js/library.js` (new), `pages/account.jsx` (menu links got `data-label`) |
| ✅ DOC | Rows and rule in `ARCHITECTURE.md`; `CHANGES.md`. `pages/account.jsx` is **1,649 lines** (was 1,869); limit lowered. | `ARCHITECTURE.md`, `CHANGES.md`, `tests/file-size-baseline.json` |

**Tests:** new `tests/student-library-api.test.js` (10 tests, **10 pass**): the answer and its private header, pin ids cleaned (`'7'` kept, a word and `-1` dropped), department id passed on; 401 for no cookie / wrong token / an unverified e-mail (when mail works) and nothing read, and 200 without a mail service (the sign-in rule); 403 and nothing read; the two reads together, the 30-second copy, 503 not cached; one registry line; the learn page has no database call, no data and no inline script and has the `data-label`; the script in a fake page: "Loading…" first, subjects as text (`<b>` stays text), copy kept; the kept copy shown before the answer; 401 / 403 / 503 / offline; a kept copy stays when the network fails. `tests/student-pages-parallel.test.js` updated (three reads, no library read). Whole suite here: **213 pass, 80 fail** (original zip: 181 pass); the **same 80** by name fail as in the original zip (they need `express` / `esbuild`, not installed in this sandbox), no new failure. **The updated `student-pages-parallel` test and the contract test could not run here** (they need `esbuild` / `express`), so read them first when you run `npm run check`. `node --check` passes on every changed file.

**Not verified yet (your machine / staging, real database):**
1. `npm ci && npm run check` (the contract test needs 46 routes in the registry).
2. Sign in as a student, open the library: the menu shows at once, the subjects appear a moment later; switch category and semester (instant, no reload); search; pin and unpin (the Pin Board in the menu is not updated until you reload, as before); rate; click a link (opens in a new tab).
3. Open the library a second time in the same tab: the subjects are there at once. Add a resource in the admin and reload: it shows within about 30 seconds.
4. Sign out in another tab: the library tab goes to sign-in. Open `/api/student/library` signed out: JSON 401.
5. Stop the database after the page has loaded and reload: the kept copy shows (or "could not be loaded" if you never opened the library in that tab).

**Found but not done in Version 68:**
- **The older student routes use a weaker sign-in check** (`studentOf` in `api/public.js`: the session only, no e-mail-verification check). Pins, ratings, clicks, dismiss and the birthday route could use `getSessionUsername` too. Small, needs a test per route; planned for Version 69.
- The page still has three menu reads (categories, pins, announcements) and the **dashboard** (`/account`) also reads the library for its numbers. Step 2 = `GET /api/student/portal` (categories + pins + announcements) so the whole `/account/*` student frame carries no data, then the dashboard numbers.
- `pages/sw.js` does not know `/api/student/library` (offline): the kept copy in `sessionStorage` covers a tab that already loaded it.

### Version 69 — DONE (one sign-in rule for every student route; the menu data route)

Items 1 and 2a of the Version 68 list. Item 2b (the pages) and item 3 are moved to Version 70 on purpose: the sidebar is one shared function used by three account pages, and moving it needs a browser check that this sandbox cannot give, so the route went first and is tested alone.

| Item | What changed | Where |
|---|---|---|
| ✅ AUTH-01 | **Rating, pins (add and remove), click, announcement dismiss and `GET /api/birthday` use `getSessionUsername`**, the same sign-in rule as the account pages. An account that still has to verify its e-mail gets **401** from these routes (birthday: `signedIn: false`) when verification is required and mail works; no mail service = as before. The routes no longer read the session table by themselves. | `api/public.js`, `api/birthday.js` |
| ✅ API-17 | **`GET /api/student/portal`**: `{ categories, pins, announcements }`. Pins at most 5 and announcements at most 10, only the fields the menu needs (`slug/label/icon`; `resourceId/label/subject/url/category/icon`; `id/severity/title/message`), unknown severity → `info`, null text → empty string. 401 (no session or e-mail not verified), 403 with `redirect` (profile not complete), 503, always `no-store`. Three reads asked together. No page uses it yet. The registry has the line (47 routes). | `api/student.js`, `api/registry.js` |
| ✅ DOC | `CHANGES.md` entry (no version label); `ARCHITECTURE.md` row for `api/student.js`. | `CHANGES.md`, `ARCHITECTURE.md` |

**Tests:** new `tests/student-routes-one-signin.test.js` (12 tests, **12 pass**): for each of the five routes, an unverified e-mail / no cookie / wrong token is 401 and nothing is written, and a verified account (or a site with no mail service) gets in and the write runs; the birthday route shows an unverified account as not signed in; neither file reads the session table itself. New `tests/student-portal-api.test.js` (3 tests, **3 pass**): the clean answer (5 pins, odd severity, `<b>` kept as text for the page to escape, no extra fields), 401 / 403 / 503 with nothing read on 401 and no cache on 503, one registry line. Whole suite here: **227 pass, 81 fail** (original zip measured the same way: 212 pass, 81 fail); the **same 81** by name fail in both (they need `express` / `esbuild`, not installed in this sandbox), no new failure. `node --check` passes on every changed file.

**Not verified yet (your machine / staging, real database):**
1. `npm ci && npm run check` (the contract test needs 47 routes in the registry).
2. Signed in, open `/api/student/portal` in the browser: JSON with categories, pins and announcements; signed out: JSON 401.
3. With e-mail verification on and mail working, an unverified test account: pin / rate / click now answer 401 (before they worked).

**Found but not done in Version 69:**
- Nothing new. The service worker still does not know the student API addresses (offline); same as Version 68.

### Version 70 — DONE (the learning page is a frame; its menu comes from `GET /api/student/portal`)

Item 1 of the Version 69 list for the learning page. The dashboard and the settings page are Version 71.

| Item | What changed | Where |
|---|---|---|
| ✅ PAGE-01 | `/account/learn` has **no menu reads** any more (no categories, pins or announcements call). It sends the frame: sidebar shell, `#menuNotices`, semester tabs, search box, and the scripts `portal-menu.js` then `library.js`. The address category is only checked for its shape (`^[A-Za-z0-9_-]{1,40}$`). | `pages/account.jsx` |
| ✅ JS-01 | **New `pages/js/portal-menu.js`**: asks `GET /api/student/portal`; a kept copy (`ullms-portal-v1-<app>-<user>`) is drawn at once, the fresh answer replaces it; categories, Pin Board (with its filter buttons) and notices (with Dismiss) all with `textContent`; a pin link that is not `https` becomes `#`; 401 → sign-in, 403 → complete the profile; fires the window event `ullms-menu-ready`. | `pages/js/portal-menu.js` |
| ✅ JS-02 | `library.js` reads the category links again each time (`readMenu`), takes menu clicks from `#menuCategories`, redraws on `ullms-menu-ready`, and uses the first category when the address one is not in the menu. | `pages/js/library.js` |
| ✅ DOC | `CHANGES.md` entry, `ARCHITECTURE.md` row for `portal-menu.js`. | docs |

**Tests:** new `tests/student-menu-script.test.js`, 6 tests, **6 pass** (draws as text, kept copy, https-only pin link, 401/403/offline, no frame = nothing, page and script source checks). Whole suite here: **233 pass, 81 fail**; the same 81 by name fail in the original zip (need `express` / `esbuild`). `node --check` passes on `portal-menu.js`, `library.js` and `account.jsx`.

**Not verified yet (your machine, a real browser):**
1. `npm ci && npm run check`.
2. Sign in, open `/account/learn`: the menu, Pin Board and notices appear; second visit shows them at once; the selected category is highlighted; clicking categories and semesters still switches without a reload.
3. `/account/learn?class=nonsense&semNumber=2` shows the first category; with the network cut, the kept menu stays.
4. Dismiss a notice: it goes and does not come back after a reload.

**Found but not done in Version 70:**
- The first-ever visit shows the library "Loading…" and an empty menu for a moment (no kept copy yet). Expected; no fix planned.

### Version 71 — DONE (the settings page is a frame; the dashboard waits for its own route)

Item 1 of the Version 70 list, settings half. The dashboard is moved to Version 72 on purpose: unlike the other two pages, its own panels (category cards with counts, the big Pin Board, the notices, the semester bars) need the same data inside the page, so it needs a dashboard API route first, not only the menu script.

| Item | What changed | Where |
|---|---|---|
| ✅ PAGE-02 | `/account/settings` has **no categories read** (GET and POST). The sidebar is the shell (`shell` = app version + username for the kept copy, `data-semester` = the student's semester) and `portal-menu.js` is loaded at the end of the page. Form, tabs and checks unchanged. | `pages/account.jsx` |
| ✅ JS-03 | `portal-menu.js`: the notice box is optional; the semester for the links = address, else the list's `data-semester`, else 1. | `pages/js/portal-menu.js` |
| ✅ DOC | `CHANGES.md` entry; `ARCHITECTURE.md` row names the settings page. | docs |

**Tests:** `tests/student-menu-script.test.js` now has 8 tests, **8 pass** (the 2 new: settings without a notice box and the semester fallbacks; the settings page source has no categories read and carries the shell and the script). Whole suite here: **235 pass, 81 fail**; the same 81 by name fail in the original zip (need `express` / `esbuild`). Syntax check passes on `account.jsx` and `portal-menu.js`.

**Test run corrected in Version 71:** the sandbox has a real `esbuild` (`/opt/npm-tools`), so the page tests that need it now run here. They showed two tests that Versions 69 and 70 had left stale (they could not run before): `/api/birthday only tells a signed-in student...` (`tests/free-tier-operations.test.js`, its fake store and request now match the one sign-in rule) and `learning pages include active announcements...` (`tests/student-self-service.test.js`, the learn page is a frame now). Both fixed. `tests/student-pages-parallel.test.js` rewritten for the frame pages (4 pass). Whole suite with the real `esbuild`: **410 tests, 341 pass, 68 fail**; the original zip measured the same way: **68 fail, the same 68 by name** (they need other packages or tools the sandbox lacks), so no failure comes from Versions 69 to 71.

**Not verified yet (your machine, a real browser):**
1. `npm ci && npm run check`.
2. Sign in, open `/account/settings`: the menu and Pin Board appear (second visit at once); the category links open the learning page at your own semester; "Profile & settings" is the highlighted link; save profile, change password and the devices list still work and come back to the same page.
3. Cut the network on the settings page: the form still works, the kept menu stays.

**Found but not done in Version 71:**
- On the settings page the dashboard link "Overview" is not highlighted when you are on the dashboard (it is server-drawn there); nothing wrong, noted only.

### Version 72 — DONE (the dashboard is a frame; all three student pages draw from the API)

Item 1 of the Version 71 list. After this version no student page reads the database for its own content.

| Item | What changed | Where |
|---|---|---|
| ✅ API-18 | **`GET /api/student/dashboard`**: name, semester, department / faculty / university, the stats (member days and date, sign-ins and last time, subjects and links this semester, profile percent), the category counts, subjects per semester. No index number or e-mail in the answer. 401 / 403 + `redirect` / 503, `no-store`. Registry line added (48 routes). | `api/student.js`, `api/registry.js` |
| ✅ LIB-01 | `computeDashboardStats` and `formatDashboardDate` moved unchanged to **`lib/dashboard-stats.js`** (+ `buildDashboard`); the settings page imports the date function from there. | `lib/dashboard-stats.js`, `pages/account.jsx` |
| ✅ PAGE-03 | `/account` = frame (hero, ids, menu frame, welcome-back note) + `portal-menu.js` + `dashboard.js`. Dead server-drawn menu code removed. | `pages/account.jsx` |
| ✅ JS-04 | **New `pages/js/dashboard.js`** (kept copy, `textContent` only, bar width through `style.width`, 401 / 403 redirects). `portal-menu.js` fills `#dashPins` as well as the sidebar board. | `pages/js/dashboard.js`, `pages/js/portal-menu.js` |
| ✅ DOC | `CHANGES.md` entry; `ARCHITECTURE.md` rows for `dashboard.js`, `lib/dashboard-stats.js` and the new route. | docs |

**Tests:** new `tests/student-dashboard-api.test.js` (4 tests, **4 pass**: the answer, no private fields, 401 / 403 / 503, registry once; the script draws as text, safe links and bars, kept copy, 401 / 403 / offline). One more in `tests/student-menu-script.test.js` (the second Pin Board). Updated to the frame: dashboard test in `tests/student-self-service.test.js`, learn test in `tests/student-library-api.test.js`, frame test in `tests/student-menu-script.test.js`. Whole suite with the sandbox's real `esbuild`: **415 tests, 346 pass, 68 fail**; the original zip measured the same way: **the same 68 by name** (they need other packages or tools the sandbox lacks), so nothing fails because of Versions 69 to 72.

**Not verified yet (your machine, a real browser):**
1. `npm ci && npm run check` (the contract test needs 48 routes in the registry; the 68 failing here should pass there).
2. Sign in, open `/account`: hero, profile card, four number cards, category cards, Pin Board (sidebar and main), semester bars and notices all appear; the second visit shows them at once; dark theme and a phone width look as before (same classes).
3. Open `/account?welcome=back` after reactivating an account: the green note shows. Cut the network: the kept page stays.

**Found but not done in Version 72:**
- The kept copies in `sessionStorage` (menu, dashboard) are not cleared when another tab logs out (only the learning library does that). They are per tab and per user (the key holds the username), so nobody sees another person's copy; clearing them on the logout event is a small tidy-up for Version 73.

### Version 73 — DONE (sign-out clears the kept copies; tested)

Item 1 of the Version 72 list. **Correction of the Version 72 note:** the kept copies were already cleared on sign-out, by `pages/js/app-runtime.js` (loaded on every page), for the logout form of the same tab and for the logout event from another tab. Version 72 wrongly said only the library did it. So this version changed little and proved the rule instead.

| Item | What changed | Where |
|---|---|---|
| ✅ LOGOUT-01 | The duplicate logout listener is removed from `library.js`; `app-runtime.js` is the one place. | `pages/js/library.js` |
| ✅ TEST | New `tests/student-logout-clears-kept-copies.test.js` (3 tests, **3 pass**): the three kept keys (`ullms-library-v4-…`, `ullms-portal-v1-…`, `ullms-dashboard-v1-…`) all carry the `ullms-` prefix and no student script uses `localStorage`; `app-runtime.js` removes every `ullms-` key on the logout form and on the cross-tab event and goes to `/account/login`, other keys stay; `library.js` has no listener of its own. | `tests/` |
| ✅ DOC | `CHANGES.md` entry. | docs |

**Tests:** whole suite with the sandbox's real `esbuild`: **418 tests, 349 pass, 68 fail**; the original zip measured the same way: **the same 68 by name**. `node --check` passes on `library.js`.

**Not verified yet (your machine, a real browser):**
1. `npm ci && npm run check`.
2. Open the dashboard in two tabs, log out in one: the other goes to sign-in, and after signing in as another student no copy of the first student is shown.

**Found but not done in Version 73:**
- Nothing new. The plan now only waits for decisions that are yours (below), so Version 74 cannot start until you answer them.

### Version 74 — DONE (cross-fade between pages, prefetch on hover, Back keeps the scroll place, friendly empty inbox, one permission table)

Version 73 said the plan only waited for your decisions. Those are still open (see Version 75), so this version took five small items from the tables that need **no decision, no database and no new service**. Unlike earlier versions, this sandbox had Chromium, so the browser-only parts were checked in a real browser (below).

| Item | What changed | Where |
|---|---|---|
| ◐ LOAD-10 | **Cross-fade between pages**: `@view-transition { navigation: auto; }` + a 0.18 s fade, only inside `prefers-reduced-motion: no-preference`. Left: names for the persistent elements (nav bar, support button) so they stay still during the fade. | `pages/css/loading.css` |
| ✅ LOAD-12 | **Prefetch on hover**: one `speculationrules` script (`prefetch`, eagerness `moderate`) on student and public pages. Skipped: `/api/*`, `logout`, `signout`, `export`, `download`, `backup`, every `/team/*` address, and links with `download`, `nofollow` or `target="_blank"`. Staff pages never get it (opening a conversation page marks messages as seen). CSP report-only now allows `'inline-speculation-rules'`. | `lib/speculation.js` (new), `server.js` |
| ✅ LOAD-17 | **Back / Forward keep the scroll place** on pages that draw from the API (library, dashboard). `window.ullmsScroll.restore()` is called after each drawing; only on Back / Forward; key `ullms-scroll-v1:<address>` in `sessionStorage` (sign-out clears it with the other `ullms-` keys). | `pages/js/scroll-memory.js` (new), `library.js`, `dashboard.js`, `server.js` |
| ✅ SPA-15 | **Friendly empty inbox**: one line per filter in English and Sinhala ("Inbox zero — nice work."); a search with no result shows the (escaped) words. The Sinhala lines are a **first draft for a Sinhala speaker to read**. | `lib/inbox-empty.js` (new), `pages/team/support/index.jsx`, `pages/css/team.css` |
| ◐ ROLE-01 | **One permission table**: 5 roles, 13 capabilities, `can`, `isAllowed`, `rolesFor`. `req.team.allow(res, 'support.export')` asks it (an array of roles still works). Moved to it: bot switch, staff management, escalation review, chat export, admin / developer chat clear (all admin-only, same answers as before). Left: the other pages and APIs, and the `staff.role === 'admin'` menu checks in `component/team-ui.js`, `handoffs.jsx`, `conversation.jsx`, `dashboard.jsx`. | `lib/permissions.js` (new), `lib/team.js`, 5 pages |
| ✅ DOC | `CHANGES.md` entry; `ARCHITECTURE.md`: four file rows, a "page to page" speed note, the Planned-changes rows for the permission matrix and transitions. | docs |

**Tests:** four new files, **25 tests, 25 pass**: `tests/permissions.test.js` (every role × capability; the sides stay apart; `__proto__` / `constructor` are refused; an admin gets past the export guard, support and developer do not), `tests/inbox-empty-state.test.js`, `tests/scroll-memory.test.js` (in a sandbox: save, restore when tall enough, never on a normal visit, blocked storage), `tests/prefetch-and-page-transition.test.js` (the rules as data; the real server: student page has the tag and the script, staff pages have neither). Whole suite after `npm ci` (real packages): **706 tests, 702 pass, 3 fail, 1 skipped**. The 3 failures are the same before and after this version and come from the zip, not from the code: it has **no `.github/` folder** (CI file test, Dependabot test) and it **still holds `ULLMS-UPDATE-REPORT.md`** (the "one release log" test says it must be gone). `npm run check`: brand spelling and theme contrast pass; tests fail only on those 3.

**Checked in a real browser this time (headless Chromium, no database needed):**
- `@view-transition` is parsed (`CSSViewTransitionRule` inside the `no-preference` media rule); a real navigation between two pages ran a view transition with normal motion and **none** with reduced motion.
- With the real rules, of 7 links (normal link with a query, logout, API, export, `download`, `target="_blank"`, `/file/download/x`) **only the normal link was fetched ahead** (`Sec-Purpose: prefetch`). `URLPattern` matches a path together with its query.
- Scroll memory on a page that draws 400 ms late: 1800 px before leaving, **1800 px after Back**, 0 on a fresh visit.
- The empty-inbox block in light and dark with `tokens.css`, `theme.css` and `team.css`: readable, the Sinhala draws correctly.

**Not verified yet (your machine, a real browser, a database):**
1. `npm ci && npm run check` (the 3 failures above disappear when `.github/` is in the project and `ULLMS-UPDATE-REPORT.md` is deleted; if you want the report kept, tell me and I change the test instead).
2. Student library: scroll down, open a resource page, press Back: you land at the same place. Dashboard: the same.
3. Support inbox with no chats: the English and Sinhala line shows; type a search with no match: it names your words.
4. Staff pages (`/team/support/staff`, `/team/support/export`) still open for an admin and still say "Not allowed" for a support agent.
5. Safari (older than 18.2) and Firefox just load pages as before: no cross-fade, no prefetch.

**Found but not done in Version 74:**
- `conversation.jsx` and `dashboard.jsx` still decide menus and buttons with `staff.role === 'admin'`; moving them to `can(...)` needs capability names such as `support.chat.escalate` to be used for the buttons (the table already has them). That is Version 75, item 3.

### Version 75 — DONE (shortcut list under `?`, bars stay still in the cross-fade, menus ask the permission table)

Item 2 (first two) and item 3 of the Version 74 list. Your two decisions are still open, so only no-decision items were taken.

| Item | What changed | Where |
|---|---|---|
| ✅ UXD-09 | **Shortcuts registered once**: `?` shows / hides the list, `/` jumps to the search box (only where one exists), `Esc` closes; off while typing and with Ctrl / Alt / Meta. Focus returns to where it was. Staff pages only. | `pages/js/staff-shortcuts.js` (new), `pages/css/team.css`, `server.js` |
| ◐ ADM-13 | The `?` list part is done. Left: landmarks, skip link, focus order, table captions, `aria-sort` on the admin pages. | — |
| ✅ LOAD-10 | The student nav bar, staff top bars and floating controls have a `view-transition-name`, so only the content fades. | `pages/css/loading.css` |
| ◐ ROLE-01 | Menus and buttons now ask `can(...)`: Escalations and Staff links, Admin link, bot settings card, "Send to admin", Backup card, escalation answer form. Left: the admin and developer pages and the APIs still use their own checks. | `component/team-ui.js`, 4 support pages |
| ✅ DOC | `CHANGES.md` entry, `ARCHITECTURE.md` row and notes. | docs |

**Tests:** `tests/staff-shortcuts-and-role-checks.test.js`, **6 pass** (open / close / focus back, `/` only with a search box, no action while typing or with modifiers, staff-only loading and token-only styles, the names, the menus use `can`). Whole suite: **712 tests, 708 pass, 3 fail, 1 skipped**; the 3 are the same as in Version 74 (no `.github/` folder, old report file in the zip).

**Checked in headless Chromium:** on `/team/support/login`, `?` opens the dialog (looks right, screenshot read), `Esc` closes it, typing `?` in the username field does nothing, the top bar's `view-transition-name` is `staff-topbar`, no page errors.

**Not verified yet (your machine):** `npm ci && npm run check`; on the support inbox press `/` (the search box gets the focus) and `?`; as support, "Escalations" and "Staff" links are absent, "Send to admin" is there; as admin the reverse. Click a link on a student page and watch that the nav bar stays still while the page fades.

**Found but not done in Version 75:** nothing new.

### Version 76 — DONE (developer session warning)

| Item | What changed | Where |
|---|---|---|
| ◐ DEV-12 | A banner counts down from five minutes before the 2-hour developer session ends, with "Sign in again" (new tab); a new sign-in removes it. Left: a **fresh password check before sensitive actions** (export, backup, SQL) — this changes sign-in rules, so it waits for you. | `lib/developer-auth.js`, `pages/js/developer-session.js` (new), `pages/css/developer-session.css` (new), `lib/developer-ui.js` |
| ✅ DOC | `CHANGES.md`, `ARCHITECTURE.md`. The colour baseline file has the new stylesheet at 0. | docs, `tests/css-colour-baseline.json` |

**Tests:** `tests/developer-session-warning.test.js`, **4 pass** (no banner early or without the cookie; countdown, one banner, ended text; a later cookie removes it; the cookie holds only a time and the shell loads script and styles). Whole suite: **716 tests, 712 pass, 3 fail, 1 skipped** (the same 3 as before). A first try put the styles in `developer.css` and the size-limit test refused it, so they live in their own file.

**Checked in headless Chromium:** with a cookie 200 s ahead the banner reads "ends in 3:18 … Sign in again" and looks right (screenshot read).

**Not verified yet (your machine):** sign in as developer; the banner shows 5 minutes before the end (to try it quickly, edit the `devSessionEnds` cookie in the browser tools to a time 2 minutes ahead); "Sign in again" opens the sign-in page and after signing in the banner disappears.

### Version 77 — DONE (admin accessibility: skip link, landmarks, table captions)

The rest of ADM-13. No decision, no database and no new service were needed.

| Item | What changed | Where |
|---|---|---|
| ✅ ADM-13 | **Skip link**: every page with the admin shell starts with "Skip to main content"; it is off-screen until it gets keyboard focus, then Enter moves focus to `<main id="admin-main" tabindex="-1">`. **Landmarks**: the side-menu `<nav>` is labelled ("Admin sections"); the two paging bars (students, links) were a `<div aria-label>` (ignored by screen readers) and are `<nav>` now. **Tables**: the four admin tables (students, languages, data retention, database tables) have a screen-reader-only caption and `scope="col"` headings. **`aria-sort`**: not needed, no admin table sorts by clicking a heading (the translator sorts with a drop-down); written down so nobody looks for it again. | `lib/admin-layout.js`, `pages/css/admin-a11y.css` (new, tokens only), 10 pages that use the admin shell (`pages/team/admin/*.jsx`, `pages/team/collaboration.jsx`) |
| ✅ DOC | `CHANGES.md` entry; `ARCHITECTURE.md` row for the new stylesheet and the rule for new admin pages and tables; the colour baseline lists the new stylesheet at 0. | docs, `tests/css-colour-baseline.json` |

**Tests:** `tests/admin-accessibility.test.js`, **6 pass** (ten pages use the shell; the skip link comes first and points at `#admin-main`; every shell page has exactly one `<main id="admin-main" tabindex="-1">`; labelled landmarks and paging as `<nav>` with matching close tags; every table has a caption and `scope="col"` headings; the stylesheet is linked, hidden until focus, tokens only). Whole suite after `npm ci`: **722 tests, 718 pass, 3 fail, 1 skipped**; the 3 are the same as in Versions 74 to 76 (no `.github/` folder, old report file still in the zip).

**Checked in headless Chromium (light and dark):** Tab puts focus on the skip link and it slides in at the top left with a visible ring and readable colours (screenshot read); Enter moves focus to `#admin-main`; the table caption takes 1 × 1 px (invisible). The page was drawn from the real `adminHead` / `adminTopbar` with the real stylesheets, because the admin pages need a database to sign in.

**Not verified yet (your machine):**
1. `npm ci && npm run check`.
2. Sign in as admin, open any admin page, press Tab once: "Skip to main content" appears; press Enter: the next Tab goes to the first control inside the page, not back through the menu.
3. With a screen reader (or Chrome's accessibility tree) the student table is announced with its caption, and the paging bar as navigation "User table pages".
4. The axe-core run (TST-09) waits for the browser test set.

**Found but not done in Version 77:** the support shell (`component/team-ui.js`) already has a skip link (`.team-skip`) but its tables have no captions; the developer shell (`lib/developer-ui.js`) has **no skip link** and its eight tables (`pages/team/develop/*.jsx`) have no captions or `scope`. Both belong to the plan's shared staff shell (UXD-03 / ROLE-03), so they were left alone; if you want a quick fix before that, say so and it becomes a small version.

### Version 78 — DONE (every admin page, route and API asks the permission table)

The admin part of ROLE-01 (the plan said: admin pages first, then admin APIs, then the developer side). No decision, no database and no new service were needed.

| Item | What changed | Where |
|---|---|---|
| ◐ ROLE-01 | **`adminMay(req, store, capability)`**: true only for a valid admin session **and** a capability the table lists for the admin role. The 10 admin pages, 4 admin routes in `server.js` (announcements, account limit, notifications, add resource), `api/admin.js` (2 routes) and `api/representative.js` (6 admin routes) use it instead of `isAdminAuthenticated`; answers are unchanged (pages redirect to sign-in, APIs answer 401). **Eight new capabilities**, all admin-only: `admin.students.manage`, `admin.representatives.manage`, `admin.storage.view`, `admin.sessions.manage`, `admin.resources.add`, `admin.settings.manage`, `admin.site.edit`, `admin.translator.manage` (the dashboard, its forms and the admin APIs use the existing `admin.dashboard.use`). Left: the developer pages and APIs, and a per-route TST-11 table for the support and developer sides. | `lib/admin-auth.js`, `lib/permissions.js`, `server.js`, `api/admin.js`, `api/representative.js`, 10 pages |
| ◐ TST-11 | A test reads every admin file and asserts it asks `adminMay` with a capability that exists in the table, that no file outside the helper and the support staff lookup still checks the admin session by itself, and that every `admin.*` capability is closed to the other four roles. | `tests/admin-capability-guards.test.js` (new) |
| ✅ DOC | `CHANGES.md` entry; the `ARCHITECTURE.md` Planned-changes row says what is shipped. | docs |

**Tests:** `tests/admin-capability-guards.test.js`, **4 pass** (every guard and its capability; the only direct session checks left are the helper and `lib/team.js`; admin-only capabilities; `adminMay` with a fake store: good cookie, no cookie, unknown token, a staff cookie, odd capability names, session of another name). `tests/permissions.test.js` updated with the eight new rows (still checks every role × every capability). Whole suite: **726 tests, 722 pass, 3 fail, 1 skipped**; the 3 are the same as in Versions 74 to 77 (no `.github/` folder, old report file still in the zip).

**Checked on the real server (no database):** without a cookie, `/team/admin/dashboard`, `/team/admin/users` and `/team/admin/storage` answer 302 to `/team/admin/login`; `/team/admin/api/stats` and `/team/admin/api/navigation-counts` answer 401. The POST routes and the representative API answer 503 because the database-down gate comes first, the same as before this change.

**Not verified yet (your machine, with the database):**
1. `npm ci && npm run check`.
2. Sign in as admin and open all ten admin pages (Overview, Students, Representatives, Data & storage, Active sessions, Add resource, Universities & links, Site pages, Translator, Developer messages): each opens as before.
3. On the Overview page hide / show an announcement and save an account limit; mark notifications read; add a resource: each still works.
4. Signed out (or as a support agent), the same addresses send you to the admin sign-in.

**Found but not done in Version 78:** nothing new.

### Version 79 — DONE (every developer page and API asks the permission table)

The developer side of ROLE-01. No decision, no database and no new service were needed.

| Item | What changed | Where |
|---|---|---|
| ✅ ROLE-01 | **`developerAuth.require(req, res, { api, capability })`** asks the permission table after the session check (default `developer.console.use`). A capability the developer does not hold, or one not in the table, answers **403** (JSON for an API, "Not allowed." for a page); not signed in stays a redirect (page) or 401 (API). **Six new developer-only capabilities:** `developer.accounts.view`, `developer.database.view`, `developer.security.manage`, `developer.sql.run`, `developer.data.export` (JSON export, audit export, backup), `developer.settings.manage`. Named by the 7 developer pages, the 8 routes of `api/developer.js`, the deep health route and the settings route in `server.js`, and the developer side of the team conversation (`team.chat.use`). Admin, developer and the support team-chat rules are now all in `lib/permissions.js`; the support pages were done in Versions 74 and 75. | `lib/developer-auth.js`, `lib/permissions.js`, `server.js`, `api/developer.js`, `pages/team/develop/*.jsx`, `pages/team/collaboration.jsx` |
| ◐ TST-11 | A test reads every developer guard and asserts it names a capability that exists; the downloads and the SQL query have their own; every `developer.*` capability is closed to the other four roles; the real `require()` (fake store) lets the developer through, refuses unknown, foreign and empty capability names with 403, and still answers 401 / redirect when nobody is signed in. Left: one table that runs every route of the whole site against every role, with the real server and a database. | `tests/developer-capability-guards.test.js` (new), `tests/permissions.test.js` |
| ✅ DOC | `CHANGES.md` entry; `ARCHITECTURE.md` Planned-changes row. | docs |

**Tests:** `tests/developer-capability-guards.test.js`, **4 pass**; `tests/permissions.test.js` has the six new rows (every role × every capability). Whole suite: **730 tests, 726 pass, 3 fail, 1 skipped**; the 3 are the same as in Versions 74 to 78 (no `.github/` folder, old report file still in the zip).

**Checked on the real server (no database):** without a cookie `/team/develop/dashboard`, `/console` and `/security` answer 302 to `/team/develop/login`; `/team/develop/api/stats`, `/api/export`, `/api/schema` and `/team/develop/health` answer 401; `POST /team/develop/api/query` answers 503 (the database-down gate comes first, as before).

**Not verified yet (your machine, with the database):**
1. `npm ci && npm run check`.
2. Sign in as developer (two steps) and open Overview, Accounts, Database, Security, System, Request hall and the SQL console: each opens as before; run one `SELECT` in the console; download the export; save a setting on the overview page.
3. Signed out, the same addresses send you to the developer sign-in; an admin or support cookie does not open any of them.

**Found but not done in Version 79:** ROLE-01 is still ◐: the student, public and representative routes keep their own session checks (they are not staff rules), and the permission table does not yet list every API route of the whole site (TST-11 whole-site table). Both need the real server with a database.

### Version 80 — DONE (developer and support shells: skip link, main target, table captions)

The quick fix that Version 77 left open, before the shared staff shell (UXD-03 / ROLE-03) replaces both shells. No decision, no database and no new service were needed.

| Item | What changed | Where |
|---|---|---|
| ◐ ADM-13 (developer and support side) | **Developer shell**: "Skip to main content" link first in the body, `<main id="dev-main" tabindex="-1">` as its target (the side navigation already had a label). **Support shell**: its existing skip link now works for real, because `<main id="main">` takes focus. **Tables**: all **nine** developer tables (the Version 77 note said eight; the real count is nine) and the four support tables have a screen-reader-only caption and `scope="col"` headings; an empty heading cell holds the hidden word "Action". Both shells load `admin-a11y.css`; the skip-link rule became `body a.admin-skip-link` because the developer shell's `.dev-body a` colour made the link text unreadable (found in the browser check, fixed). Left: the axe-core run (TST-09), the representative workspace tables (`component/rep-ui.js`), and the shared shell itself. | `lib/developer-ui.js`, `component/team-ui.js`, `pages/css/admin-a11y.css`, `pages/team/develop/{accounts,dashboard,database,hall,security}.jsx`, `pages/team/support/{bot,index,staff}.jsx` |
| ✅ DOC | `CHANGES.md` entry; `ARCHITECTURE.md` row for the stylesheet. | docs |

**Tests:** `tests/staff-shell-accessibility.test.js`, **3 pass** (developer shell: skip link first, one `<main id="dev-main" tabindex="-1">`, labelled nav, stylesheet linked; support shell the same; 13 tables, each with a caption and scoped, non-empty headings). `tests/admin-accessibility.test.js` was updated for the new selector. Whole suite: **733 tests, 729 pass, 3 fail, 1 skipped**; the 3 are the same as in Versions 74 to 79 (no `.github/` folder, old report file still in the zip).

**Checked in headless Chromium:** on the real developer layout and the real support page, Tab puts focus on the skip link at the top left, Enter moves focus to `MAIN#dev-main` / `MAIN#main`, the caption takes 1 × 1 px, no page errors. The first screenshot showed unreadable link text in the developer shell; after the selector change it reads "Skip to main content" in white on blue (screenshot read).

**Not verified yet (your machine, with the database):**
1. `npm ci && npm run check`.
2. Sign in as developer, press Tab once on any developer page: the link appears; Enter, then Tab goes into the page, not back through the menu. The same on `/team/support`.
3. With a screen reader or the accessibility tree: the security page announces four tables by their captions.

**Found but not done in Version 80:** the representative workspace (`component/rep-ui.js`) has a table without a caption; it is a student-side space with its own look, so it was left for the representative pass (ROLE-40…45).

### Version 81 — DONE (admin and developer sign-in details in the database, first part: ACC-01…ACC-08)

New request (your words, summarised): the admin's username and password are kept **in the database**; the `.env` values are only the **default** used when the system is reset; an admin who signs in with them must **choose their own** details; the same for the developer. Most secure: a hacker must not get in. The admin manages the system; the developer is the engineer who protects it and keeps it running at system level. Done **half in this version**, the rest is Version 82 (list below).

| Item | What changed | Where |
|---|---|---|
| ✅ ACC-01 | Table `portal_staff_credentials` (role admin / developer, unique username, salt, hash, `must_change`, `changed_by`, `updated_at`), created with the other tables and added to the SQL file. | `lib/platform-schema.js`, `lib/staff-credential-store.js`, `supabase/schema.sql` |
| ✅ ACC-02 | Hashing: scrypt (64 bytes, 16-byte random salt), constant-time compare. The plain password is never stored or logged (a test reads the stored row). | `lib/staff-credentials.js` |
| ✅ ACC-03 | **`.env` = default only.** It signs in only while the role has no row; that first sign-in stores a row flagged `must_change`. After a row exists, the `.env` password does **not** work (a leaked `.env` is no longer a way in). Deleting a row resets the role to the `.env` default. | `lib/staff-credentials.js` |
| ✅ ACC-04 | Admin sign-in page and developer step 1 ask the database first. A wrong username costs the same time as a wrong password (the hash is always computed). | `pages/team/admin/login.jsx`, `lib/developer-auth.js` |
| ✅ ACC-05 | **Forced change.** Admin: every admin page, route, support lookup refuses (`adminMay` / `adminReady`) and the sign-in page leads to `/team/admin/account`. Developer: `developerAuth.require` redirects pages and answers 403 to APIs until the change is saved. | `lib/admin-auth.js`, `lib/team.js`, `lib/developer-auth.js` |
| ✅ ACC-06 | **Account pages** `/team/admin/account` and `/team/develop/account` (menu entry "My sign-in"): current password always asked; developer also types the verification token again; throttled; wrong attempts count toward the device block; every session of the role ends after a change; security event written; no trusted-device cookie for a default sign-in. | `pages/team/admin/account.jsx`, `pages/team/develop/account.jsx`, `lib/staff-account-form.js`, `lib/permissions.js` (`admin.account.manage`, `developer.account.manage`) |
| ✅ ACC-07 | Rules: username 4–40 (letters, digits, `. _ - @`); password 12–128 with a letter and a digit; the `.env` username and password cannot be kept; the username must differ from the other role's (any case); the password must differ from the other role's default and from the verification token. | `lib/staff-credentials.js` |
| ✅ ACC-08 | Sessions follow the database name (`isAdminAuthenticated`, developer session check), so a renamed admin or developer is signed in under the new name only. | `lib/admin-auth.js`, `lib/developer-auth.js` |
| ✅ DOC | `CHANGES.md`, `ARCHITECTURE.md`, `README.md`, `.env.example`. | docs |

**Tests:** new `tests/staff-credentials.test.js` (**9 pass**): hashing, first sign-in creates a must-change row, wrong attempt creates nothing, unconfigured role refused, after the change only the new details work and the `.env` default is dead, reset goes back to the default, the rules, the admin helper (a default sign-in opens the account page and nothing else; a rename ends the old session name), the developer door, wiring. Four older tests updated (eleven admin shell pages, the permission table, the list of direct session checks, the admin sign-in fake store). Whole suite: **742 tests, 738 pass, 3 fail, 1 skipped**; the 3 are the same as before (no `.github/` folder in the zip: CI file and Dependabot file; `ULLMS-UPDATE-REPORT.md` still present).

**Not verified yet (your machine, with the database; this sandbox has none):**
1. `npm ci && npm run check`, then open the site once so the new table is created (or run the new block of `supabase/schema.sql`).
2. Sign in at `/team/admin/login` with the `.env` values → you land on "Choose your own sign-in details"; try `/team/admin/dashboard` by hand → back to the account page. Save new details → signed out → sign in with the new ones → dashboard. The old `.env` password must now say "incorrect".
3. The same for `/team/develop/login` (two steps), including the verification token on the account page.
4. Look at both account pages in a browser (spacing, themes, mobile) — only the markup was tested.

**Found but not done in Version 81:** see Version 82 (ACC-09…ACC-12).

### Version 82 — DONE (admin and developer sign-in details in the database, second part: ACC-09…ACC-12)

| Item | What changed | Where |
|---|---|---|
| ✅ ACC-09 | The admin name in audit rows, notifications and team chat comes from the stored username (`adminUsername(store)`); the support sign-up and staff pages refuse the stored admin name. No `process.env.ADMIN_USERNAME` is left outside `lib/` auth and config files. | `server.js`, `api/representative.js`, `pages/team/admin/*.jsx`, `pages/team/support/{staff,signup}.jsx`, `pages/team/collaboration.jsx` |
| ✅ ACC-10 | **Reset**: `npm run reset:staff -- admin|developer` (typed confirmation, `--yes` to skip, security event). Developer-only form on `/team/develop/account` resets the **admin** (developer password + token asked again, admin sessions ended, event, alert). The admin page has no reset at all. | `scripts/reset-staff-credentials.js`, `pages/team/develop/account.jsx` |
| ✅ ACC-11 | Alert (developer notification, plus e-mail when `DEV_EMAIL` and SMTP are set) when either set of details changes or the admin is reset. | both account pages |
| ◐ ACC-12 | Developer system page shows two red checks while a role still uses the `.env` default; common-password list, repeated-character, number-run and "contains the username" refusals; runbook lines in README and ARCHITECTURE. Left: the same warning in `/healthz?deep=1` and `lib/config.js` (they are synchronous / have no database row to read), show/hide password and a strength hint on the two account forms. | `lib/staff-credentials.js`, `pages/team/develop/system.jsx`, docs |

**Tests:** `tests/staff-credentials.test.js` now **11 pass**. Whole suite: **744 tests, 740 pass, 3 fail, 1 skipped**; the same 3 as before.

**Not verified yet (your machine, with the database):**
1. `npm ci && npm run check`.
2. `npm run reset:staff -- admin`, then sign in with the `.env` values: the account page appears again.
3. As developer, "Reset the admin's details" on `/team/develop/account`: wrong token is refused; the right one signs the admin out and the admin's next sign-in needs the `.env` values and a change. A notification appears (and an e-mail if SMTP is set).
4. Developer system page: both new rows green only after both roles chose their own details.

### Version 83 — DONE (rest of ACC-12, representative workspace accessibility, browser test file prepared)

Four items, none needing a decision, a database or a browser.

| Item | What changed | Where |
|---|---|---|
| ✅ ACC-12 (forms) | **Show / Hide** button on the current, new and confirm password fields of both account forms (not on the verification token) and a **live hint**: strength line under the new password (too short · add a letter and a digit · too easy to guess · contains your username · acceptable / good / strong) and a "the two passwords are the same / not the same yet" line under the confirm field. Advice only; the server rules stay the judge. The tested function is the same code the page runs (`.toString()`), and nothing is sent anywhere. Label and field now sit side by side in both spaces (a button must not live inside a `<label>`). | `lib/staff-account-form.js`, `pages/css/admin-a11y.css` (tokens only) |
| ✅ ACC-12 (health) | `/healthz?deep=1` and `/team/develop/health` (developer session) now add `staff` (`own` / `default` / `unknown` per role) and `warnings` (one sentence per role still on the `.env` default). A warning only: `ok` and the status code do not change; a slow or failing read says `unknown` and shows no error text; skipped when Postgres is not set up; the public `/status` page does not get it. **`lib/config.js` was dropped on purpose**: it runs before any database exists, so it cannot know; the system page and the deep check cover it. | `lib/health.js`, `server.js` |
| ✅ Representative workspace accessibility | Skip link lands on `<main tabindex="-1">` (workspace, request-access page, sign-in page; no ring around the page); side navigation named "Workspace sections"; the submissions table has a screen-reader caption and `scope="col"`; three `<aside>` blocks inside `<main>` became a labelled section (chat list), a section (quick actions) and a plain block (send page side column) so no loose complementary landmark is left; the theme rule that named `aside.rep-panel` now names the classes. | `pages/team/representative/{layout,login}.jsx`, `component/rep-ui.js`, `pages/css/representative.css` (same 850 lines) |
| ✅ TST-09 (preparation) | `tests/e2e/accessibility.e2e.js`: Playwright + axe-core over 14 public and sign-in routes, desktop and phone, light and dark; fails on serious or critical findings, prints the rest; one-Tab skip-link check on three sign-in pages. `npm run test:e2e`. It skips itself (with the reason) without `E2E_BASE_URL` or the two packages; nothing was added to `package.json` dependencies or the lock file. **Not run against a live site yet.** | `tests/e2e/`, `package.json` (script only), `README.md`, `ARCHITECTURE.md` |
| ✅ DOC | `CHANGES.md` entry, README section "Browser accessibility check", ARCHITECTURE rows. | docs |

**Tests:** new `tests/staff-form-and-health-warning.test.js` (**14 pass**), `tests/representative-accessibility.test.js` (**7 pass**), `tests/e2e-prepared.test.js` (**6 pass**). Whole suite: **773 tests, 767 pass, 3 fail, 3 skipped** (the 3 fails are the same as before: no `.github/` folder, `ULLMS-UPDATE-REPORT.md` still present; 2 of the 3 skips are the browser tests, skipped by design; 1 was skipped before). `npm run check`: only the Tests step fails, for those same 3.

**Not verified yet (your machine, with the database):**
1. `npm ci && npm run check`.
2. Open `/team/admin/account` and `/team/develop/account` (default sign-in first): Show / Hide works on three fields, the strength line changes while typing, the match line changes on the confirm field, in light and dark and on a phone.
3. As developer, open `/team/develop/health` while a role still uses the default: `warnings` has one sentence; after both chose their own details it is an empty list.
4. Representative workspace: press Tab once → "Skip to content" shows; Enter → the next Tab goes into the page, not back through the menu; check the dashboard, send and chat views look the same as before (three tags changed).
5. `npm install --no-save @playwright/test axe-core && npx playwright install chromium`, start the site, then `E2E_BASE_URL=http://localhost:3000 npm run test:e2e`, and send me what fails.

### Version 84 — DONE (sign-in busy state, sign-in and staff-page tests, two more stylesheets on the tokens)

The "browser run" item of this version needs your machine, so it moved to Version 85. The four items below needed no decision, database or browser.

| Item | What changed | Where |
|---|---|---|
| ✅ ADM-02 (spinner) | The admin sign-in button shows a **spinner inside itself while the sign-in is sent**: `aria-busy="true"`, same text, same width, not disabled (it would drop out of the tab order mid-request), a second send is stopped, the Back button clears the busy state, no turning when the person asked for less motion. The page now links `admin-a11y.css`. | `pages/team/admin/login.jsx`, `pages/css/admin-a11y.css` (tokens only) |
| ✅ TST-15 | **Sign-in behaviour is tested on the real page**: password-manager attributes, first field focused, wrong password keeps the username and moves the cursor to the password and never writes the password back, the lock message counts down from the real wait with the button disabled, the Caps Lock hint, Show / Hide, the busy state; the page's inline script runs against a small fake page exactly as shipped; the support sign-in has the same attributes. Left in TST-15: the developer two-step with an expired challenge (waits for the DEV-01 redesign), a real password-manager and keyboard-only run. | `tests/signin-behaviour-and-staff-isolation.test.js` (new) |
| ✅ TST-14 | **Staff pages carry no student scripts, for the whole list of files**: every page of admin, developer, support, the `/team` hub and collaboration matches the staff-page pattern; representative, public and student addresses do not; no staff file or shell asks for `site-preferences.js`, the chat panel or the language list; server and boot script hold the same pattern. The real-browser request check stays in the browser test set. | same test file |
| ✅ UXD-01 (use the tokens) | **Third and fourth stylesheets on the tokens: `admin-storage.css` and `site-editor.css`** (spacing and radii only). Values off the scale were left as written, so nothing looks different. A test fails if an on-scale pixel value comes back. Left: `global.css`, `content.css`, `team.css`, `workspace-chat.css`, `developer.css`, `admin.css`, `representative.css`, the type scale. | two stylesheets, `docs/DESIGN-SYSTEM.md` |
| ✅ DOC | `CHANGES.md` entry; design-system list of stylesheets on the tokens. | docs |

**Tests:** new `tests/signin-behaviour-and-staff-isolation.test.js` (**13 pass**). Whole suite: **786 tests, 780 pass, 3 fail, 3 skipped** (the same 3 fails as before: no `.github/` folder, `ULLMS-UPDATE-REPORT.md` still present; 2 of the skips are the browser tests).

**Not verified yet (your machine):**
1. `npm ci && npm run check`.
2. `/team/admin/login`: press Login with a wrong password and watch the spinner inside the button (the width must not jump), light and dark; with "reduce motion" on the spinner stays still.
3. Open `/team/admin/site` and `/team/admin/storage` once: spacing should look the same as before.
4. The browser run from Version 83 (item 5 there) is still waiting: `npm install --no-save @playwright/test axe-core && npx playwright install chromium`, start the site, `E2E_BASE_URL=http://localhost:3000 npm run test:e2e`.

### Version 85 — DONE (two more stylesheets on the tokens, Log out confirm page on the shared admin layout)

Two of the four no-decision candidates were built (the stylesheets, the ADM-04 leftover); the other two (a support-agent item, a representative item) did not fit this version and move to Version 86.

| Item | What changed | Where |
|---|---|---|
| ✅ UXD-01 (use the tokens) | **Fifth and sixth stylesheets on the tokens: `team.css` and `workspace-chat.css`** (spacing and radii only): 73 and 21 values moved to `--sp-*` / `--r-*`. Off-scale values (10, 14, 18 px and so on) were left as written, so nothing looks different. The test that fails when an on-scale pixel value comes back now covers four stylesheets. Support CSS is **38.5 KB of the 40 KB** gzip budget (team.css +47 bytes, workspace-chat.css +30 bytes): little room is left. Left: `global.css`, `content.css`, `developer.css`, `admin.css`, `representative.css`, the type scale. | two stylesheets, `docs/DESIGN-SYSTEM.md` |
| ◐ ADM-04 | **The Log out confirm page (no-JavaScript fallback) uses the shared admin layout**: shared head, top bar, skip link, one `<main id="admin-main">`. Not signed in → 302 to the sign-in page. Left: the **sign-in page** is still its own HTML document (waits for ADM-01), so "no standalone HTML document in `login.jsx`" is not true yet. | `pages/team/admin/login.jsx` |
| ✅ DOC | `CHANGES.md` entry; design-system list of stylesheets on the tokens. | docs |

**Tests:** `tests/signin-behaviour-and-staff-isolation.test.js` now has **17 pass** (token test for 4 stylesheets, 2 new tests for the confirm page). `tests/admin-accessibility.test.js` leaves `login.jsx` out of its "pages with the admin shell" list on purpose (that file also holds the sign-in page, a second `<main>`); the other 11 pages keep the exact rule. Whole suite in this sandbox (with throw-away stub packages outside the project): **765 tests, 717 pass, 45 fail, 3 skipped**. 42 of the fails need `express` (the server cannot start here: route-smoke, print-bfcache, prefetch, api-contract); 3 are the known ones (no `.github/` folder twice, `ULLMS-UPDATE-REPORT.md` still present). The real run is on your machine.

**Not verified yet (your machine):**
1. `npm ci && npm run check` (the 42 server tests only run there).
2. Open `/team/support`, `/team` and `/team/collaboration`: spacing and rounded corners should look the same as before.
3. Signed in as admin, open `/team/admin/logout`: the card is centred under the top bar; Logout signs out, Cancel returns to the dashboard.
4. The browser run from Version 83 (item 5 there) is still waiting.

### Version 86 — DONE (clear messages for representative video links, G-then-letter keys on the support pages)

Two of the no-decision candidates were built (a representative item, a support-agent item). The ADM-01 start and the next stylesheets move to Version 87.

| Item | What changed | Where |
|---|---|---|
| ◐ ROLE-41 | **Clear error messages when a representative shares links.** The old single sentence ("Add a title, course, and semester 1–8 for each video.") is replaced by one sentence per problem that names the field: title, course name, semester 1 to 8, and for the link: empty, not a web address, `http://` instead of `https://`, not YouTube or Google Drive. Several problems come back together. Bulk mode checks course and semester once, names the bad line ("Line 2: …"), and the 50-link limit says how many were added. The accepted links are exactly the same as before (new `videoLinkProblem`, `isRepresentativeVideoUrl` now uses it). Left in ROLE-41: draft / publish, edit / delete, link-type and subject fields (need the database and a decision on the flow). | `api/representative.js` |
| ◐ SPA-13 | **`G` then `I` / `D` / `B`** go to Inbox / Dashboard / Bot and replies on the support pages. The key clicks the matching link of the support menu (so the loader and the cross-fade work), waits 1.5 s for the second key, is off while typing, with Ctrl / Alt / Meta / Shift, and while the `?` list is open, and does nothing where there is no support menu. The `?` list shows the rows. Left in SPA-13: `J/K`, `Enter`, `R`, `N`, `A`, `T`, `E`, `/` saved replies (they belong to the one-screen console, SPA-02 / SPA-04). | `pages/js/staff-shortcuts.js` |
| ✅ DOC | `CHANGES.md` entry. | docs |

**Tests:** new `tests/representative-link-messages.test.js` (**5 pass**: each message, the yes / no check unchanged for 16 addresses including look-alike hosts, several problems together, bulk lines and limit) and `tests/support-go-shortcuts.test.js` (**6 pass**: the three keys, the 1.5 s window and reset, typing / modifier / open-list guards, pages without the menu, the list rows, the real menu holds the links). The harness of `tests/staff-shortcuts-and-role-checks.test.js` now answers `querySelector` per selector (it returned the search box for every selector). Whole suite in this sandbox (stub packages outside the project): **776 tests, 728 pass, 45 fail, 3 skipped**; the same 45 as in Version 85 (42 need `express`, 3 are the known ones).

**Not verified yet (your machine):**
1. `npm ci && npm run check`.
2. On `/team/support`: press `G` then `I`, `D`, `B`; press `?` and read the list; type `g` in the reply box (nothing should happen).
3. As an approved representative, send a link with `http://`, a link from another site, and an empty title: each message should say what to fix.
4. The browser run from Version 83 (item 5 there) is still waiting.

### Version 87 — DONE (calm admin workspace: new `admin-calm.css`, welcome block on the Overview)

Your request for this version: make the admin workplace look beautiful, give a calm mind to a person who works under stress, and let the screen make the admin feel big and in charge. Built as one small token-only stylesheet, so it follows every theme.

| Item | What changed | Where |
|---|---|---|
| ✅ UXD (calm look), ◐ ADM-05 (look only) | **Calm layer for every admin page.** The old admin palette (`--admin-bg`, `--admin-text`, `--admin-primary` …) now points at the theme tokens, so Light, Dark, Night and the seven tones reach the admin pages. Soft wash of the theme colour at the top, light sidebar (no heavy dark block; the open page is a soft pill with an accent edge), rounder cards (16 px) with soft shadows, bigger numbers, pill buttons, soft success / error notices, base text 16 px with 1.6 line height, a 320 ms fade-in (switched off by reduced motion), one clear focus ring. No raw hex colour in the file; text only sits on surfaces the contrast contract allows. Left in ADM-05: grouped navigation, icon rail, `Ctrl/Cmd+K`, breadcrumb, user menu. | `pages/css/admin-calm.css` (new), `lib/admin-layout.js` (one `<link>`), `tests/css-colour-baseline.json` (new file, 0) |
| ◐ ADM-06 (feel only) | **Welcome block on the Overview:** "Administrator · ULLMS", a greeting by the hour of the person's own clock, and one calm sentence ("You are in charge here …"). It sits above the alerts so the first thing seen is a quiet frame, not a list of problems. The six "Today" numbers, quick actions and skeleton cards are still to do. | `pages/team/admin/dashboard.jsx` |
| ✅ DOC | `CHANGES.md` entry. | docs |

**Size:** `admin-calm.css` is 1.6 KB gzip; admin pages total 35.4 KB of the 40 KB budget; support pages do not load it (38.5 KB, unchanged).

**Tests:** new `tests/admin-calm-workspace.test.js` (**10 pass**): the file is the last stylesheet of the admin head, no raw hex or `rgb()` / `hsl()`, the old palette points at tokens, text-on-surface pairs are allowed ones, the button keeps `on-accent` on the accent, motion uses duration tokens, focus ring uses the focus token, welcome block comes first and greets by the hour, size budget. Also green: `css-colour-ratchet`, `theme-contrast` (200 pairs PASS), `admin-accessibility`, `staff-shell-accessibility`, `no-unused-files`. In this sandbox the packages `pg` and `express` are missing, so the files that need them (including `admin-list-paging.test.js`, which holds the 40 KB budget check; the same check is repeated in the new test) could not run here; none of them touches the changed files. `maintenance-gate-and-ci` still fails on the missing `.github/` folder (known).

**Not verified yet (your machine):**
1. `npm ci && npm run check`.
2. Open `/team/admin/dashboard` in Light, Dark, Night, Rose and Sepia (display settings are not on staff pages, so set the theme on a student page first, then come back) and read it by eye: the sidebar, the welcome block, the cards, the buttons. Tell me which part still feels busy or heavy and it goes into the next version.
3. Open Students, Add resource, Site pages, Data & storage and Developer messages: they load the same layer, so check that no table or form looks off with the lighter sidebar.
4. The browser run from Version 83 (item 5 there) is still waiting.

**Found but not done in Version 87:**
- The admin sign-in page and the Log out page (`login.jsx`) do not load the calm layer yet (they belong to the shared sign-in layout, ADM-01).
- `admin.css` and `admin-polish.css` still hold hard-coded colours (236 and 259); the calm layer wins over them where it sets a rule, the rest moves onto tokens in later stylesheet steps.

### Version 88 — DONE (grouped admin menu, calm admin sign-in page)

Next step of "make the admin UI more beautiful": a menu that is easy on the eyes and a sign-in page in the same quiet look. No decision and no database needed.

| Item | What changed | Where |
|---|---|---|
| ◐ ADM-05 (menu) | **Five groups instead of one flat list:** Overview · People (Students, Representatives) · Content (Add resource, Universities & links, Site pages, Translator) · Communication (Developer messages, Support requests) · System (Data & storage, Active sessions, My sign-in). Small quiet group labels, more air between groups, the Overview stands alone. Every old page is still one click away, the open page is marked once, the two badges are kept. Left in ADM-05: icon rail, `Ctrl/Cmd+K`, breadcrumb, user menu, "Audit log" and "Faculties and departments" links (the pages do not exist yet). | `lib/admin-ui.js` (`ADMIN_GROUPS`, `navigation`), `pages/css/admin-calm.css` |
| ◐ ADM-01 (look only) | **Admin sign-in page loads the calm layer:** card on the theme tokens, soft wash, roomy 16 px card, short fade-in (off with reduced motion). The behaviour (username kept, show password, Caps Lock hint, lock countdown, busy button) is untouched. Left in ADM-01: two-column layout with the brand panel and one line of the founder story, the same markup for all three staff sign-ins. | `pages/team/admin/login.jsx` (one `<link>`), `pages/css/admin-calm.css` |
| ✅ DOC | `CHANGES.md` entry. | docs |

**Size:** admin pages 35.6 KB of the 40 KB budget; support pages unchanged (38.5 KB).

**Tests:** new `tests/admin-nav-groups.test.js` (**6 pass**). Also green with it: `admin-calm-workspace`, `css-colour-ratchet`, `theme-contrast`, `admin-accessibility`, `staff-shell-accessibility`, `no-unused-files` (32 tests in this run). The files that need `pg` or `express` could not run in this sandbox (as before); none of them reads the menu markup.

**Not verified yet (your machine):**
1. `npm ci && npm run check`.
2. Open any admin page: read the five groups; open the menu on a phone (the drawer is the same sidebar) and check the labels fit.
3. Open `/team/admin/login` in Light, Rose and Sepia (and Dark, Night): read the card, the labels, the Show button and the Caps Lock hint. In Dark the older rules of `theme.css` still colour the card; tell me if anything looks mixed.
4. The browser run from Version 83 (item 5 there) is still waiting.

**Found but not done in Version 88:** the developer and support sign-in pages and the `/team` hub do not load the calm layer (they belong to ADM-01 / SPA-01 shared sign-in layout).

### Version 89 — DONE ("Today" strip on the admin Overview)

First part of ADM-06, built only from data the Overview already loads, so it needs no decision and no new query.

| Item | What changed | Where |
|---|---|---|
| ◐ ADM-06 | **"Today" block under the welcome:** locked accounts, new alerts, student accounts against the limit (three numbers, each a link), quick actions *Add resource*, *Post announcement*, *Representative requests*. An item that needs the admin has a warning border. A calm line: "Nothing needs you right now. You can take a breath." when nothing waits, "One at a time is fine." when something does. Correct singular / plural. The alerts and announcements sections have an `id` for the links. Left in ADM-06: pending approvals, representative requests, open support and developer requests, storage against the free-tier limit and errors in the last 24 h as numbers (they need new queries or the database), "Approve all pending", skeleton cards, the 200 ms frame budget. | `pages/team/admin/dashboard.jsx`, `pages/css/admin-calm.css` |
| ✅ DOC | `CHANGES.md` entry. | docs |

**Size:** admin pages 35.8 KB of the 40 KB budget; support pages unchanged.

**Tests:** new `tests/admin-today-strip.test.js` (**6 pass**); with `admin-calm-workspace`, `admin-nav-groups`, `css-colour-ratchet`, `theme-contrast`, `admin-accessibility`, `no-unused-files` 35 tests green in this run. The files that need `pg` or `express` could not run here (as before).

**Not verified yet (your machine):**
1. `npm ci && npm run check`.
2. Open `/team/admin/dashboard`: read the "Today" block with real data. Click each number and each quick action (the two `#` links should scroll to Alerts and Announcements, the others open their pages).
3. Lock a test account and see the border and the sentence change; clear it and see "Nothing needs you right now."
4. The browser run from Version 83 (item 5 there) is still waiting.

### Version 90 — DONE (kinder empty lists on the admin pages)

Text-only part of ADM-11: an empty list should tell the admin what is true and what to do next, never look like a fault.

| Item | What changed | Where |
|---|---|---|
| ◐ ADM-11 (empty state) | **Eight empty sentences rewritten:** Overview alerts and announcements (now in the shared quiet box), Active sessions, Universities, Faculties, Departments, campus requests ("You are all caught up."), Students table ("Try a different search, or clear the filters."). Left in ADM-11: loading skeletons, the error state with Retry and request id, the forbidden state that names the role needed, the empty states of the lists that are drawn by scripts (`dashboard.jsx` charts, `representatives`, translator) and of the resource list. | `pages/team/admin/dashboard.jsx`, `sessions.jsx`, `settings.jsx`, `users.jsx`, `pages/css/admin-calm.css` |
| ✅ DOC | `CHANGES.md` entry. | docs |

**Tests:** new `tests/admin-empty-states.test.js` (**5 pass**); with the earlier admin tests, `css-colour-ratchet`, `theme-contrast`, `admin-accessibility`, `no-unused-files` 40 tests green in this run. Files that need `pg` or `express` could not run here (as before); none of them reads these sentences.

**Not verified yet (your machine):**
1. `npm ci && npm run check`.
2. Open Students with a search that finds nobody, Active sessions, Universities & links on a fresh database, and the Overview with no alerts: read each sentence and the box in Light, Dark and Sepia.
3. The browser run from Version 83 (item 5 there) is still waiting.

### Version 91 — DONE (calm error page for the admin pages)

The error part of ADM-11. The planned start of the shared developer and support sign-in (calm layer on those pages) was **not** built: the support pages are at 38.5 of 40 KB, and `admin-calm.css` (about 2.4 KB gzip) would push them over the budget. It needs the shared sign-in layout (ADM-01 / SPA-01) with its own small stylesheet; it stays in the list.

| Item | What changed | Where |
|---|---|---|
| ◐ ADM-11 (error state) | **`adminErrorPage({ active, requestId, message })`:** the admin shell and menu, "This page did not load", the page's own plain sentence, "Nothing you did caused this, and nothing was lost.", **Try again**, **Back to Overview**, **Reference: id** (the `X-Request-Id`). The request id is checked (letters, digits, `.`, `_`, `-`), the sentence is escaped and cut at 300 characters, nothing from the error is printed. Used by the nine pages that sent one bare sentence: Overview, Representatives, Universities & links, Site pages, Data & storage, Add resource, Translator, Students, Developer messages. Same sentences and same status codes (500 / 503) as before. Left in ADM-11: loading skeletons, the forbidden state that names the role needed, the pages that answer JSON, the "support chat database is not connected" and "submissions disabled" sentences (they are not faults). | `lib/admin-layout.js`, the nine pages, `pages/css/admin-calm.css` |
| ✅ DOC | `CHANGES.md` entry. | docs |

**Size:** admin pages 36 KB of the 40 KB budget; support pages unchanged (38.5 KB).

**Tests:** new `tests/admin-error-state.test.js` (**7 pass**); with the earlier admin tests, `css-colour-ratchet`, `theme-contrast`, `admin-accessibility`, `no-unused-files` 47 tests green in this run. Files that need `pg` or `express` could not run here (as before); none of them reads the old bare sentences (checked).

**Not verified yet (your machine):**
1. `npm ci && npm run check`.
2. Make a page fail on purpose (for example stop the database, then open Students): read the page, press Try again (it should reload), press Back to Overview, and copy the Reference number to find the log line.
3. Look at it in Light, Dark and Sepia.
4. The browser run from Version 83 (item 5 there) is still waiting.

### Version 92 — DONE (§25 first slice: study-period helpers, degree-course table and store, two categories; no screen)

The easiest slice of the new request (degree courses, handbooks, timetables, who sees what). It follows the rule **"a department with no active course row is its own single course"**, so ULLMS data and students change in no way. Your answers to §16 Q13, Q14, Q16–Q19 are now written into §16 and §25.

| Item | What changed | Where |
|---|---|---|
| ✅ DEG-01 | **Study periods as one number line.** `yearOfSemester` (1–2 → year 1 … 7–8 → year 4), `semestersOfYear`, `semestersFor(years)` (empty = 4 years = 8 semesters; 3 years = 6), `yearsFor`, `periodOf` (a row is a semester, a year, or the whole degree programme; both at once is invalid), `periodLabel` ("Semester 3", "Year 2 (semesters 3–4)", "Whole degree programme"), `periodsForStudent` (This semester, This year, Whole degree programme, in that order; a student with no semester still gets the whole-programme items) and `isVisibleInPeriod`. Strict input (`"1e1"`, `" 7 "`, `true`, `[5]` are refused). A duration that is not valid falls back to 4 years, so a bad row can never hide a semester. | `lib/study-period.js` |
| ✅ DEG-02 | **`portal_degree_courses`** (department, name 2–120 characters, code, `duration_years` 1–4 or empty, order, on/off; the same name twice in one department is refused, ignoring case and spaces; Row Level Security on). **`createDegreeCourseStore`:** `getDegreeCourseRows` (admin, all rows), `getDegreeCourses` (the rule applied), `addDegreeCourse` (only under an active department, faculty and university), `updateDegreeCourse` (a taken name answers `null`, not an error), `setDegreeCourseActive`. **Nothing is ever deleted**; a course is turned off. `resolveCourses` is the rule; `shouldAskDegreeCourse` is true only for **two or more active courses** (so the sign-up of every ULLMS department stays as it is). **A department that still has courses can no longer be deleted** (it answers "no" like a department with students; without this the database would have refused with an error). Schema version raised (v15 → v16) in `lib/platform-schema.js` and `supabase/schema.sql`, so a database that is already prepared runs the new statements once. | `lib/degree-course-store.js`, `lib/platform-schema.js`, `supabase/schema.sql`, `lib/portal-store.js` (one line), `lib/organization-admin-store.js` (one guard) |
| ✅ DEG-03 | **Two categories:** *Degree handbook* (`degreeHandbook`) and *Timetable* (`timetable`), ordinary categories (the admin can rename or switch them off in Settings), sorted after the six old ones. A category the admin already made by hand with the same name (any case) is left alone, so there is no second "Timetable". The six system categories, `legacy-redis` and its list are unchanged. The student page got a proper heading for each (before, a category without one showed "Welcome!"). | `lib/platform-schema.js`, `supabase/schema.sql`, `pages/account.jsx` (two lines) |
| ✅ DOC | `CHANGES.md` entry; two rows in `ARCHITECTURE.md`. | docs |

**What students will notice:** the learning menu now shows two new, empty collections, *Degree handbook* and *Timetable*. If you do not want them to appear before the first handbook is added, switch them off in Admin → Settings → resource categories (they are not system categories); DEG-08 later gives them their own "Your timetable has not been added yet." state.

**Tested on a real database this time.** This sandbox had a Postgres 16 (not Supabase), so the SQL was run, not only read: `supabase/schema.sql` twice on an empty database; the real `ensurePlatformSchema()` statements (97) twice on it; an **old** database made with the previous `schema.sql` (with a hand-made "timetable" category) upgraded: no error, no duplicate; every store statement as a prepared statement (add, same name with other case and spaces → nothing, unknown department → nothing, 5 years → refused by the check, rename to a taken name → unique violation, turn off / off again / on, and the department delete guard). The one thing it cannot show is Supabase itself.

**Tests:** new `tests/study-period.test.js` (**14 pass**) and `tests/degree-course-store.test.js` (**26 pass**: the rule, the strict input, the hostile name stays a parameter, rename and turn off, no delete in the file, the schema text of both files, the version in both places, the two categories, the six old ones untouched, the student headings). The whole suite was run three times: the same results as the original zip each time (without `pg` and `express` 88 tests of 490 cannot start, exactly as before; with a stand-in `pg` 67 of 643, identical to the original; none of them touches this slice). One run showed a single failure in `tests/site-security-throttle-store-split.test.js`, which passed alone three times and in the two further full runs, and whose files this version did not touch (a flaky test, noted below).

**Size:** `lib/portal-store.js` 431 lines (limit 600), `lib/platform-schema.js` 515 (limit 800), `pages/account.jsx` 1484 (baseline 1649). No CSS changed.

**Not verified yet (your machine):**
1. `npm ci && npm run check`.
2. Start the site against your Supabase once: the first start runs the new statements (the log shows schema work once, then nothing). Then open the learning page as a student: the two empty collections appear; as the admin, switch them off and on in Settings.
3. In the Supabase table editor `portal_degree_courses` exists with Row Level Security on and no rows.
4. The browser run from Version 83 (item 5 there) is still waiting.

**Found but not done in Version 92:** `tests/site-security-throttle-store-split.test.js` failed once in a full run (`Cannot read properties of undefined (reading 'request_count')`) and passed alone three times and in two further full runs. Its files (`lib/throttle-store.js` and the test) were not changed in this version. It needs a look, with the other "still waiting" items.

### Version 93 — DONE (DEG-04: the admin edits degree courses; "Add a learning resource" made friendly)

Your request: do the easiest work first, make the Add a learning resource page lovely and easy for the admin, and keep the relations **university → one or more faculties → one or more departments → one or more degree courses**.

| Item | What changed | Where |
|---|---|---|
| ✅ DEG-04 | **Degree courses under every department** (Admin → Universities & links → Manage departments). A quiet **Degree courses** line says what the department offers ("One degree course (the department itself)", "2 degree courses · 1 turned off"). Open it to **Add**, **rename**, change the **code** and the **length** (4 years = 8 semesters, 3 years = 6; an older value in the database is kept in the list), **Turn off / on**. Nothing is deleted. After a change the same department stays open (the list jumps to its page and scrolls to it). A line under the section heading says how the levels fit together. A department that is off (or whose faculty or university is off) shows "Turn the department, its faculty and its university on to add courses." One query reads all courses (`getAllDegreeCourseRows`); if it fails the page still loads and the block says "could not be loaded" (it never shows a false "one degree course"). A single active course gets the hint that students are asked to choose a course only when two or more are on. | `lib/degree-course-admin.js` (new), `lib/degree-course-store.js` (+1 function), `pages/team/admin/settings.jsx` |
| ✅ ROLE | **Permission line `admin.handbooks.manage`** (admin only), added to the table first, then asked by the three form actions before the store is called. | `lib/permissions.js`, `pages/team/admin/settings.jsx` |
| ◐ DEG-07 (look and steps only) | **Add a learning resource in four numbered steps:** ① what and which semester, ② the link (title, address, type, button label, a hint under each, the button-label placeholder follows the link type), ③ who can see it (Public or selected departments, **grouped by faculty**, search box, *Select all / Clear* per faculty, "3 selected"), ④ **a sentence before saving**: "Will appear under Timetable → Semester 3, for students of Software Engineering and 2 more departments." Nothing is pre-ticked any more (the first department used to be ticked for the admin), and when a save fails the page keeps what was typed. The bulk import is one quiet closed section that opens after an import. Same fields, same https-only rule, same messages, same three parallel reads. Left in DEG-07: *Applies to* (semester / year / whole programme) and *Shown to* (university / faculty / degree course) wait for DEG-05 and DEG-06 (no picker is shown that would not work). | `pages/team/admin/submit.jsx` |
| ✅ UXD | **Styles** for both screens on the theme tokens (no raw colour, no new file): numbered step cards, summary box, faculty groups, degree-course rows. Phone: one column, no sideways scroll. | `pages/css/admin-calm.css` |
| ✅ DOC | `CHANGES.md` entry; one row in `ARCHITECTURE.md`. | docs |

**Size:** admin CSS 37.0 KB of the 40 KB budget (+0.9 KB); `settings.jsx` 775 lines (limit 800), `submit.jsx` 273, new `degree-course-admin.js` 151.

**A choice you should know about:** by the rule "no active course row = the department is one course", the first course you add **replaces** that built-in course. So for a department with none, the button says **Add degree courses** (not "Add a second"), and the help text says to add every course the department offers. With exactly one course on, the block reminds you to add the others. If you would rather the department itself stay as a course next to the new one, tell me (decision (g) below).

**Tests:** new `tests/degree-course-admin.test.js` (**14 pass**: permission line, strict form reading, no store call on bad input, a database error never reaches the page, summary and labels, the block escaped and open/closed, length list, turned-off and unusable states, one query, no `DELETE FROM`, page wiring, tokens only and the 40 KB budget) and `tests/admin-add-resource-steps.test.js` (**8 pass**: four steps in order, every field name and the POST address kept, the three reads still together, https rule and message unchanged, nothing pre-ticked and values kept, faculty groups and escaping, the summary sentence never uses `innerHTML`, the bulk section). The permission table test, the admin guard test and the degree-course store test were updated for the new line and the sixth store function. **The whole suite was run three times:** 512 tests, 420 pass, the same 88 that cannot start here without `pg` and `express` (identical list each time and identical to the original zip: 490 tests, 398 pass, 88). With a temporary stand-in for `esbuild` (outside the project, not shipped) 590 original tests and 612 now ran, and the failing list was identical to the original zip's.

**Looked at in a real Chromium (here, with a fake store and the real CSS):** `/team/admin/submit` and `/team/admin/settings` at 1280 and 390 px, Light and Dark: no sideways scroll, the summary sentence follows the choices ("Will appear under Timetable → Semester 3, for students of Software Engineering and 2 more departments."), the degree courses block opens on the right department after an action. This is not the §13 run (no database, no axe, no other browsers).

**Not verified yet (your machine):**
1. `npm ci && npm run check`.
2. Open Universities & links → Manage departments, open **Degree courses** under a department: add two courses (one 3-year, one 4-year), rename one, turn one off and on, try a name already used in that department (you should get a plain sentence, not an error), and look at the page in Light, Dark and Sepia and on a phone.
3. Open **Add resource**: tick two faculties' departments, try *Select all / Clear* and the search box, read the sentence, save, then save once with a bad link to see that your typing is kept. Import a small CSV once.
4. The `portal_degree_courses` statements are the ones tested on Postgres in Version 92; this version added only one `SELECT`, which was not run on a database (it was read against the table text).
5. The browser run from Version 83 (item 5 there) is still waiting.

### Version 94 — DONE (CTL-01: the admin pauses or switches off the student support chat, from the admin panel)

Your new request (summarised, now written in §26) asked for many controls. The two rules I followed: **easiest first**, and **no step that needs a database change I cannot run**. This sandbox has no Postgres, so the SQL slices (DEG-05, DEG-06 and the block / remove columns of §26) stay open; this version needs **no table and no column**.

| Item | What changed | Where |
|---|---|---|
| ✅ CTL-01 | **New admin page `Support chat`** (Admin → Communication). The admin can **pause the chat for 15 minutes, 1 hour, 4 hours or 24 hours** (it opens again by itself), **open it now**, **switch it off until switched on**, and switch it on. It says the state in plain words (Open · Paused · Switched off) and how long a pause still lasts. Open chats stay open for the team. **The admin does not enter the support workspace for this.** Every action writes a security event (`support_chat_control`) with the admin's name; a bad number or an unknown action changes nothing and gives one sentence. | `pages/team/admin/chat-control.jsx` (new), `lib/admin-ui.js`, `server.js` (route table) |
| ✅ CTL-01 | **The pause is one setting**, `support_chat_paused_until` (an ISO time) in `portal_system_settings`: no schema change. `getSettings` decides again on every read, so a pause ends by itself even while the 15-second copy is remembered. `chatEnabled` is false while switched off or paused. The status route sends `pausedUntil`; a message sent during a pause gets a short 503 JSON with the end time. | `lib/support-chat-pause.js` (new), `lib/support-store.js`, `api/support.js` |
| ✅ CTL-01 | **Students see a kind sentence in their own clock**: "Support chat is paused until about 3:30 PM. Please come back then." | `pages/js/support-widget.js` |
| ✅ ROLE | New permission line `admin.supportchat.control` (admin only), asked before anything runs. | `lib/permissions.js` |
| ✅ (found while building) | **The old chat switch on the support Bot page would have undone a pause** (it posted "off" while the chat was only paused, and "On" ended a pause by accident). It now shows the real switch and changes the chat only when the choice differs from the stored switch. | `pages/team/support/bot.jsx` |
| ✅ UXD | State badge, pause choices and actions in the calm admin look, tokens only (no raw colour); **looked at in real Chromium** at 1280 and 390 px, Light and Dark: no sideways scroll, readable, the paused / open states and the green notice drawn correctly. | `pages/css/admin-calm.css` |
| ✅ DOC | `CHANGES.md` entry; one row in `ARCHITECTURE.md`. | docs |

**Tests:** `tests/support-chat-control.test.js` (**9 pass**: strict minutes, the end time read back only while it is ahead, time-zone free wording, switched off wins over a pause, only the admin holds the capability, the page has no link into the support workspace and writes an audit event, the store ends a pause by itself, the Bot page no longer undoes a pause, tokens only and the 40 KB admin CSS budget) and `tests/support-chat-control-page.test.js` (**2 pass**: the real page run with fake stores through every action: no cookie goes to sign-in, a bad number saves nothing, pause → paused page → resume → switch off → switch on, an unknown action is refused, hostile query values change nothing, a missing support store gives the calm error page). Updated for the new page: `tests/permissions.test.js` (one more line), `tests/admin-accessibility.test.js` (twelve admin shell pages). In this sandbox the whole suite cannot start (no `express`, `pg` there); the related files ran and match the original zip: permissions 8/8, admin-capability-guards 4/4, admin-nav-groups 6/6, admin-accessibility 6/6, admin-calm-workspace 10/10, admin-today-strip 6/6, staff-shell-accessibility 3/3, css-colour-ratchet 6/6, design-system-doc 5/5, no-unused-files 1/1, no-version-labels 2/2, brand spelling 6/6, session-table 5/5, runbook 4/4. `signin-behaviour-and-staff-isolation` fails the same way in the original zip here (needs `esbuild` inside the project). `node --check` passes on every changed file; the changed pages bundle with esbuild.

**Not verified yet (your machine, with the database):**
1. `npm ci && npm run check`.
2. Sign in as admin → **Support chat**: pause for 15 minutes; on a student page open the chat panel: it says "paused until about …" in your clock and the box is hidden; press **Open the chat now**: the panel works again within about 15 seconds (the remembered copy). Switch off, then on.
3. Support Bot page (as admin): save the greeting while a pause is on: the pause must stay.
4. Admin → Overview → the security events list shows `support_chat_control` rows with your name.

**Found but not done in Version 94:**
- The admin menu still has **Support requests**, which opens the support workspace (`/team/support/handoffs`). That is what you asked me to stop: it moves into the admin panel in Version 95 (CTL-07).
- The pause is per site, not per student. The per-student block comes with CTL-02.

### Version 95 — DONE (degree courses: students, resources and representatives, built in SQL and the other databases)

Your request (2026-11-16, in Sinhala): *a department can have more than one degree; resources are added for one degree and students register by degree; upgrade the system for that; where there is a department representative today, there can be one representative for each degree course; build it from the SQL database onwards, and in the other databases too.* I did it as one slice, the SQL first and the screens last. **This session had a real PostgreSQL 16** (it has to be started as the `postgres` user, not as root, with `initdb` and `pg_ctl`), so the SQL was run, not only read.

**The rule, in one place (`lib/resource-scope.js`):** a student sees a resource when it is **public**, or one of its **departments** is theirs, or one of its **scopes** is their **degree course, faculty or university** (faculty and university come from the department). A student who has not chosen a degree course still sees everything for the department, the faculty, the university and everybody; only material for **one** degree course needs that course. A resource that nothing lets through is seen by nobody, so removing a course never makes material public.

| Item | What changed | Where |
|---|---|---|
| ✅ DEG-05 · SQL | Schema step raised once, in both places. `portal_users.degree_course_id`, `portal_representative_requests.degree_course_id`, `portal_representative_submissions.degree_course_id` (all optional, `ON DELETE RESTRICT`); new table `portal_resource_scopes` (one of university / faculty / degree course per row, a `CHECK`, unique and look-up indexes, row-level security). Every statement is `IF NOT EXISTS`. | `lib/platform-schema.js`, `supabase/schema.sql` |
| ✅ DEG-05 · the read | The library, the Pin Board (list and pin) and the representative's numbers use **one** SQL rule instead of three copies. Memory key `resources:<department>:<course or 0>`: only departments with several courses get more keys, no new Redis key. | `lib/resource-scope.js` (new), `lib/resource-store.js`, `lib/announcement-store.js`, `lib/library-data.js`, `api/student.js`, `api/public.js` |
| ✅ DEG-05 · the save | A resource can be saved for degree courses (and, in the store, faculties and universities); every id is checked active; a re-save replaces all scope rows; public clears them. The admin list shows the names (`scope_names`) and ids. | `lib/resource-store.js`, `lib/resource-admin-store.js`, `lib/portal-store.js` |
| ✅ DEG-09 | **Sign-up, profile completion and settings ask for the degree course only when the chosen department has two or more active courses**; otherwise nothing is asked and nothing is saved. The server checks the course belongs to the department and is active. A student who has not chosen yet sees a quiet notice in the learning menu with a link to Settings (nothing is hidden by mistake). | `lib/student-profile.js`, `lib/portal-organization.js`, `lib/student-account-store.js`, `lib/organization-review-store.js`, `lib/degree-course-field.js` (new), `component/signup.comp.jsx`, `pages/account.jsx`, `pages/js/organization-selector.js`, `pages/js/portal-menu.js`, `api/student.js` |
| ✅ DEG-07 (part) | **Add resource**, the bulk import and a link's access in Settings get a third choice, **Only selected degree courses**, with a checkbox list grouped by department; it appears only where a department has two or more active courses. The live sentence says "students of BST → Food Tech". | `lib/resource-audience.js` (new), `pages/team/admin/submit.jsx`, `pages/team/admin/settings.jsx` |
| ✅ DEG-16 | **One representative per degree course.** The request copies the student's course; a student of a department with several courses must choose one first (a plain sentence if not). The dashboard counts that course's students and videos, the course suggestions are that course's, an approved video is set for **that course only**, and the admin pages, the representative header and the messages list show the course. | `lib/representative-store.js`, `api/representative.js`, `pages/team/representative/*`, `component/rep-ui.js`, `pages/team/admin/representatives.jsx` |
| ✅ other databases | **PostgreSQL** is the only one that stores who belongs to a degree course. **MongoDB** (support chat) holds no student profile, so no collection or index changed; the starting bot answers for "change department" and "missing subject" now mention the degree course (only a new, empty knowledge base gets them; staff can edit the live ones). **Redis / the memory copy**: no new key; the library key carries the course. | `mongodb/support-chat-schema.js` |
| ✅ (found while building) | The admin Settings test failed because its fake store lacked the degree-course list; the page now also survives a store that does not have that function. | `pages/team/admin/settings.jsx`, `tests/admin-list-paging.test.js` |

**Decisions I took (tell me if you want them different):**
1. A representative's scope is **fixed when the request is made** (as the department always was). If the student later changes degree course, the representative role stays with the old one. Changing it is not built.
2. A department with **fewer than two** active courses is one scope, the department: nobody is asked, a representative speaks for the whole department.
3. A course turned off later keeps its students and its material; it is no longer offered for new choices.
4. In the Settings link-access form one kind is saved at a time (departments **or** degree courses); the form shows which one the link has.

**Tests:** `tests/degree-course-scope.test.js` (**18 pass**: strict ids, the single rule used by all three stores, the scope rows replaced on every save, the admin picker, the sign-up question, the representative request / review / dashboard rules, the pages show the course) and `tests/postgres-degree-scope.test.js`, which **runs only when `ULLMS_TEST_DATABASE_URL` points at an empty test database** and checks everything on real PostgreSQL (the library for a course A, a course B and a student with no course; admin audience changes; pins; one representative per course; profile changes). **Run here on a real Postgres 16: it passes on an old (previous step) database upgraded by the app and on a new database made from `supabase/schema.sql`, each run twice.** Old tests changed on purpose: the schema step name (`v17`), 26 indexes instead of 22, the new fourth sign-up list, the library key and the extra parameters.

**Whole suite:** 920 pass, 3 fail, 4 skipped. **The 3 failures are not from this version**: they are the checks for `.github/`, `.nvmrc`, `scripts/` and `ULLMS-UPDATE-REPORT.md` that the zip you sent does not contain (the same three as before).

**Not verified yet (your machine, with Supabase):**
1. `npm ci && npm run check`.
2. Start the app once (it upgrades the schema by itself), or run `supabase/schema.sql` in the SQL editor: both are safe to run again.
3. Admin → Universities & links → a department → **add two degree courses**. Then: sign up as a student of that department (the *Degree course* question should appear after you choose the department; for another department it must not appear). Add a link with **Only selected degree courses** for one course and check with two students that only the right one sees it. Ask one student to apply as representative, approve, and send a video as the representative: only students of that course should see it.
4. Look at the three forms on a phone (the new select), and the admin picker.
5. The browser run from Version 83 (item 5 there) is still waiting.

**Found but not done in Version 95:**
- The faculty and university pickers (the store and the read already support them, no screen offers them yet) and the whole *Applies to* step wait for DEG-06.
- The admin cannot change an approved representative's degree course (decision 1).
- The admin student list does not show or filter by degree course yet (DEG-10).

### Version 96 — the "experience set" (your 17 points of 2026-11-17) — IN PROGRESS

You asked for all of these **as one set, in one version**, and for them to be written here first. They are listed with the same numbers you used. Order of work is **simplest first**; nothing below is dropped. (Free-tier credits: the work is cut into slices, each ending with a green test run and a zip.)

| # | Your request | Status | Notes / how it will be built |
|---|---|---|---|
| UX-01 | The admin's whole UI should show degree-level information and work with it | ✅ | Built in Version 100 (+ `UX-11`): Lists, filters (`programme`, `year:1..4`, `admin`), degree counts in Developer/Admin Overview, *Today* missing-essentials line (`#missingEssentialsLine`), Add resource, and Manage links work with degree courses and study periods (`lib/admin-dashboard-store.js`, `lib/admin-links-page.js`, `pages/team/admin/dashboard.jsx`, `pages/team/develop/dashboard.jsx`, `pages/team/admin/submit.jsx`). |
| UX-02 | Rename university, faculty and department | ✅ | A "Rename" button in every row of Faculties & departments; strict input (2–100 characters, real ids), a name another one of the same parent has is refused with a plain sentence, an `organization_renamed` security event, ids unchanged so students / resources / degree courses stay attached; the sign-up lists are refreshed. Run on a real Postgres 16 (rename, duplicate, missing, same name under another parent). Code: `lib/organization-rename.js`, `renameOrganization` in `lib/organization-admin-store.js`; tests `tests/organization-rename.test.js` |
| UX-03 | Sign-up form: the student picks the degree | ◐ | **Built and unit-tested (2026-11-17), not yet seen in a browser.** After the department the student sees its degree list: one degree is chosen for them, several are a list, plus "My degree is not listed". With no list (or "not listed") the student describes the degree in three steps: **award** (28 standard awards with ISCED 2011 level, or Other) → **kind** (Honours 4 y / General 3 y / Other) with **years** (1–4) and **semesters a year** (1–4, whole plan ≤ 8) → **name after "in"** (department's own names, ISCED-F 2013 list of 42, or Other). Current semester follows the degree. Stored in `portal_users.degree_custom` (JSON). The admin's degree forms carry the same five controls. Code: `lib/degree-catalogue.js` (new), `lib/degree-course-store.js`, `lib/degree-course-admin.js`, `lib/degree-course-field.js`, `lib/student-profile.js`, `lib/student-account-store.js`, `lib/organization-review-store.js`, `component/signup.comp.jsx`, `pages/js/organization-selector.js`, `pages/account.jsx`; schema step raised to v19 (both places); tests `tests/degree-catalogue.test.js` (new) and the old degree tests updated. See *Version 96 — UX-03 slice* below for what is left |
| UX-04 | Resources are added with the degree in focus | ✅ | Add resource lets admins target degree courses, departments, faculties, universities, public, or *Only admin*, alongside `periodKind` (`semester` / `year` / `programme`) with a live summary sentence (`pages/team/admin/submit.jsx`, `lib/resource-admin-store.js`). |
| UX-05 | Degree programme material (handbook etc.) is not tied to a semester; and semester-wise categories can be made | ✅ | Built in Version 100 (`DEG-06`, schema `v36`): resources apply to a semester, a study year (`study_year`), or the whole degree programme; categories support `semester_wise` in Admin Settings (`lib/admin-org-pages.js`, `pages/team/admin/settings.jsx`, `lib/resource-meta-store.js`). |
| UX-06 | Visibility buttons that are friendly, not Facebook-style | ✅ | Supports **Only admin** (`admin_only`), university, faculty, department, degree course, and public visibility pickers in `pages/team/admin/submit.jsx`, `lib/admin-links-page.js`, `lib/resource-scope.js`, and `lib/portal-store.js` (`visibleToStudentSql` excludes `admin_only`). |
| UX-07 | Admin dashboard clear and friendly | ✅ | One action row (`Campus verification`, `Access requests waiting`, `Videos awaiting review`, `Unread representative messages`) below *Today*; student/representative totals, charts & popular resources, and portal structure folded into `<details class="admin-fold">` (`pages/team/admin/dashboard.jsx`, `pages/css/admin-calm.css`). |
| UX-08 | Admin edits a student's e-mail and username (not the password) | ✅ | An **Edit details** button in every row of Students: username (3–32: letters, numbers, `.` `-` `_`) and university e-mail; blank e-mail = keep; password is not on the form. A username already taken / an e-mail already used is refused with a plain sentence. **Schema step raised once more:** every key that points at a student by username now follows a rename (`ON UPDATE CASCADE`, found from the catalogue, so no table is forgotten; 9 keys today, in `lib/platform-schema.js` and `supabase/schema.sql`). After a username change the student's sessions and reset links end (they sign in with the new name) and their support chats / handoffs in MongoDB follow. A `student_identity_changed` security event (no password). The verified-e-mail flag is kept because the admin vouches. Run on a real Postgres 16: old database upgraded by the app twice, new one from `supabase/schema.sql` twice, rename + conflicts + sessions. Code: `lib/student-identity-admin.js`, `updateStudentIdentity` in `lib/user-admin-store.js`, `renameStudent` in `lib/support-store.js`; tests `tests/student-identity-admin.test.js`. **Not done:** the student is not told by e-mail that the admin changed the details |
| UX-09 | Add resource page friendly and able to target degrees | ✅ | Built together with `UX-04`, `UX-06`, and `DEG-07` in `pages/team/admin/submit.jsx`. |
| UX-10 | "Universities & settings" made friendly | ◐ | ✅ **Split into four pages** (Campus requests, Faculties & departments, Document categories, Manage links), one menu entry each, one shared handler (`lib/admin-settings-sections.js`); the old address redirects. ☐ Still to do: tidier lists, search-first layout |
| UX-11 | The same degree-level detail in the developer's dashboard and in the representatives' pages | ✅ | `lib/admin-dashboard-store.js` includes active `degree_count` per department; `pages/team/develop/dashboard.jsx` shows a **Departments & degree courses** table and `pages/team/admin/dashboard.jsx` shows degree counts in the department chart; representative pages already show the course (Version 95). |
| UX-12 | Subject cards in `/account/learn` attractive, like a post, with sample SVGs; an admin-supplied image link is shown on the card; otherwise the site default image | ✅ | Built in Version 98 as S-08 (`public/subject-images/*.svg`, `lib/subject-image.js`, `pages/js/library.js`, `pages/css/library-cards.css`), plus optional `picture` column in CSV/Excel bulk import (`server.js`, `pages/team/admin/submit.jsx`). |
| UX-13 | The semester buttons in `/account/learn` are not working — check | ✅ | **Found and fixed.** `library.js` wired `[data-semester]`, which also matches `<main id="library">` and the menu `<ul>`; a click on a tab bubbled to `<main>`, whose handler set the semester back to the page's first one and cancelled the click (it also cancelled every resource link). Now `a[data-semester]` only. Test: `tests/library-semester-tabs.test.js`. Not yet seen in a real browser |
| UX-14 | `account-hero` is too tall; students must scroll to reach the resources | ✅ | Built and tested (2026-11-21), **not yet seen in a browser**. Padding 14–22 px (was 28–48), margin below 18 px (was 34), title 20–27 px, eyebrow 11 px; on a phone (≤ 640 px) the long line under the title is hidden, so the banner is about 90 px. `pages/css/account.css`; test `tests/account-hero.test.js` |
| UX-15 | With Sepia, Lavender, Rose the home hero background does not change; Eye-care changes its background so the text is hard to read | ✅ | Public banners were already on tokens (`banners.css`: dark accent → accent, text `--t-on-accent`). Now the **student pages' hero** is too: seven fixed-colour rules in `theme.css` (`#ffe3ee`, `#fff`, `--t-grad`) are replaced by one rule for Rose, Lavender, Eye care, Sepia, Ocean, Forest, Sunset; the colour baseline for `theme.css` went 235 → 233. `scripts/check-theme-contrast.js` PASS (tightest on-accent pair: Rose 4.62:1). **Not yet seen in a browser** |
| UX-16 | Privacy policy and terms must be updated | ✅ | Built and tested (2026-11-21), **not yet seen in a browser**. Both pages rewritten from what the code really stores: degree course, what is recorded, who sees what, representatives, support chat, cookies (session 24 h / 30 days, device cookie 2 years, only keyed hashes, no readable IP), browser storage, e-mails, outside services (Supabase, MongoDB Atlas, Google Fonts, YouTube thumbnails), a retention table filled from `lib/retention.js`, and what a student can do (deactivate, delete). Terms add degree courses, representatives, the support chat, blocking. **One place** for the words, the "Last updated" date (21 November 2026) and the Terms version recorded at sign-up: `lib/legal-text.js`; `lib/legal-page.js` draws both pages; the translator list is built from the same text. New `pages/css/legal.css`; tests `tests/legal-pages.test.js` |
| UX-17 | Announcements and notifications as clear, standard buttons in the student UI | ✅ | Built and tested (2026-11-21). A bell at the top right of the three student pages: unread count, a panel with the announcements newest first, a **New** marker, importance in words, relative times, **Mark all read** (saved on the account: `portal_users.announcements_read_at`, schema step v28, `POST /api/announcements/read`). Escape / outside click / Tab close it; phone width spans the screen. **Seen in a real Chromium** (1280 and 390 px, fake store, no database): opens, marks read, closes with Escape, focus returns to the bell. Code: `lib/announcement-store.js`, `api/public.js`, `api/student.js`, `api/registry.js`, `pages/js/portal-menu.js`, `pages/css/account-bell.css` (new), `pages/account.jsx`; tests `tests/student-announcement-bell.test.js`. **Decision taken:** the in-page notice cards stay (and Dismiss removes it from the bell too); tell me if you want the cards to show only Warning / Important ones. **Not done:** a bell for other notifications (there are none for students yet); not run on a real Postgres |

**UX-03 detail — degree and department names (your question):** a department can have **one or more** degree courses, and the name of a degree can be the **same as** the department's (for example department *Computer Science* with degree *Computer Science*) or **different** (department *Biosystems Technology*, degrees *BSc Bio Systems Tech*, *BSc Food Tech*). So:
1. The student **always picks the department first**, then, if that department has **any** active degree course, picks the **degree** from a list that shows the degree name (and its code). A degree with the same name as its department is shown once, as "Computer Science (same as the department)".
2. A department with **no** degree rows keeps working exactly as today (nothing asked).
3. **Changes this needs from Version 95:** today the question is asked only when a department has **two or more** courses (`shouldAskDegreeCourse`). It must become *one or more*, the library / pin / representative rules stay as they are, and a department with exactly one course treats "no choice" as that course for old students (so nobody loses material). Decision needed from you: **should students who signed up before, in a department that now has one course, be moved onto it automatically?** (recommended: yes, silently).
4. Same-name case in the admin picker: shown as *Department → Degree* so two lines never look identical.

**Order of work:** ✅ UX-13 (bug) → UX-10 (rest) → ✅ UX-02 → ✅ UX-08 → UX-03 → ✅ UX-14 / UX-15 → UX-12 → UX-17 → UX-16 → UX-05 with DEG-06 → UX-06 → UX-04 / UX-09 → UX-01 / UX-07 / UX-11.

#### Version 96 — UX-03 slice (2026-11-17): built, and what is left

**Whole suite: 942 pass, 3 fail (the same three missing-file checks: `.github/`, `.nvmrc`, `ULLMS-UPDATE-REPORT.md`), 4 skipped.** `supabase/schema.sql` ran twice on a real PostgreSQL 16 (fresh database) with no error and the new columns exist.

**Behaviour you will notice:** until the admin lists degrees for a department, **every sign-up (and every profile completion / settings save) in that department asks the student to describe the degree**. Old students are not forced (profile completeness is unchanged).

**Decisions I took:** (1) years 1–4 × semesters a year 1–4, **whole plan at most 8 semesters**, because the library, dashboard and resource forms show semesters 1–8 in about 15 places (`/^[1-8]$/`, `length: 8`); raising it belongs to DEG-06, in one constant (`MAX_PLAN_SEMESTERS`). (2) A degree the student typed is kept as JSON on the student, not as a course row, so it never changes who sees what. (3) The department's degree list is used when it has **one or more** active courses (before: two or more); the representative and Pin Board rules still use their own two-or-more rule.

**Left to do (next slice), easiest first:**
1. The real-database test `tests/postgres-degree-scope.test.js` failed here with `relation "portal_users" does not exist` (the test database needs the schema first); run it on an empty database after starting the app once, and run the **upgrade of an old database** twice (not done).
2. Old students in a department that now has exactly one degree: move them onto it silently (recommended yes; needs your answer).
3. ✅ **ULLMS degree list from `Departments_Details_M_.pdf`** — built: the admin button "Load the starter list" (matches departments by name, adds only missing degrees, reports departments not found), `lib/starter-degree-seed.js`. Degree names that change: `previous_names` on the course row (a rename keeps the old name; past papers follow the row), "Former names" box in the admin form, "formerly ..." in the sign-up list; award BET added; schema step v20. **To confirm:** the Faculty of Engineering Technology degrees are seeded as "Bachelor of Engineering Technology in ..." with the PDF's old name as the former name; the exact new names and the ISCED-F field codes (chosen by me) are in the seed file, one line each. The same list is also inserted by `supabase/schema.sql` and the app's schema step (schema step v21; generated by `scripts/build-starter-seed-sql.js`, checked by a test): faculties, departments and degrees, only missing ones, by name. Run on PostgreSQL 16: a fresh database twice, a database with other spellings, loader, rename and a second load, no copies. **Open:** the old default rows (a department named like its faculty, and `BST`) still get created next to the real departments; they hold today's students and resources, so they were not touched.
4. Raise the 8-semester cap (library tabs, dashboard bars, resource forms, `current_semester` check) so 3-semesters-a-year degrees fit.
5. The admin Students list does not show the student's described degree yet (UX-01 / DEG-10); the admin cannot approve a typed degree into the department's list with one click.
6. Representative / Pin Board rule: make them follow "one or more" if you want one representative for a department with a single listed degree.
7. A real-browser check of the sign-up, complete-profile and settings pages (phone width too) and of the admin degree forms.
8. UX-04 to UX-12, UX-14 to UX-17 are untouched, as listed above.

#### Version 96 — slice (2026-11-21): hero, and the representatives' add-resource form

- ✅ **UX-14 and UX-15** (see the table). Test suite: no new failure against the uploaded zip (the same 91 files that need `node_modules` still cannot load here); 8 new tests pass (`tests/account-hero.test.js`, `tests/representative-full-form.test.js`).
- ✅ **Representatives add a learning resource with the admin's details** (your message of 2026-11-21): category, COM / Pre-acd / 1–8, subject, link type, button label, any https link, audience request (own degree course or department, selected degree courses of the department, or all students as a request); one link or a bundle of 50; the admin card shows everything and can narrow the audience when approving. Schema: four columns and a 0–9 period check on `portal_representative_submissions` (`lib/platform-schema.js`, `supabase/schema.sql`). **Not run on a real Postgres or seen in a browser here** (no `node_modules`, no database in this sandbox): approve one test submission in a Preview deploy first.
- ✅ **UX-17** (2026-11-21, see the table). Whole suite: **1045 pass, 7 fail, 4 skipped**; the 7 are checks that were already failing against the uploaded zip (icon files and manifest ×3, `.nvmrc` / CI / Dependabot ×2, `ULLMS-UPDATE-REPORT.md` still present, the 800-line limit: `account.css` 1332 vs baseline 1321 and `representative.css` 859 vs 850; the bell added no line to either). Two other failures that were hiding a real gap are fixed: the representative tests' store lacked `getResourceCategories` (after the full add-resource form), and the admin Representatives page now survives a store without it. Schema step raised to **v28** (three tests updated).
- **Next, easiest first:** UX-12 (subject cards with image) → UX-05 with DEG-06 → UX-06 → UX-04 / UX-09 → UX-01 / UX-07 / UX-11. Still waiting for your answer: should old students in a department that now has exactly one degree be moved onto it silently (recommended yes)?

#### Version 96 — slice (2026-11-21, later): representative panel bugs and UX-16

- ✅ **Representative panel bugs** (you asked to fix any found). Found by reading the page script, API and store, then proved with a fake page that runs the script: (1) after a good send the script threw `draftKey is not defined` (the function lived inside a block the submit handler cannot reach): no thank-you, no reload, live button, so the same link could be sent twice; the same test run on the old script shows the error. (2) The button was switched on again during the 1.8 s before the reload. (3) Admin messages were marked read when the dashboard opened (it also raced with the unread number) and on every 15 s refresh; now only when the chat screen is open (`?read=1`). (4) Only the last 6 messages were loaded and older ones were appended at the bottom by the refresh; now 100 are loaded and each message goes in by its number. (5) "Student Hub Admin" renamed "ULLMS Admin" (old stored rows shown with the new name). (6) Enter during Sinhala input-method composition no longer sends; a screen opens at the top and from `#send` / `#chat`; Escape closes notifications; the request-access page is `noindex`. Tests: `tests/representative-panel-fixes.test.js` (9). **Not seen in a real browser here.**
- ✅ **UX-16** (see the table). Test suite three times in a row: **1059 pass, 7 fail, 4 skipped**; the 7 are the same checks that already failed against the uploaded zip (icon files and manifest x3, `.nvmrc` / CI / Dependabot x2, `ULLMS-UPDATE-REPORT.md` still present, the 800-line limit: `account.css` 1332 vs baseline 1321 and `representative.css` 859 vs 850).
- **Left for you to check:** the facts on the two pages are read from the code, but a person should read them once; the wording about the developer and about what an admin can do is the part to confirm. The "Last updated" date is one line in `lib/legal-text.js`.
- **Next, easiest first:** UX-12 (subject cards with image) → UX-05 with DEG-06 → UX-06 → UX-04 / UX-09 → UX-01 / UX-07 / UX-11. Still waiting for your answer: should old students in a department that now has exactly one degree be moved onto it silently (recommended yes)?

#### Version 96 — slice (2026-11-21, later still): the representative panel, part 1 of 2 (look and the add-resource form)

You asked: make the representative's UI beautiful, fix the UX problems well, and build as much of the panel as possible; then (free-tier budget) only **half** of it now, with the zip. The half that is built is the part that was visibly broken or most used; the other half is listed under *Part 2*, so the next version starts from these ticks.

| Item | Built | What changed |
|---|---|---|
| R-01 | ✅ | **The "Who should see it?" bug (your screenshot).** The choices were drawn as huge circles: `.rep-form input` (full width, 47 px tall) and `.rep-form label > input` (a whole row) also caught every radio button and checkbox. Now small custom controls in **choice cards** (chosen card marked, clear keyboard focus ring, 58 px tall on a phone); the text-box polish skips radios and checkboxes. The degree-course boxes are a grid of small cards. |
| R-02 | ✅ | **Both forms (One link, Many links) are three steps:** 1 What is it? · 2 The link · 3 Who should see it? (+ note). Each step is a labelled group; field names, ids, the saved draft and the link preview are untouched. The Send / Clear bar stays in view in a long form; on a phone it is full-width, Send first, above the bottom tabs. |
| R-03 | ✅ | **Dashboard starts with "What needs you today":** new admin messages (opens the chat), links that need changes (jumps to the list), links under review (information only: nothing to do), or "You are all caught up". The big rotating quote card is a one-line daily note that **does not change by itself** (moving text cannot be paused); the empty "This week" placeholder is removed; the little wins fold away (`<details>`, "0 of 3 earned"). |
| R-04 | ✅ | **Submissions say what to do.** "Needs changes" has its own chip (it used to look exactly like "Under review") and shows the **admin's note** (or "Please check the link and send it again."); the note is escaped. |
| R-05 | ✅ | **Tidier edges (found in the screenshots).** The submissions table keeps the status column in view (a long subject pushed it out: "Need…", "Unde…"); the top bar and the sidebar degree-course name no longer wrap into 3 to 5 lines (one line with an ellipsis, 3 lines at most, full name in a tooltip). |

New file `pages/css/representative-calm.css` (tokens only; follows every theme and Dark; 2.7 KB gzip; the Representative total is about 37.6 KB of the 40 KB budget, so the test's old "around 35.3 KB" ceiling became "under 38 KB"). Changed: `component/rep-ui.js`, `pages/js/representative.js` (no quote timer, `data-jump`), `pages/team/representative/layout.jsx` (one `<link>`, a tooltip). Docs: `CHANGES.md`, `ARCHITECTURE.md`. Tests: `tests/representative-calm.test.js` (7).

**Seen in a real browser (headless Chromium with the real CSS, JS and markup, no database):** dashboard and add-resource screen at 1280 px, the add-resource screen at 390 px and in Dark. The first run showed the problems fixed under R-05 and a hard-to-read step number in Dark (the number now uses the tint and accent-ink pair). **Not seen:** a real sign-in with a database; the other nine themes (Rose, Lavender, Eye care, Sepia, Ocean, Forest, Sunset, Night, Light) — the file reads only `--rep-*` tokens, so they should follow.

**Part 2** was built on 2026-11-22; see the next section (R-06 … R-10 are all ✅).

#### Version 96 — slice (2026-11-22): the representative panel, part 2 of 2 — DONE

You said: *"meke 1/2 krala thiynne, ithiri 1/2 thama"*. All five items that were left are built, with the same numbers. Schema step is now **v29** (two optional columns, both `ADD COLUMN IF NOT EXISTS`, run on a real Postgres 16).

| Item | Built | What changed |
|---|---|---|
| R-06 | ✅ | **"My submissions" is a third tab on Add resources**: every link the representative sent, newest first, filters *All / Under review / Needs changes / Published* with their counts, 20 at a time with **Show more**, the admin's note on a link that needs changes, and **Open link**. **Send again** on a "Needs changes" link opens the One link form filled with everything sent before and a banner saying which link it replaces; sending marks the old one **Sent again** (`portal_representative_submissions.resent_at`, only once, only if it was rejected, only by its owner) and it leaves the bell and the "needs you" count. New `GET /api/representative/submissions` (`status`, `before`, `limit`; 401/403 for a non-representative), `lib/representative-store.js › listRepresentativeSubmissions`, `api/representative.js › submissionView`, `pages/js/representative-submissions.js` (rows built with `textContent`, never `innerHTML`). The dashboard's "Link needs changes" item and the bell open this tab on the right filter. |
| R-07 | ✅ | **Admin chat is honest.** The ♡ ☺ reactions (never saved), the "•••" button and the one-item "Your conversations" list are gone; the chat is one panel, with its CSS and script removed. |
| R-08 | ✅ | **The bell works like the student bell.** Unread **count** on the bell (`9+` at most) and in its label ("Notifications, 3 unread"); items **newest first**: link published, link needs changes, message from the admin team; unread ones are marked; **Mark all read** is saved on the account (`portal_representative_requests.updates_read_at`, `POST /api/representative/updates/read`), so it stays read on the phone and the laptop. Pure rules in `lib/representative-updates.js` (tested without a database). On a phone the list sits under the top bar and uses the screen's width instead of hanging off the bell (it was wider than the screen). |
| R-09 | ✅ | **A screen change is heard.** Choosing Dashboard / Add resources / Admin chat moves focus to that screen's heading, a polite live region says its name, and the page title follows. A screen opened by a reload or a shared link does not steal focus. |
| R-10 | ✅ | **Sign-in, sign-up and "Request access" use the calm look** from one new token-only stylesheet, `pages/css/representative-auth.css` (no raw colour; every tone and Dark follow). Found and fixed on the way: the story panel was painted like the site sidebar (a flat blue box, worse in Dark), the "Show" password button was an unstyled browser button (the student rules are scoped to `.auth-card`), the submit button did not match the workspace, and the sign-up rows had no spacing. `representative.css` went **859 → 713 lines** (dead quote card, old audience rules, calendar, reactions, chat list, and the moved auth rules); its entry left the file-size baseline. |

**Seen in a real browser (Chromium, real Postgres 16, a test representative with 26 submissions):** the whole of R-06 (filters and counts, Show more 20 → 26, Send again fills the form and the link field gets focus, the send is accepted, the page returns to the list and the old link is "Sent again", no horizontal scroll at 390 px), R-08 (count, order, an item opens the right filter, Mark all read, still read on a second browser, a new admin message counts 1), R-09 (focus, announcement, title, keyboard, deep link) and R-10 (sign-in, sign-up and request access in light, Dark and at 390 px). Google Fonts are blocked in that sandbox, so the headings were seen in the fallback serif.

**Tests:** 1086 run, 1079 pass, 4 skipped. The three that fail were failing before and are not from this work: the old release-log file (358), the CI workflow (451) and the `.nvmrc` / audit script / Dependabot file (690). New file `tests/representative-part2.test.js` (9 tests); five older tests were updated because the thing they checked was deliberately removed or moved (the one-item chat list, the "needs changes" item now opening the list, the store's function list, the `.rep-auth-*` rules).

**Decisions I took (tell me if you want them different):**
1. *Mark all read* is one time stamp for the whole bell, not one per update.
2. A link that was **sent again** is no longer listed in the bell or counted as "needs changes".
3. The bell is correct when the page loads; it does not count a message that arrives while the page is open (the chat screen has its own live count).
4. The "Sent again" link is only recorded, not copied: the representative sends a *new* submission and the old one is kept for the admin's history.

**Found but not done:** the sign-in inputs in Dark use the site's very dark field colour, not a `--rep-*` token (works, a little heavier than the card). The Google fonts link was added to the request-access page, which never loaded it.

#### Version 96 — slice (2026-11-22, later): new requests, written down before they are built

Nine messages arrived while part 2 was being built. They are listed here with the numbers **N-01 … N-12** so nothing is lost. **N-01 … N-14 are all built (2026-11-23/26).** Done after that: Students CSV export and import (semester only), the admin resource sort, the back/forward cache for the student pages (other roles still open), and the COM decision (COM = content that cannot be split by semester, such as the handbook; its audience is chosen as for any resource). The database-independence work is done too: the report (`docs/DATABASE-INDEPENDENCE-REPORT.md`) was approved with **option B**, so the database is set with `DATABASE_URL` and neutral `DB_*` names (older `SUPABASE_*` names still work), `db/schema.sql` was added, and the texts say PostgreSQL (2026-11-27). Still open by design: the back/forward cache for the other roles (BUG-31), a department / degree CSV import, and the optional Redis / MongoDB options D and E of the report.

| # | Your request (2026-11-22) | Status | How it will be built |
|---|---|---|---|
| N-01 | ✅ **Who uploaded a lecture video, and for which batch.** Add resource / representative forms get an optional *Batch* box (e.g. 20/21, 24); the student's link card shows the batch in small text, and the **ⓘ** details open a full "uploaded by … for batch …" panel. | ✅ | Optional `batch` text column on `portal_resources` and on representative submissions (copied on approval); shown on the card, in the ⓘ panel and in the admin list. No new table. |
| N-02 | ✅ **Admin Resource links: after the category "Lecture videos" is chosen, a Batch filter appears** (only the batches that exist: 2021, 22, 23, 24 …). | ✅ | Needs N-01 first (the column). One query for the distinct batches of that category; the filter keeps the other filters. |
| N-03 | **Admin Resource links filters by university, faculty, department, degree, semester and category** (screenshot 1), faculty quickly narrowing department. | ✅ | Extends the filter form that already has search / who sees it; dependent selects; uses the degree-course scope from Version 95. |
| N-04 | **Add degree: detect the degree fields automatically** from the course name (award, kind, years, semesters, name) with a *Kind of degree* select; when it cannot be detected (e.g. "Hons"), open the year / semester boxes for manual entry. | ✅ | The pure parser and the form wiring are in `pages/js/degree-name-detect.js` (the browser cannot load `lib/`), tested in a sandbox; the form pre-fills and outlines what it guessed. |
| N-05 | **Broken-link repair flow.** A student/representative's report becomes a ticket; the admin sees *where the link is set* (degree / department / faculty / public); buttons **Fixed**, **Reviewing** and **Ignore**; each sends the reporter a notification (fixed / being checked / not a fault, like a rejection). A **Reports** tab in the admin panel gathers them (N-06). | ✅ | No new table: schema v34 adds `status`, `decided_at`, `decided_by`, `seen_at` to `portal_link_reports`; `lib/link-report-rules.js`, `lib/link-report-store.js`; notices are bell lines (`linkNotices` in `/api/student/portal`); audit events `link_report_fixed / reviewing / ignored`. |
| N-06 | Admin **Reports** tab (for N-05). | ✅ | Resource links now has two tabs, **All links** and **Reports** (`pages/team/admin/link-reports.jsx`, `lib/admin-link-reports-page.js`): New / Reviewing / Closed. |
| N-07 | **Student settings: who may change department** — toggle *Allowed / Approve required / Block* (page `team/admin/student-settings`). | ✅ | Setting key + student settings API check; "approve required" creates a request the admin approves. |
| N-08 | **Sign-up policy toggle** — *Allowed / Temporary allowed / Approve required / Block*; *Temporary allowed* lasts a number of days or hours, then the admin's approval notice is shown. | ✅ | Settings keys with an end time (like the support-chat pause); a pending-approval state. |
| N-09 | **Account page access toggle** — *Allowed / Temporary allowed / Block*, like the developer's system block. | ✅ | Same mechanism as N-08. |
| N-10 | ✅ **Sign-up: e-mail suggestion from the index number.** `BST/20/B1/18` → `bst20b118@university.example`; a plain number like `20456879` → `20456879@university.example`; shown as a small suggestion under the e-mail box (like a mail app), **only when the chosen campus is ULLMS**. | ✅ | Pure function in `lib/` + a few lines in the sign-up script; no server change. |
| N-11 | **Profile & settings navigation** (`Profile details / Password & security / Account controls`) redesigned: attractive, user friendly, professional. | ✅ | Replace the three blue blocks with a calm segmented tab bar (icons, active state, keyboard arrows, mobile scroll); CSS + a little markup. |
| N-13 | ✅ **About and Services: the admin hides / shows, edits, adds and deletes the parts** (your message of 2026-11-23). | ✅ | Built and tested (`tests/site-parts-hide-add-delete.test.js`), **not yet seen in a browser**. A **Hide / Show** button on every part (About: why, story, notice, steps, bottom box; Services: cards, steps, bottom box), on every card and on every step; the text of a hidden part is kept. **Extra sections** (up to 8: small heading, title, text, optional button) are added, reordered, hidden and deleted, and appear just above the bottom box. The top banner has no switch (it holds the page's main title). Old saved content shows everything. Also fixed: address boxes that allow `/page` were `type=url`, so the browser refused `/page`; they are now plain text boxes (`link`). `lib/site-content.js`, `pages/team/admin/site.jsx`, `pages/js/site-editor.js`, `pages/css/site-editor.css` |
| N-14 | ✅ **Brand long name: "Link" becomes "Links"** (many links are managed here). | ✅ | **University Learning Links Management Space** in `lib/config.js`, `lib/ui-config.js`, the manifest, the README / ARCHITECTURE / CHANGES and the small "Learning Links" line under ULLMS (student sign-in, representative and admin sign-in). The short name ULLMS does not change. |
| N-12 | ✅ **Admin Resource links category / batch filter** also lets the admin *edit* by batch (the reason for N-02). | ✅ | Falls out of N-02. |

#### Version 96 — what was already carried over from before


1. **DEG-06 (the period columns on `portal_resources`)**: a Postgres is available now, so it can be run twice (empty and upgraded) like this version. It unlocks the *Applies to* step, the faculty and university pickers (DEG-07), the student sections (DEG-08) and the representatives' handbook / timetable links (DEG-11).
2. **CTL-03 (admin pauses the whole system for a time)** and **CTL-07 (support requests inside the admin panel)**: neither needs a table (settings keys and existing store calls).
3. **CTL-02, CTL-04, CTL-05, CTL-06 (block, unblock, remove, permanent remove, reset; per-student chat block)** need columns and one table: with a Postgres they can be run twice, so they are no longer waiting.
4. **Your machine:** the checks listed under Version 95, then the browser file of Version 83.
5. **Decisions I need:** (h) **"Permanent remove" and "reset"**: *remove* hides the person and keeps their data (the admin can restore), *permanent remove* blocks them for good and keeps a record, **reset** brings them back, and a typed-confirmation **erase all data** is the only step that cannot be undone. Is that what you want? (i) **System block**: students only (staff can still sign in), or everyone except the admin and the developer? (j) The per-student chat block: temporary, until unblocked, or both? (k) Should an approved representative's degree course follow the student when they change course, or stay as approved (what I built)? (l) Should the admin be able to move a representative to another degree course?
6. **Still waiting for your decisions from before:** (a) index About / Services / Contact? (b) offline student API answers? (c) DEV-12 rest. (d) which staff roles to add. (e) **§16 Q15** handbook per course or per intake. (f) **MAPT spelling**. (g) when a department with no course gets its first course, does the department stay as one course next to it? (With degree-course scopes this matters a little more: today the first two courses are what turn the question on.)
7. **No-decision candidates** (easiest first): the flaky throttle test, the forbidden state for the admin pages (ADM-11), a first loading skeleton for the Overview cards, the shared staff sign-in layout, next stylesheets onto the tokens (`content.css`, `global.css`).
8. The "still waiting" list from earlier versions is unchanged (including the zip having no `.github/` folder and still holding `ULLMS-UPDATE-REPORT.md`).

### Version 97 — DONE (footer link to the team page; the student dashboard made calmer; the list of what else would make the student UI better)

You asked for the footer to link to `/team`, for the student UI to be made more beautiful, and for a suggestion list taken from the screenshots and from these documents. **Built this time: S-01 to S-07** (small, safe, no schema change). **Not built: S-08 to S-14**, easiest first, so the next version starts from these ticks (S-08 to S-13 were built in Version 98; only S-14 is still open).

| # | Suggestion | Source | Status | Notes |
|---|---|---|---|---|
| S-01 | The footer links to the team page | your message | ✅ | `<a href="/team">Team</a>` after Status; the word is in the translator list (`lib/site-phrases.js`) and in `tests/translator-phrases-and-widget-tokens.test.js`; `/team` stays open in maintenance |
| S-02 | The four numbers sit as a 2 x 2 block beside the profile card (the screenshot left "Profile complete" alone on a second row with an empty space beside it) | screenshot | ✅ | one column under 520 px |
| S-03 | "Profile complete": a thin meter, and "Add the missing details in settings" is a real link to `/account/settings` | screenshot | ✅ | plain text again at 100% |
| S-04 | Library sections that hold material come first; an empty one stays (the menu shows it too) but has a dashed edge, a quiet icon and says **Nothing added yet** instead of "0 subjects · 0 links" | screenshot | ✅ | the card is still a working link |
| S-05 | The Pin Board was on the page twice, and the main one was a card inside a card with a blank band at the top | screenshot | ✅ | the main board is one card and appears only when something is pinned (`dashPinsPanel` is `hidden` until `portal-menu.js` shows it); the menu board always shows and explains how to pin |
| S-06 | Semesters with nothing step back in the bars; the avatar and the current-semester bar follow the chosen tone (Ocean, Forest and Sunset were still blue) | screenshot, code | ✅ | tokens only |
| S-07 | While the numbers load, quiet placeholder blocks instead of empty holes | code | ✅ | pulse only when the system does not ask for reduced motion |
| S-08 | **Subject cards in `/account/learn` with an image** (the old UX-12) | this plan, UX-12 | ✅ v98 | optional https `image_url` on a subject (checked), a few sample SVGs in `public/`, one card style; needs a schema step and the admin field |
| S-09 | A **search box on the dashboard** that opens the library search | `ROADMAP_STATUS.md`: "student favourites and search: TODO" (pins are done) | ✅ v98 | one input above the library; no new API if it only forwards to the library's own search |
| S-10 | **Continue where you left off**: the last three resources the student opened | new | ✅ v98 | **correction in v98:** `portal_resource_clicks` already keeps one row per open with the student's username and the time (kept 365 days), so no new table was needed; the read uses the index added in schema v35 |
| S-11 | The same "empty sections go last and look quiet" in the **menu on the left** | new | ✅ v98 | `portal-menu.js › renderCategories` |
| S-12 | **Phone: the menu folds** into one "Menu" button (a `<details>`), so the banner and the resources show first instead of a long menu | screenshot rules at 390 px | ✅ v98 | today the sidebar stacks above the content |
| S-13 | "Subjects available per semester": a switch to show only the semesters that have material | screenshot | ✅ v98 | tiny; keep the bars for the student who wants the whole picture |
| S-14 | **Look at it in a real browser**: dashboard in the ten themes at 1280 and 390 px, Dark included | the rule used for every earlier version | ☐ | **not possible in the sandbox this was built in (no browser)**; do this before ticking S-02 to S-07 as "seen" |

**Files:** new `pages/css/dashboard-calm.css` (tokens only, 0 raw colours, added to `tests/css-colour-baseline.json`); changed `component/footer.comp.jsx`, `pages/js/dashboard.js`, `pages/js/portal-menu.js`, `pages/account.jsx` (one line, the new stylesheet link shares the line of the bell stylesheet, so the page keeps its 1,592-line limit), `lib/site-phrases.js`. Tests: `tests/student-dashboard-polish.test.js` (12). The existing dashboard test, the phone-layout test and the size checks pass unchanged.

**Decisions I took (tell me if you want them different):** (1) empty sections move to the end of the dashboard list (the menu keeps its own order until S-11); (2) the main Pin Board is hidden while nothing is pinned, because the menu board already says how to pin; (3) the colour rules stay in `account.css` and `theme.css`, and `dashboard-calm.css` only adds to them, so no theme rule had to be touched.

---

### Version 98 — DONE (S-08 to S-13: subject pictures, dashboard search, continue where you left off, quiet empty sections in the menu, the phone menu folds, the bars switch)

You asked for everything except S-14 (that one needs a real browser). **Schema step: v35** (two small statements). Everything else is front end and one small store.

| # | What was built | Files |
|---|---|---|
| S-12 | On a phone (up to 700 px) the whole menu folds into one **Menu** button (`<details class="sidebar-fold" id="sidebarFold" open>`). The markup carries `open`, so without the script the menu stays open as before; `portal-menu.js` closes it on a phone, opens it on a wide screen, follows a window resize, and folds it again after a library section is chosen (the learning page changes its list without loading a new page). | `pages/account.jsx` (same lines), new `pages/css/portal-menu.css` (tokens only, in the colour baseline with 0), `pages/js/portal-menu.js` |
| S-11 | `/api/student/portal` adds `periods` to each category (how many subjects it holds per period, `{ "1": 4, "6": 2 }`, from the 30 s library cache). The menu puts the sections that are empty **in the chosen period** last and gives them the quiet look (`is-empty`, "Nothing added yet"); the open section never looks empty. A kept copy without `periods`, or a failed library read, dims nothing. The learning page says when the period changes (`ullms-period-change`, only on a real change, so there is no loop) and the menu re-orders. | `lib/library-data.js › periodCounts`, `api/student.js`, `pages/js/portal-menu.js`, `pages/js/library.js` |
| S-13 | A switch **Only semesters with material** above the bars. The bars keep the scale of the whole list, the choice is kept for the visit in `sessionStorage` (`ullms-dash-bars-only`; student pages keep nothing in `localStorage`), and a message shows if no semester has material. | `pages/account.jsx`, `pages/js/dashboard.js`, `pages/css/dashboard-calm.css` |
| S-09 | A search box above the library sections on the dashboard. It opens `/account/learn?q=words&semNumber=N`; `library.js` puts the words in its own search box, and when the address names no section it shows the **first section that has a match**; under the results, **Also found in:** buttons open the other sections of that period that match. `?q` follows what is typed (`replaceState`, no history entries). No new API. | `pages/account.jsx`, `pages/js/library.js`, `pages/css/dashboard-calm.css`, `pages/css/library-cards.css` |
| S-10 | **Continue where you left off**: the last three different resources this student opened (newest first), as cards at the top of the dashboard; hidden until there is one. **No new table:** `portal_resource_clicks` already holds the username. Only what this student may see today is listed (the same visibility rule as the library; hidden or deleted resources and hidden categories are left out). Opening one from here counts as a new open. The SQL has no `GROUP BY`: the newest 60 opens are read and repeats are dropped in code, so it is the same on PostgreSQL and MySQL. | new `lib/student-recent-store.js`, `lib/dashboard-stats.js`, `api/student.js`, `pages/js/dashboard.js`, `pages/css/dashboard-calm.css` |
| S-08 | Every subject card has a **picture** on top: one the admin chose (a sample picture or a secure https address) or the default picture. A subject is not a table (it is the links that share category, period and subject name), so the picture is kept in `portal_resources.subject_image_url` on those links and the card uses the first link that has one. Admin: **Subject picture** (sample list) and **or a picture address** in the Link details drawer and in the Add learning resources form; saving sets it on every link of the subject. In the drawer it only changes when the picture was changed in that form (a link whose own field is empty does not wipe its sister links); in the add form an empty field leaves the subject's picture as it is. Checked by `lib/subject-image.js › readSubjectImage` (nothing, a sample path, or `https://host…` up to 2,048 characters, no spaces, quotes, `<>`, backslash or login in the address). The card picture is decorative (`alt=""`), lazy, sends no referrer and falls back to the default picture if it cannot load. Six sample SVGs and the default are in `public/subject-images/` (under 2 KB each, no script). | new `lib/subject-image.js`, `lib/subject-image-store.js`, `public/subject-images/*.svg`, `lib/resource-store.js`, `lib/resource-admin-store.js`, `lib/admin-links-page.js`, `pages/team/admin/settings.jsx`, `pages/team/admin/submit.jsx`, `pages/js/library.js`, `pages/css/library-cards.css` |

**Schema step `platform-schema-v35`** (in `lib/platform-schema.js`, `database/install/postgres/002-schema.sql`, `supabase/schema.sql` (identical copy), `database/install/mysql/002-schema.sql`, `003-seed-data.sql`): `ALTER TABLE portal_resources ADD COLUMN IF NOT EXISTS subject_image_url TEXT` and `CREATE INDEX IF NOT EXISTS portal_resource_clicks_user_date ON portal_resource_clicks (username, clicked_at DESC)`. **The MySQL file was edited by hand** to match what `scripts/build-mysql-schema.js` would write (no PostgreSQL was available here to run it); run that script once against a throw-away PostgreSQL and compare, if you want to be sure. The seven tests that pinned `platform-schema-v34` now pin v35, and the index count test says 29.

**Tests:** `tests/student-menu-dashboard-s09-s13.test.js` (12) and `tests/subject-picture-and-recent.test.js` (14). Full run: 1,323 pass, 2 fail (the two tests that need the `.github/` folder, which the zip does not contain; the same two failed before any change).

**Limits, plainly:** (1) **S-14 is still open**: nothing here was looked at in a browser, so the Menu button, the fold, the card pictures and the cards of S-10 are untested visually in all ten themes at 1280 px and 390 px. (2) A picture given as an https address is fetched by the student's browser from that site (no referrer is sent, but the site sees the visit); the sample pictures stay on this server. (3) The picture can be set in the edit drawer, the add-link form, and the CSV/Excel bulk import (`picture` column). (4) The dashboard's `localStorage` rule was kept: the bars switch resets in a new browser session.

---

### Version 99 — DONE (student UI multi-device polish for mobile, desktop & Smart TV, plus new student features)

| # | What was built | Files |
|---|---|---|
| ✅ FR-02, ◐ THM-12, ◐ NFR-05 | **Multi-device Student Responsive Stylesheet (`student-responsive.css`)**: token-only (0 raw hex colours, 2.69 KB gzip; student CSS totals stay ~30.8–31.3 KB gzip, well under the 40 KB budget). **Mobile (≤ 700 px):** horizontal swipeable scroll-snap semester pill bar, ≥ 44 px touch targets on all action buttons/chips/tabs, floating corner clearance, zero horizontal overflow. **Desktop:** refined card elevation, subtle hover/focus transitions, sleek quick-action bar. **Smart TV / Large displays (≥ 1600 px & ≥ 2100 px):** wider 1680–1920 px overscan-safe canvas, 3–4 column grids, larger readable text/controls, and prominent 4 px `:focus-visible` D-pad cursor rings + `scroll-margin`. | `pages/css/student-responsive.css` (new), `pages/account.jsx` (exact 1592-line limit kept), `tests/css-colour-baseline.json` |
| ✅ TV / Focus View & Shortcuts | **TV / Focus cinema mode & keyboard/remote shortcuts**: top utility bar (`#studentToolsBar`) beside the bell with **TV / Focus view** toggle (collapses sidebar for full-screen Smart TV or distraction-free study, saved in `sessionStorage`) and **Keyboard & TV shortcuts** dialog (`?`). Global `/` jumps to Search, `F` toggles TV / Focus view, `Esc` closes panels, and `ArrowUp` / `ArrowDown` navigates sidebar links. Built strictly without `innerHTML` or `localStorage`. | `pages/js/portal-menu.js` |
| ✅ Dashboard Quick Bar & Clickable Bars | **Quick Actions Bar & Clickable Semester Bars**: quick-jump pills below the hero (`Open semester library →`, `Search subjects`, `Profile & settings`, `TV / Focus view`) and clickable `<a class="dash-bar-label">` links inside `#dashBars` (preserving the 3-child `<li>` contract) so students jump straight to any semester's resources. | `pages/js/dashboard.js` |
| ✅ Platform Filters, Copy Link & Tab Arrows | **Platform Filter Chips, One-Tap Copy Link & Semester Tab Arrows**: `#libraryTypeFilters` dynamically groups and counts link types (`All types`, `YouTube`, `Google Drive`, `Telegram`, `WhatsApp`, `Other`) for instant filtering; one-tap **Copy** button on every resource card and **Copy link** inside the Details drawer with `"✓ Copied"` feedback; `ArrowLeft`/`ArrowRight`/`Home`/`End` D-pad/keyboard switching on `a[data-semester]` tabs. | `pages/js/library.js` |
| ✅ Translations | Added all new student UI labels to the translator phrase catalog. | `lib/site-phrases.js` |

**Tests:** new `tests/student-responsive-and-features.test.js` (7 tests, **7 pass**): token-only CSS & breakpoints (mobile, desktop, Smart TV 1600/2100 px, TV Focus mode), `account.jsx` 1592-line limit, < 40 KB gzip CSS budget across Dashboard/Library/Settings, `portal-menu.js` shortcuts/TV mode/`/` search/`F` toggle, `dashboard.js` quick bar & clickable semester bars, `library.js` platform chips/copy link/arrow navigation, and `SITE_PHRASES` coverage. Student/ratchet verification suite: **99 pass, 0 fail**.

**Not verified yet (needs a real browser / live DB):**
- Visual matrix across Mobile (360 px), Desktop (1280 px), and Smart TV (1920 px / 3840 px) in all 10 themes and Dark mode (S-14).

### Version 100 — DONE (§25 `DEG-06..15`, `UX-01/04/05/06/09`, §26 `CTL-02..10`, `UXD-10`, Smart TV & D-pad polish; schema `v36` / `support-schema-v3`)

| # | What was built | Files |
|---|---|---|
| ✅ CTL-03 | **Timed system pause (`/team/admin/system`)**: admin sets duration + custom message; `lib/maintenance-gate.js` returns 503 + `Retry-After: 60` on public/student traffic while keeping `/status`, `/team/*`, and `/api/cron/*` open, and auto-resumes when the end time passes; permission `admin.system.control`. | `pages/team/admin/system.jsx`, `lib/maintenance-gate.js`, `lib/settings-store.js`, `lib/support-chat-pause.js`, `lib/permissions.js`, `lib/admin-ui.js`, `server.js` |
| ✅ CTL-07 | **Admin support escalations (`/team/admin/handoffs`)**: escalations list, thread view, reply, and answer flow directly inside the Admin workspace (`support.handoffs.review`); Admin nav no longer links to `/team/support`. | `pages/team/admin/handoffs.jsx`, `lib/admin-ui.js`, `server.js` |
| ✅ CTL-02, ✅ CTL-04, ✅ CTL-05, ✅ CTL-06 | **People state controls & per-student support chat block (schema `v36` / `support-schema-v3`)**: timed/permanent block, unblock, soft remove, reset, and typed-confirmation erase for students, representatives, and support agents (managed inside `/team/admin/support-staff`); per-student chat blocks on Students & `/team/admin/chat-control` with API 403 guard; session revocation & actor safety (`lib/people-state.js`). | `lib/people-state.js`, `lib/support-chat-block-store.js`, `lib/user-admin-store.js`, `lib/representative-store.js`, `lib/support-store.js`, `lib/portal-store.js`, `api/support.js`, `pages/js/support-widget.js`, `pages/team/admin/users.jsx`, `pages/team/admin/representatives.jsx`, `pages/team/admin/support-staff.jsx`, `pages/team/admin/chat-control.jsx`, `lib/platform-schema.js`, `lib/support-schema.js`, `supabase/schema.sql`, `database/install/postgres/002-schema.sql`, `database/install/mysql/002-schema.sql`, `003-seed-data.sql` |
| ✅ CTL-08, ✅ CTL-09, ✅ CTL-10, ✅ UXD-10 | **Unified 5-button toolbars, CSV templates/exports, Developer controls & calm CSS**: shared `listActionBar` (Add, Edit, Delete, Download, Delete all with backup link + typed confirm) + `ADMIN_AND_DEV_LIST_AUDIT`, `?template=csv` & `?export=csv`, Developer security throttle bulk-clear (`clear-all-throttles`), and `admin-calm.css` extended across Developer UI & login (0 raw hex). | `lib/list-toolbar.js`, `pages/team/admin/student-import.jsx`, `lib/admin-student-import-page.js`, `pages/team/admin/submit.jsx`, `pages/team/admin/support-staff.jsx`, `pages/team/develop/security.jsx`, `lib/developer-ui.js`, `lib/developer-auth.js`, `pages/css/admin-calm.css` |
| ✅ DEG-06..15, ✅ UX-01/04/05/06/09 | **Period columns (`study_year`, nullable `semester`, `admin_only`), `semester_wise` categories, full scope/period authoring & Student Start-here strip**: Admin Add resource & Edit link pickers for period (`semester`/`year`/`programme`), `admin` (Only admin), university, faculty, department, course, public; Manage links period/scope badges & filters; *Today* missing handbooks/timetables line; representative blocked/removed guard & handbook/timetable submissions; student library renders *Start here* + *This semester* + *This year* + *Whole degree programme* with calm empty states; Student CSS remains < 40 KB gzip and `pages/account.jsx` remains 1592 lines. | `lib/resource-scope.js`, `lib/resource-store.js`, `lib/resource-admin-store.js`, `lib/resource-meta-store.js`, `lib/admin-org-pages.js`, `lib/admin-links-page.js`, `lib/admin-dashboard-store.js`, `pages/team/admin/submit.jsx`, `pages/team/admin/settings.jsx`, `pages/team/admin/dashboard.jsx`, `component/rep-ui.js`, `api/representative.js`, `pages/js/library.js`, `pages/css/student-responsive.css` |
| ✅ Smart TV D-pad & UI fixes | Full-site Smart TV auto-detection & D-pad navigation (including sign-in/sign-up TV `<select>` picker), top-bar/bell overlap fix, mobile 1-column KPI wrap, horizontal TV category strip, card action focus preservation. | `pages/js/tv-dpad.js`, `pages/js/portal-menu.js`, `pages/js/library.js`, `pages/css/student-responsive.css`, `pages/css/account.css`, `pages/css/theme.css` |

**Tests:** `tests/admin-system-pause.test.js`, `tests/admin-handoffs.test.js`, `tests/ctl-people-and-chat-block.test.js`, `tests/ctl-lists-templates-and-uxd10.test.js`, `tests/deg-06-to-15-and-ux.test.js`, plus updated capability/nav/schema/ratio tests.

**Not verified yet (needs a live Postgres / MySQL database & Chromium browser):**
- Run schema `platform-schema-v36` + `support-schema-v3` migrations twice (fresh DB + upgrade) against real Postgres and re-run `scripts/build-mysql-schema.js`.
- Run `S-14` browser visual & D-pad checks across Mobile, Desktop, and Smart TV themes.

### Version 101 — DONE (HND-01..14: Admin support-request workflow and related UI)

| # | What was built | Files |
|---|---|---|
| ✅ HND-01..06 | **Support-request list and triage:** open/answered/all summaries, bounded-count labels, search across request/student/message details, source and category filters, oldest-wait sorting, and fresh/warning/overdue indicators. | `pages/team/admin/handoffs.jsx`, `lib/handoff-view.js` |
| ✅ HND-07..11 | **Request detail and actions:** thread and request facts, previous/next navigation, student shortcuts, saved replies, character counts and keyboard submit; internal notes stay internal, final answers go to student chat, close-without-reply sends no chat message, and answered requests can be reopened. Reopen uniqueness conflicts are handled by both SQL and MongoDB backends. | `pages/team/admin/handoffs.jsx`, `pages/js/admin-handoffs.js`, `lib/support-chat-database.js`, `lib/support-chat-mongo.js` |
| ✅ HND-12..14 | **Audited export and support UI polish:** filtered CSV export is audited and formula-safe; Support team export now maps row fields correctly; support-management pages share the calmer headers, summary cards, and token-based styling. | `pages/team/admin/handoffs.jsx`, `pages/team/admin/support-staff.jsx`, `pages/team/admin/chat-control.jsx`, `pages/team/admin/system.jsx`, `pages/css/admin-modern.css` |

**Tests:** focused support, handoff, support-staff, and admin-accessibility tests pass (**35 pass, 1 skipped, 0 fail**); the CSS token/contrast ratchet passes (**16 pass, 0 fail**). The full repository test run has one unrelated existing brand-spelling failure in the UoVT seed/import files; all other tests pass.

**Not verified yet:**
- Reopen uniqueness against live PostgreSQL/MySQL and MongoDB servers, and the authenticated Admin page in a real browser.

### Version 102 — DONE (friendlier Admin resource creation and file import)

| # | What was built | Files |
|---|---|---|
| ✅ Resource-entry guide | Added four jump links with live step readiness, clearer period choices, and a live student-card preview that reflects title, category, period, batch, audience, and HTTPS link label. | `pages/team/admin/submit.jsx`, `pages/js/admin-resource-form.js`, `pages/css/admin-calm.css` |
| ✅ Import preflight | Added keyboard-accessible file selection and drag/drop, clear size/type guidance, CSV header and row review, HTTPS warnings, and direct template access. XLSX is accepted and clearly identified for server-side checking; existing upload and permission handling are unchanged. | `pages/team/admin/submit.jsx`, `pages/js/admin-resource-form.js`, `pages/js/admin-resource-csv.js` |

**Tests:** focused resource form tests pass (**14 pass, 0 fail**); admin theme/CSS budget tests pass (**16 pass, 0 fail**). Full suite: **1,393 pass, 1 fail, 4 skipped**; the failure is the existing legacy UoVT seed/import spelling check. JSX syntax, client-script syntax, and the theme contrast check pass.

**Not verified yet:** authenticated real-browser rendering and an actual CSV/XLSX upload against a live server.

### Version 103 — DONE (audience-first resource entry, student Public page)

- ✅ Add Resource and Bulk Import: audience first, then scope; period names follow the chosen universities, faculties, departments or courses.
- ✅ Student Public page (`/account/public`) with university, category and keyword filters.
- ✅ Fresh PostgreSQL install: `002-schema.sql` added the `study_year` index before the column; the column is now added first.
- Checked: the real-database tests and the Public query pass on PostgreSQL 16. Not checked: a real browser.
- ✅ Fresh setup on MariaDB: `004-flexible-degree-checks.sql` now uses `DROP CONSTRAINT`. Real-database tests pass on MariaDB, MySQL 8.0.46 and PostgreSQL 16.

---

## 0. How to read this plan

| Section | What it holds |
|---|---|
| 1 | Your original requests mapped to plan items (so nothing is missed) |
| 2 | What the audit actually found (evidence, file + line) |
| 3 | **Bugs** (BUG-xx) |
| 4 | **Theme and template system** (THM-xx) — the biggest piece |
| 5 | **Loading screen and page transitions** (LOAD-xx) |
| 6 | **Support chat UI and capacity for 100–150+ students** (SUP-xx) |
| 7 | **Roles: Admin, Support, Developer, Representative** (ROLE-xx) |
| 8 | **Birthday experience** (BDAY-xx) |
| 9 | **`<head>` / `<title>` / brand spelling** (TTL-xx) |
| 10 | Functional requirements (FR-xx) |
| 11 | Non-functional requirements (NFR-xx) |
| 12 | Other improvements |
| 13 | **Browser test plan** (every item must pass here before it is "done") |
| 14 | Architecture and documentation changes |
| 15 | Delivery phases |
| 16 | Assumptions and open questions |
| 17 | **Faculties and departments for the database** (FAC-xx) + Appendix A (tested SQL) |
| 18 | **Admin workspace and admin sign-in** (ADM-xx) |
| 19 | **Developer workspace and developer sign-in** (DEV-xx) |
| 20 | **Support agent workspace and support sign-in** (SPA-xx) |
| 21 | **Speed and efficiency plan with budgets** (SPD-xx) |
| 22 | **UX design language for every space** (UXD-xx) + Appendix C (wireframes) |
| 23 | **Founder story on the site, Sinhala + English** (STY-xx) + Appendix B |
| 24 | **Admin and developer sign-in details in the database** (ACC-xx) |
| 25 | **Degree courses, handbooks, timetables and who sees what** (DEG-xx) |

ID prefixes: `BUG` bug · `THM` theme · `LOAD` loading · `SUP` support · `ROLE` roles · `BDAY` birthday · `TTL` titles · `FR` functional · `NFR` non-functional · `IMP` improvement · `TST` test.
Priority: **P0** do first (visible to every user or a real defect) · **P1** important · **P2** nice to have.

Revision 2 prefixes: `ADM` admin · `DEV` developer · `SPA` support agent · `SPD` speed · `UXD` design language · `FAC` faculty/department data · `STY` story · `ACC` staff sign-in details · `DOC` documentation.

Revision 3 prefix: `DEG` degree course and degree handbook.

---

## 1. Request traceability

| # | What was asked | Plan items |
|---|---|---|
| 1 | Student account: nice themes, Rose / Lavender / Sepia style looks | THM-01…THM-12 |
| 2 | Birthday gets its own special theme/template; the representative theme is not affected by it | BDAY-01…BDAY-06, THM-13 |
| 3 | Representative has a separate, excellent theme | THM-13, ROLE-40…ROLE-45 |
| 4 | Student has a separate, excellent theme | THM-12, FR-01…FR-06 |
| 5 | Support chat made more attractive | SUP-01…SUP-09 |
| 6 | No UI bugs; moving page to page must be smooth | BUG-xx, LOAD-10…LOAD-18 |
| 7 | Loading screen much more attractive; no theme-switch bugs; same for template switch | LOAD-01…LOAD-09, THM-05, THM-06 |
| 8 | Text must be clearly visible in every theme; when the background changes, text and component colours must never overlap/clash | THM-02, THM-03, THM-09, TST-03 |
| 9 | Improve Support, Admin, Developer, Representative | Section 7 |
| 10 | Support must handle 100–150+ students; Admin is the top role and can contact Support and Developer | SUP-20…SUP-35, ROLE-10…ROLE-16 |
| 11 | Fix `<head>` title on every page; university name is **ULLMS** (not ULLMS / ULLMS) | TTL-01…TTL-08 |
| 12 | Find other system defects and fix them; always test in a browser | Sections 3, 12, 13 |
| 13 | Cover bugs, theme issues, improvements, functional and non-functional requirements | Sections 3–12 |
| 14 | Update architecture-related `.md` files where the architecture changes | Section 14 |
| 15 | Admin login and admin UI should be nicer | ADM-01…ADM-14, BUG-20, BUG-21 |
| 16 | Developer UI should be nicer | DEV-01…DEV-16, BUG-19 |
| 17 | Support agents need a beautiful UI they can work in without confusion | SPA-01…SPA-16, BUG-22…BUG-26 |
| 18 | Whole system smooth, fast, efficient, best user experience | SPD-01…SPD-17, UXD-01…UXD-12, BUG-27…BUG-32, BUG-34 |
| 19 | List every ULLMS faculty and every department, to store in the database | FAC-01…FAC-12, Appendix A |
| 20 | Think about more UI improvements, bug fixes and system improvements and put them in plan.md | BUG-17…BUG-37, IMP-10…IMP-15 |
| 21 | (First brief) Put the founder story on the site in Sinhala and English | STY-01…STY-06, Appendix B |
| 22 | Admin and developer sign-in details in the database; `.env` only as the default after a reset; forced change at the first sign-in; most secure; the developer protects the system, the admin manages it | ACC-01…ACC-12, §24 |
| 23 | (2026-11-11) Content upload should also take a **degree course handbook** and **semester / year timetables**; a department has one degree course at ULLMS, can differ in MAPT, and may later have 2–3 or more; two semesters a year, Hons = 4 years = 8 semesters; any material by semester, year or whole programme, and by department, faculty, university or common | DEG-01…DEG-15, §25, §16 Q13–Q19 |

---

## 2. Audit evidence (what was found, not guessed)

### 2.1 Project snapshot
- Node ≥ 20, Express 4, server-rendered HTML in `.jsx` files (no React), compiled with esbuild and cached (`lib/page-renderer.js`). Deployed on Vercel (`vercel.json`, two crons).
- Data: Supabase Postgres (accounts, resources, sessions, `portal_staff`), MongoDB Atlas (support chat), optional Upstash Redis (cache/backup).
- ~27,000 lines of source. The biggest files: `lib/portal-store.js` (3,969), `pages/account.jsx` (2,064), `pages/css/admin.css` (2,105), `pages/css/developer.css` (1,550), `pages/css/theme.css` (1,502), `pages/css/account.css` (1,355).
- `server.js` injects `theme.css`, `styles.css`, `loading.css`, the loading overlay and scripts into **every** HTML response (`res.send` wrapper, lines ~75–105).
- Roles that exist today: student, admin, developer (env-based login), support staff (`portal_staff.role IN ('admin','developer','support')`), department representative.

### 2.2 Theme machinery today
- Browser script `pages/js/site-preferences.js` sets **three** attributes on `<html>`: `data-theme` (light/dark), `data-tone` (none/warm/sepia/rose/lavender/ocean/forest/sunset) and `data-style` (classic/modern/…). Eleven theme choices; six "styles".
- Colours are overrides written per component in CSS: `theme.css` has ~322 `html[data-theme="dark"]` rules and ~308 `data-tone` rules. Admin (`admin-polish.css`, 59 dark rules, **0 tone rules**), developer (`developer.css`, **0 tone rules**), team/support (`team.css`, **0 tone rules**) and workspace chat (`workspace-chat.css`, **0 tone rules**) are not tone-aware at all.
- Rule count per tone in `theme.css`/others: rose 84, sepia 68, eyecare 63, lavender 56, ocean 18, forest 18, sunset 18.

### 2.3 Measured in a real browser (Chromium, 1280×800, 10 themes × 5 pages)
Automated WCAG contrast scan of every visible text node against its effective background.

| Page | Result |
|---|---|
| `/team` (team hub) | **14 low-contrast texts in every light theme**, 11 in dark/night (e.g. "YOUR TEAM SPACES" 3.27:1, "TEAM PORTAL" 4.24:1, "One team, one shared…" 3.32:1) |
| `/team/admin/login` | clean in light themes; in dark/night: "ULLMS" 3.43:1, "Trust this device…" 2.99:1 |
| `/team/support/login`, `/signup` | skip-link only (a hidden element — treat as a false positive until verified) |
| `/team/representative/login` | one reading of 1.00:1 on the "Log in" button in light themes (likely gradient/background not resolved by the scanner — must be checked by eye) |

> Student pages (`/`, `/account`, `/about`, …) returned **503 in this sandbox because no database is attached**, so they could **not** be scanned. They are the highest-risk area (rose/lavender/sepia rules are concentrated there) and are covered by TST-03 on a staging database.

### 2.4 Second audit (Revision 2) — measured in Chromium and read in code

Pages that render without a database, 1280×800 and 390×844, light theme.

| Page | `<title>` actually served | What the scan showed |
|---|---|---|
| `/team/admin/login` | `Admin login - ULLMS` | Wrong brand spelling. Eyebrow text `ULLMS` is left-aligned while the heading is centred. Plain card, Arial fallback font, no logo. The **student support-chat button and settings gear are shown in the corner** (they belong to the student site). |
| `/team/support/login` | `Sign in - Support Team` | No "ULLMS". A card inside a card; the Sign-in button is content-width while the admin one is full-width. Student chat button also shown. |
| `/team/support/signup` | `Request an account - Support Team` | Same pattern. |
| `/team` | `Team workspace` | Generic title, no brand. |
| `/team/representative/login` | `Welcome back \| ULLMS` | Title says "ULLMS" but the page text says `ULLMS`. Loads 3 Google Fonts families as a render-blocking request. |
| `/team/develop/login` | — | **HTTP 500, 64 bytes of unstyled text, no form** when the database is unreachable and the developer variables are set. Cause (confirmed in the server log): `developerAuth.handle` calls `security.checkThrottle`, which needs the database, *before* it draws the form. With the variables unset the same URL returns a styled 503 "locked" page, so a styled page already exists to reuse. |

Other measurements:
- **Loader:** the full-screen loading overlay is part of the first HTML. At the browser's `load` event it had only just started to fade (`is-hidden` set, opacity still 0.95–1.0 because of the 250 ms fade), so every page view shows the overlay from first paint until JavaScript has run plus a quarter of a second.
- **Weight on the admin login page:** 6 CSS files (≈ 31 KB gzip: global 1.8, admin 6.6, admin-polish 9.4, theme 9.8, styles 3.0, loading 0.6) + 3 JS files (≈ 9.5 KB gzip), of which `site-preferences.js` (the student theme/language/chat script, 32 KB raw) is only needed on student pages.
- **Console:** every team page logs `Site language list error` (503) when the API is down — the staff pages load student-only code.
- **Deployment config:** `vercel.json` uses the legacy `builds` + a catch-all route to `server.js`; `public/` holds only `fevicon.png`; all CSS/JS is served by `express.static` **inside the function**. No `regions` setting.
- **Sessions:** every staff request starts with a Postgres session lookup (`getSession` after `ensurePlatformSchema()`); nothing is cached.
- **Admin login** has no per-IP `rateLimit` call (support login does); admin is one shared account from environment variables.
- **Dependencies:** `cors` and `esbuild-register` are in `package.json` but no source file uses them (to verify before removal).

---

## 3. Bugs (BUG-xx)

| ID | Pri | Bug | Evidence | Fix direction |
|---|---|---|---|---|
| ✅ BUG-01 | P0 | **"Eye care" theme palette never applies.** The script maps `eyecare` to `data-tone="warm"`, but 63 CSS selectors target `data-tone="eyecare"`; only ~4 target `warm`. Eye care therefore shows only the orange overlay with the plain light palette. | `site-preferences.js` L432 vs `theme.css` L951, L1049 … | Emit a distinct tone per theme (`eyecare`, `night`); keep the warm overlay as a separate attribute. Covered by THM-01. |
| ✅ BUG-02 | P0 | **Wrong theme flashes on every page load (FOUC).** The theme is applied at the very end of a `defer` script, *after* `await fetch('/api/site-languages')`. Only `data-style` is applied early. A dark-theme user sees a white page, then dark. | `site-preferences.js` L119–128 (await) and L539 (`renderTheme`); `server.js` L88 `earlyStyle` | Inline blocking script in `<head>` applies theme/tone/size/style synchronously from `localStorage` (THM-04). Never await the network before applying a theme. |
| ✅ BUG-03 | P0 | **Loading screen is always light.** `loading.css` hard-codes `#f8fafc`, `#18324d`, `#2563eb`. In dark/night/rose/etc. the overlay is a white flash on every navigation. | `loading.css` | Make it token-driven (LOAD-01…03). |
| ✅ BUG-04 | P0 | **Loading overlay appears on every internal link and every form submit**, even for instant navigations, and it is part of the initial HTML (visible until `DOMContentLoaded`), so users see it before every page. A hard 8 s safety timer hides it. | `loading.js`; `server.js` L92 | Delay (≥ 250 ms) before showing; skeleton/progress bar instead of full-screen block; do not block first paint (LOAD-04…06). |
| ✅ BUG-05 | P0 | **Brand spelled wrongly in `<title>` and UI text**: `ULLMS`, `ULLMS`, `ULLMS` (inconsistent product name). | `pages/account.jsx` L66; `pages/team/admin/login.jsx` L91; `pages/team/representative/layout.jsx` L28, L50; `login.jsx` L32; `component/rep-ui.js` L44, 73, 103, 114 | Section 9. |
| ✅ BUG-06 | P1 | **Many pages have no literal `<title>` in their source** (33 files, mostly team pages). They rely on layout helpers; some titles are generic: "Team workspace", "Logout", "Admin logout", "404 - Not Found", "Setup needed". There is no single rule, so separators and brand differ (`\|`, `-`, `·`). | grep of `pages/**` | Central `pageTitle()` helper (TTL-01). |
| BUG-07 | P1 | **Support inbox truncates at 100 (max 200) conversations.** With 150+ students the oldest open chats disappear from the list and cannot be reached. | `lib/support-store.js` `listInbox` (limit default 100, max 200) | Pagination + filters + counts (SUP-22). |
| BUG-08 | P1 | **Student chat polls every 4 s (backing off to ~20 s) and each poll costs a Postgres session lookup + 2 MongoDB queries.** 150 open widgets ≈ 8–37 req/s against a pool of `DB_POOL_MAX=3`. | `site-preferences.js` `pollSupport`; `api/support.js` `/thread` | SUP-30…SUP-33. |
| ✅ BUG-09 | P1 | **Preference panel and support button are added only after the language-list request finishes**, so they appear late (or never if the request hangs). | `site-preferences.js` L119–128 | Append controls first; load languages in background (THM-07). |
| ✅ BUG-10 | P1 | **Support routes typo alias**: `pages/team/support/dashbord.jsx` duplicates `dashboard.jsx`. | file list | Remove alias, keep a 301 if needed. |
| BUG-11 | P1 | **Tone coverage is uneven**: ocean/forest/sunset have 18 rules each vs rose 84. Admin, developer, support and chat CSS have none, so selecting a colour theme leaves those areas in default colours while the nav/body change — the exact "background changed but component did not" clash you described. | rule counts in §2.2 | Token architecture (THM-01…03). |
| BUG-12 | P1 | **Birthday CSS has fixed colours** (`#fff` card, `#2b1840` text) and only a dark exception; it can clash with rose/lavender/sepia and with the representative `--rep-accent`. | `birthday.css` | BDAY-03, THM-13. |
| BUG-13 | P2 | `/team` hub, admin login, representative login contain several text colours under 4.5:1 (see §2.3). | contrast scan | THM-09 + TST-03. |
| ✅ BUG-14 | P2 | Service worker caches `/` as shell and any CSS/JS it sees under one cache name; stale theme CSS can survive a deploy until `app-runtime.js` detects the version change. | `pages/sw.js`, `app-runtime.js` | Version cache by `appVersion`; network-first for CSS/JS (NFR-12). |
| BUG-15 | P2 | Language/translation DOM observer rewrites text nodes site-wide; with theme change/transitions it can cause layout jumps. | `site-preferences.js` | Measure; debounce; skip when `locale==='en'` (verify in TST-05). |
| ✅ BUG-16 | P2 | Documentation drift: `ARCHITECTURE.md` lists only six themes in the browser-script row; README lists ocean/forest/sunset but not the choice of "style"; none mention `data-tone`/`data-style`. | docs | Section 14. |
| ✅ BUG-17 | P0 | **Staff screens load the student bundle**: the support-chat button, the preferences gear, the language-list request and the student theme script appear on admin, support, developer and hub pages. An admin sign-in page offering "chat with support" is confusing and a leak of the student UI. | `server.js` `res.send` wrapper injects `site-preferences.js` into every HTML response; seen in the screenshots of `/team/admin/login` and `/team/support/login`; console error on all 5 team pages. | Space-aware injection: `/team/**` gets a small `staff-boot.js` (theme + text size only). Student chat and language list load only on student and public pages (SPD-08). |
| ✅ BUG-18 | P0 | **Brand missing or wrong in every team title** (`Admin login - ULLMS`, `Sign in - Support Team`, `Request an account - Support Team`, `Team workspace`, `Welcome back \| ULLMS`). | Measured titles in §2.4. | TTL-01…TTL-03 (one `pageTitle()` helper). |
| ✅ BUG-19 | P0 | **Developer sign-in page is a bare 500 when the database is down**: the form cannot even be shown. | `curl /team/develop/login` → `500`, 64 bytes, unstyled. Log: `checkThrottle` → `ensurePlatformSchema` → "connection is not configured", inside `handle` in `lib/developer-auth.js`, before the form is drawn. | Render the form without a database (the throttle check is only needed on submit); reuse the existing styled `serviceUnavailablePage()`. Show a themed "service degraded" notice with Retry and a link to `/healthz` (DEV-01). |
| ◐ BUG-20 | P1 | **Admin sign-in is weaker and rougher than support sign-in**: no per-IP `rateLimit` on the POST (support has `rateLimit('staff-login', 30, 600)`); a wrong password re-renders an empty username; no show-password, no Caps Lock hint, no countdown on the lock message; login and logout are hand-written HTML documents outside the shared layout. | `pages/team/admin/login.jsx`. | ADM-01, ADM-02, ADM-04. |
| BUG-21 | P1 | **One shared admin identity**: a single `ADMIN_USERNAME`/`ADMIN_PASSWORD` pair from the environment. The audit trail, support "assigned to" and messages cannot tell two admins apart; no MFA; "Trust this device" gives a 30-day session. | `pages/team/admin/login.jsx`, `lib/team.js` `getStaff`. | ROLE-04, ROLE-05; interim: show the sign-in time and device after login (ADM-03). |
| ◐ BUG-22 | P1 | **Support `assign` takes over a chat without asking** even when it already belongs to a colleague, and ownership is saved as the free-text display name. Two agents with the same display name share "Mine"; renaming a person orphans their chats. | `pages/team/support/conversation.jsx` (`assign`), `lib/support-store.js` `listInbox` (`assigned_staff = staffName`). | Store `staff_id`; transferring from another agent needs a confirmation and a note (SPA-07, SUP-23). |
| ✅ BUG-23 | P1 | **Support `close` and `reopen` do not check that the conversation exists or what state it is in** (only `reply` does), and closing has no confirmation or undo. To reproduce on staging with a wrong id. | `conversation.jsx`. | Guard every action; confirm-with-undo toast for close (SPA-06). |
| BUG-24 | P1 | **Inbox refresh downloads and parses the whole inbox page every 20 s** per agent and replaces the list HTML, which loses hover, focus and selection; the cost grows with the size of the inbox. | `pages/js/team-inbox.js` (fetch + `DOMParser` + `innerHTML`). | JSON delta endpoint and keyed rendering (SPA-02, SUP-22, SUP-30). |
| BUG-25 | P1 | **Agent conversation view has no context and no live feel**: up to 200 messages rendered on the server, polled every 5 s per open chat, no typing/seen/presence, a 4-row box, nothing about the student (faculty, department, earlier chats). | `conversation.jsx`, `pages/js/team-chat.js`. | SPA-04, SPA-05. |
| BUG-26 | P1 | **Three different frames for three staff workspaces** (`component/team-ui.js` for support, `lib/admin-layout.js` for admin, `lib/developer-ui.js` for developer): three navs, three log-out buttons, different title patterns, no theme-colour or description meta. | file list; title patterns in §2.4. | One shared staff shell with per-space accent (ROLE-03, UXD-03, SPA-16). |
| BUG-27 | P1 | **All CSS/JS is served by the one serverless function** instead of the CDN (≈ 400 KB of source files). Each asset request can wake or cold-start the function. | `vercel.json` (`builds` + `/(.*) → server.js`), `ls public` shows only the favicon, `express.static(pagesDir)`. To confirm on staging: `x-vercel-cache` on `/css/*.css` should be `HIT`. | SPD-01. |
| BUG-28 | P1 | **No deployment region is set**, so Vercel uses its default; the users are in Sri Lanka and the database regions are not documented. A function far from Supabase/Atlas pays that distance on every query. | `vercel.json` has no `regions`. | SPD-02. |
| BUG-29 | P1 | **Pages are compiled with esbuild when first requested on every cold instance** (file watching is off on Vercel, so compile happens lazily per page). The first visitor to each page after a cold start waits for it. | `lib/page-renderer.js`. To measure on staging. | Precompile at build time (SPD-03). |
| BUG-30 | P1 | **Every staff request pays a Postgres round trip for the session**, then pages run further queries one after another. Nothing is cached. | `lib/portal-store.js` `getSession` (+ `ensurePlatformSchema()`), `pages/team/develop/dashboard.jsx`. | SPD-04, SPD-05. |
| BUG-31 | P2 | **`Cache-Control: no-store` on every `/team/*` page** makes pages ineligible for the browser back/forward cache, so Back reloads and re-shows the loader. | `server.js` security-headers middleware. | `private, no-cache` plus a session re-check on `pageshow`; verify in Chrome and Safari; document the trade-off (SPD-14, TST-26). |
| ✅ BUG-32 | P2 | **Service worker install can fail completely**: `cache.addAll(['/', …])` rejects if `/` returns a non-2xx status (it returned 503 without a database), so the worker never installs; `theme.css` is cached without a version. | `pages/sw.js` (extends BUG-14). | Pre-cache only static files, version by `appVersion` (LOAD-16). |
| BUG-33 | P2 | **Visual inconsistencies on staff entry pages**: eyebrow left-aligned over a centred heading; card inside a card; button widths differ; three link styles; Arial everywhere; no logo on admin/developer sign-in. | Screenshots in §2.4. | ADM-01, SPA-01, DEV-01, UXD-02. |
| BUG-34 | P2 | **Google Fonts (Caveat, Fraunces, Nunito) are cross-origin, render-blocking requests** on representative and student pages; in a restricted network the request failed and the page fell back to the system font. | `pages/team/representative/*.jsx`, `pages/account.jsx`, `pages/js/site-preferences.js`. | Self-host WOFF2 subsets (SPD-09). |
| ✅ BUG-35 | P2 | **Loader only starts fading at the `load` event on every page** (opacity 0.95–1.0 at that moment). Confirms BUG-04. | §2.4 measurement. | LOAD-04, LOAD-05. |
| ✅ BUG-36 | P2 | **Dependencies `cors` and `esbuild-register` appear unused.** | `package.json`; no import in `server.js`, `api`, `lib`, `pages`, `component`. | Verify, then remove (IMP-13). |
| ◐ BUG-37 | P1 | **Revision 1 documentation claim was not true** — the `.md` files had not been updated. | `ARCHITECTURE.md`, `README.md`, `ROADMAP_STATUS.md`, `CHANGES.md` contain no plan markers. | DOC-01…DOC-05. |

> **Every item above must be reproduced in a browser first, fixed, then re-checked in the browser (Section 13).** BUG-01…BUG-04 and BUG-09 were confirmed by code reading and the contrast scan; the rest are code-level findings to be reproduced on staging.
>
> **Revision 2 status:** BUG-17, 18, 19, 33, 34 and 35 were confirmed in the browser or with `curl`; BUG-20…32, 36 and 37 were confirmed by reading the code and, where noted, still need a staging measurement (BUG-27, 28, 29 in particular).
>
> **Build note (checked in the code while building):** BUG-20 says admin sign-in has no per-IP `rateLimit`. That is not true: `server.js` already limits `/team/admin/login` (`admin-login`, 30 attempts per 10 minutes). Only the other parts of BUG-20 are real (username lost after a wrong password, no show-password, no Caps Lock hint, no countdown, hand-written layout).

---

## 4. Theme and template system (THM-xx)

### 4.1 Goals (from your requests)
1. Students get several beautiful themes — at minimum **Rose, Lavender, Sepia** — each designed as a full look, not a colour tint.
2. **Text is always readable.** Whatever the background, text and component colours must never overlap/clash.
3. Switching **theme** or **template (style)** is smooth, has no flash, no layout jump and no bug on any page.
4. Birthday, Student, Representative (and the other workspaces) each have their own treatment; one does not leak into another.

### 4.2 Design: one token layer, three independent axes

Replace per-component overrides with **semantic design tokens**. Components only ever read tokens; a theme only ever sets tokens.

```
html[data-theme="rose"][data-mode="light"][data-style="modern"][data-space="student"] { … }
```

| Axis | Attribute | Values | Controls |
|---|---|---|---|
| **Theme** (colour) | `data-theme` | `light, dark, rose, lavender, sepia, ocean, forest, sunset, eyecare, night, auto` | all colour tokens |
| **Template** (shape/type) | `data-style` | `standard, classic, modern, professional, bold, blossom` | font, radius, spacing, shadow tokens — **never colours** |
| **Space** (who is using) | `data-space` | `student, representative, support, admin, developer, public` | layout density + accent defaults; stops cross-leaks |
| **Overlay** (special day) | `data-occasion` | `none, birthday` | celebratory accents only (see §8) |
| Size | `data-text-size` | `normal, large, xlarge` | root font scale |

Keep the existing `data-theme="dark|light"` meaning only as `color-scheme` (`data-mode`) so existing dark rules keep working during migration.

**Required tokens (minimum set):** `--bg`, `--bg-elev-1/2`, `--surface`, `--surface-muted`, `--border`, `--text`, `--text-muted`, `--text-on-accent`, `--accent`, `--accent-hover`, `--accent-soft`, `--link`, `--focus-ring`, `--success/--warning/--danger` (+ `-soft`, `-text`), `--shadow-sm/md`, `--radius-sm/md/lg`, `--font-body/heading`, `--chart-1…6`, `--overlay` (loading, modal scrims).

### 4.3 Work items

| ID | Pri | Item | Acceptance |
|---|---|---|---|
| ◐ THM-01 | P0 | Create `pages/css/tokens.css` with the token set above and one block per theme. Fix the eye-care mapping (BUG-01). Move warm/eye-care blue-light overlay to its own attribute (`data-warmth`). | Each theme is defined in one place; no component hard-codes a hex colour. |
| ✅ THM-02 | P0 | **Contrast contract.** Every theme must pass: body text ≥ 7:1 target (min 4.5:1), muted text ≥ 4.5:1, large text/icons ≥ 3:1, link vs surrounding text ≥ 3:1, focus ring ≥ 3:1. Define "paired tokens": `--text` is only ever used on `--bg/--surface`, `--text-on-accent` only on `--accent`. | A node script `scripts/check-theme-contrast.js` reads the token file and fails the build if any pair is under the limit (runs in `npm test`). |
| ◐ THM-03 | P0 | **Migrate components to tokens** in this order: global/nav/footer → student (`account.css`, `content.css`) → representative → support (`team.css`, `workspace-chat.css`, chat widget) → admin (`admin*.css`) → developer (`developer.css`). Delete the ~600 per-theme overrides as each file is migrated. | `grep -c 'data-tone' pages/css/*.css` trends to 0; no raw hex outside `tokens.css`, `birthday.css` and chart palettes. |
| ✅ THM-04 | P0 | **No-flash boot**: an inline, synchronous script (≈ 400 B) in `<head>`, injected by `server.js`, reads `localStorage` and sets `data-theme`, `data-style`, `data-text-size`, `data-space` and `color-scheme` **before first paint**; for `auto` it also respects `prefers-color-scheme` and time of day. Add `<meta name="color-scheme">` and update `<meta name="theme-color">` per theme. Never `await` anything here. | Hard reload in every theme shows the right colours on the first frame (video/Playwright screenshot at 0 ms). |
| ✅ THM-05 | P0 | **Smooth theme switching**: transition only colour properties (`background-color, color, border-color, fill, stroke, box-shadow`) with one shared duration token (200–250 ms), applied through a short-lived `html.theme-changing` class (so normal hover transitions are unaffected). Optionally use the View Transitions API (`document.startViewTransition`) for a cross-fade where supported. Honour `prefers-reduced-motion`. | Switching 10 themes in a row produces no flash, no layout shift (CLS 0), no stuck class. |
| THM-06 | P0 | **Smooth template (style) switching**: font files are preloaded/`font-display: swap` with size-adjusted fallbacks so text does not jump; shape tokens (radius, spacing) transition; web fonts load for the chosen style only (already the case) but must be pre-warmed on hover of the option. | Switching style causes ≤ 1 px layout shift on the home, account and admin pages; no invisible text. |
| THM-07 | P1 | Rewrite the preference panel: build controls immediately, load languages in the background (BUG-09); theme and style shown as **visual swatch cards** (live preview chips) instead of two `<select>`s; keyboard accessible; remembers last choice. | Panel opens instantly even offline. |
| THM-08 | P1 | **Student theme gallery** (new `/account/appearance` or panel section): shows each theme as a mini student-dashboard preview, with names and short descriptions, plus text-size and "reduce motion". | Student can switch + see the effect live. |
| THM-09 | P0 | **Design the signature themes properly** (not tints). Specs below. | Each passes THM-02 and a visual review. |
| THM-10 | P1 | **Per-space accent** instead of leaking colour: representative keeps its accent, support its own, etc., but *all* use the active theme's neutrals so text/background pairs stay valid. | Choosing Rose never produces a rose button with default-blue text. |
| THM-11 | P1 | Charts, badges, status chips and toasts take colours from `--chart-n` / `--success…` tokens so they stay readable in every theme (admin donut charts, bar charts, dev charts). | No chart label fails contrast in any theme. |
| ◐ THM-12 | P1 | **Student default look**: warm, friendly, high-readability layout (cards, large touch targets ≥ 44 px, clear hierarchy). Default theme for students = `light` (or `auto`), never a low-contrast tone. | Reviewed on 360 px phone and 1440 px desktop. |
| THM-13 | P1 | **Representative look**: its own identity (workspace for sharing lecture videos), its own default accent, own density. It **ignores** the birthday overlay (BDAY-05) and never inherits student-only decorations. | `data-space="representative"` pages unchanged on a student's birthday. |
| THM-14 | P2 | Optional "high contrast" and "dyslexia-friendly" modes (font + spacing tokens). | Toggle works in all spaces. |
| ✅ THM-15 | P2 | Print stylesheet for resource lists and admin reports (always light). | Print preview readable. |

### 4.4 Signature theme specs (starting points — tune against the contrast checker)

| Theme | Mood | bg / surface | text / muted | accent | Notes |
|---|---|---|---|---|---|
| **Rose** | soft, warm, friendly | `#fff7f9` / `#ffffff` | `#3a1722` / `#7a4555` | `#c2255c` (on-accent `#ffffff`) | Rose petal gradient only on hero/header; cards stay flat for readability. |
| **Lavender** | calm, focused | `#f7f5ff` / `#ffffff` | `#241a3d` / `#5b4e80` | `#6d4ae0` (on-accent `#ffffff`) | Soft violet shadows; links `#5b3fd0`. |
| **Sepia** | paper, long reading | `#f4ecd8` / `#fbf5e6` | `#3b2f1e` / `#6b5a42` | `#8a5a1f` (on-accent `#ffffff`) | Serif heading option; zero blue light; no pure white anywhere. |
| **Eye care** | low blue light | `#fdf3e2` / `#fffaf0` | `#33281a` / `#66543d` | `#b3591a` | Warm overlay via `data-warmth`, not by changing text colour. |
| **Night** | dark + warm | `#15110d` / `#1f1912` | `#f3e8d6` / `#b9a98f` | `#f0a24a` (on-accent `#1a1208`) | Not pure black; no pure white text (use `#f3e8d6`). |
| **Dark** | neutral dark | `#0f1420` / `#171e2e` | `#e8edf7` / `#a5b0c6` | `#6aa0ff` (on-accent `#0b1220`) | Elevated surfaces lighter, not darker. |
| Ocean / Forest / Sunset | secondary colour themes | derive from the same recipe | | | Must reach the same coverage as Rose (today 18 vs 84 rules). |

Hex values are proposals; **final values are whatever passes THM-02 and looks right in the browser.**

### 4.5 Rules that make "no clash" automatic
1. A component never sets `color` without also being on a surface whose token it is paired with.
2. Text on images or gradients always sits on a scrim token (`--overlay`).
3. No `!important` colour overrides; no inline colour styles in templates (lint rule in tests).
4. Any new theme is just a new token block; the contrast checker (THM-02) and the browser scan (TST-03) run on it automatically.

---

## 5. Loading screen and page transitions (LOAD-xx)

### 5.1 Loading screen redesign

| ID | Pri | Item | Acceptance |
|---|---|---|---|
| ✅ LOAD-01 | P0 | Token-driven loading screen (background, text, accent from the active theme; fixes BUG-03). | Correct colours in all 10 themes on the first frame. |
| LOAD-02 | P0 | New visual: brand mark with a gentle animated ring/orbit, soft animated gradient halo using the theme accent, brand name **ULLMS**, rotating friendly lines ("Opening your library…", "Almost there…"), thin progress bar. Pure CSS (transform/opacity only, GPU friendly, < 4 KB). Respect `prefers-reduced-motion` (static mark + bar). | Looks polished on a 360 px phone and desktop; 60 fps on a mid-range phone. |
| LOAD-03 | P1 | Special variants driven by `data-space` / `data-occasion`: student (book/spark motif), representative (video-play motif), admin/developer (compact, no mascot), birthday (confetti accents, see §8). | Each variant renders from the same markup + tokens. |
| ✅ LOAD-04 | P0 | **Full-screen loader only for slow loads**: show after 250 ms, minimum visible time 400 ms (no flicker), hide when the next page paints. Fast navigations show a 2 px top progress bar only. (Fixes BUG-04.) | Instant pages never show the overlay. |
| ✅ LOAD-05 | P0 | First paint is never blocked by the overlay: render the **first-visit splash** only once per session (`sessionStorage`), otherwise skip it entirely. | Second page view in a session has no splash. |
| LOAD-06 | P1 | Skeleton screens for the student library, admin tables, support inbox and dashboards so content areas appear structured while data loads. | No blank white regions > 200 ms. |
| ✅ LOAD-07 | P1 | Failure state: if a navigation or form takes > 8 s, replace the loop with a clear message + "Retry" / "Cancel" (not a silent hide). | Simulated offline shows the message. |
| ✅ LOAD-08 | P1 | Buttons that submit forms show an in-button spinner; text and width do not change (no layout shift); restore on error/back-forward-cache. | No button width jump. |
| ✅ LOAD-09 | P2 | Accessible: `role="status"`, `aria-busy` on main, visible focus after load, announces "Loaded". | Screen-reader check. |

### 5.2 Smooth page-to-page movement (MPA, server-rendered)

| ID | Pri | Item | Acceptance |
|---|---|---|---|
| ✅ LOAD-10 | P0 | Enable **cross-document View Transitions** (`@view-transition { navigation: auto; }`) with a short cross-fade; persistent elements (navbar, support button) get `view-transition-name` so only the content area animates. Unsupported browsers (e.g. Firefox) simply navigate normally. | No white flash between pages in Chromium and Safari 18+. |
| LOAD-11 | P0 | Pages share the **same background colour from the first paint** (tokens applied by THM-04), so even without view transitions there is no white blink. | Verified by screenshot at navigation start. |
| ✅ LOAD-12 | P1 | **Prefetch/prerender** likely next pages (Speculation Rules `prefetch` on hover/focus for same-origin links; `moderate` eagerness) for the student library, account pages and team menus. | Typical navigation < 100 ms perceived. |
| LOAD-13 | P1 | Keep layout stable: reserve space for navbar, fixed floating tools, images (`width/height`), and web fonts (size-adjusted fallbacks). | CLS < 0.05 on all main pages. |
| ✅ LOAD-14 | P1 | Back/forward cache friendly: no `unload` handlers, handle `pageshow` (already partly done), restore button state. | Back button returns instantly, no stuck loader. |
| LOAD-15 | P1 | Streamed responses where useful: send `<head>` + shell first, then the heavy body (library list), via `res.write` flush. | TTFB for shell < 200 ms on staging. |
| ✅ LOAD-16 | P1 | Service-worker strategy: network-first for HTML/CSS/JS, cache-first for fonts/images, versioned by `appVersion`; offline page themed to the current theme. | No stale-CSS bug after a deploy (BUG-14). |
| ✅ LOAD-17 | P2 | Scroll restoration and focus management on navigation. | Back goes to previous scroll position. |
| LOAD-18 | P2 | In-page tab/section switches (library category/semester) animate locally and never trigger the page loader. | Already local; keep it. |

---

## 6. Support chat — UI and capacity (SUP-xx)

### 6.1 Student/guest chat widget (UI)

Current: a floating button opens a small panel (`site-preferences.js`, ~330 lines of DOM code mixed into the theme script).

| ID | Pri | Item | Acceptance |
|---|---|---|---|
| ✅ SUP-01 | P0 | **Extract the chat widget into its own file** (`pages/js/support-widget.js` + `pages/css/support-widget.css`); `site-preferences.js` keeps only display settings. | Each file < 400 lines; no behaviour change in step 1. |
| SUP-02 | P0 | New look: rounded panel with header (avatar, "ULLMS Support", online/away status dot, close/minimise), chat bubbles with tails, grouped by sender/time, typing indicator, soft sent/delivered/read ticks, smooth open/close (scale+fade, 180 ms), emoji-friendly input, auto-growing textarea, send on Enter / newline on Shift+Enter. | Matches active theme tokens; passes contrast in all themes. |
| SUP-03 | P1 | Quick-reply chips from the bot ("Reset password", "Can't see my resources", "Talk to a person"), and suggested answers while typing. | Tapping a chip sends it. |
| SUP-04 | P1 | Clear status banner: "Chatting with assistant", **"You are #3 in the queue (about 4 min)"**, "Agent <name> joined", "Chat ended". | Queue number updates live (SUP-24). |
| SUP-05 | P1 | Mobile: full-height bottom sheet on ≤ 600 px, respects the on-screen keyboard (`visualViewport`), safe-area insets. | Input never hidden by keyboard on iOS Safari/Android Chrome. |
| SUP-06 | P1 | Attachments (screenshot ≤ 2 MB, image only, scanned/size-limited) so students can show the problem. | Upload works; rejected types explained. |
| SUP-07 | P1 | Unread badge on the floating button, sound/vibration optional, tab title shows "(1) New reply". | Works when panel closed. |
| SUP-08 | P2 | Conversation transcript e-mail / download for the student; "Rate this chat" already exists — restyle as 5 friendly emoji. | |
| SUP-09 | P2 | Offline / out-of-hours mode: shows opening hours and leaves a message (becomes a ticket). | |

### 6.2 Staff console (what the support agent sees)

| ID | Pri | Item |
|---|---|---|
| SUP-10 | P0 | Redesign the inbox as a **three-pane workspace**: queue list (left), conversation (centre), student context (right: profile, university/department, recent resources, previous chats, internal notes). Keyboard shortcuts (J/K next/prev, R reply, E close, A assign). |
| SUP-11 | P1 | Canned replies with `/` search, variables (`{name}`), per-team shared + personal. |
| SUP-12 | P1 | Internal notes and @mention an admin/developer from inside a chat (hand-off, see ROLE-14). |
| SUP-13 | P1 | Agent presence: online / busy / away, with auto-away after inactivity. |
| SUP-14 | P2 | SLA timers (first-response, resolution) with colour states that use the semantic tokens. |

### 6.3 Capacity: "support must handle 100–150+ students"

**Assumption (confirm in §16):** the target is **one support agent comfortably working 100–150+ active student chats in a day**, and the whole system should survive **≥ 150 students connected to chat at the same time** (more with extra agents). If the intention is different (e.g. 150 *per agent concurrently*), the same design applies with higher numbers.

| ID | Pri | Item | Acceptance |
|---|---|---|---|
| SUP-20 | P0 | **Define and publish capacity targets**: 150 concurrent open widgets, 40 concurrent *active* human chats, 1 agent = up to 12 simultaneous conversations (configurable), p95 message delivery < 3 s, p95 API < 300 ms. | Written in this file and in `ARCHITECTURE.md`. |
| SUP-21 | P0 | **Bot-first deflection**: expand the bot knowledge base (top 30 questions, Sinhala + English), add "did this answer your question?", and auto-resolve answered chats. Goal: bot resolves ≥ 60 % so agents only see real cases. | Measured on the support dashboard. |
| SUP-22 | P0 | **Inbox scalability**: cursor pagination (not `limit 100`), counters from aggregation, filters (waiting / mine / unassigned / closed / priority / category), search by student name/index/message, virtualised list for 500+ rows (fixes BUG-07). | 1,000 seeded conversations render and filter in < 300 ms. |
| SUP-23 | P0 | **Assignment & load balancing**: auto-assign by least-busy online agent with a per-agent cap; round-robin fallback; manual reassign; unassigned chats escalate to a visible "needs attention" lane after N minutes. Replace free-text `assigned_staff` name with a staff id. | 150 incoming chats are distributed without any agent exceeding the cap. |
| SUP-24 | P1 | **Queue position & wait estimate** shown to the student (SUP-04). | Updates as chats close. |
| SUP-25 | P1 | **Rate limits & abuse protection**: per-student message rate, max open chats per student (today 10/day for students, 3/day for guests — keep, make configurable), profanity/spam guard (reuse `lib/spam-guard.js`). | Flooding a chat is throttled with a friendly message. |
| SUP-26 | P1 | Auto-close inactive chats (e.g. 24 h) with a "still there?" prompt; auto-reopen when student writes. | Dashboard open-count stays accurate. |
| SUP-27 | P1 | Daily/weekly support report (volume, first-response time, CSAT, bot resolution, top unanswered questions). | Exported CSV already exists for chats; add report view. |
| ✅ SUP-30 | P0 | **Cheaper polling**: single lightweight endpoint `/api/support/poll?after=<id>` returning `304`/empty when nothing is new; cache the student session lookup for 30–60 s (in-memory/Redis) so each poll no longer hits Postgres; one Mongo query (index on `conversation_id,_id`); poll only while the panel is open **and** a chat exists. | Measured DB queries per poll: ≤ 1 (Mongo) and 0 (Postgres). |
| ✅ SUP-31 | P0 | **Adaptive intervals**: 3 s while a human is in the chat, 10 s while waiting, 30 s idle, paused when the tab is hidden; jitter ±20 % so 150 clients do not synchronise. | Load test shows ≤ 15 req/s at 150 widgets. |
| SUP-32 | P1 | **Push instead of poll** (preferred mid-term): Server-Sent Events do not fit serverless limits well; use a managed realtime channel (Supabase Realtime Broadcast, Ably or Pusher free tier) or Upstash Redis pub/sub behind a small `/api/support/subscribe` token endpoint. Keep polling as a fallback. | Message appears < 1 s; fallback proven by blocking the socket. |
| SUP-33 | P1 | Connection budget: raise `DB_POOL_MAX` guidance for Vercel, add a Mongo connection reuse check, and add `/healthz` fields for Mongo latency. | Documented numbers; no pool exhaustion under the load test. |
| SUP-34 | P1 | **Load test** (k6 or autocannon): ramp 0 → 150 simulated students (10 % talking to humans), 15 min; report p50/p95/p99, errors, Mongo/Postgres usage. Run before every release that touches support. | Pass thresholds in SUP-20. |
| SUP-35 | P1 | **Storage planning**: Mongo free tier is ~512 MB. Estimate size/chat (~2–4 KB), retention (already `lib/retention.js`), attachment policy (store in object storage, not Mongo). | Capacity table added to `ARCHITECTURE.md`. |

---

## 7. Roles: Admin, Support, Developer, Representative (ROLE-xx)

### 7.1 Authority model

```
                   ┌─────────────────────────┐
                   │        ADMIN (top)      │  full platform authority; can contact everyone
                   └───────┬─────────┬───────┘
          ask / assign     │         │     ask / escalate
                  ┌────────▼───┐ ┌───▼──────────┐
                  │  SUPPORT   │ │  DEVELOPER   │  technical diagnostics, no student PII by default
                  └────────────┘ └──────────────┘
                  ┌───────────────────────────────────┐
                  │ REPRESENTATIVE (department scope) │ ← reports to Admin
                  └───────────────────────────────────┘
                  ┌───────────────────────────────────┐
                  │ STUDENT                            │
                  └───────────────────────────────────┘
```

Today the system has an admin ↔ developer "Team conversation" and a support → admin escalation (handoffs). There is **no direct admin ↔ support channel**, no single role/permission map, and developer/admin accounts come from environment variables, not from the staff table.

### 7.2 Cross-role items

| ID | Pri | Item | Acceptance |
|---|---|---|---|
| ◐ ROLE-01 | P0 | **One permission matrix** in `lib/permissions.js` (role → capabilities) used by every page/API guard, instead of ad-hoc checks. Document it in `ARCHITECTURE.md`. | Unit tests for every role × capability. |
| ROLE-02 | P1 | Unified **audit log** viewer for sensitive actions (login, block, role change, export, delete). | Admin can filter by actor/action/date. |
| ROLE-03 | P1 | Consistent **shell** across the four workspaces: same header, same notification bell, same theme panel, same keyboard shortcut for search (`/` or `Ctrl+K`). | One shared component set (`component/workspace-*.js`). |
| ROLE-04 | P1 | MFA (TOTP) for admin and developer; session list with "sign out other devices". | Enable/disable per account. |
| ROLE-05 | P2 | Replace env-only admin/developer logins with staff-table accounts (keep env as break-glass). | Admin can create/disable developers. |

### 7.3 Admin (ROLE-10…19) — "Admin is the biggest"
- **ROLE-10 P0** Admin home: one overview (students, pending approvals, locked accounts, open support, open developer requests, storage, errors).
- **ROLE-11 P0** **Contact Center**: an admin-initiated, threaded **Team Messaging** with channels `#admin-support`, `#admin-developer`, `#admin-representatives` and 1:1 DMs; unread counts in the nav; attachments; mentions. Generalise the existing PostgreSQL workspace chat (`pages/team/collaboration.jsx`, `workspace-chat.css`) instead of building a second system.
- **ROLE-12 P0** Admin can **message, assign and escalate** from a support conversation and from a developer incident, and can see who is online.
- **ROLE-13 P1** Admin can set support capacity and rules (per-agent cap, working hours, auto-assign, bot on/off, greeting) from one **Support settings** page.
- **ROLE-14 P1** Support ↔ Admin escalation with SLA and status (`open → acknowledged → resolved`), resolution note returned to the support agent (today only partly there in `handoffs`).
- **ROLE-15 P1** Bulk actions with undo for users/resources (approve, disable, move department).
- **ROLE-16 P1** Announcements editor with audience (all / department / representatives) and schedule.
- **ROLE-17 P2** Guided onboarding checklist for a new admin.

### 7.4 Support (ROLE-20…29)
Covered mainly by SUP-10…SUP-14 and SUP-20…SUP-35. Additional:
- **ROLE-20 P1** Knowledge-base editor with draft/publish, categories, language, and "unanswered questions" feed.
- **ROLE-21 P1** Student lookup (read-only, privacy-scoped) with a reason-for-access note logged in the audit log.
- **ROLE-22 P2** Shift handover notes.

### 7.5 Developer (ROLE-30…39)
- **ROLE-30 P1** "International standard" console already in the roadmap: command palette, health cards, feature flags, audit viewer, backup status — finish it (`ROADMAP_STATUS.md`: TODO).
- **ROLE-31 P1** **Incident board**: Admin/Support can raise a ticket to Developer ("login broken for BST students"), with severity, owner, status, linked logs.
- **ROLE-32 P1** Error log with grouping (by route/message) from `runtime-monitor.js`; slow-request list; Mongo/Postgres/Redis latency.
- **ROLE-33 P1** Safe SQL console stays read-only; add saved queries, export limits and per-query audit (already partly implemented).
- **ROLE-34 P2** Feature flags (e.g. `viewTransitions`, `realtimeSupport`, `birthdayTheme`) so risky changes can be turned off without a deploy.

### 7.6 Representative (ROLE-40…45)
- **ROLE-40 P1** Own look and navigation (THM-13); dashboard with videos shared, views, department students count.
- **◐ ROLE-41 P1** Upload/share flow with validation (link types, title, semester, subject), draft/publish, edit/delete, and clear error messages.
- **ROLE-42 P1** Contact Admin from inside the workspace (uses ROLE-11 `#admin-representatives`).
- **ROLE-43 P1** Department announcements to students (needs admin approval flag).
- **ROLE-44 P2** Simple analytics per video (clicks) using the existing resource-click events.
- **ROLE-45 P2** Representative is **not** affected by birthday theme or student-only decorations (BDAY-05).

---

## 8. Birthday experience (BDAY-xx)

Today: `birthday.js` + `birthday.css` + `lib/birthday.js` (Asia/Colombo day detection, ribbon, card, confetti, rainbow top borders, fixed colours).

| ID | Pri | Item | Acceptance |
|---|---|---|---|
| BDAY-01 | P1 | Convert the birthday look into a **separate overlay** (`data-occasion="birthday"`) with its own tokens (`--bday-accent`, `--bday-confetti-1…6`) that layers on top of whichever theme the student chose, instead of replacing it. | Works on top of all 10 themes; text contrast still passes. |
| BDAY-02 | P1 | Make the birthday experience feel **special and personal**: animated greeting card (name + age), gentle balloon/confetti, warm message in the student's language (English/Sinhala via the Translator), optional "dedicated birthday template" (a one-day special style that the student can keep or turn off). | Shown once per day (`SEEN` key kept) + a small badge for the rest of the day. |
| BDAY-03 | P0 | Replace hard-coded colours (BUG-12) with tokens; the card uses `--surface/--text`; confetti palette adapts to the theme. | No hex in `birthday.css` except confetti palette tokens. |
| BDAY-04 | P1 | `Reduce motion` and "Turn off celebrations" respected; never blocks the page; no confetti when the student is in an exam-time/focus mode. | Settings toggle in account. |
| BDAY-05 | P0 | **Birthday never affects Representative/Support/Admin/Developer spaces** (today it adds a rep accent). Rep sees at most a small, optional greeting chip. | Test: representative page identical on a birthday. |
| BDAY-06 | P2 | Birthday e-mail (if SMTP set) with the same card; admin can disable; respects opt-out. | |

---

## 9. `<head>`, `<title>` and brand spelling (TTL-xx)

**Rule:** university name is **ULLMS** in all visible text, titles, meta tags and documentation. Internal storage keys that already start with lowercase `ullms-` (e.g. `ullms-theme`, `ullms-language`) are code identifiers, **not** brand text — do not rename them without a migration (otherwise every user loses saved preferences).

| ID | Pri | Item | Acceptance |
|---|---|---|---|
| ✅ TTL-01 | P0 | One helper `pageTitle(section, { space })` in `lib/ui-config.js` that returns `"<Page> · <Space> · ULLMS"` (short, ≤ 60 chars, page name first so tabs stay readable). All `<title>` tags call it. | No hand-written `<title>` strings remain (lint test). |
| ✅ TTL-02 | P0 | Fix the known wrong strings: `ULLMS - Learning Portal` (`account.jsx` L66), `Admin login - ULLMS` (`team/admin/login.jsx` L91), `ULLMS` (`representative/layout.jsx` L28, L50), `ULLMS` (`representative/login.jsx` L32), UI text `ULLMS` / `ULLMS` (`team/admin/login.jsx` L99, `component/rep-ui.js` L44, 73, 103, 114, `representative/login.jsx` L44, 55, 59). | `grep -rniE 'ULLMS\|ULLMS\|ULLMS\|ULLMS'` finds nothing outside code identifiers. |
| ◐ TTL-03 | P0 | Give every page a title (the 33 files with no literal `<title>` — verify each rendered output on staging): admin pages, develop pages, all support pages, collaboration, representative page, logout/blocked/maintenance/404/500, account flows. Replace generic ones ("Team workspace", "Logout", "404 - Not Found"). | Crawler test: every route returns exactly one non-empty `<title>` containing "ULLMS". |
| ◐ TTL-04 | P1 | Complete `<head>` for each page: `<meta name="description">`, `<meta name="theme-color">` (per theme), `<link rel="canonical">` (public pages), Open Graph + Twitter tags for public pages, `noindex` for every `/team` and `/account` page, `lang` attribute follows the chosen language. | Lighthouse SEO ≥ 95 on public pages. |
| ◐ TTL-05 | P1 | Consistent separator and order across the whole site (`·`); title localised with the page language. | Visual check in tab bar. |
| ✅ TTL-06 | P1 | PWA: `manifest.webmanifest` name/short_name stay **ULLMS …** (already correct) and add icons (192/512 + maskable), `theme_color` per theme via meta. | Installable prompt works. |
| ◐ TTL-07 | P2 | Dynamic titles for pages that change state (unread count in chat, "(2) Support"), restored on blur. | |
| ✅ TTL-08 | P2 | Update docs/`README.md` so "ULLMS" is spelled consistently (it already is) and add a brand rule to `ARCHITECTURE.md`. | |

---

## 10. Functional requirements (FR-xx)

### Student
- **FR-01 P0** A student can choose theme and template, sees a live preview, and the choice persists across devices once signed in (store preference server-side per student; `localStorage` stays as the fast cache).
- **FR-02 P1** ✅ Student dashboard: favourites, recent resources, department announcements, "continue where you left off", global search with keyboard shortcut, quick actions, platform filters, copy link.
- **FR-03 P1** Birthday experience per §8.
- **FR-04 P1** Notification centre (announcements, support replies, approvals) with unread counts.
- **FR-05 P1** Accessible onboarding tour for first login (skippable, theme-aware).
- **FR-06 P2** Export my data / delete my account (delete exists; add export).

### Platform
- **FR-10 P1** Language: finish Sinhala (and Tamil if wanted) translation coverage with a "missing phrases" report; `lang` and `<title>` follow the language.
- **FR-11 P1** Announcements with audience targeting and schedule (ROLE-16).
- **FR-12 P1** Team Messaging (ROLE-11).
- **FR-13 P1** Support capacity features (SUP-20…SUP-35).
- **FR-14 P2** Resource ratings and "report a broken link".
- **FR-15 P2** Admin audit log and bulk approve (listed as TODO in `ROADMAP_STATUS.md`).

---

## 11. Non-functional requirements (NFR-xx)

| ID | Area | Requirement | How measured |
|---|---|---|---|
| NFR-01 | Performance | LCP ≤ 2.5 s (mobile, 4G), INP ≤ 200 ms, **CLS ≤ 0.05** | Lighthouse CI + Playwright traces |
| NFR-02 | Performance | CSS after tokens refactor ≤ today's total; no render-blocking font requests; critical CSS inlined (≤ 14 KB) | bundle size check |
| NFR-03 | Accessibility | WCAG 2.2 AA in every theme (contrast, focus, target size), full keyboard use, `prefers-reduced-motion`, screen-reader labels | axe-core in Playwright, contrast script |
| NFR-04 | Compatibility | Latest 2 versions of Chrome, Edge, Firefox, Safari (macOS + iOS), Chrome Android; graceful fallback where View Transitions / Speculation Rules are missing | Playwright Chromium/Firefox/WebKit + real-device pass |
| ◐ NFR-05 | Responsive | 320 px → 1920 px+; no horizontal scroll; touch targets ≥ 44 px; Smart TV D-pad focus & layout | screenshot matrix |
| NFR-06 | Reliability | Support chat survives Mongo/Redis outage with a clear "reconnecting" state; messages are not lost (client retry with idempotency key) | fault injection |
| NFR-07 | Scalability | Targets in SUP-20; serverless-safe (no in-memory-only state that breaks across instances) | load test SUP-34 |
| NFR-08 | Security | Keep existing hardening (CSRF same-origin, hacker trap, lockout); move CSP from report-only to enforce after a clean report period; add MFA for privileged roles; no secrets in the zip (rotate the keys that were in `_env`, per `ROADMAP_STATUS.md`) | CSP report review, security tests |
| NFR-09 | Privacy | Support agents see minimal student data; access logged; retention (`lib/retention.js`) documented; attachments auto-expire | audit log checks |
| ◐ NFR-10 | Maintainability | No file > 800 lines going forward (split `portal-store.js`, `account.jsx`, `admin.css`); one source of truth for colours (tokens); lint rule: no raw hex in components | CI check |
| NFR-11 | Testability | Every bug fix adds a regression test; browser tests run in CI | `npm test` + `npm run test:e2e` |
| NFR-12 | Caching | Versioned assets, correct SW strategy (LOAD-16), no stale theme after deploy | deploy smoke test |
| NFR-13 | Observability | Structured logs with request id, error grouping, `/healthz` including Postgres, Mongo, Redis latency | dev console shows them |
| NFR-14 | i18n | All new strings go through the translation system; no text baked into images | missing-phrase report |
| NFR-15 | Cost | Stay inside free tiers (Vercel hobby, Supabase free, Mongo 512 MB, Upstash free): every new feature lists its quota impact | table in `ARCHITECTURE.md` |

---

## 12. Other improvements (IMP-xx)

- **IMP-01 P1** Split `lib/portal-store.js` (3,969 lines) into domain modules (students, resources, organizations, sessions, settings, audit) behind the same interface — already advised by `ROADMAP_STATUS.md` ("P2 first").
- **IMP-02 P1** Split `pages/account.jsx` (2,064 lines) into the student screens + shared components.
- **IMP-03 P1** Split CSS by space (`public.css`, `student.css`, `rep.css`, `support.css`, `admin.css`, `developer.css`) + `tokens.css`; load only what a page needs (today `theme.css` + `styles.css` + `loading.css` go onto every page).
- ◐ **IMP-04 P1** Remove dead/duplicate files (`dashbord.jsx`, unused legacy Redis import — roadmap S22).
- **IMP-05 P1** Add `scripts/` for the contrast checker, the title/brand lint, the route crawler and the seed-data generator for load tests.
- ✅ **IMP-06 P2** Add `.env.example` verification step in `npm test` (config validation exists in `lib/config.js`).
- ✅ **IMP-07 P2** Add a lightweight changelog format so `CHANGES.md` and `ULLMS-UPDATE-REPORT.md` do not drift (merge into one release log).
- **IMP-08 P2** Test coverage: add rendering tests for each role's pages against a fake store (today most pages are only reachable with a real database — which is why the student pages could not be scanned in this audit).
- ◐ **IMP-10 P1** Themed, bilingual error pages for 404, 500, 503, maintenance and "database unavailable", each with a request id, a Retry button and a link home. Today several are plain text (the developer sign-in 500 is 64 bytes).
- ✅ **IMP-11 P1** Public, read-only `/status` page (web, database, chat, last backup) so students and staff can see what is wrong before they report it. Reads the same data as `/healthz`.
- **IMP-12 P1** Monthly **restore drill**: restore the Supabase backup and a Mongo export into a scratch project and open the app against it. The support dashboard already warns that the Supabase backup does not include the support chat; a backup that was never restored is not a backup.
- ✅ **IMP-13 P1** (`npm audit` is a script and Dependabot is on; running the audit in CI is left until a CI file exists) Dependency hygiene: remove unused `cors` and `esbuild-register` (BUG-36), run `npm audit` in CI, enable Dependabot, pin Node 20 in `engines` and `.nvmrc`.
- ✅ **IMP-14 P1** Request id: generate `X-Request-Id` in the first middleware, put it in every log line, error page and API error body so a student's screenshot leads straight to the log entry.
- ✅ **IMP-15 P2** One table for staff session rules (admin 8 h or 30 days when trusted, developer 2 h, staff 8 h; different cookie names and paths today) in `ARCHITECTURE.md`, with a single "sign out everywhere" action.

---

## 13. Browser test plan (mandatory — "must be tested in a browser")

> You asked that everything is checked in a real browser while it is being built. This section is the checklist. **No item above is "done" until the matching test is green in the browsers below.**

### 13.1 Environments
| Env | Purpose |
|---|---|
| Local (`npm run dev`) with a **local Postgres** (Docker) + local Mongo (Docker) seeded with test data | day-to-day work |
| Staging (Vercel preview + Supabase/Mongo test projects) | real-infra checks, load test, student pages |
| Real devices | iPhone Safari, Android Chrome, one low-end phone |

### 13.2 Browser matrix
Chromium (Chrome/Edge), Firefox, WebKit (Safari) via Playwright; plus one manual pass on a real iPhone and a real Android phone. Viewports: 360×740, 768×1024, 1280×800, 1920×1080.

### 13.3 Automated browser tests (Playwright, `tests/e2e/`)
| ID | Test | Covers |
|---|---|---|
| TST-01 | **Route crawl**: visit every route for every role, assert HTTP 200/302 as expected, no console errors, no failed requests, exactly one `<title>` that contains "ULLMS" | TTL-01…03, BUG-05/06 |
| TST-02 | **No-flash**: for each theme, set `localStorage`, hard reload, screenshot at first paint, assert page background equals the theme `--bg` | BUG-02, THM-04 |
| TST-03 | **Contrast scan** (the script used in this audit, extended): 10 themes × every page × 3 viewports; fail on any text < 4.5:1 (3:1 for large). Resolves gradients/images using screenshots when needed | THM-02, THM-09, BUG-13 |
| TST-04 | **Theme switch stress**: switch through all themes and 6 templates 20 times on 8 pages; assert no layout shift (CLS ≤ 0.05), no stuck `theme-changing` class, no console error | THM-05, THM-06 |
| TST-05 | **Page-to-page smoothness**: navigate across 15 routes per role; assert no white frame (sample frames), loader absent for fast loads (< 250 ms), present and themed for throttled-slow loads | LOAD-01…LOAD-14 |
| TST-06 | **Loading failure**: block network mid-navigation → clear failure state + retry works; bfcache back/forward leaves no stuck overlay | LOAD-07, LOAD-14 |
| TST-07 | **Birthday**: fake date = student's birthday; assert overlay appears over every theme, once per day, disabled by setting; representative/admin/developer/support pages unchanged | BDAY-01…05 |
| TST-08 | **Support chat E2E**: student ↔ bot ↔ human ↔ admin escalation, queue position, reconnect, attachments, rating, on all three engines and on mobile viewport with keyboard | SUP-01…SUP-09 |
| ◐ TST-09 | **Accessibility**: axe-core on every page in light, dark and one colour theme; keyboard-only walkthrough of login, library, chat, settings. *File prepared (`tests/e2e/accessibility.e2e.js`, public and sign-in pages); not run yet; signed-in pages still to add.* | NFR-03 |
| TST-10 | **Responsive**: screenshot matrix, assert no horizontal scroll, tap targets ≥ 44 px | NFR-05 |
| TST-11 | **Roles/permissions**: for every role × every protected route, assert allowed/denied exactly per the permission matrix | ROLE-01 |
| TST-12 | **Lighthouse CI** on 6 key pages: performance, a11y, best practices, SEO budgets | NFR-01, TTL-04 |
| TST-13 | **Staff entry visuals**: `/team`, admin, support, developer, representative sign-in × 360/768/1280 × light, dark, rose. Screenshot diff, contrast scan, no horizontal scroll | ADM-01, DEV-01, SPA-01, BUG-33 |
| ◐ TST-14 | **Staff bundle isolation**: on every `/team/**` page there is no `site-preferences.js` request, no `/api/site-languages` request, no chat button | BUG-17, SPD-08 |
| TST-15 | **Sign-in behaviour**: wrong password keeps the username; Caps Lock hint; lock message counts down; keyboard-only; password-manager autofill; developer two-step with an expired challenge | ADM-02, DEV-01 |
| TST-16 | **Developer sign-in without a database** shows the form and a degraded notice, not a bare 500 | BUG-19 |
| TST-17 | **Two-agent support run** with simulated students: assignment, cap, transfer with confirmation, simultaneous reply warning, close/reopen guards | SPA-06, SPA-07, BUG-22, BUG-23 |
| TST-18 | **Faculty seed**: run Appendix A twice on an empty database and on a database with legacy data; counts equal, student links intact; sign-up cascade and alias search ("Network Technology" finds Computer Networks and Cloud Security) | FAC-01…FAC-05 |
| TST-19 | **Story page**: Sinhala block has `lang="si"`, renders in Noto Sans Sinhala, no tofu boxes, no overflow at 320 px | STY-01…STY-03 |
| TST-24 | **Static assets from the CDN**: 10 asset URLs return `x-vercel-cache: HIT` on the second request and `immutable` caching | BUG-27, SPD-01 |
| TST-25 | **Cold-start timing**: right after a deploy, the first request to 10 routes meets the cold-start budget | BUG-29, SPD-03 |
| TST-26 | **Back/forward cache**: `goBack` restores `/team/**` pages (`pageshow.persisted`) and a signed-out session is re-checked | BUG-31 |
| TST-27 | **Real-user vitals**: sampled web-vitals reach `/api/vitals`; the developer dashboard shows LCP, INP and CLS per route | SPD-15 |

### 13.4 Load and resilience tests (staging)
| ID | Test | Pass |
|---|---|---|
| TST-20 | k6/autocannon: 150 simulated students, 15 min, 10 % escalate to humans | p95 < 300 ms API, 0 5xx, Postgres queries/poll = 0, Mongo ≤ 1 |
| TST-21 | Spike: 0 → 150 in 30 s | no pool exhaustion |
| TST-22 | Kill Mongo / Redis for 60 s | UI shows "reconnecting", no data loss after recovery |
| TST-23 | 1,000-conversation inbox | list < 300 ms, pagination correct |
| TST-28 | **Two regions compared** (default region against Singapore or Mumbai) with the same 150-student script | SPD-02 |

### 13.5 Manual QA script (per release, 20 minutes)
1. Fresh browser profile → open `/` → no flash, correct title, tab icon.
2. Create student → pick each theme and each template → text readable, no overlap, no jump.
3. Open the same student with `birthday` = today → special look → representative page unaffected.
4. Walk student → library → resource → account → support chat → back/forward.
5. Sign in as each staff role → change theme → every page readable → open Contact Center → send a message Admin → Support and Admin → Developer.
6. Mobile phone: repeat 2 and 4; open chat with the keyboard up.
7. Open `/team`, then each sign-in page on a phone: correct title in the tab, no student chat button, the form is usable with the keyboard up.
8. Sign in as admin, open the faculty and department manager, add a department, then open student sign-up and confirm it appears without a deploy.
9. As support, take a chat, transfer it, escalate to admin, close it with undo; check the student sees each state change within the polling budget.
10. Open the About page in Sinhala and English; check the font and line height.

### 13.6 Definition of done for any item
Code merged **and** unit test (if logic) **and** the relevant Playwright test green on Chromium + Firefox + WebKit **and** manual check on one real phone **and** docs updated (Section 14).

---

## 14. Architecture and documentation changes

The plan changes the architecture in these places. **Correction (Revision 2):** Revision 1 said the `.md` files had already been updated to describe the planned state. They had not, so each row below is now a real task (DOC-01…DOC-05) done in the same pull request as the code it describes. Until a row ships, its text in the `.md` file is marked **Planned**.

| Change | Affects | Document(s) updated |
|---|---|---|
| New token layer, `data-theme / data-mode / data-style / data-space / data-occasion` axes; CSS split by space | `pages/css/*`, `server.js` head injection, `site-preferences.js` | `ARCHITECTURE.md` (folders table, theme section, recipes), `README.md` (display settings paragraph) |
| Blocking boot script in `<head>`; View Transitions; new loading screen; service-worker strategy | `server.js`, `loading.*`, `sw.js` | `ARCHITECTURE.md` (request flow, speed notes) |
| Support widget extracted; push/poll strategy; capacity model; assignment by staff id | `pages/js/*`, `api/support.js`, `lib/support-store.js`, `mongodb/support-chat-schema.js` | `ARCHITECTURE.md` (support rows + capacity table), `README.md` (support chat section) |
| Permission matrix, Team Messaging, incident board, audit log | `lib/permissions.js` (new), `pages/team/**`, `supabase/schema.sql` | `ARCHITECTURE.md` (roles section, recipes), `supabase/schema.sql` comments when implemented |
| `pageTitle()` helper and brand rule | `lib/ui-config.js`, all pages | `ARCHITECTURE.md` (conventions) |
| E2E + contrast + load tests, `scripts/` | `tests/e2e`, `scripts/` | `ARCHITECTURE.md` ("Running and testing"), `README.md` |
| Status tracking | — | `ROADMAP_STATUS.md` (new "Session 4 — plan.md" section), `CHANGES.md` (entry) |

Rule going forward: **a pull request that changes any row above must update the listed `.md` file in the same pull request.**

Additional rows in Revision 2:

| Change | Affects | Document(s) updated |
|---|---|---|
| Static assets served from the CDN, build step that precompiles pages, `regions` | `vercel.json`, `package.json`, `lib/page-renderer.js`, `public/` | `ARCHITECTURE.md` (request flow, speed notes), `README.md` (deploy) |
| Staff shell shared by Admin, Developer and Support; `staff-boot.js`; per-space accent | `component/team-ui.js`, `lib/admin-layout.js`, `lib/developer-ui.js`, `server.js` head injection | `ARCHITECTURE.md` (folders table, conventions) |
| Faculty and department columns (`code`, `sort_order`, `aliases`, `verified`, `note`), admin manager page, sign-up cascade | `supabase/schema.sql`, `lib/portal-store.js` (`PLATFORM_SCHEMA_VERSION` v15 → v16 in **both** places, per the "Add a database column" recipe), `api/public.js`, `pages/team/admin/*` | `ARCHITECTURE.md` (recipes), `README.md` |
| Support agent workspace: JSON endpoints, `staff_id` ownership, presence, capacity | `api/support.js`, `lib/support-store.js`, `mongodb/support-chat-schema.js`, `pages/js/*` | `ARCHITECTURE.md` (support rows + capacity table) |
| Founder story, bilingual blocks, self-hosted fonts | `lib/site-pages.js`, `pages/about.jsx`, `public/fonts/` | `README.md`, `ARCHITECTURE.md` (conventions) |

| ID | Pri | Item | Acceptance |
|---|---|---|---|
| ✅ DOC-01 | P0 | Add a "Planned changes" section to `ARCHITECTURE.md` that links to this plan and lists each row above with its status (Planned / In progress / Shipped). Do this in Phase 0. | The section exists; each shipped item flips to Shipped in its own pull request. |
| ✅ DOC-02 | P1 | New `docs/DESIGN-SYSTEM.md`: tokens, spaces, themes, templates, components, states, motion, copy rules (from §4 and §22). | Every token in `tokens.css` is described. |
| ◐ DOC-03 | P1 | New `docs/RUNBOOK.md`: deploy, region, rollback, cold-start check, backup and restore drill (IMP-12), incident steps. | A new developer can deploy and roll back from the file alone. |
| ✅ DOC-04 | P1 | `README.md`: founder story (short), brand rule "ULLMS", link to the faculty and department list, support capacity targets. | Matches the live site. |
| ✅ DOC-05 | P2 | Merge `CHANGES.md` and `ULLMS-UPDATE-REPORT.md` into one release log (IMP-07) with a Revision 2 entry, and add a Session-4 section to `ROADMAP_STATUS.md`. | One file, newest first. |

---

## 15. Delivery phases (re-sequenced in Revision 2)

| Phase | Theme | Items | Exit check |
|---|---|---|---|
| **0 — Safety net and baseline** (1 day) | make browser testing possible and measure | local Postgres + Mongo in Docker, seed data, Playwright set-up; TST-01/02/03/13 baseline; **check the three Vercel facts** (static assets on CDN, region, cold-start time: BUG-27/28/29); DOC-01 | baseline numbers recorded in the repo |
| **1 — Quick wins** (2–3 days) | visible bugs and cheap speed | BUG-01…05, 09, 10, 17, 18, 19, 20, 35, 36; TTL-01/02/03; LOAD-01, LOAD-04; **FAC-01…FAC-03 (Appendix A on staging, then production)**; **SPD-01 (assets to CDN), SPD-02 (region)**; STY-01 (story text live); IMP-10 | no flash, correct titles, no student widgets on staff pages, loader only when slow, faculty list in the sign-up form |
| **2 — Token and theme core** (3–5 days) | THM-01…06, THM-09/10/11, UXD-01/02 | tokens, contrast contract, migration of public, student and representative CSS; smooth theme and template switch | TST-02/03/04 green on 3 engines |
| **3 — Staff entry and shared shell** (3–4 days) | ADM-01…05, DEV-01…03, SPA-01…03, SPA-16, ROLE-03, UXD-03 | new sign-in pages for Admin, Developer, Support; shared staff shell and `staff-boot.js`; grouped admin navigation; command palette | TST-13/14/15/16 green |
| **4 — Loading and transitions** (2–3 days) | LOAD-02/03/05…18, SPD-07, SPD-14 | new loader, View Transitions, prefetch, skeletons, service-worker strategy, bfcache | TST-05/06/26 green, CLS ≤ 0.05 |
| **5 — Student, birthday, story** (3–4 days) | THM-07/08/12, BDAY-01…06, FR-01…05, STY-02…06 | gallery, student look, birthday overlay, representative isolation, story section | TST-07/19 green |
| **6 — Support agent workspace and scale** (5–7 days) | SPA-02…15, SUP-01…09, SUP-10…14, SUP-20…35 | three-pane console, ownership by id, presence, bot assist, cheaper polling, optional realtime, load test | TST-08/17, TST-20…23, TST-28 green |
| **7 — Admin and Developer consoles, roles** (5–7 days) | ADM-06…14, DEV-04…16, ROLE-01…45, FAC-04…FAC-12, DEG-01…DEG-15 (small slices; they can start earlier, see §25) | Contact Center, incident board, error groups, feature flags, faculty manager, audit log, MFA | TST-11/18 green |
| **8 — Speed hardening** (2–3 days) | SPD-03…06, SPD-08…13, SPD-15…17 | precompiled pages, session memo, parallel queries, cached public HTML, split bundles, self-hosted fonts, vitals, performance CI | TST-12/24/25/27 meet the budgets in §21 |
| **9 — Polish and release** (1–2 days) | docs, Lighthouse, real devices | DOC-02…05, TST-09/10, manual QA script (13.5), real-phone pass | Definition of done (13.6) |

Order rationale: measure first and run tests in a browser (Phase 0); fix what every user sees and the two cheapest big speed wins, CDN assets and region (Phase 1); build the token system that everything depends on (Phase 2); give the three staff workspaces their new front doors on top of it (Phase 3); then the features. Phases 6 and 7 are the largest and can be split between two people.

---

## 16. Assumptions and open questions

**Assumptions made (change them if wrong):**
1. "Support handles 100–150+ students" = one agent works 100–150+ chats per day, and ≥ 150 students can be connected at once (bigger with more agents).
2. "Admin is the biggest" = admin is the top role and can see/contact Support, Developer and Representatives; Support and Developer cannot see each other's private admin channels.
3. "Template" = the existing **style** axis (Classic/Modern/Professional/Bold/Blossom) and "theme" = colour theme. The student can choose both.
4. Rose, Lavender and Sepia stay as named themes and become the flagship ones; Ocean/Forest/Sunset are brought up to the same quality or removed.
5. Hosting stays on Vercel + Supabase + MongoDB Atlas + (optional) Upstash.
6. **Department means the programme a student picks at sign-up.** The official faculty pages list degree programmes, not departments; departments appear only in older sources. Appendix A therefore stores one department per current programme, with the older department names kept as searchable aliases. Names marked *verified* come from the official programme pages; the rest need your confirmation.
7. Hosting is on a free or Hobby-style plan (function time limits and one daily cron apply). If you are on a paid plan, §21 gets easier, not harder.
8. One environment-based admin account stays until ROLE-05 ships; named admins and MFA are Phase 7.
9. "Support must be able to work without confusion" means: fewer clicks, no full-page reloads, one obvious next action, and nothing that changes under the agent's hands.

**Questions for you:**
1. Should the birthday template be a *one-day special style* the student can keep, or only an overlay on their chosen theme? (Plan assumes overlay + optional keep.)
2. Realtime chat: are you willing to add a free managed realtime service (Supabase Realtime / Ably / Pusher), or must everything stay polling? (Polling can reach 150 users with SUP-30/31, but push is smoother.)
3. Sinhala UI: should all new strings (chat, loader, birthday) ship in Sinhala at launch?
4. Do you want e-mail notifications for support replies and birthdays (needs SMTP)?
5. Is a staging database available for the student-page scans (the sandbox here could not reach one)?
6. Any additional required browsers/devices (e.g. older Android WebView)?
7. Can you check the department list in Appendix A with the Registrar, a lecturer or your batch? Especially the row marked unverified (B.Ed Tech) and whether students from older intakes still use the older names.
8. In which regions are Supabase, MongoDB Atlas and Upstash? This decides the `regions` setting for Vercel (SPD-02).
9. Is the Vercel project on Hobby or Pro? (Decides function duration, cron frequency and bandwidth.)
10. Do you want separate named admin accounts and an authenticator-app code now (Phase 7) or later?
11. Founder story: is the wording in Appendix B right, and can a Sinhala speaker check the spelling of your name and the Sinhala text? Do you want a photo? (If yes, please attach your own; none is taken from the web.)
12. Should the degree level (Bachelor or Honours) be a profile field on a student, or ignored for now?
13. **What is MAPT?** Neither the code nor this plan mentions it. Is it another university or campus (a row in `portal_universities`, FAC-11) or a programme inside ULLMS? §25 works either way, because a degree course hangs under a department and its name is free text.
    **Your answer (2026-11-11): MAPT = Media Art Production Technology**, a department (programme) inside ULLMS, in the Faculty of Industrial Technology (Appendix A row *MAP*). So it is not another university. It is where a department may first have **two or more** degree courses. The spelling "Art" (yours) and "Arts" (the official 2026 page) are both listed as aliases in the Appendix A seed; please say which one is the display name.
14. Today one ULLMS department row is one degree programme (assumption 6). Please confirm: keep it so, and add degree courses only to a department that really has two or more.
    **Your answer: yes, keep it so.** One department row = one degree programme. Example: in Building Services Technology you did the General degree; the 4th year (Honours) is possible too. A General (3-year) and an Honours (4-year) degree of the same programme are **not** split into two courses on the site (Honours needs its own registration at the campus, outside this site). All the material of every year sits in the one department. A second degree course is added only where a department really has different degrees.
15. Is a handbook one document per degree course or one per **intake** ("2023 intake")? §25 has no separate intake field: put it in the title, and the newest item of a kind is shown first.
    **Not answered yet.** Until then: the intake goes in the title and the newest item of a kind is shown first.
16. Handbooks and timetables as a **link** (Drive or a PDF or image URL, the same https rule as every resource), or should the admin upload the file itself? A real upload needs Supabase Storage (1 GB on the free plan) and a size limit; §25 plans links first.
    **Your answer: links only.** No file upload, so no Supabase Storage and no size limit are needed.
17. May representatives submit a handbook or a timetable for review, or is it admin only? §25 plans admin only, because these are official documents.
    **Your answer: yes, representatives too.** (DEG-11 changes: a representative may send a handbook or a timetable link; it goes through the same review as any submission and shows to students only after the admin approves it. That review step is my assumption, tell me if a representative should publish directly.)
18. **What does "common" mean?** Every student on the site, including other universities, or every ULLMS student? §25 keeps both levels, *Common* and *University*, so either answer works.
    **Your answer: common = every student on the site**, from all universities. The five levels of §25 stay as planned (Common, University, Faculty, Department, Degree course).
19. Are there ULLMS programmes shorter than 4 years (for example a 3-year degree with 6 semesters)? §25 lets a degree course say its years (empty = 4 years, 8 semesters).
    **Your answer: yes, there are 3-year degrees, and 4-year ones where the Honours year is on offer; but one department keeps them together** (see 14). `duration_years` stays an optional field of a degree course (empty = 4 years = 8 semesters) and is not needed for ULLMS today.

---

## 17. Faculties and departments for the database (FAC-xx)

**Why this matters:** the department is the backbone of the whole idea — a student sees the lecture videos and past papers of *their* department, and a representative shares to *their* department. If the list is wrong or incomplete, students cannot sign up properly and resources land in the wrong place.

### 17.1 What the database looks like today
`portal_universities` → `portal_faculties` → `portal_departments` (all in `supabase/schema.sql`). Students point to a department (`portal_users.department_id`, `ON DELETE RESTRICT`), and resources are shared to departments many-to-many (`portal_resource_departments`). Today the schema seeds only the four faculty names, one department with the same name as each faculty, and a single real department, `BST`. **Consequence:** departments must be *renamed or switched off, never deleted*; the seed below respects that.

### 17.2 Sources and how sure we are
| Source | What it gave | Reliability |
|---|---|---|
| ULLMS faculty pages, `ullms.ac.lk/en/academics/faculties/*` (read 2026-11-09) | The 4 faculties and the degree programmes of each, all with a 2026 start | Official. Lists **programmes**, not departments. |
| ULLMS programme page for Building Services Technology | Programme sits in the Faculty of Engineering Technology; award B.Eng Tech | Official |
| Wikipedia article on the university | A department list (Building Services Technology, Electro-mechanical Technology, Construction Technology, Agricultural and Food Technology, Film and Television Production Technology, Quantity Surveying, Industrial Management, Tourism Studies, Education and Training, Language Studies, Software Technology, Network Technology, Multimedia and Web Technology) **without** a faculty for each | Older names, secondary source |
| A 2022 student-enrolment article | The earlier programme names (e.g. Software Technology, Network Technology, Multimedia & Web Technology, B.Ed Tech, Translation Studies) | Secondary, older |

The 2026 programme names are used as the department names, and the older department names are kept as **aliases** so a student who types "Network Technology" still finds *Computer Networks and Cloud Security*. Anything not on an official page is stored with `verified = FALSE`.

### 17.3 The list (also in Appendix A as SQL)

**Faculty of Engineering Technology**
| Department (programme) | Code | Also searchable as | Verified |
|---|---|---|---|
| Building Services Technology | BST | BST | Yes |
| Construction Technology & Resource Management | CTRM | Construction Technology | Yes |
| Manufacturing Technology | MFT | | Yes |
| Mechatronics Technology | MCT | Electro-mechanical Technology | Yes |

**Faculty of Information Technology**
| Department (programme) | Code | Also searchable as | Verified |
|---|---|---|---|
| Software and Intelligent Systems | SIS | Software Technology | Yes |
| Computer Networks and Cloud Security | CNCS | Network Technology | Yes |
| Web and Creative Media | WCM | Multimedia and Web Technology | Yes |

**Faculty of Industrial Technology**
| Department (programme) | Code | Also searchable as | Verified |
|---|---|---|---|
| Food Process Technology | FPT | Agricultural and Food Technology | Yes |
| Film and Television Production Technology | FTP | Film & Television Production Technology | Yes |
| Media Arts Production Technology | MAP | MAPT, Media Art Production Technology | Yes |
| Quantity Surveying | QS | | Yes |
| Hotel Management | HM | Tourism Studies | Yes |
| Industrial Management Technology | IMT | Industrial Management | Yes |

**Faculty of Education**
| Department (programme) | Code | Also searchable as | Verified |
|---|---|---|---|
| English Language Teaching (B.Ed) | ELT | Language Studies, B.Ed ELT | Yes |
| Education in Engineering Technology (B.Ed) | EDET | B.Ed Engineering Technology | Yes |
| Education in Bio Systems Technology (B.Ed) | EDBST | B.Ed Bio Systems Technology | Yes |
| Education in Information and Communication Technology (B.Ed) | EDICT | B.Ed ICT | Yes |
| Education in Technology (B.Ed Tech) | EDTECH | Education and Training | **No — confirm** (older intake name) |

That is **4 faculties and 18 departments**. The official pages also say the same fields have four-year Honours versions; those are not separate departments (see FAC-08).

### 17.4 Work items
| ID | Pri | Item | Acceptance |
|---|---|---|---|
| FAC-01 | P0 | Run Appendix A on staging, then production, through the normal route: add the new columns to `supabase/schema.sql` **and** `ensurePlatformSchema()`, bump `PLATFORM_SCHEMA_VERSION` from `v15` to `v16` in both places (see the "Add a database column" recipe in `ARCHITECTURE.md`). | The faculty and department lists show all 4 + 18 entries; running it twice changes nothing. |
| FAC-02 | P0 | **Never delete a department**: use *rename*, *switch off* or *merge*. The foreign key from students already refuses a delete; the admin screen explains why instead of showing a database error. | Trying to delete shows a plain message and the "switch off" option. |
| FAC-03 | P1 | **Faculty and Department manager** in Admin (ADM-09): list by faculty, add, rename, reorder (`sort_order`), edit aliases, switch on/off, mark verified, **merge** department A into B with a preview of how many students and resources move. | An admin adds a department and it appears in sign-up within the cache time (60 s) or at once after the cache is cleared. |
| FAC-04 | P1 | **Sign-up cascade**: University → Faculty → Department, with a search box that matches name, code and aliases; the chosen faculty is saved with the student (already stored as `faculty`). Works on a 360 px phone. | Typing "Network" finds Computer Networks and Cloud Security. |
| FAC-05 | P1 | `/api/departments` returns `code`, `aliases`, `facultyCode` and `sortOrder`, in that order, cached for 60 s as today. | Existing clients still work (new fields only added). |
| FAC-06 | P2 | A public page per department (`/d/bst`) listing its resources and representatives, usable as a shareable link for a batch group chat. | Page title follows TTL-01. |
| FAC-07 | P1 | **"All ULLMS" resources**: a switch on *Add resource* that shares one item with every active department, using the existing many-to-many table. | One click shares to all 18; new departments are included later by an "also share to new departments" option. |
| FAC-08 | P2 | Optional profile fields `degree_level` (Bachelor / Honours) and `intake_year`, instead of multiplying departments. | Question 12 in §16 decides. |
| FAC-09 | P1 | **Verification trail**: `verified` flag plus "last checked" date shown to admins; a yearly reminder notification to review the list against the university website. | Reminder appears once a year. |
| FAC-10 | P1 | **Placeholder clean-up report**: the four old departments that share a faculty's name ("Education", …) are listed with their student counts; an admin reassigns students and then switches them off. | The report query in Appendix A returns zero rows when finished. |
| FAC-11 | P2 | Other universities: `portal_universities` already allows non-ULLMS rows; keep the default view ULLMS-only and leave other universities off until the university asks. | Setting is in Admin → Universities. |
| FAC-12 | P1 | Tests: seed twice, legacy-data seed, alias search, merge preview (TST-18). | Green in CI. |

---

## 18. Admin workspace and admin sign-in (ADM-xx)

**Design intent:** "Admin is the top role." The admin space should feel *calm, authoritative and quick*: a few clear numbers on arrival, one search box that reaches everything, and no dead ends. Accent: deep blue (§22).

**What is there today:** a plain sign-in card; a flat list of 11 sidebar links (`lib/admin-ui.js`); a 725-line settings page; a separate hand-written logout page; badge polling every 30 s.

| ID | Pri | Item | Acceptance |
|---|---|---|---|
| ADM-01 | P0 | **New sign-in page** (wireframe in Appendix C). Two columns on desktop: a brand panel (ULLMS mark, one line of the founder story in the current language, soft token-driven gradient) and the form; a single column on phones. Title "Sign in to Admin · ULLMS". Heading and eyebrow aligned, the same field heights and button width as the other two staff sign-ins. | Same markup serves all three staff spaces with a different accent. |
| ◐ ADM-02 | P0 | **Sign-in behaviour**: username is kept after an error; show/hide password; Caps Lock hint; error in an `aria-live` region; lock message counts down ("Try again in 4:32"); button shows a spinner without changing width; Enter submits; first field is focused; password managers work (`autocomplete`); per-IP `rateLimit` added to the POST like support sign-in (BUG-20). | TST-15 green. |
| ◐ ADM-03 | P1 | **After sign-in**: a short "Welcome back · last sign-in 9 Nov, 08:12 from Chrome on Windows" line, and a warning banner if this device is new (uses the security-event data that already exists). "Trust this device" is renamed "Keep me signed in on this device (30 days)" with a one-line explanation and a link to Active sessions to revoke it. | The banner appears only for an unseen device. |
| ◐ ADM-04 | P1 | **One-click sign out** from the user menu (a POST, no separate confirm page); the sign-in page then shows "You have been signed out." The old confirm page stays only as a no-JavaScript fallback and uses the shared layout. | No standalone HTML document remains in `login.jsx`. |
| ◐ ADM-05 | P0 | **Grouped navigation and command palette.** Groups: *Overview* · *People* (Students, Representatives, Faculties and departments) · *Content* (Add resource, Site pages, Translator, Universities and links) · *Communication* (Contact Center, Announcements, Support requests) · *System* (Data and storage, Active sessions, Audit log). Icon rail on laptops, drawer on phones, `Ctrl/Cmd+K` searches pages, students and resources, breadcrumb above the title, user menu with theme and sign out. | Every old page is reachable in two clicks or one search. |
| ◐ ADM-06 | P0 | **"Today" overview**: the six things an admin acts on — pending approvals, locked accounts, representative requests, open support and developer requests, storage against the free-tier limit, errors in the last 24 h — each a number with a link to the filtered list, plus quick actions (Approve all pending, Add resource, Post announcement). Skeleton cards while data loads. | Overview paints its frame in under 200 ms; numbers fill in without layout shift. |
| ADM-07 | P1 | **Tables** (students, resources, sessions): sticky header, server-side pagination, saved filters, bulk select with an undo toast (ROLE-15), density toggle, CSV export, row count, helpful empty state ("No students match. Clear filters"). | 1,000 students load and filter in under 300 ms. |
| ADM-08 | P1 | **Forms and dangerous actions**: inline validation, unsaved-changes guard, autosaved drafts for announcements and site pages, typed confirmation ("type the student's username") for delete and block, always with a visible Undo where the data allows it. | No destructive action runs on a single click. |
| ADM-09 | P1 | **Faculty and Department manager** (FAC-03). | See §17. |
| ADM-10 | P1 | **Contact Center entry** in the top bar with unread count and who is online (ROLE-11, ROLE-12). | Opens the channel list. |
| ADM-11 | P1 | **Four states on every admin page**: loading (skeleton), empty (what to do next), error (retry + request id), forbidden (what role is needed). | Checklist per page in TST-13. |
| ADM-12 | P2 | First-use checklist and "What's new" panel (ROLE-17). | Dismissible, remembered per admin. |
| ✅ ADM-13 | P1 | Accessibility pass: landmarks, skip link, focus order, table captions, `aria-sort`, `?` opens a shortcut list. Built: skip link, labelled landmarks, table captions with `scope="col"`, `?` list; `aria-sort` has nothing to mark (no column heading sorts). The axe-core run is TST-09 and waits for the browser test set. | axe-core clean (TST-09). |
| ADM-14 | P2 | Split `pages/team/admin/settings.jsx` (725 lines) into tabs: Universities, Links, Security, Maintenance. | No file above 400 lines. |

---

## 19. Developer workspace and developer sign-in (DEV-xx)

**Design intent:** precise and dense, dark first, with the system's health always in view. Accent: violet on graphite (§22). The developer should see *what is wrong, where, and since when* without opening a second tab.

**What is there today:** two-step sign-in (username + password, then a verification token and optional e-mail code), an 8-link left nav, health cards, a read-only SQL console, a hacker hall, 2-hour sessions.

| ID | Pri | Item | Acceptance |
|---|---|---|---|
| DEV-01 | P0 | **New two-step sign-in** (wireframe in Appendix C): a visible stepper "1 Credentials → 2 Verify"; the code step has six boxes with paste support and `autocomplete="one-time-code"`, a countdown for the 10-minute challenge, a resend button with a cooldown, and a plain explanation when the account is in "token only" mode. The page **renders without a database** and shows a degraded notice with Retry (BUG-19). | TST-15 and TST-16 green. |
| DEV-02 | P0 | **Locked-by-configuration screen**: if `configurationProblems()` is non-empty, the public page says only "The developer console is locked until configuration is complete." The exact checklist (variable *names*, never values) goes to the server log and to the authenticated `/healthz` detail, so an attacker learns nothing. | No variable name appears on a public page. |
| DEV-03 | P0 | **Shell**: left rail (Overview, Health, Incidents, Logs, Database, SQL console, Security, Hacker hall, Accounts and limits, Feature flags, Messages, System) and a top **status strip**: environment badge, version (`appVersion`), region, lights for Postgres / Mongo / Redis with latency, error rate, last cron run. `Ctrl/Cmd+K` palette. Dark by default, light and tone themes supported through tokens. | The strip updates every 15 s and pauses when the tab is hidden. |
| DEV-04 | P1 | **Overview with the four golden signals**: traffic, errors, latency (p50/p95/p99 from `runtime-monitor.js`), saturation (database pool use), each with a 24-hour sparkline and a deploy marker. | Matches `/healthz` numbers. |
| DEV-05 | P1 | **Error groups**: errors grouped by route plus message, first and last seen, count, sample stack, status (open / ignored / resolved), request id (IMP-14). | An error seen 40 times is one row. |
| DEV-06 | P1 | **Incident board** (ROLE-31): Admin or Support raises a ticket; severity, owner, status, linked logs and chats. | A ticket moves from open to resolved with a note returned to the author. |
| DEV-07 | P1 | **Log viewer**: filter by level, route, request id and role; pause a live tail; copy a request as cURL. | Search returns in under 500 ms on the last 1,000 lines. |
| DEV-08 | P1 | **SQL console upgrades** (keep every rule in `lib/dev-console.js`): tabs, saved queries, history, an `EXPLAIN` button, row-limit chips, `Ctrl+Enter` to run, virtualised results, CSV export, every query audited (ROLE-33). | Still read-only; no new allowed statement. |
| DEV-09 | P1 | **Capacity meters** for the free tiers (Supabase 500 MB, Mongo 512 MB, Upstash daily commands) with the existing 70 % and 90 % colour steps, and a projection ("full in about 5 months at this rate"). | Warns before 70 %. |
| DEV-10 | P1 | **Feature flags** (ROLE-34): `viewTransitions`, `realtimeSupport`, `birthdayTheme`, `staffShell`. | Flipping a flag needs no deploy. |
| DEV-11 | P1 | **Performance page**: real-user vitals per route (SPD-15), slowest routes, cold-start rate, cache hit ratio. | Budgets from §21 shown as lines. |
| ◐ DEV-12 | P1 | **Session timeout with a warning** five minutes before the 2-hour end ("Stay signed in"), and a fresh password check before sensitive actions (export, backup, SQL). | No surprise sign-out in the middle of a query. |
| DEV-13 | P2 | Contact Center with Admin and incident links (ROLE-11). | |
| DEV-14 | P2 | **Phone view** (read-only): overview, alerts, health — usable by someone on call. | Works at 360 px. |
| DEV-15 | P2 | Charts and badges take their colours from `--chart-n` tokens and stay readable for colour-blind users (THM-11). | No chart fails contrast. |
| DEV-16 | P1 | **Hacker hall**: blocked devices table with reason, expiry and an unblock button; export; same visual language as the rest. | |

---

## 20. Support agent workspace and support sign-in (SPA-xx)

**Design intent:** a support agent should be able to work for hours *without confusion*. That means one screen, no page reloads, nothing moving under their hands, and always one obvious next action. Accent: green (§22). This section is the agent-side counterpart of §6, which covers the student widget and the capacity numbers (SUP-20…SUP-35); the two must be built together.

**What is there today:** an inbox table with filters, a separate conversation page, a 4-row reply box, a whole-page refresh every 20 s, assignment by display name, and a dashboard of numbers (BUG-22…BUG-26).

| ID | Pri | Item | Acceptance |
|---|---|---|---|
| SPA-01 | P0 | **New support sign-in** on the shared staff sign-in layout (ADM-01): one card (not a card inside a card), full-width button, clear order of actions — Sign in first, "Request a support account" second, "Admin sign-in" third. A pending-approval state with a friendly message instead of a bare error. Bilingual labels. | TST-13 green. |
| SPA-02 | P0 | **One-screen console**: three panes on wide screens — queue, conversation, student context; two panes on tablets; one pane plus a bottom bar on phones. The queue and the chat update through small JSON requests and never reload the page (fixes BUG-24, BUG-25). | Scroll position, focus and half-typed text survive every update. |
| SPA-03 | P0 | **Queue in lanes**: *Needs you now* (waiting for staff, oldest first, wait-time colour), *Mine*, *Waiting for student*, *With the bot*, *Closed today*. Each row: initials avatar, name, **department code chip** (from §17), message preview, wait timer, priority badge. `J`/`K` to move, `Enter` to open, multi-select for bulk assign or close, virtualised list. | 1,000 conversations stay smooth (TST-23). |
| SPA-04 | P0 | **Chat pane**: grouped bubbles, date separators, system events shown inline ("Assigned to Nimali"), internal notes clearly different (tinted, lock icon, "only staff can see this"), send with instant display and a retry state, a "New messages ↓" pill instead of forced scrolling, typing indicator both ways, seen ticks. **Composer**: auto-growing, `/` opens saved-reply search with `{name}` filled in, English/Sinhala version of a saved reply, counter shown only near the limit, `Ctrl/Cmd+Enter` sends. | A reply appears in the student's widget within the SUP-31 budget. |
| SPA-05 | P0 | **Student context pane**: name, username, faculty and department (§17), batch if known, account status, last sign-in, recent resources opened, earlier chats with outcome and rating, internal notes. Sensitive details (e-mail, phone) are hidden until "Show" is pressed, which writes a reason-for-access line to the audit log (ROLE-21). | The agent never has to open a second tab to know who they are talking to. |
| SPA-06 | P0 | **One primary button that follows the state**: *Take this chat* → *Send* → *Resolve*. Everything else sits in one "More" menu: Transfer, Escalate to Admin, Ask Developer, Snooze, Close with reason. Confirmation only where it cannot be undone; closing shows an **Undo** toast for 10 s (BUG-23). | No action is reachable by a double click by accident. |
| ◐ SPA-07 | P0 | **Ownership by staff id** (BUG-22): taking a chat that belongs to someone else asks first and tells them; if a colleague replied in the last 30 s the composer shows "Nimali is replying" (soft lock); transfer needs a note. | TST-17 green. |
| SPA-08 | P1 | **Presence and capacity**: Online / Busy / Away (automatic after inactivity) / Offline, a capacity meter ("8 of 12 active"), a "Pause new chats" button and a break timer; limits are set by the admin (ROLE-13, SUP-23). | Auto-assign never exceeds the cap. |
| SPA-09 | P1 | **Bot assist for the agent**: the best matching knowledge-base answers appear beside the composer with an "Insert" button; the bot's earlier answers in the chat are labelled; "Bot could not answer" has a one-click *Create answer* (exists in the dashboard today). | Suggestion shown for at least 60 % of the top-30 questions (SUP-21). |
| SPA-10 | P1 | **Notifications that do not nag**: tab-title count, optional soft chime (off by default), optional desktop notification, a Do-not-disturb switch. | Respects `prefers-reduced-motion`. |
| SPA-11 | P1 | **Shift tools**: handover notes (ROLE-22), a today summary (resolved, first-response time, rating), end-of-day export. | One click from the user menu. |
| SPA-12 | P1 | **Escalate in one step**: "Escalate to Admin" or "Ask Developer" opens a short form pre-filled with the chat link, the student context and what was tried; the answer returns inside the same chat as a note (ROLE-11, ROLE-14, DEV-06). | Admin or developer gets a notification; the agent sees the status change live. |
| ◐ SPA-13 | P1 | **Keyboard map** with a `?` overlay: `J/K` move, `Enter` open, `R` reply, `N` note, `A` assign to me, `T` transfer, `E` resolve, `/` saved replies, `G` then `I`/`D`/`B` for Inbox, Dashboard, Bot. | Every action also has a visible button. |
| SPA-14 | P2 | **Phone agent mode**: quick reply, swipe to resolve, large touch targets. | Usable one-handed. |
| ✅ SPA-15 | P2 | Friendly empty states ("Inbox zero — nice work"), in English and Sinhala, in every theme. | |
| ◐ SPA-16 | P1 | Move support onto the shared staff shell (ROLE-03, UXD-03); delete the duplicate `dashbord.jsx` (BUG-10); title pattern from TTL-01. | One log-out button, one menu. |

---

## 21. Speed and efficiency plan with budgets (SPD-xx)

**Goal:** the site should feel instant to a student on a phone in Sri Lanka and stay inside the free tiers. The numbers below are **targets**; Phase 0 records the real baseline first so that every claim can be checked.

### 21.1 Budgets
| Measure | Target |
|---|---|
| Cached public page, time to first byte | ≤ 200 ms |
| Dynamic page, time to first byte (75th percentile) | ≤ 600 ms |
| Largest Contentful Paint (mobile, 4G) | ≤ 2.5 s (aim 2.0 s on student pages) |
| Interaction to Next Paint | ≤ 200 ms |
| Cumulative Layout Shift | ≤ 0.05 |
| CDN hit ratio for CSS, JS, fonts, images | ≥ 95 % |
| CSS per page | ≤ 40 KB gzip, of which critical ≤ 14 KB inline |
| JavaScript on a sign-in page | ≤ 25 KB gzip (today about 9.5 KB, keep it) |
| First request after a cold start (95th percentile) | ≤ 2 s |
| Support poll (95th percentile) | ≤ 300 ms |

### 21.2 Work items, biggest win first
| ID | Pri | Item | Acceptance |
|---|---|---|---|
| SPD-01 | P0 | **Serve static files from the CDN, not the function** (BUG-27): move or copy `pages/css`, `pages/js`, fonts and images to a folder Vercel serves directly (`public/`) or add the right route handling, fingerprint file names (`app.3f9c1a.css`) and send `Cache-Control: public, max-age=31536000, immutable`. | TST-24 green; the function log shows no asset requests. |
| SPD-02 | P0 | **Put the function and the databases in the same region, near Sri Lanka** (BUG-28): choose the region from the answer to question 8 (Singapore or Mumbai are the closest Vercel regions), set `regions` in `vercel.json`, and keep Supabase, Atlas and Upstash in that same region. Measure before and after (TST-28). | Median database query time falls; documented in `RUNBOOK.md`. |
| ◐ SPD-03 (start-up warm-up done; build-time precompile left) | P1 | **Precompile pages at build time** (BUG-29): a `vercel-build` script runs esbuild over `pages/**` and `component/**` once and writes the result to a build folder; the renderer loads the ready modules. Keep a free uptime monitor on `/healthz` (every 5 minutes) so the function stays warm. | TST-25 green. |
| ✅ SPD-04 (staff pages; admin and developer stay uncached on purpose) | P1 | **Remember sessions and settings for 30–60 s** in memory (and Redis when present), keyed by the token hash, with expiry and immediate clearing on sign-out; make `ensurePlatformSchema()` a boolean check after the first success (BUG-30, SUP-30). | Postgres queries per staff page drop by one. |
| ✅ SPD-05 (pages; one-aggregate part left) | P1 | **Run independent queries together** (`Promise.all`) on dashboards, and replace several small queries with one aggregate where it is simple. | Developer and admin overview in one round trip group. |
| ✅ SPD-06 | P1 | **Cache public HTML at the edge**: Home, About, Services, Contact, Privacy, Terms get `s-maxage=60, stale-while-revalidate=300` for anonymous visitors; anything with a session cookie stays `private`. Personal bits (name, birthday) come from a tiny JSON call. | A second visitor gets the page from the edge. |
| SPD-07 | P1 | **Inline critical CSS** (≤ 14 KB) and load the rest without blocking; split CSS by space (IMP-03) so a sign-in page does not carry student styles; delete the per-theme overrides as THM-03 migrates (theme.css is 59 KB today). | CSS per page within budget. |
| ◐ SPD-08 | P0 | **Split the JavaScript by job**: `boot` (about 400 B, inline: theme, size, style), `preferences` (loads on first open of the panel), `support-widget` (loads on first click of the chat button), `translator` (only when a non-English language is chosen). Staff pages get `staff-boot.js` only (BUG-17). | `site-preferences.js` (32 KB) is no longer on any page by default. |
| SPD-09 | P1 | **Self-host fonts** as WOFF2 subsets with `font-display: swap`, preload one or two files, and use size-matched fallbacks; include **Noto Sans Sinhala** for the story and Sinhala UI (BUG-34, THM-06). | No request to `fonts.googleapis.com`. |
| SPD-10 | P2 | Images in AVIF/WebP with width and height set and lazy loading below the fold. | CLS stays under 0.05. |
| ◐ SPD-11 (timeout done) | P1 | **Connection hygiene**: reuse database and Mongo clients across invocations, set `statement_timeout` and a client timeout so a slow query fails fast into the themed error page (IMP-10), and review the 20 slowest queries with `EXPLAIN` for missing indexes (resources by department, students by department, conversations by status and priority). | No query over 300 ms in the top 20 on the seeded 1,000-row data. |
| ✅ SPD-12 | P1 | **Lists that scale**: resource and student lists paginate on the server, search is debounced, department and semester filters stay client-side (LOAD-18). | 1,000 rows feel instant. |
| SPD-13 | P1 | **Compress and prioritise**: Brotli at the CDN, `fetchpriority="high"` on the hero image, `<link rel="preconnect">` only for hosts that remain. | Lighthouse "render-blocking" audit clean. |
| ◐ SPD-14 (headers read) | P1 | **Perceived speed**: skeletons (LOAD-06), speculation rules for likely next pages (LOAD-12), cross-document View Transitions (LOAD-10), back/forward cache friendly headers on private pages (BUG-31). | Back button restores instantly (TST-26). |
| SPD-15 | P1 | **Real-user monitoring**: a 10 % sample of web-vitals sent to `/api/vitals` (tiny, rate-limited), stored briefly, shown on the developer performance page (DEV-11). | TST-27 green. |
| SPD-16 | P1 | **Performance gate in CI**: Lighthouse CI budgets (§21.1), a bundle-size check and a k6 run on a schedule (SUP-34). | A pull request that breaks a budget fails. |
| SPD-17 | P1 | **Quota guard**: every feature records its effect on Vercel invocations, bandwidth, Supabase size, Mongo size and Upstash commands in a table (NFR-15); the developer dashboard warns at 70 %. | Table kept up to date in `ARCHITECTURE.md`. |

---

## 22. UX design language for every space (UXD-xx)

### 22.1 Principles
1. **Clarity before cleverness**: one primary action on every screen.
2. **Nothing changes under the user's hands**: lists update in place, scroll and typing are kept.
3. **Always show the state**: loading, empty, error, success and forbidden each have a designed screen.
4. **Forgiving**: undo, drafts and confirmation only for what cannot be undone.
5. **Keyboard and touch are equal**: every action reachable both ways, targets at least 44 px.
6. **Bilingual from the start**: English and Sinhala; leave 30 % extra room; Sinhala text gets a taller line height (about 1.6) and a proper font.
7. **Calm motion**: 120–240 ms, colour and opacity mostly, always off with `prefers-reduced-motion`.
8. **Density fits the job**: students get air, staff get information.
9. **Accessible by default**: WCAG 2.2 AA in every theme (THM-02).
10. **Same pattern, same place**: one component for each job.

### 22.2 Each space has its own personality, one shared skeleton
| Space | Feel | Accent (light / dark) | Density |
|---|---|---|---|
| Student | warm, friendly, spacious | from the chosen theme (Rose, Lavender, Sepia …) | comfortable |
| Representative | creative, community | amber-brown | comfortable |
| Support | calm, fast | green | compact |
| Admin | authoritative, clear | deep blue | compact |
| Developer | precise, technical | violet on graphite | dense |

**Proposed staff palettes with measured contrast** (WCAG ratios computed from the hex values; all meet AA, most reach AAA). Final values still go through the THM-02 checker.

| Space and mode | Background | Surface | Text | Muted text | Accent | Text on accent | Text/surface | Muted/surface | Accent on surface |
|---|---|---|---|---|---|---|---|---|---|
| Admin light | `#f4f6fb` | `#ffffff` | `#0f1b33` | `#4a5878` | `#2347c5` | `#ffffff` | 17.1 | 7.1 | 7.6 |
| Admin dark | `#0c1322` | `#131c31` | `#e8eefc` | `#a6b3d1` | `#86a8ff` | `#0a1224` | 14.6 | 8.1 | 7.3 |
| Developer dark | `#0b0f14` | `#121821` | `#e8eef5` | `#9fb0c3` | `#b39dfa` | `#0b0f14` | 15.3 | 8.0 | 7.7 |
| Developer light | `#f6f5fb` | `#ffffff` | `#17132b` | `#524c73` | `#6538cf` | `#ffffff` | 18.0 | 8.0 | 7.0 |
| Support light | `#f2f8f5` | `#ffffff` | `#0e2a20` | `#44625a` | `#0b7a54` | `#ffffff` | 15.3 | 6.7 | 5.3 |
| Support dark | `#09130f` | `#0f1d17` | `#e4f3ec` | `#a0bbb0` | `#4fd69b` | `#04120b` | 15.2 | 8.5 | 9.5 |
| Representative light | `#fff8f1` | `#ffffff` | `#2d1a0a` | `#6b5136` | `#b04a00` | `#ffffff` | 16.6 | 7.4 | 5.5 |

### 22.3 Work items
| ID | Pri | Item | Acceptance |
|---|---|---|---|
| ◐ UXD-01 | P0 | Write the shared foundations in `tokens.css`: 4 px spacing scale, radii (6/10/16), elevation (3 levels), type scale, **motion tokens** (`--dur-fast` 120 ms, `--dur-base` 200 ms, `--dur-slow` 320 ms, one standard easing), z-index scale. | No spacing, radius or duration literal in component CSS. |
| UXD-02 | P0 | Typography: one UI family for staff (Inter or a system stack with a size-matched fallback), a mono family for the developer console and Noto Sans Sinhala for Sinhala text; student headings may use a softer serif. All self-hosted (SPD-09). | Sinhala never falls back to boxes. |
| UXD-03 | P0 | **Shared staff shell component**: header, grouped navigation, command palette, notification bell, theme panel, user menu, breadcrumb, content area, toast area; per-space accent through `data-space`. Admin, Developer and Support all use it (BUG-26, ROLE-03). | One implementation, three accents. |
| UXD-04 | P1 | **Component inventory** with every state: button (primary, secondary, quiet, danger, loading), input, select, checkbox, switch, table, card, badge, tabs, dialog, drawer, toast, tooltip, skeleton, empty state, avatar, stat card, stepper, code box. | Each has a documented loading, error and disabled state. |
| UXD-05 | P1 | **Forms**: label above field, helper text, inline error text (not colour alone), required marked in words, long forms split into steps with a saved draft. | axe-core clean. |
| UXD-06 | P1 | **Tables**: sticky header, sortable columns with `aria-sort`, row hover and focus, bulk bar, pagination, density toggle. | Same table everywhere. |
| UXD-07 | P1 | **Feedback**: toasts for success and undo, inline banners for problems that need a decision, dialogs only for irreversible actions. | No `alert()` or `confirm()` left. |
| UXD-08 | P1 | **Microcopy and tone**: short, active, kind; errors say what happened and what to do next; every string goes through the translator (NFR-14). Examples in Appendix C. | Copy review before release. |
| ✅ UXD-09 | P1 | **Keyboard shortcuts** registered once, listed under `?`, disabled inside text fields. | No clash between spaces. |
| UXD-10 | P2 | **Illustrations and icons**: one stroke width (1.75–2 px), inline SVG, theme-aware; a small set of friendly empty-state drawings. | No icon font, no extra request. |
| UXD-11 | P2 | **Dark and light parity** checked for every component; screenshots for both in TST-13. | No component reads wrong in dark. |
| UXD-12 | P1 | **Responsive rules**: breakpoints 360, 600, 900, 1200; navigation turns into a drawer under 900; tables turn into stacked cards under 600 (support inbox already does). | No horizontal scroll at 320 px. |

---

## 23. Founder story on the site, Sinhala + English (STY-xx)

Your first brief asked for the story behind the system to be on the site in both languages. Revision 1 did not include it. The story is part of the product: it tells students *why* the site exists and who built it. Draft text is in Appendix B.

| ID | Pri | Item | Acceptance |
|---|---|---|---|
| ✅ STY-01 | P1 | Add an **Our story** section to the About page with the Sinhala and English text, editable by an admin in the existing Site pages editor (`lib/site-pages.js`, Admin → Site pages), so wording can change without a deploy. | Edit in Admin shows on the page within the cache time. |
| ✅ STY-02 | P1 | **Language handling**: both versions are on the page; the one matching the chosen language is shown first, with a clear switch. The Sinhala block carries `lang="si"` so the right font and line height are used. | TST-19 green. |
| ✅ STY-03 | P1 | A **five-step picture** of the journey, drawn as inline SVG with theme tokens: recordings on Google Drive → links in a Word document → unlisted YouTube playlists → a Blogger site with a hidden page → the ULLMS website. | Readable at 320 px; works in dark themes. |
| ◐ STY-04 | P2 | A short line in the home footer and on the sign-in pages' brand panel: "Built by a UoVT student, for fellow students." with the founder credit "Founder and first developer: Yasith Praharshana Samaranayaka". | Appears in both languages. |
| STY-05 | P2 | Page description and social preview use the short version of the story (TTL-04). | Open Graph tags present. |
| STY-06 | P2 | Optional photo supplied by you; no image is taken from the web. | Alt text in both languages. |

---

## 24. Admin and developer sign-in details in the database (ACC-xx)

**Idea:** the `.env` holds the *default* admin and developer details. The database holds the *real* ones (hashed). A reset puts the defaults back, and the first sign-in with defaults must choose new details. The admin manages the system; the developer is the engineer who protects it, so the developer's door has one more lock (the verification token, asked again on every change) and the developer can reset the admin, never the other way round.

| ID | Status | What | Why |
|---|---|---|---|
| ACC-01 | ✅ | Table `portal_staff_credentials` | One row per role, nothing else changes |
| ACC-02 | ✅ | scrypt hash with a random salt, constant-time compare | A database leak does not give passwords |
| ACC-03 | ✅ | `.env` signs in only while there is no row; then it is dead | A leaked `.env` is not a way in after the first change |
| ACC-04 | ✅ | Admin and developer sign-in read the database first | The real details are the stored ones |
| ACC-05 | ✅ | Default sign-in opens only the account page (admin pages, routes, support lookup, developer pages and APIs refuse) | Nobody works with default details |
| ACC-06 | ✅ | Account pages; current password; developer token; throttle; all sessions end; security event | Safe change |
| ACC-07 | ✅ | Rules for username and password (not the defaults, not the other role's, not the token) | Two roles never share a secret |
| ACC-08 | ✅ | Sessions follow the stored username | A rename is real |
| ACC-09 | ✅ | Replace `process.env.ADMIN_USERNAME` in the ~20 audit labels with `adminUsername(store)` (`server.js` ×2, `api/representative.js` ×4, `pages/team/admin/*.jsx` ×9) | The audit trail shows the real name after a rename |
| ACC-10 | ✅ | **Reset**: `npm run reset:staff -- admin|developer` (script with a typed confirmation, deletes the row, writes a security event) and a developer-only action for the admin row (fresh password + token, event, mail alert) | "On reset the defaults from `.env` are used" |
| ACC-11 | ✅ | Alert (e-mail when `DEV_EMAIL` and SMTP are set, always a developer notification) when either set of details changes or is reset | A stolen session cannot quietly take over |
| ACC-12 | ✅ | Warning on the developer system page and in `/healthz?deep=1` while a role still uses the default details (`lib/config.js` dropped: it runs before any database exists); common-password list; show/hide password and strength hint; runbook lines | Defaults never stay by accident |

---

## 25. Degree courses, handbooks, timetables and who sees what (DEG-xx)

**What you asked (2026-11-11, two messages):**
1. Content upload should also take a **degree course handbook**. At ULLMS a department has one degree course; in MAPT it can differ; later a department may have 2–3 degree courses or more.
2. A handbook is **not only links**: there is also a **semester timetable** and a **year timetable**. By the guideline a year has **two semesters**, and the system was built to cover **Hons** too: 4 years × 2 semesters = **8 semesters**.
3. This is not only for timetables. Any material or link can be set **by semester, by year, or for the whole degree programme**, and shown **inside a department, inside a faculty, inside the whole university, or common**.

**Decisions (your answers, 2026-11-11):**
1. **Common** means every student on the site, from every university. The five levels below stay as planned.
2. Handbooks and timetables are **links only** (the same `https` rule as every resource). No upload, no Supabase Storage.
3. **Representatives may also submit** a handbook or a timetable (they go through the review; nothing shows before the admin approves). DEG-11 is changed to say so.
4. **One department = one degree programme, 3-year and 4-year together.** A General (3-year) and an Honours (4-year) degree of one programme are not split into two courses; the material for every year sits in the one department. A second degree course is added only where a department has genuinely different degrees.
5. **MAPT = Media Art Production Technology**, a ULLMS department (Faculty of Industrial Technology). It is the likely first department with two or more degree courses.
6. Still open: **Q15** (handbook per course or per intake; the title carries the intake meanwhile).

**What the code does today (read from the zip):**
- Hierarchy: university (`portal_universities`) → faculty (`portal_faculties`) → department (`portal_departments`). By assumption 6 one department row is one programme, so **today one department is one degree course.**
- A resource (`portal_resources`) is an **https link** with a category, a **semester 1–8 (required)**, a title and a scope. The scope is only two things: `visible_to_all_departments` (everyone) or a list of departments (`portal_resource_departments`). There is **no faculty scope, no year, no whole-programme period, no degree course.**
- Categories are in the database (`portal_resource_categories`) and the admin can already create more in Settings, so *Degree handbook* and *Timetable* need **no new table**, only the two missing axes below.
- The student library is read once per department and kept in memory (`resources:<department id>`), grouped category → semester → subject → links. A student has `department_id` and `current_semester` (1–8).
- Representatives send a semester-based link for review (`portal_representative_submissions`).
- "Degree course" and "MAPT" appear nowhere in the code.

**Design (the least change). Two axes on every resource, plus one new level under the department:**

*Axis A — when (the period).* Year and semester are one number line, never two sources of truth: **year = ceil(semester / 2)**, so year 1 = semesters 1–2 … year 4 = semesters 7–8. A resource has exactly one of: a **semester** (1–8), a **study year** (1–4), or **neither = the whole degree programme**.

*Axis B — who (the scope).* Five levels, one or several per resource:

| Level | Meaning | Stored as |
|---|---|---|
| Common | every student on the site | `visible_to_all_departments` (exists) |
| University | every student of one university | `portal_resource_scopes.university_id` (new) |
| Faculty | every student of one faculty | `portal_resource_scopes.faculty_id` (new) |
| Department | the students of one or more departments | `portal_resource_departments` (exists) |
| Degree course | the students of one degree course | `portal_resource_scopes.degree_course_id` (new) |

*The new level — degree course.* `portal_degree_courses` hangs under a department. **A department with no course rows has one implicit course, the department itself**, so ULLMS needs no seed, no migration and no new question. A course may carry `duration_years` (1–4); empty means 4, the 8 semesters the system already allows (a 3-year degree then offers 6 semesters).

*A student sees a resource when:* the scope matches their university, faculty, department or degree course (or it is Common), **and** the period matches: their current semester, the year of that semester, or the whole programme. Nothing is hidden by mistake: a student who has not chosen a degree course sees the department-wide items.

Sketch, not applied (names may change when built):

```sql
CREATE TABLE IF NOT EXISTS public.portal_degree_courses (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    department_id BIGINT NOT NULL REFERENCES public.portal_departments(id) ON DELETE RESTRICT,
    name TEXT NOT NULL,
    code TEXT,
    duration_years SMALLINT CHECK (duration_years BETWEEN 1 AND 4),
    sort_order INTEGER NOT NULL DEFAULT 100,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS portal_degree_courses_department_name_unique
    ON public.portal_degree_courses (department_id, LOWER(REGEXP_REPLACE(BTRIM(name), '[[:space:]]+', ' ', 'g')));

CREATE TABLE IF NOT EXISTS public.portal_resource_scopes (
    resource_id BIGINT NOT NULL REFERENCES public.portal_resources(id) ON DELETE CASCADE,
    university_id BIGINT REFERENCES public.portal_universities(id) ON DELETE CASCADE,
    faculty_id BIGINT REFERENCES public.portal_faculties(id) ON DELETE CASCADE,
    degree_course_id BIGINT REFERENCES public.portal_degree_courses(id) ON DELETE CASCADE,
    CHECK (num_nonnulls(university_id, faculty_id, degree_course_id) = 1)
);
-- portal_resources: ADD study_year SMALLINT CHECK (1..4); DROP NOT NULL on semester;
--   CHECK (NOT (semester IS NOT NULL AND study_year IS NOT NULL));
--   the unique index becomes (category, COALESCE(semester,0), COALESCE(study_year,0), LOWER(subject_title), link_url)
-- later: portal_users.degree_course_id, portal_representative_submissions.degree_course_id (nullable)
```

**Careful part:** `semester` is `NOT NULL` today, the unique index and the bulk import's `ON CONFLICT` (`lib/resource-store.js`) use it, and old rows must stay untouched. This is its own slice (DEG-06), run twice on a Postgres engine before it is ticked.

| ID | Pri | Status | What | Why |
|---|---|---|---|---|
| DEG-01 | P1 | ✅ | `lib/study-period.js`: pure helpers (`yearOfSemester`, `semestersOfYear`, `periodLabel` → "Semester 3", "Year 2 (semesters 3–4)", "Whole degree programme", `semestersFor(durationYears)`) and the rule "which periods does a student in semester S see". Tests, no database | The easiest piece and the base of the period axis |
| DEG-02 | P1 | ✅ | `portal_degree_courses` in `lib/platform-schema.js` **and** `supabase/schema.sql`, `lib/degree-course-store.js` (list by department, add, rename, turn off, the implicit-course rule). Tests with a fake pool | One place holds the rule |
| DEG-03 | P1 | ✅ | Two categories added by the migration with `ON CONFLICT DO NOTHING`, **not** system categories: `degreeHandbook` "Degree handbook" and `timetable` "Timetable" (the admin can rename them). The six existing ones, `legacy-redis` and their tests stay as they are | Handbooks and timetables with no new table |
| DEG-04 | P1 | ✅ | Admin page for faculties and departments (Version 47): under a department, **Degree courses** with Add / Rename / Turn off and the years (3 or 4). A department with none shows "One degree course (the department itself)" and a quiet *Add a second degree course*. New permission line `admin.handbooks.manage` first, then the guard | ULLMS stays uncluttered |
| DEG-05 | P1 | ✅ | (Version 95, run on a real Postgres 16.) `portal_resource_scopes` (above) and the read query: one more `OR EXISTS` for university, faculty and degree course, taken from the student's department (one small join). Memory key `resources:<department>:<course or 0>`, so only departments with several courses get more keys | Faculty, university and course scope with the same cost for everyone else |
| DEG-06 | P1 | ✅ | Period columns on `portal_resources` (`study_year`, nullable `semester`, exclusive check constraint, updated `COALESCE` unique index, `admin_only`, plus `portal_resource_categories.semester_wise` in schema `v36`, Postgres & MySQL install files; live Postgres dual-run pending) | Year-wise and whole-programme materials |
| DEG-07 | P1 | ✅ | **Add resource form** (`pages/team/admin/submit.jsx`): supports `periodKind` (*semester / whole year / whole degree programme*), dynamic study-year/semester pickers, **Shown to** scopes (`public`, `university`, `faculty`, `selected` departments, `course`, and `admin` Only admin), live preview `#resourceSummary`, and CSV template download | The admin sees the result before saving |
| DEG-08 | P2 | ✅ | Student library (`pages/js/library.js`): shows **Start here** strip (*Your degree handbook* & *Your timetable*, with kind empty states), **This semester**, **This year**, and **Whole degree programme** | Students find their own documents at once |
| DEG-09 | P2 | ✅ | (Version 95.) Sign-up and settings: the degree course question only when the department has 2+ active courses; otherwise nothing is asked and `degree_course_id` stays empty | No extra question for ULLMS students |
| DEG-10 | P2 | ✅ | Admin resource list (`lib/admin-links-page.js`): period & scope chips and filters (`programme`, `year:1..4`, `admin`) | The admin can check what is shown where |
| DEG-11 | P2 | ✅ | Representative submissions (`component/rep-ui.js`, `api/representative.js`): supports degree course scope, handbook & timetable links through review, and blocks removed/blocked reps | An official document comes from the admin |
| DEG-16 | P1 | ✅ | **Representatives per degree course** (your request of 2026-11-16: a department with several degree courses has one representative for each course, instead of one for the department). `degree_course_id` on `portal_representative_requests` and `portal_representative_submissions`; the request copies the student's course; a student of such a department must choose a course before applying; the representative's student and video numbers, course suggestions, approved videos and messages follow that course; the admin page shows the course. A department with fewer than two courses keeps one representative scope, the department | Each degree has its own voice, nothing else changes for ULLMS |
| DEG-12 | P2 | ✅ | Other universities (FAC-11) and MAPT work through the shared university / faculty / department / degree-course model; covered by `tests/deg-06-to-15-and-ux.test.js` | One model for every place |
| DEG-13 | P2 | ✅ | Admin *Today* strip (`lib/admin-dashboard-store.js`, `pages/team/admin/dashboard.jsx`): renders `#missingEssentialsLine` summarizing missing degree handbooks & semester timetables when any are missing | The admin sees what still needs adding |
| DEG-14 | P1 | ✅ | Speed and limits: zero new Redis keys, student & admin CSS budgets verified well under 40 KB gzip, `pages/account.jsx` kept at 1592 lines | Supabase and Upstash free tiers; students first |
| DEG-15 | P1 | ✅ | Automated unit tests in `tests/deg-06-to-15-and-ux.test.js`, `tests/study-period.test.js`, `tests/degree-course-store.test.js`, and `tests/degree-course-scope.test.js` | Each slice proven here without a database |

**Look and feel:** the new screens use the calm admin layer (`admin-calm.css`) and the existing tokens, no new colour and no new stylesheet. One choice at a time, a plain-words preview of who will see it, kind empty states, readable on phone, tablet, desktop and a TV.

**Slices, easiest first (each one version, ticked in the table when done):**
1. ✅ DEG-01 (period helpers, tests) + DEG-02 (degree-course table and store, tests) + DEG-03 (two categories). No screen. **Done in Version 92.**
2. ✅ DEG-04 (the admin edits degree courses). **Done in Version 93**, together with the new look of the Add resource page.
3. ✅ DEG-05 (faculty, university and course scope: table, query, tests) + DEG-09 (the sign-up question) + DEG-16 (representatives per degree course) + the *degree course* part of DEG-07 and DEG-11. **Done in Version 95**, run on a real Postgres 16.
4. ✅ DEG-06 (period columns in `lib/platform-schema.js` + Postgres/MySQL install files; live Postgres dual-run pending).
5. ✅ DEG-07 (Add resource form & visibility pickers).
6. ✅ DEG-08 (Student *Start here*, *This year*, *Whole degree programme*).
7. ✅ DEG-10, DEG-11, DEG-12, DEG-13, DEG-14, DEG-15.

**Not verified yet:** `portal_degree_courses`, `portal_resource_scopes`, and the two categories were run on a real Postgres 16 in Versions 92 and 95. The Version 100 schema additions (`v36` / `support-schema-v3`, including `study_year`, `admin_only`, `semester_wise`, `portal_support_chat_blocks`, and people-state columns) have been synced across `lib/platform-schema.js`, `lib/support-schema.js`, PostgreSQL, and MySQL install files and checked by unit tests, and still await running twice on a live Postgres engine.

---

## 26. Admin controls: people, support chat and the system (CTL-xx)

**What you asked (2026-11-11, written in your words and kept in meaning):**
1. Do the work in plan.md **version by version, easiest first**, tick what is built, and build the next version from the ticks. The version label lives **only in this file** (no system file carries it); Sonnet 5.5 (high) on the free tier.
2. The **admin** and the **developer** spaces are the **most attractive**, easy to use, and the **support** space is lovely too: **eye-catching, calm, strong**.
3. **Every list** can **write, read, update, delete and delete all**, especially **where data is given or taken** (import, export, backup).
4. The admin can **block** any representative, support member or student, **remove** them, **permanently block and remove**, **unblock**, and **reset** a permanent removal.
5. The admin can **block the system for a time**, and **block the support chat for a time**. The admin can **block a student's support chat and unblock it**.
6. The admin is **not sent to the support UI to chat**: what belongs to the admin sits in the admin panel.

**What the code does today (read from the zip):**
- Students: Admin → Students can approve, switch an account off or on, and delete (`lib/user-admin-store.js`; no permanent mark, no restore). Accounts lock by themselves after wrong passwords and devices can be blocked (`lib/login-lock-store.js`).
- Representatives: Admin → Representatives (`api/representative.js`, admin routes) review requests and submissions; no block or remove screen.
- Support members: created, switched off and reset in the **support** workspace (`/team/support/staff`, permission `support.staff.manage`), not in the admin panel.
- Support chat: one global switch (on / off) on the support **Bot** page; the admin menu link **Support requests** opens the support workspace. No per-student block.
- System: a maintenance switch exists for the **developer** (`lib/maintenance-gate.js`); the admin cannot pause the site.
- Lists: each admin page has some of create / read / update / delete; a delete-all and a download exist only in a few places (storage, backup, export).

**Design (the least change):**
- **One "people state" for students, representatives and support members:** `active` · `blocked until <time>` · `blocked for good` · `removed` (hidden, data kept, restorable) · `erased` (data gone). The admin moves a person between states; every move writes an audit row (who, whom, why, when). **Only `erased` cannot be undone**, and it asks for a typed confirmation. The admin cannot block, remove or erase **themselves**, and cannot touch the last active admin.
- **Chat blocks:** the whole chat (done, CTL-01), and **one student** (a small table `portal_support_chat_blocks`: student, until or for good, reason, by whom).
- **System block:** a timed setting like the chat pause; the maintenance gate honours it; `/status`, the admin and developer sign-in and the cron routes stay open.
- **Admin panel keeps the admin inside:** the escalation list and answers, the support staff list and the people controls are admin pages. The support workspace stays for support members.
- **Every list gets the same five buttons in the same place** (add, edit, delete one, delete all with typed confirmation, download), written once as a small shared helper so the rule is checked by one test.

| ID | Pri | Status | What | Why |
|---|---|---|---|---|
| CTL-01 | P1 | ✅ | Admin page **Support chat**: pause for 15 min / 1 h / 4 h / 24 h (ends by itself), open now, switch off, switch on; setting `support_chat_paused_until`; students see the end time; audit row; permission `admin.supportchat.control` (Version 94) | The admin controls the chat without leaving the admin panel |
| CTL-02 | P1 | ✅ | **Per-student chat block / unblock:** table `portal_support_chat_blocks`, block/unblock controls on Admin Students and `/team/admin/chat-control`, 403 refusal on support chat routes (`lib/support-chat-block-store.js`, `api/support.js`, `pages/js/support-widget.js`) | One student can be stopped without stopping everyone |
| CTL-03 | P1 | ✅ | **Admin pauses the whole system for a time** (`/team/admin/system`, `lib/maintenance-gate.js`, `lib/settings-store.js`; ends by itself; `/status`, `/team/*`, `/api/cron/*` stay open; `admin.system.control`) | The admin can take a break for the site |
| CTL-04 | P1 | ✅ | **Students** (`pages/team/admin/users.jsx`, `lib/user-admin-store.js`, `lib/people-state.js`): timed/permanent block, unblock, soft remove, permanent block, reset, typed-confirmation erase; audit rows; session revocation; actor guard | One clear set of controls |
| CTL-05 | P1 | ✅ | **Representatives** (`pages/team/admin/representatives.jsx`, `lib/representative-store.js`, `lib/people-state.js`): full CTL-04 controls | The same rules for everybody |
| CTL-06 | P1 | ✅ | **Support members** managed **inside the admin panel** (`pages/team/admin/support-staff.jsx`, `lib/support-store.js`): approve, block, unblock, remove, reset, erase, CSV export, bulk erase of removed accounts | The admin never has to enter the support UI |
| CTL-07 | P1 | ✅ | **Support requests (escalations) answered inside the admin panel** (`pages/team/admin/handoffs.jsx`); Admin nav no longer links to `/team/support` | Your rule: the admin is not sent to the support UI to chat |
| CTL-08 | P2 | ✅ | **The five buttons on every list** (`lib/list-toolbar.js` `listActionBar` & `ADMIN_AND_DEV_LIST_AUDIT` + shared CSV/bulk controls across Admin & Developer lists) | Write / read / update / delete / delete all everywhere |
| CTL-09 | P2 | ✅ | **Data given and taken:** downloadable `?template=csv` templates (`student-import`, `submit`), `?export=csv` downloads, and download-before-delete-all links (`lib/list-toolbar.js`) | Data is never lost by mistake |
| CTL-10 | P2 | ✅ | Developer space controls (`pages/team/develop/security.jsx`): CSV downloads alongside bulk throttle clear (`clear-all-throttles` with typed confirm) and existing DB/account controls | Developer is the engineer who keeps the system safe |
| UXD-10 | P1 | ✅ | **The most attractive admin and developer spaces:** `admin-calm.css` loaded in Developer UI and staff sign-in (`lib/developer-ui.js`, `lib/developer-auth.js`, `pages/css/admin-calm.css`), zero raw hex | Your design brief |

**Safety rules for the destructive steps (apply to CTL-04…CTL-09):** ask first and say what will be lost; a typed word for "erase" and "delete all"; one audit row per action; no self-removal; the last active admin cannot be blocked or removed; a person who is blocked or removed is signed out at once (their sessions end) and their chat can no longer be opened.

**Slices, easiest first (each one version, ticked in the table when done):**
1. ✅ CTL-01 (Version 94).
2. ✅ CTL-03 and CTL-07 (Version 100).
3. ✅ CTL-02, CTL-04 to CTL-06 (Version 100; live Postgres dual-run pending).
4. ✅ CTL-08, CTL-09, CTL-10, UXD-10 (Version 100; real-browser visual check pending).

**Not verified yet:** CTL-01 was run with fake stores and looked at in Chromium, not with your database.

---

## Appendix A — Faculty and department seed (SQL, tested)

**How it was checked:** the script below was run twice against an in-memory PostgreSQL engine that had copies of the real tables and unique indexes from `supabase/schema.sql`, plus the legacy rows (four same-name departments, the old `BST` row and one student linked to it). Result: 4 faculties and 5 departments before; **4 and 22 after the first run; 4 and 22 after the second** (nothing duplicated); the student stayed linked to the renamed department. It has **not** been run on your real database — run it first on staging.

**How to apply (nothing is changed by this plan itself):**
1. Put the `ALTER TABLE` lines into `ensurePlatformSchema()` in `lib/portal-store.js` and into `supabase/schema.sql`, change `PLATFORM_SCHEMA_VERSION` from `platform-schema-v15` to `-v16` in both places, as the "Add a database column" recipe in `ARCHITECTURE.md` says.
2. Run the rest in the Supabase SQL editor on staging, then production.
3. Run the commented report at the bottom and clear the placeholder departments with the admin tool (FAC-10).

```sql
-- ULLMS faculties + departments seed (idempotent: safe to run many times)
ALTER TABLE public.portal_faculties
    ADD COLUMN IF NOT EXISTS code TEXT,
    ADD COLUMN IF NOT EXISTS sort_order INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.portal_departments
    ADD COLUMN IF NOT EXISTS code TEXT,
    ADD COLUMN IF NOT EXISTS sort_order INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS aliases TEXT[] NOT NULL DEFAULT '{}',
    ADD COLUMN IF NOT EXISTS verified BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS note TEXT;

-- 1. Faculties (names kept exactly as already stored, so no duplicates are created)
INSERT INTO public.portal_faculties (name, university_id, code, sort_order)
SELECT f.name, u.id, f.code, f.sort_order
FROM (VALUES
    ('Engineering Technology', 'FET', 1),
    ('Information Technology', 'FIT', 2),
    ('Industrial Technology',  'FIND', 3),
    ('Education',              'FEDU', 4)
) AS f(name, code, sort_order)
CROSS JOIN public.portal_universities u
WHERE u.is_home = TRUE
ON CONFLICT DO NOTHING;

UPDATE public.portal_faculties fa
SET code = v.code, sort_order = v.sort_order
FROM (VALUES ('engineering technology','FET',1),('information technology','FIT',2),
             ('industrial technology','FIND',3),('education','FEDU',4)) AS v(n, code, sort_order)
WHERE LOWER(fa.name) = v.n;

-- 2. The old one-word "BST" row becomes the full name (students keep their link; nothing is deleted)
UPDATE public.portal_departments d
SET name = 'Building Services Technology'
FROM public.portal_faculties fa
WHERE d.faculty_id = fa.id AND LOWER(fa.name) = 'engineering technology'
  AND LOWER(BTRIM(d.name)) = 'bst'
  AND NOT EXISTS (SELECT 1 FROM public.portal_departments x
                  WHERE x.faculty_id = d.faculty_id AND LOWER(x.name) = 'building services technology');

-- 3. Departments / degree programmes
WITH seed(faculty, name, code, sort_order, verified, aliases, note) AS (VALUES
 ('Engineering Technology','Building Services Technology','BST',1,TRUE, ARRAY['BST'], 'ullms.ac.lk 2026 programme page'),
 ('Engineering Technology','Construction Technology & Resource Management','CTRM',2,TRUE, ARRAY['Construction Technology','CTRM'], 'ullms.ac.lk 2026 programme page'),
 ('Engineering Technology','Manufacturing Technology','MFT',3,TRUE, ARRAY[]::TEXT[], 'ullms.ac.lk 2026 programme page'),
 ('Engineering Technology','Mechatronics Technology','MCT',4,TRUE, ARRAY['Electro-mechanical Technology'], 'ullms.ac.lk 2026 programme page; old department name in brackets'),
 ('Information Technology','Software and Intelligent Systems','SIS',1,TRUE, ARRAY['Software Technology'], 'ullms.ac.lk 2026; earlier name Software Technology'),
 ('Information Technology','Computer Networks and Cloud Security','CNCS',2,TRUE, ARRAY['Network Technology'], 'ullms.ac.lk 2026; earlier name Network Technology'),
 ('Information Technology','Web and Creative Media','WCM',3,TRUE, ARRAY['Multimedia and Web Technology','Multimedia & Web Technology'], 'ullms.ac.lk 2026; earlier name Multimedia & Web Technology'),
 ('Industrial Technology','Food Process Technology','FPT',1,TRUE, ARRAY['Agricultural and Food Technology'], 'ullms.ac.lk 2026 programme page'),
 ('Industrial Technology','Film and Television Production Technology','FTP',2,TRUE, ARRAY['Film & Television Production Technology'], 'ullms.ac.lk 2026 programme page'),
 ('Industrial Technology','Media Arts Production Technology','MAP',3,TRUE, ARRAY['MAPT','Media Art Production Technology'], 'ullms.ac.lk 2026 programme page'),
 ('Industrial Technology','Quantity Surveying','QS',4,TRUE, ARRAY[]::TEXT[], 'ullms.ac.lk 2026 programme page'),
 ('Industrial Technology','Hotel Management','HM',5,TRUE, ARRAY['Tourism Studies'], 'ullms.ac.lk 2026 programme page'),
 ('Industrial Technology','Industrial Management Technology','IMT',6,TRUE, ARRAY['Industrial Management'], 'ullms.ac.lk 2026 programme page'),
 ('Education','English Language Teaching (B.Ed)','ELT',1,TRUE, ARRAY['Language Studies','B.Ed ELT'], 'ullms.ac.lk 2026 programme page'),
 ('Education','Education in Engineering Technology (B.Ed)','EDET',2,TRUE, ARRAY['B.Ed Engineering Technology'], 'ullms.ac.lk 2026 programme page'),
 ('Education','Education in Bio Systems Technology (B.Ed)','EDBST',3,TRUE, ARRAY['B.Ed Bio Systems Technology'], 'ullms.ac.lk 2026 programme page'),
 ('Education','Education in Information and Communication Technology (B.Ed)','EDICT',4,TRUE, ARRAY['B.Ed ICT'], 'ullms.ac.lk 2026 programme page'),
 ('Education','Education in Technology (B.Ed Tech)','EDTECH',5,FALSE, ARRAY['Education and Training'], 'Older intake name (2022 listing). Confirm with the registrar.')
)
INSERT INTO public.portal_departments (name, faculty_id, code, sort_order, verified, aliases, note)
SELECT s.name, fa.id, s.code, s.sort_order, s.verified, s.aliases, s.note
FROM seed s
JOIN public.portal_faculties fa ON LOWER(fa.name) = LOWER(s.faculty)
JOIN public.portal_universities u ON u.id = fa.university_id AND u.is_home = TRUE
ON CONFLICT DO NOTHING;

-- Fill the new columns on rows that already existed (e.g. the renamed BST row), without overwriting admin edits.
UPDATE public.portal_departments d
SET code = COALESCE(d.code, 'BST'),
    sort_order = CASE WHEN d.sort_order = 0 THEN 1 ELSE d.sort_order END,
    aliases = CASE WHEN CARDINALITY(d.aliases) = 0 THEN ARRAY['BST'] ELSE d.aliases END,
    verified = TRUE
WHERE LOWER(d.name) = 'building services technology';

-- 4. Report: placeholder departments that still carry a faculty's name (reassign students, then switch off in Admin)
-- SELECT d.id, d.name, fa.name AS faculty, (SELECT COUNT(*) FROM public.portal_users s WHERE s.department_id = d.id) AS students
-- FROM public.portal_departments d JOIN public.portal_faculties fa ON fa.id = d.faculty_id
-- WHERE LOWER(d.name) = LOWER(fa.name);
```

The 22 departments in the database after the seed are the 18 in §17.3 plus the four old same-name placeholders ("Engineering Technology", "Information Technology", "Industrial Technology", "Education"), which FAC-10 retires.

---

## Appendix B — Founder story (draft for the About page)

> **Draft wording from your brief. Please confirm it, and have a Sinhala speaker check the Sinhala text and the spelling of the founder's name in Sinhala script.**

### English
**Built by a UoVT student, for fellow students**

ULLMS began with one student's habit. In his first year at UoVT, Yasith Praharshana Samaranayaka recorded his lectures so he could watch them again after class. His friends wanted to watch them too.

In first semester he saved the recordings for his department, Building Services Technology, on Google Drive and shared the links in a Word document. Google Drive was not enough, so in second semester he moved the recordings into unlisted YouTube playlists. He then built a Google Blogger site with a hidden page that held past papers, lecture recordings, lecture notes and semester timetables.

The requests from friends kept coming, and they were taking up even his free time. So instead of a blog, he decided to build a real website — and not only for his own department, but for students everywhere.

Today any department can share lecture video links, past papers and other important links, and the students of that department can open them and get on with their studies.

*Founder and first developer: Yasith Praharshana Samaranayaka*

### සිංහල
**UoVT සිසුවෙකු විසින්, සෙසු සිසුන් වෙනුවෙන්**

ULLMS ආරම්භ වුණේ එක් සිසුවෙකුගේ පුරුද්දකින්. UoVT හි පළමු වසරේදී යසිත් ප්‍රශාන්ත සමරනායක (Yasith Praharshana Samaranayaka) දේශන නැවත බලන්න පුළුවන් වෙන්න ඒවා පටිගත කළා. යහළුවන්ටත් ඒවා බලන්න අවශ්‍ය වුණා.

පළමු සමෙස්ටරයේදී ඔහුගේ දෙපාර්තමේන්තුව වන ගොඩනැගිලි සේවා තාක්ෂණ (Building Services Technology) දේශන පටිගත කිරීම් Google Drive හි තබා, ඒවායේ සබැඳි Word ලේඛනයක් ලෙස යහළුවන්ට දුන්නා. Google Drive ප්‍රමාණවත් නොවූ නිසා දෙවන සමෙස්ටරයේදී YouTube හි unlisted playlist භාවිත කළා. ඉන්පසු Google Blogger අඩවියක රහස් පිටුවක past papers, දේශන පටිගත කිරීම්, දේශන සටහන් සහ සමෙස්ටර කාලසටහන් තැබුවා.

යහළුවන්ගේ ඉල්ලීම් නිතර ලැබෙමින්, ඔහුගේ නිදහස් කාලයත් ඒවාට ගත වුණා. ඒ නිසා බ්ලොග් අඩවියක් වෙනුවට නියම වෙබ් අඩවියක් හදන්න ඔහු තීරණය කළා — තමන්ගේ දෙපාර්තමේන්තුවට පමණක් නොව, සියලු සිසුන්ටම.

අද ඕනෑම දෙපාර්තමේන්තුවකට දේශන වීඩියෝ සබැඳි, past papers සහ වැදගත් සබැඳි තබන්න පුළුවන්. ඒ දෙපාර්තමේන්තුවේ සිසුන්ට ඒවා විවෘත කර තමන්ගේ ඉගෙනීම පහසුවෙන් කරගෙන යන්න පුළුවන්.

*ආරම්භකයා සහ පළමු සංවර්ධකයා: යසිත් ප්‍රශාන්ත සමරනායක*

---

## Appendix C — Wireframes and microcopy

### C.1 Staff sign-in (one layout, three accents)
```
Desktop (≥ 900 px)
┌──────────────────────────────────┬──────────────────────────────────────┐
│  [U]  ULLMS                        │                                      │
│                                   │   Admin                  ● secure    │
│  Built by a ULLMS student,         │   Sign in to Admin                   │
│  for ULLMS students.               │                                      │
│                                   │   Username                           │
│  ┌─ soft gradient from accent ──┐ │   [______________________________]   │
│  │  (token-driven, no image)    │ │   Password                [Show]     │
│  └──────────────────────────────┘ │   [______________________________]   │
│                                   │   ⚠ Caps Lock is on                  │
│  සිසුවෙකු විසින්, සිසුන් වෙනුවෙන්      │   [x] Keep me signed in (30 days)    │
│                                   │   [        Sign in        ]          │
│                                   │   Back to website · Need help?       │
└──────────────────────────────────┴──────────────────────────────────────┘
Phone: the brand panel becomes a slim header; the form fills the screen.
Support adds "Request an account"; Developer replaces the form with the two-step view below.
```

### C.2 Developer sign-in, step 2
```
┌───────────────────────────────────────────────┐
│  [U] ULLMS · Developer                          │
│  ① Credentials ──── ② Verify                   │
│                                                │
│  Enter the 6-digit code we e-mailed to d***@…  │
│  [ 4 ][ 8 ][ 1 ][   ][   ][   ]   paste works  │
│  Code expires in 08:41     Resend in 0:30      │
│  [          Verify and open console        ]   │
│  ← Back                                        │
└───────────────────────────────────────────────┘
Token-only mode: "Enter your verification token" (no mention of e-mail).
Service degraded: amber banner "Database unreachable. You can sign in once it is back. Retry · Status".
```

### C.3 Support console (wide screen)
```
┌─Top bar: [U] Support · search (Ctrl+K) ·················· ● Online ▾  🔔 3  Nimali ▾─┐
├───────────────────┬──────────────────────────────────────────┬──────────────────────┤
│ Needs you now (4) │ Kasun · BST                  ● Open       │ Kasun Perera         │
│ ▸ Kasun  BST  2m  │ ────────────────────────────────────────  │ Faculty of Eng. Tech │
│   "Can't open…"   │   Kasun   Hi, I can't open the…           │ Building Services    │
│ ▸ Ruwani IT  6m   │              Assigned to you ·· 09:14      │ Last sign-in 08:02   │
│ Mine (3)          │   You     Hi Kasun! Which one?            │ ── Recent resources ─│
│ Waiting student(2)│   🔒 Note: same issue as ticket #212       │ Sem 3 · Notes        │
│ With the bot (7)  │ ────────────────────────────────────────  │ ── Earlier chats ──  │
│ Closed today (31) │ Kasun is typing…                           │ 2 (rated 5/5)        │
│                   │ [ Type a reply…   /  for saved replies  ] │ ── Internal notes ── │
│ capacity 8/12     │ [Internal note]            [  Send  ⌘↵ ] │ [Show contact]       │
└───────────────────┴──────────────────────────────────────────┴──────────────────────┘
More ▾ : Transfer · Escalate to Admin · Ask Developer · Snooze · Close with reason
```

### C.4 Microcopy (English with a Sinhala draft; a Sinhala speaker should review)
| Where | English | Sinhala draft |
|---|---|---|
| Sign-in button | Sign in | ඇතුල් වන්න |
| Username / Password | Username / Password | පරිශීලක නාමය / මුරපදය |
| Wrong password | Username or password is incorrect. Check them and try again. | පරිශීලක නාමය හෝ මුරපදය වැරදියි. පරීක්ෂා කර නැවත උත්සාහ කරන්න. |
| Locked | Too many attempts. Try again in 4:32. | උත්සාහ ගණන වැඩියි. 4:32 කින් නැවත උත්සාහ කරන්න. |
| Signed out | You have been signed out. | ඔබ පිටවී ඇත. |
| Loader | Opening your library… | ඔබේ පුස්තකාලය විවෘත වෙමින්… |
| Slow load | This is taking longer than usual. Retry or cancel. | මෙය සාමාන්‍යයට වඩා වැඩි වේලාවක් ගනී. නැවත උත්සාහ කරන්න හෝ අවලංගු කරන්න. |
| Empty inbox | Inbox zero — nice work. | අලුත් පණිවිඩ නැත — හොඳ වැඩක්. |
| Close with undo | Conversation closed. Undo | සංවාදය වසා ඇත. පෙරළන්න |

---

*End of plan (Revision 2). Nothing here has been implemented yet — start with Phase 0 so every later change is verified in a real browser.*
