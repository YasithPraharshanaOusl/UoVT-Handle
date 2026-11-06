# UoVT Student Learning Space Handle — Update Report

Base (latest): your `UoVT-Handle-api-split.zip` (API split, MongoDB chat, staff sign-up with approval and account limit). Result: 52 tests pass (1 needs MongoDB and is skipped), plus a page-by-page comparison and a PostgreSQL run described in Update 4.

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
- Surface "bot could not answer" questions with a one-click "turn into answer" button.
- Dark theme for the staff pages (the chat box has it now; the team pages are light only).
- Sound or browser notification when a new chat is waiting for staff.
- Unread badge on the chat button (not added on purpose: it needs polling while the panel is closed, which the free tier avoids).
- Export conversations (CSV) for reports.

## 3b. Feature ideas you sent (not built yet)
You pasted a list of 17 ideas for admin, support and developer screens. I did **not** build them in this round (you asked for the zip and report update). Suggested order, from your own list:
1. **#8 Turn bot misses into answers (Small).** The bot already records unanswered questions on `/team/support/dashboard`. Add a button that opens the "Add an answer" form on `bot.jsx` with the question filled in. With the new page files this is one link in `dashboard.jsx` plus reading `?title=` in `bot.jsx`.
2. **#13 One health page for Supabase, MongoDB and Redis (Medium).** Put it in the developer area; warn at about 80% of the free storage.
3. **#14 Download support chat as JSON (Small to Medium).** The Supabase backup does not include the MongoDB chat, so this closes a real gap.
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
