# UoVT Student Learning Space Handle — Update Report

Base (latest): your `UoVT-Handle-api-split.zip` (API split, MongoDB chat, staff sign-up with approval and account limit). Result: 58 tests pass (1 needs MongoDB and is skipped), plus a page-by-page comparison and a PostgreSQL run described in Update 4.

## 1. Done in this update

**One team area: `/team` (new structure)**
- `/team` is a hub with three workspaces: **`/team/admin`**, **`/team/develop`**, **`/team/support`**. Old `/admin/...` and `/develop/...` addresses redirect automatically (bookmarks keep working). Page code is unchanged; only the URLs moved.

**Support workspace `/team/support`**
- Staff sign-in (separate session type `staff`, scrypt passwords, throttling, device blocking, forced password change on first login).
- Admins can open `/team/support` with their normal admin sign-in; admins also create/disable support staff (`/team/support/staff`).
- Inbox with filters (needs attention / mine / unassigned / waiting for student / sent to admin / with bot / closed) and search, ordered by priority then waiting time.
- Conversation view: live polling (5 s visible, 30 s hidden), reply, internal notes, saved replies, take chat, close/reopen.
- Support → Admin escalation: staff sends a note; admin gets a notification, answers on `/team/support/handoffs`; the answer goes back into the student's chat.
- Dashboard: queue sizes, oldest wait, average first response, bot helpfulness, guests waiting, questions the bot could not answer.
- Bot controls moved out of the admin page: chat on/off, bot on/off, greeting, answers editor (English / Sinhala / Singlish keywords), saved replies. `/team/admin/support` redirects to `/team/support/bot`. Admin sidebar link is now "Support team".

**Chat for students and guests (new)**
- Signed-in students: bot answers first from an editable knowledge base (9 starter answers); thumbs up/down feedback; after 2 unanswered questions, or on "Talk to the support team", it goes to staff.
- Guests: contact-only chat (valid e-mail required), no bot; ranked lower than students, but account problems rank higher.
- Limits: 20 messages/min per address, 3 guest / 10 student chats per day, 1,000 characters per message, 500 messages per chat.
- Free-tier friendly: widget makes no requests while closed or in a hidden tab, backs off to ~20 s when quiet; bot-only chats purged after 7 days, closed chats after 60 days.

**Fixes after your feedback**
- When the developer switches the site to maintenance, admin / developer / support pages and the maintenance page no longer show browser errors: harmless script calls (language list, chat status) stay open, other `/api` calls answer JSON instead of an HTML error page.
- Team pages now load their own CSS/JS correctly (wrong file paths fixed). Checked every admin, developer, support and public page in a real browser (Chromium): no console errors, no failed requests.
- Chat widget buttons fixed on phone width.

**Hardening**
- Permissions-Policy, HSTS (HTTPS only), Content-Security-Policy in **report-only** mode (no risk of breaking pages).
- New tables have row-level security; session type constraint updated; schema mirrored in `supabase/schema.sql`.
- New tests: bot matching (3 languages), priority, message cleaning, password hashing.

## 1b. Update 2 — Support team UI and student chat box fixes

**Support team pages (`/team/support`)**
- **Phone layout:** the inbox table turns into one card per chat on small screens; filter chips scroll sideways instead of wrapping; buttons and inputs are at least 44 px tall.
- **Inbox refreshes in place:** the old page reloaded every 45 s (lost scroll position and the search box). Now a quiet background refresh swaps only the list (20 s visible, 60 s hidden). The tab title shows `(n)` for chats waiting for staff, and urgent rows have a red edge.
- **Conversation page:**
  - Auto-scroll only when you are already at the bottom, so reading older messages is no longer interrupted.
  - The status chip and a "closed" note update live (before, a chat the student closed still looked open).
  - Ctrl+Enter sends, with a 0 / 1000 character counter.
  - A saved reply is inserted at the cursor and no longer overwrites what you typed.
  - Message times keep updating ("2 min" → "3 min") and show the exact time on hover.
  - The poll route returns 404 for an unknown chat id.
- **Safety:** confirm dialogs for close chat, delete bot answer, delete saved reply and disable staff; every form button locks after the first click (no double sends); success messages fade after 5 s.
- **Accessibility:** "Skip to content" link, `main` landmark, visible focus rings, better contrast for student/staff/bot/note bubbles, reduced-motion respected.

