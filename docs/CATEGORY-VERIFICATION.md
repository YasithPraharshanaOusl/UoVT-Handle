# Category management verification — 2026-12-25

## Result

**Review package ready; production deployment not approved.** No GitHub push, merge, Vercel deploy, or live Supabase migration was performed.

### Evidence

| Check | Result |
|---|---|
| Git baseline | main 3329e913e71b32abd52fcd857d9611e377c1a7cb |
| Draft PR #80 foundation | Head ea8e4ae1bf82039aba471a3933e08fb8921bfbb5 inspected and integrated |
| Focused automated tests | 34 passed, 0 failed |
| Complete baseline suite | 1,760 tests; 1,735 passed, 18 failed, 7 skipped |
| Complete updated suite | 1,768 tests; 1,743 passed, 18 failed, 7 skipped |
| Baseline comparison | Same 18 named failures; no new failing test names |
| Brand lint | PASS |
| Theme contrast | PASS |
| npm run check | FAIL, because the existing 18 failures remain |
| npm audit --omit=dev | PASS, 0 vulnerabilities reported |
| PostgreSQL-compatible engine | PASS: actual migration twice in embedded PGlite, custom icon preserved, CHECK enforcement, CRUD and strict reorder |
| Standalone Chromium | PASS: keyboard, pointer, persisted mock order, icon search, edit, hide, add emoji, mobile overflow, no page errors |
| Actual admin-rendered markup in Chromium | PASS: hidden-category drawer, source fill, picker selection, mobile width; mocked network, not authenticated live UI |
| MySQL/MariaDB real server | UNVERIFIED; migration SQL, adapter and schema parity tests included |
| Real authenticated portal / Vercel | UNVERIFIED |
| Live Supabase preflight | PASS (read-only): project active, schema v41, legacy eight columns, RLS enabled, no category REST policies, 10 active categories |
| Live Supabase v42 migration | NOT APPLIED |

Current Supabase category order: Timetable, Lecture videos, Lecture notes, Short notes, Kuppi Classes, CA & CAT Past Paper, Past papers, Student handbook, Other documents, Other Session. Migration preserves the current slugs, labels, sort positions, visibility and non-default legacy icons (including Kuppi Classes and Other Session). These two icon values can be reassigned manually in the new admin picker if desired.

### Baseline failures which remain

- admin CSS stays inside the 40 KB budget with the new file
- DEG-10 / UX-01 / DEG-13 / DEG-14: admin resource list period/scope filters, Today missing line, student CSS < 40 KB
- styles: tokens only, no raw hex, and the admin CSS stays inside the 40 KB budget
- dark and night themes no longer leave white cards with light text
- no new file goes over 800 lines, and a long file never grows past its baseline
- public menu marks the current section, opens, dismisses, and resets on viewport changes
- native mobile sheet reuses the links, locks the page, dismisses and restores focus
- S-12: the sidebar is one <details> with a Menu button, open in the markup, and the page did not grow
- S-12: on a phone the menu starts folded, on a wide screen open, and it follows the screen size
- S-12: choosing a library section on a phone folds the menu again, and not on a wide screen
- S-11: a section with nothing in the chosen period is marked, while keeping a stable menu order
- S-11: a kept copy from before the counts existed dims nothing and keeps the old order
- S-11: the library tells the menu only when the period changes, and the open section never looks empty
- menu script: draws categories, Pin Board and notices from the API as text, keeps a copy, tells library.js
- menu script: a pin with a link that is not https is not opened (the link goes nowhere)
- menu script: a kept copy is drawn at once; 401 and 403 move the student on; an error keeps what is shown
- menu script: a page without the menu frame does nothing
- menu script on the settings page: no notice box is fine, and the links use the student's own semester

The comparison was run from a clean archived copy of main with the same installed dependencies. A second review pass checked SQL migration repeatability, source validation, safe escaping, full-list reorder guards, and browser interactions. This is a separate verification pass, not an external human approval.
