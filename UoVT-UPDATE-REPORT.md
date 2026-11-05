# UoVT Student Learning Space Handle — Update Report

Base: your latest `UoVT-Handle-main.zip` (admin sidebar + `ui-config.js` kept as-is). Result: 44/44 tests pass, plus an end-to-end run against a real PostgreSQL 16.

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

## 4. Future improvements
- Realtime chat (Supabase Realtime) when traffic justifies it.
- Role-based admin sub-roles (support lead, content editor).
- Satisfaction survey on close; SLA targets and alerts.
- Multi-campus routing (send chats to the campus's own team).

## 5. Before you deploy
1. **Rotate every secret that was shared in chat** (DB password, admin, developer, SMTP).
2. Use different `ADMIN_PASSWORD` and `DEV_PASSWORD` (12+ chars) and a `DEV_VERIFY_TOKEN` of 16+ chars; the app warns/refuses otherwise.
3. First start creates the support tables automatically (markers `support-schema-v1` and `support-schema-v2`); or run `supabase/schema.sql`.
4. Create support staff at `/team/support/staff` (sign in via `/team/admin/login` first).