**Student / guest chat box**
- **Dark theme bug:** the panel stayed white while headings turned white, so text was unreadable. The panel, bubbles, inputs and rating buttons now have proper dark colours.
- **Phone:** the panel is a bottom sheet that fits the screen (dvh), and input text is 16 px so iPhones do not zoom in.
- **Ended chats:** when staff or the student closes a chat, the box says "This chat has ended. Write a message to start a new one" instead of keeping an old "Status: …".
- **End chat button** (the `/api/support/close` endpoint existed but had no button).
- **Topic picker** (account / not working / resources / other) is sent with the first message, so account problems get the higher priority the server already supports.
- **Clearer status text** for students ("Waiting for the support team…") instead of raw status names.
- **Names and times** on staff and bot bubbles; links in bot answers are clickable (only `/path` and `https://` are made links; never HTML).
- **E-mail** field is kept for the tab session and hidden once a chat has started.
- **Keyboard:** Escape closes the panel, focus goes to the message box on open, Send is disabled while sending.
- **Server fix:** if a message could not be stored (a chat is limited to 500 messages) the student now gets a clear error. Before, the API answered "ok" and the message was silently lost.
- The service-worker cache name was bumped to `v2` so phones pick up the new `theme.css`.

**Files touched:** `lib/team.js`, `pages/js/team-chat.js`, `pages/js/site-preferences.js`, `pages/css/team.css`, `pages/css/theme.css`, `pages/sw.js`. New: `pages/js/team-ui.js`, `pages/js/team-inbox.js`.

**Update 2b — fixes after the screenshots from the live site (uovt.ypcs.com.lk)**
- **Root cause of the broken support pages:** the pages used CSS classes that had no styles anywhere (`.admin-topnav`, `.admin-table`, `.admin-table-wrap`, `.admin-button.secondary`, and labels/inputs inside `.admin-form`). That is why the top menu ran together ("InboxDashboardBot…"), the search box collapsed beside a full-width button, form fields sat in one line, tables lost their layout and Edit/Delete buttons stacked. All of these now have proper styles in `team.css` (pill-style menu with an active state, stacked labels with full-width fields, real tables, outlined secondary buttons, red outline for delete/close actions).
- **Empty left gap:** `admin.css` pushes every page after the top bar 280 px to the right for the admin sidebar. Support pages have no sidebar, so the content was off-centre. Fixed (centred, max 1100 px).
- **Service worker error** (`Failed to convert value to 'Response'` on `/team/support/bot`): when a request failed and nothing was cached, the worker answered with nothing. Now `/team/*` and `/api/*` are never intercepted (always straight to the network), and any other failed request gets a proper offline response. Cache name bumped to `v3`.
- **CSP console message** about `static.cloudflareinsights.com`: the host injects that script. It was only a report-only warning, but the address is now allowed in the report-only policy so the console stays clean.
- Staff page shows "No support staff yet" instead of a header with no rows; the top bar shows `admin` once instead of `admin · admin`.
- **Still to verify by you:** after deploying, hard-refresh once (Ctrl+Shift+R) or close and reopen the tab so the new service worker and CSS load.

**How this was checked (honest):** JS syntax of every changed file, and a smoke test that loads `lib/team.js`, registers all 34 routes and renders the sign-in page. In this sandbox `npm install` is not possible, so 4 test entries could not load (`esbuild` / `nodemailer` missing). That is the environment, not the code. The live server, PostgreSQL and a real browser were **not** run here. Please run `npm install && npm test`, then open `/team/support` and the chat box once on a phone and once in dark theme.

## 1c. Update 3 — Support account sign-up with admin approval, and an account limit

- **Sign-up page `/team/support/signup`** (linked from the support sign-in page): name, username, e-mail, password twice. It creates the account as **waiting for approval**: it cannot sign in and cannot open any page until an admin approves it.
- **Admin approval** on `/team/support/staff`: a "Waiting for approval" list with **Approve** and **Reject**. Reject deletes the request (the username becomes free again). The admin also gets a notification when a request arrives.
- **Sign-in while waiting:** after a correct password the person sees "Your account is waiting for admin approval". A wrong password still gives the normal error, so nobody can probe which usernames exist.
- **Account limit, default 5.** Admins change it on the same page (1 to 50). Only active support accounts count; admins are not counted.
  - It is enforced when an admin creates an account, approves a request or re-enables a disabled account.
  - Sign-up is closed while active accounts plus waiting requests reach the limit ("The support team is full right now"). That also stops the request list from filling with spam.
  - Lowering the limit never removes anyone; it only blocks new approvals and sign-ups.
