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

## 2. Not done (honest list)
- A single shared sign-in for admin/developer/support (each workspace still has its own login and session, by design for security).
- Redis/Upstash caching layer (B-04) and shared (cross-server) rate limits; in-memory settings cache only.
- Realtime push (WebSocket/SSE); chat uses short polling.
- E-mail notification when staff reply to a guest (mail stays optional; nothing sent today).
- TV / big-screen mode, audit-log viewer, bulk approve, favourites/search, developer UI rework, service-worker/manifest rework (B-06), and the remaining items in `UoVT-Handle-IMPROVEMENT-PLAN.md` not listed in section 1.
- Browser visual check of the new widget/team pages (only HTML/HTTP and JS syntax were verified here); please look at them on mobile.
- CSP is report-only: not enforced yet.

## 3. Improvements worth doing next
- Replace `unsafe-inline` scripts, then enforce CSP.
- Add attachments (screenshots) to chat, with size limits and storage choice.
- Per-staff working hours and "away" auto-reply.
- Surface "bot could not answer" questions with a one-click "turn into answer" button.
- Export conversations (CSV) for reports.

## 4. Future improvements
- Realtime chat (Supabase Realtime) when traffic justifies it.
- Role-based admin sub-roles (support lead, content editor).
- Satisfaction survey on close; SLA targets and alerts.
- Multi-campus routing (send chats to the campus's own team).

## 5. Before you deploy
1. **Rotate every secret that was shared in chat** (DB password, admin, developer, SMTP).
2. Use different `ADMIN_PASSWORD` and `DEV_PASSWORD` (12+ chars) and a `DEV_VERIFY_TOKEN` of 16+ chars; the app warns/refuses otherwise.
3. First start creates the support tables automatically (marker `support-schema-v1`); or run `supabase/schema.sql`.
4. Create support staff at `/team/support/staff` (sign in via `/team/admin/login` first).
