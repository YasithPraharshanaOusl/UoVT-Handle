# Roadmap status (UoVT_roadmap.pdf, 56 items) — after session 1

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
- S21 maintenance blocks APIs test: TODO

## P1–P6
All TODO except what the earlier update already covered (S1, S3 doc, S4, S5 partly, S25, I24, I22 partly, S23 basic tests).

## New requests
- Rename: DONE
- Mail optional + email required + any domain: DONE (needs staging test)
- Developer SQL console with code suggestions: DONE (needs a check against the real Supabase database)
- Eye-care themes + text size: DONE (visual check in a browser needed)
- Developer UI "international standard" rework (command palette, overview health cards, feature flags, backups, audit viewer): TODO
- Student editable profile page: DONE in session 2 (/account/settings; needs staging test). Richer student UI (favourites, search, dashboard): TODO
- Admin edits About / Services / Contact + cached SSR pages: DONE in session 2. CSV/XLSX resource import, resource click analytics, and student announcements: DONE. Audit log and bulk approve remain TODO.

## Suggested next session
P2 first (split portal-store.js + tests), as the roadmap advises, or P3 security (CSRF, CSP, session binding) — your choice.

## Session 3
- Student dashboard (basic stats): DONE (/account/dashboard; Pin Board quick access is DONE with five per-user pins and category filtering)
- Student deactivate / delete own account: DONE (needs staging test)
- Rose + Lavender themes: DONE (visual check in a browser needed)

## Added in this release
- Support workspace at `/team` (staff login, inbox, conversation view, saved replies, dashboard, bot answers editor, support→admin escalations, staff accounts). Code: `lib/team.js`, `lib/support-store.js`.
- Student/guest chat widget (bot first for students, contact-only chat for guests) — `/api/support/*`, `pages/js/site-preferences.js`.
- Security headers: Permissions-Policy, HSTS (HTTPS only), CSP in report-only mode.
- Tests: `tests/support.test.js`.
See `UoVT-UPDATE-REPORT.md` for the full done / not done / future list.

- Update 5: bot misses -> "Add answer" link (#8), admin JSON download of all support chats (#14). See `UoVT-UPDATE-REPORT.md` section 1e.
- Update 6: security fixes (source disclosure, upload before auth, encoded-slash page access, CSRF source check, staff login limit), hacker trap + hacker hall, dark theme for support pages. See `UoVT-UPDATE-REPORT.md` section 1f.