- **Protection on the public form:** 5 requests per hour per address, a hidden bot-trap field, username/e-mail/password checks, the admin username is reserved, passwords are stored with the same scrypt hashing as other staff.
- **Database:** one new column `portal_staff.approval` (`pending` / `approved`, existing rows stay `approved`). It is added automatically on first start (marker `support-schema-v2`) and is also in `supabase/schema.sql`. The limit is stored as the setting `support_staff_limit`.
- **Files:** `lib/team.js`, `lib/support-store.js`, `supabase/schema.sql`, `pages/css/team.css`, `tests/support.test.js` (new test for the limit rules).
- **Not tested live:** the sign-up, approve and limit flow needs PostgreSQL and was not run here (only syntax, route registration and the limit unit test). Please try it once: request an account from a private window, approve it as admin, sign in, then set the limit to 1 and check that a second approval is refused.

## 1d. Update 4 — Support workspace rebuilt as small page files and components (Next.js style)

Goal: a beginner can open **one small file per screen** and change it, instead of one 500-line `lib/team.js`.

**New structure**
- `pages/team/support/*.jsx` — **one file per page**: `index` (inbox), `dashboard`, `conversation`, `bot`, `handoffs`, `staff`, `login`, `signup`, `password`, `logout`. The file name is the address, like Next.js: `/team/support/bot` = `bot.jsx`. A new file works at once, with no router change.
- `pages/team/index.jsx` — the `/team` front door.
- `component/team-ui.js` — reusable pieces (`Page`, `Flash`, `Notice`, `Card`, `Stat`, `Bubble`, `ActionForm`, `Time`, `back`, `parseRest`). Text you pass in is escaped for you; the file explains the one safety rule at the top.
- `lib/team.js` — shrank from 494 lines to about 120: only the router and sign-in plumbing, with a comment block explaining how URLs map to files and what `req.team` contains.
- `lib/support-constants.js` — the few values shared by the API, router and pages (`api/support.js` still exports them, so nothing else changed).
- Your empty placeholders `pages/team/page.jsx` and `pages/team/support/dashbord.jsx` were replaced by real files (`index.jsx`, `dashboard.jsx`).
- `ARCHITECTURE.md` has the new table rows and a "Add a support page" example (copy-paste, 6 lines).

**Nothing changes for users.** Same addresses, same HTML, same CSS/JS, same features (sign-up, approval, limit, live inbox, chat, bot, hand-offs).

**How I checked it (honest)**
- I ran the **old** `lib/team.js` and the **new** pages against the same fake data (55 requests: every page as admin, as support staff and signed out, plus 30 form actions). Result: the same status codes and redirects, and the **same database calls in the same order**. The page HTML is identical apart from indentation spaces, and one cosmetic fix: "just now ago" now reads "just now".
- I signed in as admin in a real browser (Chromium) and opened `/team`, the sign-in pages and the staff page: no console errors. Created a staff account, sent a sign-up request, saw it under "Waiting for approval", signed in as the new staff member and was sent to the forced password change.
- New tests: `tests/team-ui.test.js` (escaping, menu by role, forms, helpers).
- **Not run here:** anything that reads or writes the chat (inbox, conversation, bot page, dashboard) because there is no MongoDB in this sandbox; those pages answer "unavailable" until `MONGODB_CONNECTION_STRING` is set. They were checked with the fake data above only. Please open the inbox and one chat once after deploying.
- Small server fix: `/team` was redirecting to `/team/` (a folder with the same name exists under `pages`). Static serving no longer redirects folders.

## 1e. Update 5 — Two items from your idea list (#8 and #14)

- **#8 Bot misses become answers (done).** On `/team/support/dashboard`, every "question the bot could not answer" has an **Add answer** link. It opens `/team/support/bot` at the "Add an answer" form with the question already in the Title field (escaped, cut at 120 characters). Files: `dashboard.jsx`, `bot.jsx`.
- **#14 Download all support chats as JSON (done, admin only).** A **Download all chats (JSON)** button appears on the dashboard for admins. It posts to `/team/support/export` (new `pages/team/support/export.jsx`) and returns one file with chats, messages, bot answers, saved replies and hand-offs. Support staff get "Not allowed". Each download is written to the security log. New store function `exportAll()` in `lib/support-store.js`. This closes the gap that the Supabase backup does not include MongoDB.
  - The file contains student e-mails and chat text: store it privately.
  - It reads the whole chat in one request, which is fine at free-tier size; if the chat grows very large, split by date before it hits the Vercel time limit.
- **How I checked it (honest):** syntax of every changed file, and a run of the three pages against fake data (admin sees the button, support staff do not, prefilled title is escaped, support staff are refused, admin gets a JSON attachment, a GET redirects). **Not run:** the real MongoDB export and a real browser. Please log in as admin, open the dashboard and press the download button once.

## 1f. Update 6 — Security fixes, hacker trap, hacker hall, dark staff pages

**Vulnerabilities found by reading the code, and fixed**
1. **Source code could be downloaded.** `/team/support/bot.js%78` (the last letter written as `%78`) slipped past the ".jsx is private" check, and the static server then decoded it and sent the page source. The check now looks at the decoded address, in any letter case.
2. **Strangers could make the server parse spreadsheets.** `/team/admin/submit` read and parsed an uploaded file *before* checking the admin sign-in. Sign-in is now checked first.
3. **Admin pages reachable through an encoded slash.** `/team%2Fadmin%2Fusers` reached `pages/team/admin/users.jsx` through the catch-all route, skipping the `/team` router (support pages even crashed with a 500). The catch-all now accepts one plain page name only (letters, digits, hyphen).
4. **Weak cross-site (CSRF) check.** A POST with no `Origin` header always passed. The guard now also uses the browser's `Sec-Fetch-Site` header, falls back to `Referer`, and refuses `Origin: null`. (CSRF tokens are still not added; see section 7.)
5. **No limit on support staff sign-in.** `/team/support/login` now has the same attempt limit as admin and developer sign-in (30 per 10 minutes per address, on top of the existing device lock).

**Hacker trap (`lib/hacker-trap.js`)**
- **Bait:** requests for things this site never had (`/.env`, `/wp-login.php`, `/phpmyadmin`, `/.git`, any `.php/.asp/.sql/.zip...` file, and four bait folders listed in `robots.txt` that only bots ignoring robots.txt will open) are logged as `trap_hit`, delayed, and answered 404.
- **Attack strings** in the address (`../`, `/etc/passwd`, script tags, SQL `union select`, `${jndi:`) get a 400 and are logged.
- **Escalation:** every hit is slower (up to 2 s). 3 hits from one device block that device (shows in Security, can be unblocked) and send the developer an alert. 4 hits from one network address "jail" it for 5 minutes or more, **only for visitors without the device cookie** (bots, curl). Students who already use the site keep working even if they share a campus address; a brand-new visitor on that address may wait a few minutes.
- Real pages cannot be caught: the bait list is checked by a test against every real address of the site, and files that exist (CSS, JS, images) are served before the trap runs. The trap never throws; if the database is down it still answers 404.

**Hacker hall (`/team/develop/hall`, developer menu "Hacker hall")**
- Counts: hits in 24 hours and in 7 / 30 / 90 days, different sources, devices blocked by the trap.
- Ranked table of sources (shown only as a short code, never the real address) with their latest requests, first and last time, and **Block / Unblock device** buttons.
- "Most probed paths" table. Data comes from the existing security log, so there is **no new database table** (events are kept 90 days). Jails also appear under "Cool-downs" in Security (area `trap`) and can be cleared there.

**UI**
- Support (team) pages now have a **dark theme** (menu, cards, inputs, tables, chat bubbles) that follows the site theme switch. It uses the same `html[data-theme="dark"]` hook as the rest of the site.
- The 404 page is now bilingual and no longer Sinhala-only.

**Files:** new `lib/hacker-trap.js`, `pages/team/develop/hall.jsx`, `tests/hacker-trap.test.js`; changed `server.js`, `lib/security.js`, `lib/portal-store.js` (`getTrapHall`), `lib/developer-ui.js`, `public/robots.txt`, `pages/css/team.css`.

**How I checked it (honest):** syntax of all changed files; 4 new tests pass (bait list vs all real addresses, escalation, jail rules, CSRF rules); the hall page was run against fake data (escaping, buttons, denied sign-in). The other tests cannot start in this sandbox because `esbuild`, `mongodb` and `nodemailer` are not installed, so run `npm install && npm test` yourself. **Not checked:** a live server, the real database query of the hall, and the dark theme in a browser (I could not look at it; colours may need a small tweak). Please: open `/team/develop/hall`, request `/wp-login.php` twice from a private window and refresh the hall, then check a support page in dark theme.
- **Do before relying on the trap:** deploy, then test from a private window, not from your normal browser, so you do not block yourself (Security page lets a developer unblock any device).

## 1g. Update 7 — Fixes from the full audit report (6 Nov 2026) and the footer button overlap

Source: `UoVT-Handle-Full-Audit-Report.md`. Each finding was checked in the code first; all the items below were confirmed and fixed. Result: **58 tests pass**, plus a run against a real PostgreSQL 16 and a Chromium check.

**Security**
1. **Student lock-out abuse (High).** Five wrong passwords now *pause* the account for `AUTO_LOCK_MINUTES` (default 15) and it unlocks by itself. Locks set by an admin never expire. Automatic device blocks expire after `AUTO_BLOCK_HOURS` (default 2); manual blocks stay.
2. **Password reset CPU (High).** The reset token is checked *before* the expensive hashing, and `/account/reset-password` is rate limited (20 per hour per address; the 21st request gets 429).
3. **Reset did not clear the lock (Medium-High).** A valid reset now clears only the automatic lock and failed-login counter. An admin lock stays.
4. **Username enumeration (Medium).** Unknown username and wrong password show the same message; the "attempts left" hint is gone.
5. **`xlsx@0.18.5` (High).** Removed. Bulk import uses `read-excel-file` (.xlsx) and a built-in CSV reader, with limits (2,000 rows, 12 columns, 2,000 characters per cell, 5 MB). Old binary `.xls` is no longer accepted. (The official SheetJS download was not reachable from my build environment, so I switched parser instead of waiting.)
6. **SQL console alias bypass (Medium-High).** Secret columns cannot be named in a query, JSON row functions are refused, and results are masked by column name, by JSON key *and* by value shape (long hex strings such as hashes). `SELECT *` still works with secrets hidden.
7. **Fail-open checks (High / Medium-High).** If the database rate-limit check fails, sign-in, sign-up, reset, admin, staff and developer routes switch to a stricter in-memory limit instead of switching protection off. If the device-block check cannot run, POST requests to `/account` and `/team` get a 503. Ordinary page views and API traffic still fail open so the site stays usable.
8. **Hacker trap load (Medium-High).** At most 20 trap events per address per minute are stored; extra hits are answered cheaply without database work or long delays. Attack-looking text in a query string (for example a search box) no longer counts toward blocking a device; only real probe paths do.
9. **Support bot settings roles (Medium).** Chat on/off, bot on/off and greeting are admin-only on the server; support staff still manage answers and saved replies and see a read-only status card.
10. **CSRF (Medium).** A POST that carries cookies but has no `Origin`, `Sec-Fetch-Site` or `Referer` is now refused (cookie-less clients such as cron are unaffected). Real CSRF tokens are still not added.
11. **Admin "trust this device" (Medium).** The browser cookie now lasts 30 days, matching the server session.
12. **`trust proxy`.** Now read from `TRUST_PROXY` (number of proxy hops, default 1). Still check it against your real host.

**UI and workflow**
- Bulk-import visibility controls (public / selected departments) now work separately for the single-link form and the bulk form.
- Display preferences (theme, text size, language) work even when browser storage is blocked.
- `<html lang>` now follows the chosen language (Sinhala = `si`, otherwise `en`).
- Support chat: "Talk to the support team", "End chat" and thumbs up/down now show an error and can be retried; after three failed polls the chat shows "Connection interrupted. Retrying automatically…".
- Support staff page heading renamed "Support escalations" (it is a shared queue).
- **Footer overlap:** the footer's "Contact" link was hidden behind the floating chat / settings / scroll-to-top buttons. The footer now keeps that corner clear on desktop and phones (checked in a browser: every footer link is clickable).

**Tests added or changed:** SQL alias / row-function / value-masking test, CSRF cookie rule test; the old console test now uses `SELECT *`. **Real database check:** auto-unlock after 15 min, admin lock stays, reset clears only the automatic lock, device-block expiry, DB-down fallback limit, API still open.

**Files:** `lib/portal-store.js`, `lib/security.js`, `lib/dev-console.js`, `lib/hacker-trap.js`, `pages/account.jsx`, `server.js`, `pages/team/admin/login.jsx`, `pages/team/admin/submit.jsx`, `pages/team/support/bot.jsx`, `pages/team/support/handoffs.jsx`, `pages/js/site-preferences.js`, `pages/css/global.css`, `package.json` (`xlsx` removed, `read-excel-file` added), tests, `CHANGES.md`.

**Still open from the audit:** real CSRF tokens, enforced CSP (needs nonces), shared (cross-server) trap jail, a staging penetration test, and a full `npm audit` on your side. The audit findings about "no tests could load dependencies" no longer apply: all tests ran after `npm install`.

**New settings (all optional):** `AUTO_LOCK_MINUTES` (1-1440, default 15), `AUTO_BLOCK_HOURS` (1-168, default 2), `TRUST_PROXY` (default 1).

## 2. Not done (honest list)
- A single shared sign-in for admin/developer/support (each workspace still has its own login and session, by design for security).
- Redis/Upstash caching layer (B-04) and shared (cross-server) rate limits; in-memory settings cache only.
- Realtime push (WebSocket/SSE); chat uses short polling.
- E-mail notification when staff reply to a guest (mail stays optional; nothing sent today).
- TV / big-screen mode, audit-log viewer, bulk approve, favourites/search, developer UI rework, service-worker/manifest rework (B-06), and the remaining items in `UoVT-Handle-IMPROVEMENT-PLAN.md` not listed in section 1.
- Browser visual check of the support pages and chat box (still not done in a real browser; see section 1b); please look at them on mobile and in dark theme.
- CSP is report-only: not enforced yet.

## 3. Improvements worth doing next
- Replace `unsafe-inline` scripts, then enforce CSP.
- Add attachments (screenshots) to chat, with size limits and storage choice.
- Per-staff working hours and "away" auto-reply.
- ~~Surface "bot could not answer" questions with a one-click "turn into answer" button.~~ Done (Update 5).
- Dark theme for the staff pages (the chat box has it now; the team pages are light only).
- Sound or browser notification when a new chat is waiting for staff.
- Unread badge on the chat button (not added on purpose: it needs polling while the panel is closed, which the free tier avoids).
- Export conversations (CSV) for reports.

## 3b. Feature ideas you sent (#8 and #14 built, rest not yet)
You pasted a list of 17 ideas for admin, support and developer screens. Update 5 built #8 and #14; the others are still open. Suggested order, from your own list:
1. **#8 Turn bot misses into answers (Small). DONE in Update 5.** The bot already records unanswered questions on `/team/support/dashboard`. Add a button that opens the "Add an answer" form on `bot.jsx` with the question filled in. With the new page files this is one link in `dashboard.jsx` plus reading `?title=` in `bot.jsx`.
2. **#13 One health page for Supabase, MongoDB and Redis (Medium).** Put it in the developer area; warn at about 80% of the free storage.
3. **#14 Download support chat as JSON (Small to Medium). DONE in Update 5.** The Supabase backup does not include the MongoDB chat, so this closes a real gap.
4. **#1 Broken-link checker (Medium, daily cron).** Also #9 waiting-time alerts and #10 rating when a chat closes (both small).
Everything else (#2-#7, #11, #12, #15-#17) is medium or large; keep polling low on free tiers, and keep cron jobs to once a day on Vercel free.

## 4. Future improvements
- Realtime chat (Supabase Realtime) when traffic justifies it.
- Role-based admin sub-roles (support lead, content editor).
- Satisfaction survey on close; SLA targets and alerts.
- Multi-campus routing (send chats to the campus's own team).

## 5. Before you deploy
1. **Rotate every secret that was shared in chat** (DB password, admin, developer, SMTP).
2. Set `MONGODB_CONNECTION_STRING` (the support chat needs it) and run `npm install`.
3. Use different `ADMIN_PASSWORD` and `DEV_PASSWORD` (12+ chars) and a `DEV_VERIFY_TOKEN` of 16+ chars; the app warns/refuses otherwise.
4. First start creates the staff tables automatically (markers `support-schema-v1` and `support-schema-v2`) and the MongoDB collections on first use; or run `supabase/schema.sql` and `npm run setup:support-db`.
5. Create support staff at `/team/support/staff` (sign in via `/team/admin/login` first).

## 6. More improvements to ask for later (14 ideas)
Each line says what to improve and why. Sizes: S = small, M = medium, L = large.
1. **Enforce the CSP (M).** Remove `unsafe-inline` scripts page by page, watch the report-only log for a week, then switch the header to enforcing. Biggest security gain left.
2. **Shared rate limits in Upstash Redis (M).** Today limits live in server memory, so each Vercel instance counts separately. One Redis counter makes sign-in and chat limits real.
3. **Redis cache for the public pages (M).** About / Services / Contact use a memory cache plus Redis already; add the same for the resource list and announcements so cold starts stay fast.
4. **Inbox paging and a proper search (S).** The inbox shows the newest chats only; add "older" paging and search by student, e-mail or word.
5. **Saved reply variables (S).** `{student_name}`, `{staff_name}` filled in automatically when a saved reply is inserted.
6. **Auto-disable bad bot answers (S).** If an answer gets many thumbs-down, hide it and show it on the dashboard for review.
7. **E-mail a transcript when a chat closes (S).** Optional, only when SMTP works and the student ticked "send me a copy".
8. **Import / restore the JSON chat backup (M).** The counterpart of the new export, so a backup can really be restored.
9. **Sinhala and Singlish for the team pages (M).** Student pages already translate; staff pages are English only.
10. **Error log page for developers (S).** Show the last 50 server errors (without secrets) instead of reading Vercel logs.
11. **GitHub Actions: run `npm test` on every push (S).** Catches a broken change before it is deployed.
12. **Image and font diet (S).** Lazy-load images, compress them once, drop unused CSS. Faster on mobile data.
13. **Accessibility pass on student pages (M).** Keyboard order, labels, contrast in all eight themes, screen-reader names for icon buttons.
14. **Environment check page (S).** Developer page that says which variables are set, missing or weak (names only, never values).

## 7. Not done yet — full list (32 items)
Status after Update 5. P = priority (1 do soon, 2 later, 3 when needed). "You" means a step only you can do.

**Security and safety**
1. Rotate every secret that was ever pasted in chat (DB password, admin, developer, SMTP, Mongo). **You.** P1
2. CSP still report-only (see 6.1). P1
3. CSRF tokens on all forms. Update 6 made the browser source check stricter (Sec-Fetch-Site, Referer, `Origin: null`); real tokens are still missing (Update 7 also refuses cookie-carrying POSTs with no origin information). P1
4. Bind sessions to the device or network and show "active sessions" to the user. P2
5. One shared sign-in for admin, developer and support (each has its own login by design). P3
6. Remove the legacy Redis import (roadmap S22). P2
7. Test that maintenance mode blocks the APIs (roadmap S21). P2

**Testing and checking**
8. Open the support pages and chat box in a real browser on a phone and in dark theme. **You.** P1
9. Test the export, inbox, conversation and bot pages against a real MongoDB (the one Mongo test is skipped here). **You.** P1
10. Staging test of: mail optional, e-mail required, student profile page, deactivate / delete own account. **You.** P1
11. Real SMTP test with `DEV_EMAIL` (roadmap S28). **You.** P2
12. Check the developer SQL console against the real Supabase database. **You.** P2
13. Browser-level automated tests (Playwright) for sign-in, chat and admin approval. P3

**Support and chat**
14. Realtime chat (SSE or Supabase Realtime); short polling is used now. P3
15. E-mail to a guest when staff reply (nothing is sent today). P2
16. Attachments (screenshots) in chat with size limits and a storage choice. P3
17. Staff working hours and an "away" auto-reply. P3
18. Sound or browser notification for a new waiting chat. P3
19. Unread badge on the chat button (needs polling while closed; skipped on purpose for the free tier). P3
20. ~~Dark theme for the team (staff) pages.~~ Done in Update 6 (needs a look in a real browser). P2
21. CSV export of conversations for reports. P3
22. Satisfaction rating when a chat closes, plus SLA targets and alerts (#9, #10 of your list). P2
23. Sub-roles: support lead, content editor. P3
24. Multi-campus routing of chats. P3

**Admin and developer**
25. Audit-log viewer and bulk approve for students. P2
26. One health page for Supabase, MongoDB and Redis with an 80% storage warning (#13). P2
27. Developer UI rework: command palette, health cards, feature flags, backups screen. P3
28. Broken-link checker with a once-a-day cron (#1). P3
29. Your remaining list items #2-#7, #11, #12, #15-#17 (medium or large; send them one at a time). P3

**Student side and platform**
30. Richer student UI: favourites, search, better dashboard. P2
31. Service-worker and manifest rework (roadmap B-06), including offline page polish. P3
32. Split `lib/portal-store.js` (about 3,000 lines) into small files, with tests first (roadmap P2). P2

## 8. Guide: how to ask the AI so credits last (free tier)
**Principle:** credits go on (a) reading the zip, (b) writing code, (c) long explanations. You control all three.

1. **One topic per message.** "Do #8 only" is cheaper and safer than ten ideas at once. Group items that touch the same file (for example 6.4 and 6.6 are both inbox/bot work).
2. **Name the files.** Say "change `pages/team/support/bot.jsx` and `lib/support-store.js` only". The AI then skips scanning the rest.
3. **Ask for changed files only.** Write: "Return only the changed files and a 5-line change list, not the full zip." Then copy those files into your own project. Ask for a full zip only when you want a release.
4. **Do not ask for a new long report every time.** Use: "Add 3 lines to the report." The report should stay one file; do not paste it back unless needed.
5. **No explanations unless you ask.** Add "no long explanation, just the result and what to test".
6. **Set the size first.** "Small change, no redesign" or "keep the current style". Redesigns burn the most credits.
7. **Test yourself, cheaply.** Run `npm install && npm test` on your computer, then send only the error text (not screenshots of everything). Errors are the cheapest way to fix bugs.
8. **Screenshots: one at a time**, cropped to the problem, with the page address.
9. **Start a new chat for a new topic**, and upload only what is needed (the report + the files that change). Long chats re-read everything on every message.
10. **Order of work that wastes least:** secrets rotation and real-browser checks first (free, you do them), then CSP, shared rate limits, tests, then new features.
11. **Keep AI away from things you can do in a dashboard:** Vercel env vars, Supabase SQL, Mongo Atlas users and IP list.
12. **Ready prompt you can copy:**
   > Project: UoVT-Handle (zip attached). Task: do item 6.5 (saved reply variables) only. Touch only the support files that must change. Keep the .jsx-without-React style and my beginner-friendly comments. Return only changed files + a 5-line change list + what I should test. No full report, no extra features.

## 9. System guide (what this project is, in one page)
**What it is.** A student learning portal for UoVT: students sign up, browse resources, use a pin board and a chat; admins manage students and site pages; developers watch the system; support staff answer chats.

**Parts and where data lives**
- **Supabase (Postgres):** students, resources, sessions, settings, support staff accounts, security events.
- **MongoDB:** the support chat (conversations, messages, bot answers, saved replies, hand-offs).
- **Upstash Redis:** cache and small shared state.
- **Vercel:** hosts `server.js` (Express). Cron runs once a day (backup).

**How a page is built.** `.jsx` files are plain JavaScript functions that return HTML text (no React). `lib/page-renderer.js` compiles each once and caches it. The file name is the web address, as in Next.js: `pages/team/support/bot.jsx` is `/team/support/bot`. Data calls go through `lib/portal-store.js` (Supabase) or `lib/support-store.js` (chat).

**Three workspaces under `/team`:** `/team/admin`, `/team/develop`, `/team/support`, each with its own sign-in.

**Where to change what**
| I want to… | Open |
|---|---|
| change wording or a public page | `pages/*.jsx` |
| change colours or spacing | `pages/css/*.css` (admin look: `admin-polish.css`, support: `team.css`) |
| change a support screen | `pages/team/support/<name>.jsx` |
| add a support screen | new file in that folder (works with no router change) |
| change the shared look of support pages | `component/team-ui.js` |
| change a database query | `lib/portal-store.js` or `lib/support-store.js` |
| change a JSON endpoint | `api/*.js` |
| add a check for a bad setting | `lib/config.js` |

**Environment variables (names only).** Supabase: `SUPABASE_DB_CONNECTION_STRING`, `SUPABASE_DB_CA_CERT`, `SUPABASE_URL`, `SUPABASE_HOST`, `SUPABASE_ANON_KEY`. Redis: `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`. Chat: `MONGODB_CONNECTION_STRING`, optional `MONGODB_DB_NAME`. Admin and developer: `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `DEV_PASSWORD`, `DEV_VERIFY_TOKEN`. Optional: SMTP and `DEV_EMAIL`, `APP_NAME`, `APP_SHORT_NAME`, `APP_MARK`.

**Daily routine for you (5 minutes)**
1. Change code locally, run `npm test`.
2. Push to GitHub, let Vercel deploy.
3. Open `/healthz`, then one student page, one admin page, one support page.
4. Hard-refresh (Ctrl+Shift+R) after CSS or service-worker changes.
5. Once a week: download the chat JSON (support dashboard) and the Supabase backup, and keep both.

**Safe habits.** Never paste real passwords or connection strings into chat; use fake values and put real ones only in Vercel. Keep `.env` out of the zip. Rotate a secret the moment it leaks.
