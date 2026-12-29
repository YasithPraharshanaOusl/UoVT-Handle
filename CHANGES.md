## Team directory follows display preferences

- Migrated `/team` page, hero, cards, role icons, headings and keyboard focus to the existing theme tokens. Directory typography responds to the saved text size, with mobile wrapping. Workspace destinations and access rules remain unchanged.

## Christmas edition: a new festive theme that follows all 10 site themes, larger type and layout

Special days (`pages/css/special-day-effects.css`, `pages/js/special-day-effects.js`, `lib/special-day-effects.js`)

- **Replaced the old Christmas look** (an emoji banner above the navigation, tiny type, one fixed palette) with a festive edition drawn as inline SVG: a deep-green ribbon under the navigation with a flying sleigh and reindeer, fairy-light garlands, soft snowfall, a glass study-space card with stacked paper layers and a tree, a holly corner on the call to action, and Christmas banners on the About / Services / Contact heroes. Plain CSS only: no Tailwind or any utility framework, no CDN, no new fonts.
- **Colours follow the theme.** Functional UI reads the `--t-*` tokens; the festive gold, red and green are mixed from `--t-warning`, `--t-danger` and `--t-success` and nudged toward `--t-accent`, so switching Light, Dark, Night, Rose, Lavender, Eye care, Sepia, Ocean, Forest or Sunset recolours the whole edition. The layer never writes `data-theme`, `data-tone` or any `--t-*` token.
- **Bigger type and components** (the old page read as if the browser were zoomed out): hero headline up to 5.75rem, body copy 1.06-1.31rem, buttons 3.5rem high, preview rows 4.5rem, section headings up to 3.5rem. All `rem`, so the text-size preference still scales them. The larger scale applies to the Christmas edition only; the normal home page is unchanged.
- **Contrast checked on the real page** in all 10 themes at 1440 px and 390 px (about 760 text-and-background pairs, glyphs hidden, worst background pixel including gradients and glows): 0 below 4.5:1 (3:1 for large text). The primary button is now `--t-accent` into a darker mix instead of the token gradient, whose light end put white text at about 2:1 in Ocean, Forest and Eye care; the ribbon is a deeper green so its cream text passes in Dark.
- The ribbon is now a named `<section>` landmark (was `<aside>`: the global `aside` rules in `global.css` and `theme.css` gave it a 760px minimum height and a white background in Rose and Lavender). It adds a "Log in" link to the navigation and a pause-animations toggle (remembered in `localStorage` as `ullms-festive-effects`; also paused by `prefers-reduced-motion`).
- Christmas message in `lib/special-day-effects.js` is now "Wishing our university community peace, warmth and learning this holiday season." The cache key is `ullms-special-days-v7` and the stylesheet link is `r=6`, so visitors pick up the new look.

Tests and docs

- `tests/special-day-effects.test.js`: the old test that asserted the emoji implementation (`v6`, `christmas-lights`, `.christmas-light`, `christmas-banner-snowflake`, `index < 26` ...) is rewritten for the new one, and two tests are added: plain CSS with no utility framework, no raw hex, no theme-token writes, no emoji art, section landmark; and a readable, bounded type scale. `tests/homepage-redesign.test.js` follows.
- `docs/DESIGN-SYSTEM.md` section 9 documents the Christmas palette.

## Support chat: the panel fits every screen, one rating per answer, ratings visible to staff, safer staff screens

Panel (`pages/js/support-widget.js`, `pages/css/support-widget.css`, `pages/js/site-preferences.js`, `pages/css/theme.css`)

- **Fixed: the panel header was cut off at the top and "Talk to the support team" at the bottom** (a normal laptop window, a short message list, six quick questions). The panel hangs above the floating buttons and had a fixed maximum height, so on a short window it ran off the screen. It is now three parts: the header (always visible), ONE scrolling body (messages, quick questions, rating card) and a compact foot (state line, e-mail, topic, message box, buttons). `fitPanel()` measures the room above the buttons (`--sw-room`) and the panel never grows past it. A phone gets a bottom sheet above the buttons (`--sw-bottom`, follows the on-screen keyboard), a phone on its side a scrolling panel with a sticky header.
- The display-settings panel and the chat panel opened in the same place and covered each other; opening one now closes the other (`ullms:panel-open`). The display panel's own height limit no longer runs under the top of the screen.
- New messages no longer pull the list down while you are reading older ones; the focus goes to the message box (or "Start a new chat"); "End this chat?" focuses the safe button ("Keep chatting"); Escape first backs out of that question, then closes the panel.
- Rating: the thumbs say "Was this helpful?"; the 1-5 star card fills the stars while you hover or focus, and afterwards shows what you gave ("Thank you for rating the support team (4 / 5)"). A link at the end of a sentence no longer swallows the full stop. If the widget script cannot load, the button's tooltip says to press again.

Ratings

- A bot answer can be rated ONCE. A second tap, or a second tab, used to count again in the knowledge-base totals; now the API answers 409 ("This answer was already rated.") and the store only writes while `helpful IS NULL` (both backends). `/rate` has a rate limit of its own and the star rating uses a different one.
- Staff now see the stars a student gave: on the conversation page, as "★ n/5" next to closed chats in the inbox (the dashboard already had the average).

Staff screens and store

- Long chats: the handoff, the escalation page, the staff conversation page and the "colleague already replied" check read the NEWEST 200 messages (`listMessages(..., { latest: true })`), not the first 200.
- Bot & replies: the bot's answers and the saved replies are changed by admins only (`support.bot.configure`); support staff see them read-only, the server refuses their POSTs (403) and the dashboard no longer offers them "Add answer". A running chat pause is shown as its own choice in the settings form, so saving the form no longer silently keeps (or ends) it; choosing On or Off ends the pause.
- Escalation answers from the admin screen also leave the chat "waiting for the student" (like a reply from the support screen); the admin screen can open a request older than the newest 100 (`getHandoff`), and `resetUnmatched` exists in both backends.
- The staff chat page reloads when a closed chat is reopened by a colleague (it had no reply box). `setStaffActive` refuses self-disable, disabling the last active admin, enabling a removed or blocked account and going over the team limit. `setStatus(..., { assignTo: null })` clears the owner. The inbox error names the real backend (not always MongoDB). Dark theme: the sender line in staff and bot bubbles was unreadable.

Tests

- `tests/support-polish.test.js` (23 tests) is new for this pass; stale expectations were brought up to date (quick questions instead of "suggestions", the status after an answer, the widget's markup, CSS tokens) and fixtures got the new store functions. The real-database tests (`ULLMS_TEST_SERVERS`) pass on PostgreSQL. Still failing, and not related to the chat: a leftover seed file in `lib/` that still carries the old brand name (2 tests) and the `.github` folder that is not in the zip (2 tests).

## Support chat: a smarter bot, auto hand-over to a person, a "Try the bot" box for staff, and fixes in the panel, the API and the staff screens

Bot (`lib/support-chat-rules.js`, `lib/support-chat-seed.js`)

- The bot now forgives what students really write: spelling slips ("pasword", "forgoten my passwrod"), word endings (lock / locked / locking), filler words ("how do I ...", "please"), words in any order, Singlish ("login wenna baha", "mail eka enne naha") and Sinhala letters. Short words must still be exact, and "personal" is no longer taken for "person" (it used to open the "Contact an admin" answer).
- Sinhala (and Tamil) text was cut to pieces before matching, because the vowel signs are marks and were removed as punctuation. Fixed in `normalizeText`.
- Two of the five quick-question buttons ("A link is not working", "Change my department or degree") found NO answer, so pressing them counted a miss. Every answer is now also found by its own title, and the panel shows the most used answers as buttons (`/api/support/status` sends `quick`).
- When the bot is not sure it offers the nearest answers ("Did you mean ...", shown as buttons) instead of a dead end.
- "Thank you very much", "okay thanks", "who are you" and "help" are small talk now, not misses.
- A student who asks for a person ("I want to talk to a person") is handed to the team and an escalation is opened at once, without another button press.
- The "two unanswered questions call the team" rule counted misses over the whole chat; it now counts misses IN A ROW (an answer or small talk starts the count again).
- A chat that began with the bot kept talking to the bot after staff switched the bot off. It now goes to the team.
- A thumbs-down on an answer gets a kind follow-up ("try other words or press Talk to the support team"). A bot answer can be rated after the chat ended too.
- The starting answers grew from 9 to 20 (sign-in problems, sign-up, changing the password, finding notes, approval, blocked access, phone install, report a problem, reply time ...). A database that already has the old answers gets the new ones once (marker `support-chat-seed-v2`, `planSeedUpgrade`); old answers a person edited are never touched and ones they deleted do not come back. The reset-link answer now says the link goes to the recovery e-mail when one is saved.

Panel (`pages/js/support-widget.js`)

- A closed chat that a colleague reopens shows again (the "dismissed" check hid it for ever), and the poll stays light afterwards.
- "Did you mean" lines become buttons inside the bot bubble; a thumbs-down shows the bot's follow-up at once.

Staff screens

- Reply: when the reply could not be saved (the chat was closed meanwhile, an empty text) the page script took the redirect for success, cleared the box and the message was lost. The server now answers JSON and the problem is shown in place, with the text kept. A session that ended meanwhile no longer swallows the text either.
- Escalations: an answer now leaves the chat "waiting for the student" and counts as the first response (it used to set "open"); one request is found by its number however old (the list holds only the newest 100).
- Support inbox: the search words are kept when you press a filter.
- Bot & replies: new "Try the bot" box (type a student message, see the answer, the "Did you mean" list or the hand-over; nothing is counted), answers rated down are flagged "needs work", saved replies can be edited, and a bad link, a too long text or an answer someone else deleted is reported instead of being cut or ignored silently.
- Statistics: "With the bot right now" counts only chats active in the last 30 minutes (abandoned chats stayed "with the bot" for ever).

Tests: `tests/support-bot-engine.test.js` is new (21 tests). `tests/support-chat-config.test.js` fake pools now answer both seed markers, the order test in `tests/support-widget-state.test.js` now checks `planBotReply`, and the escalation-answer test expects `waiting_student`.

## Student support chat: redesigned panel, a way to start a new chat, and fixes

Panel (`pages/js/support-widget.js`, `pages/css/support-widget.css`)

- New look: a header with the chat's status ("Assistant", "Waiting for the team", "Team is on this chat"...), clearer bubbles with a time on every message, quick-question buttons for students, a send button, light and dark themes, and a bottom sheet on phones. Contrast checked: white on #15803d (5.0 to 1) instead of #16a34a (3.3 to 1).
- The message box is now a text area: Enter sends, Shift+Enter makes a new line, a counter shows near the 1000-letter limit. The message appears at once (faded, "Sending...") and is put back in the box if sending fails.
- "Talk to the support team" is now there from the start. With no chat yet it sends what is in the box and then asks for a person in one press.
- "End chat" asks inside the panel instead of a browser dialog. The Close button moved to the header.
- A small red badge on the chat button when the team or assistant writes while the panel is closed. A closed panel is watched only while a chat is running, slowly (about every 75 s), and the watch stops after about 25 quiet minutes; a hidden tab makes no request at all.

Fixed

- Dead end: after a chat ended (by the student, the team or an admin) and the page was reloaded, the message box stayed hidden for ever and no new chat could be started. A closed chat now shows "Start a new chat"; the choice is remembered for the browser session.
- The poll timers could multiply (sending a message while a poll was running started a second never-ending poll chain). Now one poll runs at a time.
- Opening the panel again in the middle of a chat showed the topic list (and the guest hint text) until the next change. Every button and field is now decided in one function, `render()`, from the chat's state.
- Sending disabled the box, which closed the phone keyboard on every send. Only the Send button is disabled now.
- The bot counted "hi" and "thanks" as questions it could not answer, and two of those in a row called the support team. Greetings, thanks and goodbyes now get a short kind answer and no miss (`smallTalkReply` in `lib/support-chat-rules.js`; the knowledge base is always tried first).
- Tests: `tests/support-widget-state.test.js` is new. Four older tests described how the old panel was written, not what it must do, and were updated to the new panel: the poll test (a closed panel is now watched while a chat runs; a hidden tab still makes no request), the retry-button test (the button's visibility is decided in `render()`), the colour ratchet (the bubble green is now #15803d, 5.0 to 1) and `tests/css-colour-baseline.json` (support-widget.css 35 to 34 raw hex colours; the stylesheet now names its colours once as `--sw-*` variables and uses the spacing, radius and shadow tokens).

## Smart TV support for students, a reorganised Public page, What's new, changing who sees many links at once, and a fix for "Check all links"

Smart TV (student pages)

- The student pages now work on recent smart TVs (Samsung and LG from about 2020, Android TV, Google TV, Fire TV). The oldest browser they ship, Chromium 68, is the baseline. Static CSS and JavaScript are converted when they are served (`lib/legacy-assets.js`, `lib/legacy-css.js`; the files on disk do not change), `pages/js/tv-polyfills.js` loads first on student pages, and the styles fall back where a TV browser lacks a feature (flex `gap`, `:is()`, `inset` and similar).
- Remote control: arrows, OK and Back work on every student page (`pages/js/tv-dpad.js`). `pages/js/tv-keypad.js` adds an on-screen keypad, so a search can be typed with the remote; the dashboard, the library and the Public page all use it.
- The TV quick links (Dashboard, Library, Settings, Display & Theme, Support), Focus mode, Shortcuts and the announcements bell are now on the Public page too; it had none of them.
- Library: Copy link now works on a TV. It falls back to select-and-copy, and says "Copy failed" when nothing works, instead of staying silent.
- Checked in a browser that imitates an old TV and in a modern browser, at desktop and phone width. It was not run on a real TV set, so a real set may still show small differences.

Public page (`/account/public`)

- Rebuilt around what a student does there: a filter bar (university, category, sort, keyword) that applies when a menu changes (the Apply button stays), category shortcuts with counts, a summary line, and the links grouped by category with a "New" badge on links added in the last 14 days. Each link has Open, Pin, Copy link and Report (the same calls the library uses; Open clicks are counted). Files: `lib/public-resources.js`, `pages/js/public-page.js`, `pages/js/student-kit.js`, `pages/css/public-resources.css`, `pages/css/student-kit.css`.
- Fixed: the Open button had white text on the orange theme (contrast 2.1 to 1). It now uses the theme's own text colour.

Dashboard: What's new

- A shelf with the newest links this student may see, added in the last 30 days (at most six, hidden when there are none). It uses the date every link already has, so there is no new table (`lib/student-new-store.js`, `api/student.js`, `pages/js/dashboard.js`).
- The library's "new links since your last visit" banner and the Report button already existed and are unchanged; the Public page now offers the same Pin, Copy and Report.

Admin: change who sees many links at once (Resource links)

- Tick links, or choose "Select all N matching links" for everything the filters show (up to 2,000), then press "Change who sees them...". The choices: Move to other places (links set for the From places are set for the To places instead), Also show to more places, Stop showing to some places, and Replace who sees them (Everyone, Only admin, or chosen places). A place can be a university, a faculty, a department or a degree.
- Made for this case: links that were set for a department only, now that its degrees are set up. Filter by the department, select all, and move them From the department To the right degree. A link that is not set for the From place is left as it is, so links already set for a degree are not touched. A link set for a degree is shown only to students who have chosen that degree; the panel says so.
- One sentence says what will happen and is also the last question before anything is saved. The answer says how many links changed and why the others were left alone. All the changes of one press are saved together or not at all, students see the new audience at once, and the change is written to the audit log ("Link audiences changed in bulk").
- Files: `lib/resource-audience-change.js` (the rules), `lib/resource-audience-store.js` (the save), `lib/admin-links-bulk.js` and `lib/admin-links-bulk-action.js` (the panel and its request), `pages/js/admin-bulk-audience.js`; `lib/resource-admin-store.js` now builds the list's filter in one place (`buildResourceFilter`) that "select all matching" shares, so the two always agree.
- Fixed on phones: a long place name in the links list ran past the edge of the screen; it now wraps.

Fixed: "Check all links" refreshed in a loop

- After pressing the button the progress ran, the page refreshed, the progress ran again, and so on for ever. The answer to the button was the list itself, drawn as the answer to a form. When the check finished the page called `location.reload()`, the browser sent the form again, and that started the next check (and a new round of requests to every link).
- Now the button is answered with a redirect to the plain list (`lib/admin-link-check-notice.js`, `pages/team/admin/settings.jsx`). The note ("The link check is running...") travels as a fixed word in the address, so the page can be refreshed safely, and the list keeps the filters it had. When a check ends the page goes to the plain list instead of reloading, and one missed progress answer is retried before the page gives up. A check that was not really started (already running, nothing to check) is no longer written to the audit log as a start.

Other

- The floating Display settings and Support buttons are now a named region (`pages/js/site-preferences.js`), which removes an accessibility warning on every student page.
- New tests: `tests/legacy-assets.test.js`, `tests/public-page.test.js`, `tests/whats-new.test.js`, `tests/tv-search.test.js`, `tests/resource-audience-change.test.js`, `tests/admin-links-bulk.test.js`, `tests/admin-link-check-refresh.test.js`, `tests/display-controls-landmark.test.js`, and two that run on real databases, `tests/resource-audience-change.db.test.js` and `tests/student-new-store.db.test.js`. Three older tests were adjusted to the new pages (`admin-org-links-pages`, `resource-sort`, and `whats-new` now uses a fixed clock).
- Test status: `npm test` passes with the files' own line endings: 1560 tests, 1553 pass, 7 skipped, 0 fail. With real MariaDB 10.11 and PostgreSQL 16 servers (`ULLMS_TEST_SERVERS`, `ULLMS_TEST_DATABASE_URL`): 1609 tests, 1606 pass, 3 skipped (the browser accessibility checks, which need `E2E_BASE_URL`), 0 fail.
- Browser checks on both databases: a crawl of the admin and student areas with no console errors; the bulk change, "select all matching" and "Check all links" were driven in a real browser; an axe-core scan of the Resource links page (panel open), the Public page and the dashboard, in light and dark and at desktop and phone width, found no violations.

## Error sweep: top bar on Privacy and Terms, username rule, Developer pages, tests

- Fixed: the Privacy and Terms pages had no top bar or footer. `lib/legal-page.js` wrote the unexpanded top-bar and footer component tags into the page, and the page renderer only expands them in a page's own file, so browsers got two empty unknown elements. `legalPageHtml` and `renderLegalPage` now take `nav` and `footer`, and `pages/privacy.jsx` and `pages/terms.jsx` pass them in, the same way `pages/account.jsx` does for the Public page.
- Fixed: browsers rejected the username rule (`pattern`) on the sign-up form and the staff forms (console: "Pattern attribute value ... is not a valid regular expression", `v` flag). A `-` at the end of a character group is not valid there. Corrected in `lib/student-identity-admin.js`, `pages/team/admin/support-staff.jsx`, `pages/team/support/staff.jsx`, `pages/team/support/signup.jsx` and `component/signup.comp.jsx`. The component text is read as a template string twice, so it uses `(?:[A-Za-z0-9._]|-)` with no backslash.
- Fixed: when the Developer dashboard could not load, its error page crashed with `escapeHtml is not defined`. `pages/team/develop/dashboard.jsx` now imports it.
- Fixed: the Developer "choose your own details" page (first sign-in) asked for the menu badge counts, got a 403 and logged it in the browser console. `developerLayout` (`lib/developer-ui.js`) has a `pollCounts` option and `pages/team/develop/account.jsx` turns it off there.
- Tests: 7 tests failed only on checkouts with Windows (CRLF) line endings, because they match `\n` in source files. Their `read` helpers now normalise line endings; no source file was changed for this. Also corrected: stale expectations in `tests/support-chat-database.test.js` (waiting, active and unassigned counts) and `tests/postgres-degree-scope.test.js` (the schema now seeds starter "Bachelor of ..." courses), and a repeated key in a mock in `tests/representative.test.js`.
- New tests: `tests/browser-errors.test.js` (every static `pattern` attribute must compile with the browser's `v` flag, the sign-up username rule, the Developer error page, badge polling) and one test in `tests/legal-pages.test.js` (Privacy and Terms render the top bar and the footer).
- Test status: `npm test` passes with the files' own line endings (a mix of CRLF and LF): 1427 tests, 1422 pass, 5 skipped, 0 fail. With real MariaDB 10.11 and PostgreSQL 16 servers (`ULLMS_TEST_SERVERS`, `ULLMS_TEST_DATABASE_URL`): 1474 tests, 1471 pass, 3 skipped, 0 fail. A browser crawl (desktop and phone width) of the visitor, student, representative, support, admin and Developer areas, about 170 pages, on both databases ends with no console errors.

## Add Resource: audience first

- Step order is now Audience, Scope, Link details, Review. Scope stays locked until an audience is chosen.
- Period names and counts also follow a chosen university or faculty; a period that no longer exists is reset with a notice.
- Bulk Import follows the same order: audience, default scope, file.
- Choosing a faculty now updates the period names (the faculty id was missing from the department list).
- New student Public page (`/account/public`) with university, category and keyword filters.
- Fixed: the Public page had no top bar or footer. Removed the cross-page fade, which logged "Transition was aborted" errors.
- Fixed: opening a link's details in the student library threw `resourceButtonStyle is not defined`.
- Fixed: a fresh PostgreSQL install from `002-schema.sql` stopped at a missing `study_year` column.
- Fixed: database setup on MariaDB stopped with a syntax error (`DROP CHECK`). `DROP CONSTRAINT` is used now; on MySQL it needs 8.0.19 or newer.

## v2.6 - the old-name seed files are gone

- **Removed (stale copies):** three old-name files (a degree seed list, its SQL builder in `lib/`, and the script that ran it) were older copies of `lib/starter-degree-seed.js`, `lib/starter-degree-seed-sql.js` and `scripts/build-starter-seed-sql.js`, which the app already used. The matching old-name test was a copy of `tests/degree-names-and-starter-seed.test.js` (same 11 test names) and went with them.
- **Renamed:** the old-name BST resources import in `supabase/` is now `supabase/bst_resources_import.sql`. It also looked for the home university with the old column name, which the database renamed to `is_home`, so it would have failed on a current database; it now uses `is_home`. Its temporary table names and wording are neutral.
- **Test status:** with LF line endings `npm run check` passes all 3 steps (1415 tests pass, 4 skipped, 0 fail). With CRLF line endings 7 tests that match `\n` in source files still fail; that is the line-ending issue described in v2.5.1, not a code problem.

## v2.5.1 - file-size limit and line endings

- **`lib/platform-schema.js` (806 lines) is back under the 800-line limit:** the degree-plan columns (award, study mode, periods per year, term label, the student's own degree) moved unchanged into `lib/platform-schema-degrees.js`, called in the same place. Schema version stays `platform-schema-v38`. This fixes the two file-size tests that v2.1 started failing.
- **Line endings:** the files edited since v2.3 keep the line endings they had (Windows CRLF), so `git diff` shows only the real changes. Note: many tests in this project use `\n` in their patterns, so they only pass on a checkout with LF line endings (for example Git's default `core.autocrlf=false`, or `.gitattributes` with `* text=auto eol=lf`). With LF endings 1425 of 1426 tests pass here.
- **Brand check:** at the time of this version one test (the brand-spelling check) still failed because of four files that kept the old name; v2.6 below fixes it.

## v2.5 - "study period" in the admin pages that are not about one degree

- **Students CSV import (`lib/student-import.js`, `pages/team/admin/student-import.jsx`) and Settings (`pages/team/admin/settings.jsx`):** messages that still said "semester" now say "study period" (these pages cover students of every degree, so no single label fits). The CSV column name `semester` still works as before.
- **Tests:** two assertions in `tests/student-import.test.js` follow the new wording.
- **Not changed:** `lib/site-content.js` marketing text (it is registered for translation; changing the English would drop the Sinhala), and the old-name seed files (fixed in v2.6).
- **Test status:** the same 11 test files fail in this sandbox as in v2.3 and v2.4; no new failure.

## v2.4 - a study year follows the degree's own period count

- **Whole-year resources (`lib/study-period.js`, `pages/account.jsx`, `pages/js/library.js`):** a resource added for "Year 2" used to be shown from period 3 and 4 only, because a year was always two periods. A year now has the number of periods the student's degree has (three for a Trimester degree, four for Quarter, one for Year / Level). `yearOfSemester`, `semestersOfYear`, `periodsForStudent` and `isVisibleInPeriod` take an optional `periodsPerYear` (default 2, so older callers and data behave as before); `periodsPerYearOf(profile)` reads it from the chosen degree or from the "Other / Custom Degree" the student described. The library page passes it to the browser script as `data-periods-per-year`.
- **Admin Resource links (`lib/admin-links-page.js`):** the whole-year label now reads "Year 2 (every trimester of that year)" instead of a wrong "semesters 3-4" range.
- **Admin Students edit panel (`pages/team/admin/users.jsx`, `pages/js/admin-shell.js`, `lib/user-admin-store.js`):** the "Current study period" menu shows the opened student's own names ("Trimester 1 ... Trimester 9") and hides periods their degree does not have. The list query now also returns the degree's `duration_years` and `semesters_per_year`.
- **My shelf (`pages/js/library.js`):** the small "subject - category - period" line is written as separate pieces, so the Sinhala translator can translate the category name and the period name (v2.3 left this line untranslated).
- **Custom degree stored as JSON text:** `maxStudentSemesterCount` now also reads it (v2.2 fixed the same for the term name).
- **Tests:** `tests/term-structure-v24.test.js` added (4 tests). One older assertion changed: `[...].map(semestersOfYear)` became an arrow function, because `.map` would pass the index as the new second argument.
- **Not changed:** other languages; `lib/site-content.js` marketing text and the older announcement / import messages that still say "semester" in a sentence; the old brand-spelling names in the legacy seed files (fixed in v2.6).
- **Test status:** 11 test files fail in this sandbox both before and after this version (brand spelling in the legacy seed files, seed and schema comparisons, an 806-line `lib/platform-schema.js`, and others). No new failure. No live browser or database run.

## v2.3 - Sinhala for the academic term names

- **Built-in Sinhala (`lib/site-phrases-si.js`, `api/public.js`):** the nine period words (Semester, Sem, Trimester, Quarter, Term, Year, Session, Block, Period) and the texts built from them have a Sinhala starting point. `/api/translations` sends them for `si` first; a translation an admin saved in Admin -> Translator always replaces them. English and other languages get nothing extra.
- **Page translator (`pages/js/site-translator.js`):** `Trimester 3`, `Sem 2` and `Quarter 12` are translated from the word and the number. A sentence with a period word (`Your Trimester 3 library`, `Current quarter`, `Only trimesters with material`) is looked up with the word masked as `{period}` or `{term}` and the translated word is put back. A custom name such as `Phase 2` is translated when the admin translated `Phase`. Texts with no matching template stay as they were.
- **Sign-up and settings (`pages/js/organization-selector.js`, `pages/account.jsx`):** the live preview ("Your library will include: ...") is written as separate text pieces so each piece can be translated. The Pre-academic option is rewritten whole when the degree changes (the old pattern replace could not match once the option was translated). The settings page says `Current trimester` and `Trimester 1` for a trimester degree instead of always `semester`.
- **Translator list (`lib/translation-store.js`, `pages/team/admin/translator.jsx`):** the new phrases are registered in `lib/site-phrases.js`. A database prepared by v2.1 / v2.2 skipped that list, so the admin Translator page adds the missing phrases once per process (`addBuiltInPhrases`, existing rows untouched). No schema change; the schema stays `platform-schema-v38`.
- **Tests:** `tests/term-structure-v23.test.js` added (10 tests). Two older assertions updated: the translation API now also returns the built-in Sinhala, and the translation store has ten public functions instead of nine.
- **Not changed:** other languages (only Sinhala has built-in text); admin and team pages, which stay in English; category names in the small `subject - category - period` line of a resource.

## v2.2 - academic term names reach the remaining pages

- **Representative form (`component/rep-ui.js`, `pages/team/representative/page.jsx`, `api/representative.js`, `lib/representative-form.js`):** the period menu and the words around it use the degree's term label and period count (`representativeTermScope`), so a Trimester degree offers Trimester 1-9 instead of Semester 1-8. The server accepts up to the degree's last period; without a degree the old limit of eight stays. The "My submissions" list uses the same label.
- **Admin Students list (`pages/team/admin/users.jsx`, `lib/user-admin-store.js`):** each student's period is shown with their own degree's label; the column, edit panel and bulk action say "study period". Bulk and edit messages now allow 1 to 24 (they said 16).
- **Students CSV import (`lib/student-import.js`, `lib/student-import-store.js`, `lib/admin-student-import-page.js`):** the column may be called `period`, `term`, `trimester`, `quarter`, `year`, `level`, `session`, `block` or `module` as well as `semester`; previews and problems use the student's label.
- **Announcements and Resource links (`pages/team/admin/announcements.jsx`, `lib/admin-links-page.js`, `lib/term-structure.js`):** `siteTermLabel` gives the shared label of all active degrees, or `Period` when they differ.
- **Helpers:** `termWord`, `termTitle`, `siteTermLabel`; `termLabelOfProfile` also reads a degree description that arrives as JSON text.
- **Tests:** `tests/term-structure-v22.test.js` added; two older assertions updated for the new wording. The sandbox has no `pg` package, so 107 test files fail to load both before and after these changes (nothing new fails); run `npm ci && npm test` to see the full result.
- **Not changed:** Sinhala translations of the new text; the legacy two-semesters-per-year "Year n" filter in the link list.

## Friendlier Admin resource creation and file import

- **Add one link:** added quick links to each setup step, live completion status, clearer study-period choices, and a live student-card preview of the title, category, period, batch, audience and HTTPS link label.
- **Import a file:** added keyboard-accessible file selection with drag-and-drop, file type and size guidance, CSV header/row checks, HTTPS warnings, and direct access to the CSV template. XLSX uploads remain supported and are checked by the server.
- Existing permissions, endpoints and server-side validation are unchanged. Focused UI/CSS tests pass; live browser and CSV/XLSX upload verification are pending.

## Admin support-request triage, detail actions, and related UI polish (HND-01..14)

- **Support-request list (`pages/team/admin/handoffs.jsx`, `lib/handoff-view.js`):** adds open/answered/all summaries, bounded-count labels, search across request and student details, source/category filters, oldest-wait sorting, and fresh/warning/overdue indicators.
- **Request detail and actions (`pages/team/admin/handoffs.jsx`, `pages/js/admin-handoffs.js`):** shows the message thread, request facts, previous/next navigation, student shortcuts, saved replies, character counts, and keyboard submit. Internal notes stay private; final answers go to student chat; closing without a reply sends nothing; answered requests can be reopened.
- **Backend and export:** SQL and MongoDB backends reopen requests while handling uniqueness conflicts cleanly. Filtered CSV export is audited and formula-safe.
- **Related Admin UI:** Support-team CSV export now uses named row fields; support staff, chat control, and system pages use consistent headers, summary cards, and token-based styling.
- **Tests:** focused handoff, support, support-staff, and admin-accessibility checks pass. Live database and authenticated-browser checks remain pending; the full test suite still reports an existing brand-spelling failure in legacy seed/import files.

## Degree/period resource scoping (DEG-06..15, UX-01/04/05/06/09) and Admin & Developer control suite (CTL-02..10, UXD-10, schema v36 / support-schema-v3)

- **Admin timed system pause (`CTL-03`, `pages/team/admin/system.jsx`, `lib/maintenance-gate.js`, `lib/permissions.js`):** Admins can pause ULLMS with a duration and message (guarded by `admin.system.control`); public and student routes return `503` with `Retry-After: 60`, while `/status`, `/team/*`, and `/api/cron/*` stay accessible and traffic auto-resumes when the timer expires.
- **Native Admin support escalations & support staff management (`CTL-06`, `CTL-07`, `pages/team/admin/handoffs.jsx`, `pages/team/admin/support-staff.jsx`):** Escalation threads and support agent lifecycle (approve, timed/permanent block, unblock, soft remove, reset, typed-confirmation erase, CSV export, and bulk erase of removed accounts) live directly inside the Admin panel.
- **People lifecycle & per-student chat blocks (`CTL-02`, `CTL-04`, `CTL-05`, `lib/people-state.js`, `lib/support-chat-block-store.js`, `pages/team/admin/chat-control.jsx`, `pages/team/admin/users.jsx`, `pages/team/admin/representatives.jsx`):** Unified timed/permanent block, unblock, soft remove, reset, typed-confirmation erase, session revocation, and per-student support chat blocking (`403` guard in `api/support.js` & `pages/js/support-widget.js`).
- **Shared 5-action list toolbar, CSV templates & calm Developer UI (`CTL-08`, `CTL-09`, `CTL-10`, `UXD-10`, `lib/list-toolbar.js`, `pages/team/develop/security.jsx`, `lib/developer-ui.js`, `pages/css/admin-calm.css`):** Added `listActionBar`, `?template=csv` / `?export=csv` downloads, download-before-delete-all links, Developer bulk throttle clear (`clear-all-throttles`), and extended `admin-calm.css` across Developer UI and staff sign-in.
- **Degree period columns, visibility modes & Student Start-here strip (`DEG-06..15`, `UX-01/04/05/06/09`, `lib/resource-scope.js`, `lib/resource-store.js`, `lib/admin-links-page.js`, `pages/team/admin/submit.jsx`, `pages/team/admin/settings.jsx`, `pages/js/library.js`, `component/rep-ui.js`):** Added `study_year`, nullable `semester`, `admin_only` (Only admin), `semester_wise` categories, university/faculty/department/course/admin visibility pickers, period/scope filters, Admin *Today* missing handbook/timetable summary, representative handbook/timetable submissions & access guards, and student library *Start here* + *This semester* / *This year* / *Whole degree programme* sections.
- **Schema `platform-schema-v36` & `support-schema-v3`:** Updated `lib/platform-schema.js`, `lib/support-schema.js`, `supabase/schema.sql`, `database/install/postgres/002-schema.sql`, `database/install/mysql/002-schema.sql`, and `database/install/mysql/003-seed-data.sql` (live Postgres & MySQL dual-run pending).

---

## Admin dashboard clarity (UX-07), developer degree overview (UX-11), CSV picture column (S-08), and Smart TV / mobile UI polish

- **Admin dashboard (`pages/team/admin/dashboard.jsx`, `pages/css/admin-calm.css`):** Overview now leads with one 4-card action row (Campus verification, Representative access requests, Videos awaiting review, Unread representative messages), while detailed student/representative totals, charts & popular resources, and portal structure fold cleanly inside `<details class="admin-fold">`.
- **Developer & admin degree counts (`lib/admin-dashboard-store.js`, `pages/team/develop/dashboard.jsx`):** active `degree_count` is computed per department and shown in a **Departments & degree courses** table in the Developer Control Center as well as the Admin department breakdown.
- **CSV / Excel bulk import picture column (`server.js`, `pages/team/admin/submit.jsx`):** accepts optional `picture` (`subject_image_url` / `image`) column validated with `readSubjectImage` and applied to imported subjects.
- **Student UI fixes & full-site Smart TV / D-pad support (`pages/js/tv-dpad.js`, `pages/js/portal-menu.js`, `pages/js/library.js`, `pages/css/student-responsive.css`, `pages/css/account.css`, `pages/css/theme.css`):** fixed top bar/bell/hero overlap, mobile `dash-overview-grid` 2-col cramping, mobile quick-action wrapping, stable menu category order, horizontal TV category strip, card action D-pad stepping and focus retention, Smart TV auto-detection (`TV_UA` + `(hover: none) and (pointer: none)`), and global D-pad navigation with TV `<select>` option picker modal across public, sign-in, sign-up, and student portal pages.

---

## Student UI multi-device polish (Mobile, Desktop, Smart TV) and quick study features

- **Multi-device layout (`pages/css/student-responsive.css`, `pages/account.jsx`):** token-only stylesheet (0 raw hex colours, 2.69 KB gzip; total student CSS stays ~30.8–31.3 KB gzip under the 40 KB budget).
  - **Mobile (≤ 700 px):** horizontal swipeable scroll-snap semester pill strip, ≥ 44 px touch targets on resource buttons/chips/tabs, floating corner clearance, zero horizontal overflow.
  - **Desktop:** refined elevated cards, quick action bar below the hero, and clickable semester bars on the dashboard.
  - **Smart TV / Large displays (≥ 1600 px & ≥ 2100 px):** overscan-safe 1680–1920 px wide canvas, 3–4 column grids, scaled typography/controls, and prominent 4 px `:focus-visible` D-pad focus rings.
- **TV / Focus cinema mode & keyboard/TV shortcuts (`pages/js/portal-menu.js`):** top utility buttons for **TV / Focus view** (`F` key, hides sidebar for full-screen viewing, saved in `sessionStorage`) and **Keyboard & TV shortcuts** (`?` key), `/` quick search focus, and `ArrowUp`/`ArrowDown` sidebar menu navigation.
- **Dashboard & Library features (`pages/js/dashboard.js`, `pages/js/library.js`, `lib/site-phrases.js`):** clickable semester bars jumping to `/account/learn`, quick action bar, dynamic **platform filter chips** (`All types`, `YouTube`, `Google Drive`, `Telegram`, `WhatsApp`, `Other`), one-tap **Copy** link button on cards and in the Details drawer with `"✓ Copied"` feedback, and `ArrowLeft`/`ArrowRight`/`Home`/`End` navigation across semester tabs.
- Tests: `tests/student-responsive-and-features.test.js` (7 tests).

---

## Student portal: subject pictures, dashboard search, continue where you left off, quieter menu, phone menu fold (schema v35)

- **Phone:** the student menu folds into one "Menu" button up to 700 px (`pages/css/portal-menu.css`, `pages/js/portal-menu.js`); the markup keeps it open, so without the script nothing changes.
- **Menu:** library sections with nothing in the chosen period go last and look quiet, like on the dashboard (`/api/student/portal` now sends `periods` per section; the learning page tells the menu when the period changes).
- **Dashboard:** a search box that opens the learning library with the words typed in (it shows the first section with a match and lists the other sections that match); a "Continue where you left off" panel with the last three resources the student opened (from the existing `portal_resource_clicks` rows, no new table); a switch "Only semesters with material" above the bars.
- **Subject cards** have a picture: a sample picture or a secure https address chosen by an admin in the Link details drawer or the Add learning resources form (applies to every link of the subject), else the default picture. Sample SVGs are in `public/subject-images/`.
- **Schema `platform-schema-v35`:** `portal_resources.subject_image_url` and the index `portal_resource_clicks_user_date`; changed in `lib/platform-schema.js`, both PostgreSQL install files and the MySQL files (the MySQL file was edited by hand, see `plan.md` Version 98).
- Tests: `tests/student-menu-dashboard-s09-s13.test.js` (12), `tests/subject-picture-and-recent.test.js` (14); seven tests now pin schema v35. Not seen in a real browser (S-14 is still open).

## Footer link to the team page; calmer student dashboard

- The footer now links to `/team` (after Status). "Team" is in the translator phrase list.
- Student dashboard (`pages/css/dashboard-calm.css`, `pages/js/dashboard.js`, `pages/js/portal-menu.js`): the four numbers sit 2 x 2 beside the profile card; "Profile complete" has a meter and links to the settings; library sections with material come first and empty ones are dashed and say "Nothing added yet"; the main Pin Board is one card and shows only when something is pinned; semesters with no subjects step back; the avatar and current-semester bar follow every tone; placeholders while loading.
- Tests: `tests/student-dashboard-polish.test.js` (12). Not seen in a real browser (none was available when this was built).

## Run-time built SQL (filters, search, sort, paging) checked on all three engines

- New real-server test (`tests/real-database.test.js`): every filter, search, sort and paging combination of the admin Students, Resources, Translator, Security events, Announcements, Categories, Recycle bin, workspace messages and representative submissions lists runs on MariaDB, MySQL 8 and PostgreSQL.
- **Found and fixed on PostgreSQL itself:** the Translator page's source-text search (no translation filter) sent the language as a parameter the SQL never used, which PostgreSQL refuses ("could not determine data type of parameter $1"). `lib/translation-store.js` now sends the language only when a translated-text condition uses it.

## Checked every page and every SQL text on MySQL / MariaDB: fixes

How it was checked: a crawler opened ~250 URLs as visitor, student, representative, admin and developer on MariaDB 10.11, MySQL 8.0 and PostgreSQL 16 and compared the answers; a sweep ran all ~360 SQL texts found in the source through the MySQL path (rolled back) and listed every syntax-class failure.

- **Link reports page crashed on MySQL / MariaDB** (`JSONB_AGG(... ORDER BY ...)` had no translation). The translator now turns `JSONB_AGG(JSONB_BUILD_OBJECT(...) ORDER BY ...)` into an ordered JSON list (any other `JSONB_AGG` value is refused loudly). The "where it is set" labels moved to a second query for the listed links, because MariaDB refuses a sub-query that refers to the outer row inside a derived table.
- **Developer table export, Developer backup and the nightly scheduled backup failed on MySQL / MariaDB** (the result had no `fields`, which the export reads the column names from). MySQL results now carry `fields: [{ name }]` like the `pg` driver.
- **Phones: whole-page sideways scrolling** on every page with a scrolling table that has a screen-reader-only header cell (support bot, inbox, staff, developer security ...): the hidden text escaped the scroll box. `[class*="table-wrap"]` is now `position: relative` (`pages/css/admin-a11y.css`).
- **Headings:** Profile and settings, Forgot password and the Admin x Developer team room had no level-1 heading; they now have `role="heading" aria-level="1"` (styling unchanged).
- **Phones:** the small stand-alone links ("Forgot password?", "Back to ...") get a 44 px touch area (`pages/css/global.css`).
- Tests: three new real-server tests (`tests/real-database.test.js`: the table export, the link-report list), one translator unit test, the link-report fake-pool test updated for the two queries. MariaDB, MySQL 8 and PostgreSQL pass them.
- Not covered: about 46 SQL texts are built from pieces at run time (filters, paging); only those the crawler reached were run. Fonts from Google Fonts could not be loaded in the check environment, so font rendering was not judged.

## Security: no fixed fallback for the hash secret

- `lib/security.js`: when `SECURITY_HASH_SECRET` is not set and there is nothing private to derive one from (the built-in local MySQL, no admin password, no developer token), the old fallback was a fixed text anyone could compute. That server process now uses a random secret instead (rate-limit and similar hashes restart with the process). With any private value set (database connection, `ADMIN_PASSWORD`, `DEV_VERIFY_TOKEN`) nothing changes, so hosted sites keep the same hashes. Test in `tests/db-env.test.js`.

## Friendly page when the database has no tables (development)

- `lib/maintenance-gate.js`: when the availability check fails with `PORTAL_DATABASE_NOT_READY` or `PORTAL_DATABASE_NOT_CONFIGURED`, a development server (not production, not Vercel) shows a plain "The database is not ready yet. Run npm run setup:db" page (`lib/error-pages.js`, kind `setup`) and `{ code: 'API_DATABASE_NOT_READY' }` for API calls. A hosted site keeps the general "cannot reach our data" page. Checked for real on an empty MariaDB database; test in `tests/maintenance-gate-and-ci.test.js`.

## Plug and play on your own computer; nightly jobs without Vercel

- **`lib/auto-setup.js`:** at server start (development only, never in production or on Vercel) a database without `portal_users` gets the engine's install files, the same as `npm run setup:db`. It drops nothing, never throws (a failure is logged and the pages explain), and `DB_AUTO_SETUP=off` / `on` overrides. With XAMPP: start MySQL, `npm ci`, `npm run dev`.
- **`lib/scheduler.js`:** outside Vercel the backup (02:00 UTC) and clean-up (03:30 UTC) run inside the server once a day, in the hour after their time. `api/cron.js` now exposes `runScheduledBackup` / `runScheduledMaintenance`, shared by the Vercel routes and the scheduler. `SCHEDULER=off` stops it. New settings in `.env.example`, `ullms.conf.example` (`auto_setup`, `scheduler`).
- **Developer SQL console on MySQL / MariaDB:** the text is run as written (MySQL, never translated) in a `START TRANSACTION READ ONLY` on its own connection with the server's time limit (`max_execution_time` on MySQL 8, `max_statement_time` on MariaDB); code suggestions read `information_schema` for the current database and leave out the login tables and the hidden `uq_*` helper columns. The PostgreSQL path is unchanged. `/*! ... */` executable comments and `SLEEP`, `BENCHMARK`, `LOAD_FILE`, `GET_LOCK` ... are refused on every engine.
- Tests: `tests/auto-setup-and-scheduler.test.js` (unit, fake database); a console test in `tests/real-database.test.js` (real servers: MariaDB 10.11, MySQL 8.0, PostgreSQL 16 all passed). A real start of `server.js` on an empty MariaDB database built 49 tables and answered 200.

## A database module with MySQL / MariaDB and PostgreSQL; the support chat in the main database

- **New `database/` module** (in-process, one Node process, plain `pg` and `mysql2`; see `database/README.md`): engine choice, settings, pools, named connections, the PostgreSQL to MySQL translator, error mapping, install helpers. `lib/portal-store.js` keeps its `getPool` seam, so no store file changed its calls.
- **Engines:** `DB_ENGINE=mysql|mariadb|postgres`. An explicit `DB_ENGINE` wins; MySQL ignores an old Supabase / PostgreSQL URL; without `DB_ENGINE` the URL protocol decides; `SUPABASE_*` stays PostgreSQL. **A fresh development install with nothing set uses local MySQL** (`127.0.0.1:3306`, `root`, empty password, database `ullms`). In production nothing is assumed.
- **MySQL / MariaDB path:** a tokenizer-based translator (cached, never regular expressions) with `RETURNING` emulation, `INSERT IGNORE` / `ON DUPLICATE KEY`, advisory locks through `GET_LOCK`, hidden generated columns for partial / functional unique indexes, UTC, `utf8mb4_unicode_ci`, READ COMMITTED, error codes mapped to the PostgreSQL ones (1062 to 23505, 1451 / 1452 to 23503) and a few hand-written queries (`/*mysql:name*/`, `lib/mysql-queries.js`). A statement it cannot translate faithfully throws `UnsupportedSqlError` instead of running something different. The PostgreSQL path is the plain `pg` pool as before.
- **Named connections:** `DB_CONNECTIONS=a,b` with `DB_<NAME>_URL` or `HOST / PORT / USER / PASSWORD / NAME / ENGINE / SSL`; each has its own pool and may use another engine. A named connection never falls back to the main or the local default (fixed in `database/config/settings.js`).
- **Support chat in the main database:** new `lib/support-chat-database.js` (same 36 functions as the MongoDB backend), `lib/support-chat-mongo.js` (the old code, moved), `lib/support-chat-rules.js` (shared rules), `lib/support-chat-sql.js` (8 tables), `lib/support-chat-seed.js`, `lib/support-chat-config.js`. `SUPPORT_CHAT_DB=mongodb|database` (automatic: MongoDB when its URL is set, else the main database), `SUPPORT_CHAT_CONNECTION` picks a named connection. PostgreSQL creates the chat tables itself (marker `support-chat-schema-v1`); MySQL needs `npm run setup:db` first and says so (`PORTAL_DATABASE_NOT_READY`). `lib/support-store.js` shrank to the staff accounts and settings plus the chosen backend. Health, Developer > System, Admin > Storage and the retention job report the real chat store.
- **Install files:** `database/install/mysql/` and `database/install/postgres/` (`001-create-database.sql`, `002-schema.sql`, `003-seed-data.sql`), importable in phpMyAdmin. `npm run setup:db` builds the engine's tables in an empty database, never drops anything, and can be repeated; `-- check` and `-- describe` show the server and the settings. `supabase/schema.sql` is the same text as the PostgreSQL schema. `scripts/build-mysql-schema.js` regenerates the MySQL files (49 tables). Schema version stays `platform-schema-v34`.
- **Tests:** new `tests/database-module.test.js`, `tests/database-dialect.test.js`, `tests/mysql-queries.test.js`, `tests/support-chat-database.test.js`, `tests/support-chat-config.test.js`, `tests/install-files.test.js`. Unit tests (no server) and real-server tests are separate: the real ones run only when `ULLMS_TEST_SERVERS` lists servers and are skipped otherwise. Run on MariaDB 10.11.14, MySQL 8.0.46 and PostgreSQL 16.15 they all passed, including the chat tests. The MongoDB chat backend was **not** run against a real MongoDB (`tests/support-mongo.test.js` stays skipped).
- **Docs:** README, ARCHITECTURE, RUNBOOK (XAMPP / WAMP and VPS steps, backups), DATABASE-INDEPENDENCE-REPORT, `.env.example`, `ullms.conf.example`, `database/README.md`.
- **Known limits:** older MySQL / MariaDB versions than the three above were not tried; `make_interval` with more than one unit is not translated (it fails loudly on MySQL); the developer SQL console runs the text as written, so PostgreSQL-catalog example queries do not work on MySQL.

## Settings file `ullms.conf` and a database on your own computer (VPS)

- **`ullms.conf`** (INI style) is a new settings file: `[database]`, `[support_chat]`, `[cache]`, `[admin]`, `[developer]`, `[mail]`, `[site]`. Any environment name (`SMTP_HOST = ...`) also works in any section. Found as `ULLMS_CONF`, then next to `server.js`, then `/etc/ullms/ullms.conf`. Order of strength: real environment variables > `ullms.conf` > `.env.local` > `.env`; a `.env` keeps working unchanged. Passwords may contain `#`; a certificate sits between `"""` lines. The log shows names and line numbers only, never a value, and warns when the file is readable by everybody. `ullms.conf` is in `.gitignore`; `ullms.conf.example` is the template.
- **`npm run conf:from-env`** writes `ullms.conf` from an existing `.env` (refuses to replace a file without `--force`, file mode 600). Old Supabase names become the neutral ones, `SUPABASE_URL / HOST / ANON_KEY` (never used) are left out, and a plan written as a number (`SUPABASE_PLAN=500`) becomes `plan = custom`, `limit_mb = 500`.
- **A database on this computer / VPS by its parts:** `DB_HOST`, `DB_PORT` (5432), `DB_USER`, `DB_PASSWORD`, `DB_NAME` instead of `DATABASE_URL` (the URL wins when both are set; the config check says so). A database on `localhost`, `127.x.x.x`, `::1` or a socket folder is connected **without TLS, also in production** (`DB_SSL=on` forces TLS); another computer always gets a verified TLS connection (`DB_SSL=off` is honoured only outside production). `npm run setup:db` and the settings list understand the parts too.
- `DB_ENGINE` is read (`postgres`; `mysql` gives a clear warning, it is not available yet). `DB_PLAN` may be a bare number (a custom limit in MB).
- Runbook section 2a: the VPS steps. New tests: `tests/conf-file.test.js` (14) and 6 more in `tests/db-env.test.js`.

## Database settings: neutral names (any PostgreSQL)

- The database is now set with **`DATABASE_URL`**. New neutral names: `DB_CA_CERT`, `DB_CA_CERT_FILE`, `DB_PLAN`, `DB_LIMIT_MB`. **Every older name still works** (`SUPABASE_DB_CONNECTION_STRING`, `SUPABASE_DB_URL`, `SUPABASE_DB_CA_CERT(_FILE)`, `SUPABASE_PLAN`, `SUPABASE_DB_LIMIT_MB`), so a running site needs **no change**. If both a neutral and an older name are set, the neutral one wins.
- New `lib/db-env.js` is the only file that reads these names (`portal-store`, `config`, `health`, `security`, `developer-ui` use it). The settings list (`envReport`) and Developer > System count an older name as the neutral setting being set.
- The words changed from "Supabase" to "PostgreSQL" in the error text, the two "setup needed" pages (and their translator phrases), Developer > Database / System / SQL console, Admin > Data & storage and the support backup note. Supabase-only hints (own CA certificate, pooler port 5432 on Vercel) are still shown, but only when the connection string points at a Supabase host. The privacy text still names the real hosting provider on purpose.
- `database/install/postgres/002-schema.sql` is the same text as `supabase/schema.sql` (`node scripts/build-starter-seed-sql.js` writes both; a test checks they match). `vercel.json` ships both folders. `.env.example` lists the neutral names (older names only in a comment; the unused `SUPABASE_URL/HOST/ANON_KEY` lines are gone).
- **New `npm run setup:db`** (`scripts/setup-database.js`): builds the tables in an EMPTY database from `database/install/postgres/002-schema.sql` without `psql`; safe to run again. **A local PostgreSQL works** (`DATABASE_URL=postgres://...@127.0.0.1:5432/NAME`, `DB_SSL=off`). Checked on a brand-new local database: schema, then the app, every page answered 200. Correction of the report: the app does **not** build the very first tables by itself (an empty database answers 503); the schema step is needed once.
- No table, column or data was touched. One rare side effect: with **both** names set to different strings the neutral one is now used (and the fallback hash secret, used only when `SECURITY_HASH_SECRET` is empty, is derived from it).
- Tests: new `tests/db-env.test.js` (10 tests); `tests/site-content.test.js` now checks the neutral and the older CA names. Docs: README, ARCHITECTURE, RUNBOOK and the report updated.

## Students: Import CSV (update the semester of existing students)

- **Admin > Students > Import CSV** (new tab). It moves students that **already have an account** to their new semester together (the term roll-over). It never creates an account and never changes a password, e-mail, department or degree.
- The file needs a **username** (or **index_number**) column and a **semester** column: 1 to 8, `Sem 3`, `Semester 3` or `Pre-acd`. COM is refused (it is not a student's semester). The file from **Export CSV** works as it is: change the semester cells and upload it. A chosen file is read in the browser into the text box; the text can also be pasted.
- Two steps: **Check the file** shows what it would do (how many will change, how many are already correct, the first 100 changes as *Sem 2 -> Sem 5*, and every row that cannot be used with its **line number**: unknown student, an index number shared by two students, a semester above the student's degree length, a student named twice) and writes nothing. **Update N students** (asks to confirm) reads the same text again against the database as it is then, changes only `current_semester` in one statement, and writes *Students semesters updated from CSV* to the audit log. At most 5,000 rows.
- Needs the same permission as the Students page. This one path accepts a larger form body (3 MB); every other form stays at 100 KB.
- New: `lib/student-import.js`, `lib/student-import-store.js`, `lib/admin-student-import-page.js`, `pages/team/admin/student-import.jsx`, `pages/js/student-import.js` (route `/team/admin/student-import`). Changed: `lib/admin-sections.js`, `lib/admin-audit.js`, `lib/portal-store.js`, `server.js`, `pages/css/admin-modern.css`. Tests: `tests/student-import.test.js` (12). Chromium end to end on the real database (desktop and 390 px): file chosen -> check -> database unchanged -> update -> audit row; the export file read back changes nothing; a file without the columns is explained; a signed-out request cannot apply.
- Also fixed: the error pages of **Reports** and the new import page now pass `adminErrorPage` its options object (the Reports page passed a bare string, so its message would not have shown).
- Department and degree are **not** part of the import (one student at a time, with the department rules of the student settings).

## Back button on student pages (back/forward cache, student role first)

- The **learning page** and the **dashboard** (`/account/learn`, `/account/dashboard`) now send `Cache-Control: private, no-cache` instead of `no-store`, so the browser may keep them for the Back / Forward buttons (fast, no reload). The pages are frames without personal data; the data comes from the student APIs, which stay `no-store`. Settings, verification, password reset, appeal and every staff page stay `no-store`.
- When the browser brings such a page back, `pages/js/portal-menu.js` **hides it, asks the new `GET /api/student/session` once, and shows it only if the student is still signed in**. If the session ended (sign-out on a shared computer) the page goes to sign-in and the old content is never shown; on a network or server error the page reloads instead of showing the old one.
- New: `GET /api/student/session` (`api/student.js`, listed in `api/registry.js`). Changed: `pages/account.jsx` (two header lines), `pages/js/portal-menu.js`. Tests: `tests/student-back-cache.test.js` (4). Chromium with its back/forward cache switched on: signed in, Back restores the same page (`persisted`, JS state kept) and shows it after the check; signed out (cookies cleared), Back ends on sign-in.
- The same rule for the other roles (representative, support, admin, developer) is **not** done: each needs its own check. BUG-31 stays open for them.
- **COM** is documented as what it is for: content that cannot be split by semester (handbook, things about the whole degree). Its audience is chosen like any other resource, so nothing changed in code (comment in `lib/library-period.js` only).

## Resource links: Sort by

- **Admin > Resource links** has a **Sort by** box next to Category: *Category and semester* (the order it always had, still the default), *Subject A to Z*, *Newest added*, *Oldest added* and *Problems first* (links the check found broken, then links with the most open student reports).
- The order is kept by the status chips, the paging and the save forms of the edit panel. It is chosen from a fixed list, so a wrong word in the address falls back to the default and nothing from the address reaches the database query. Every order ends with the link number, so no page repeats or skips a link. A sort alone is not a filter: **Clear** does not appear for it.
- New: `lib/resource-sort.js`. Changed: `lib/resource-admin-store.js`, `lib/admin-links-page.js`, `pages/team/admin/settings.jsx`. Tests: `tests/resource-sort.test.js` (5). Chromium end to end on the real database (desktop and 390 px): each order checked against the data, the box keeps its choice, the status chip keeps the sort, a wrong word is the default. (The check found one real fault before this went out: in a descending order the links never checked sort first, so *Problems first* now treats them as "not broken".)

## Students: Export CSV

- **Admin > Students** has an **Export CSV** button next to Search. It downloads every student that matches the search, group, university and department the admin is looking at (not only the page on screen), up to 10,000 rows, as `students-YYYY-MM-DD.csv`.
- Columns: username, index number, university e-mail, university, faculty, department, semester (COM / Pre-acd / Sem n), account status (Active, Disabled, Blocked until ..., Locked, Awaiting approval), e-mail verified, created date. No password, session, token or phone number. Cells that start like a spreadsheet formula are made safe.
- Needs the same permission as the Students page, is not cached, and each download is written to the audit log (*Students downloaded as CSV*: how many and which filters).
- New: `lib/student-export.js`. Changed: `pages/team/admin/users.jsx`, `lib/admin-audit.js`. Tests: `tests/student-export.test.js` (6); Chromium end to end (desktop and 390 px): full and filtered download, signed-out request refused, audit row written.
- Not built: CSV **import** of students (it would have to invent passwords and e-mail verification for each account); it needs a decision first.

## Broken-link reports become tickets, with a Reports tab (N-05, N-06)

- A student's "this link does not work" report is now a small **ticket**: New -> Reviewing -> Fixed or Ignored. One open report per student and link; once it is closed the student can report the link again.
- **Admin > Resource links** has two tabs, **All links** and **Reports** (with the number of open links). Reports has the chips **New / Reviewing / Closed**; each card shows the link, **where it is set** (Everyone, university, faculty, department, degree course), how many students reported it and who, the last link-check result, and the buttons **Fixed**, **Reviewing** and **Ignore** (Ignore asks to confirm), plus **Open link** and **Edit link**. Closed cards say who decided and when.
- Every decision tells each reporting student **once** in the bell on their account pages: *fixed*, *being checked* or *the link works / no fault found* (a warning line, like a rejection). The lines stay for two weeks; **Mark all read** also settles them. They are bell-only, so they cannot be dismissed like announcements.
- A link check that finds the link working again now **closes** its open reports as *Fixed* (before, they were deleted) and tells the students. The old "Clear reports" button in the link panel is replaced by a link to Reports.
- Audit log: `link_report_fixed`, `link_report_reviewing`, `link_report_ignored` (who, which link, how many reports).
- **Schema v34**: `portal_link_reports` gets `status` (open / reviewing / fixed / ignored, checked), `decided_at`, `decided_by`, `seen_at` and one index. No new table. Run the same `supabase/schema.sql` on Supabase (it is safe to run again).
- New: `lib/link-report-rules.js`, `lib/link-report-store.js`, `lib/admin-link-reports-page.js`, `pages/team/admin/link-reports.jsx` (route `/team/admin/link-reports`). Changed: `lib/link-check-store.js`, `lib/resource-admin-store.js` (counts only open / reviewing reports), `lib/admin-links-page.js`, `lib/admin-sections.js`, `api/student.js` (`linkNotices`), `api/public.js`, `pages/js/portal-menu.js`, `pages/css/admin-modern.css`.
- Tests: `tests/link-report-tickets.test.js` (15); older tests updated for schema v34, the new index, sixteen admin pages and the new answer key. Chromium end to end (desktop and 390 px): two reports made, listed with their places, Reviewing / Fixed / Ignore decided, bell lines and Mark all read, Closed tab, re-report after closing, audit rows, no horizontal scroll.

## Student access switches: sign-up, account page, changing the department (N-07, N-08, N-09)

- **Admin > Students > Student settings** has a new **Student access** section with three switches (each shows what is in force now; changes apply at once and are written to the audit log):
  - **Sign-up** (N-08): Allowed | Temporary allowed (hours or days, at most 30) | Approve required | Block. A temporary window that ends falls back to *Approve required* and the sign-up page then tells students that new accounts wait for an admin. Block sends the sign-up page to the sign-in page with a closed message and refuses a POST (403). Approve required creates the account as not approved (the existing "waiting for approval" sign-in message applies).
  - **Account page** (N-09): Allowed | Temporary allowed | Block. Block (or an ended window) treats every student as signed out: account pages, the learning library and the student API (401) all close, and the sign-in page says the account area is closed. A representative's own sign-in (`?next=/team/representative`) stays open.
  - **Changing the department** (N-07): Allowed | Approve required | Block. Only a change of university, faculty or department counts (a degree picked inside the same department does not). Block refuses it with a message and nothing is saved. Approve required saves the rest of the profile form, keeps the old campus / faculty / department / degree / semester and stores a **request**; the admin sees it under *Requests to change the department* (Approve / Decline, bell notice), approving saves it with the normal profile update, and the student reads the outcome once on Profile & settings.
- The developer's own switches still win: registrations off, admin approval and mail fallback only add to what the admin chose.
- Stored in `portal_system_settings` (`student_signup_policy`, `student_signup_until`, `student_account_policy`, `student_account_until`, `student_department_policy`), no new column. **Schema v33** adds `portal_department_change_requests` (one open request per student, row level security) in `lib/platform-schema.js` and `supabase/schema.sql`.
- New: `lib/access-policy.js` (pure rules), `lib/admin-student-policies.js` (page markup), `lib/department-change.js` + `lib/department-change-store.js` (requests). `pages/account.jsx` shrank to 1592 lines (the two database setup pages moved to `lib/database-setup-pages.js`; baseline lowered).
- Tests: `tests/access-policy.test.js` (8), `tests/student-access-switches.test.js` (13); older tests updated for schema v33, the new store function and the new import. Chromium end to end (desktop and 390 px): all three switches saved and obeyed (temporary window running and ended, a real sign-up held for approval, block refused, sign-in closed, API 401, department block / hold / approve / outcome shown once).

## Add degree: the form fills itself from the course name (N-04)

- In **Degrees > Add degree** the admin types the full course name (for example *Bachelor of Technology (Honours) in Software Technology*). **Degree award, Kind of degree, Years, Semesters and the degree name** are filled in, outlined, and one line says what was filled. The admin checks them and changes anything that is wrong.
- Read from the name: the award (full name or B.Tech, BSc, HND ... at the start), Honours / Hons or General (Honours = 4 years, General = 3, two semesters a year), a length written in the name (*3 year*, *two-year*), and the part after "in" (a standard field gets its code, any other name is typed text).
- **When the kind cannot be read** the kind becomes **Other** and the **Years** and **Semesters** boxes open for the admin. With Honours or General at the standard length those two boxes stay hidden; choosing Honours / General by hand sets 3 or 4 years by itself, and a plain name tells nothing so only the length is asked.
- A box the admin has changed is never overwritten; typing a different name removes the earlier guesses that were not touched. The Edit panel does not guess (renaming never changes the parts); it only shows the Years and Semesters boxes when the length is not the standard one.
- Server: kind **Other** with no award and no degree name is now accepted and keeps the length only (before, any kind needed an award and a name). Everything else is checked as before (`readDegreeDetails`).
- New `pages/js/degree-name-detect.js` (the pure parser `detectDegree` plus the form wiring; the page carries the same catalogue as the sign-up page, so the award and field lists exist once). No schema change.
- Tests: `tests/degree-name-detect.test.js` (11). Chromium (desktop and 390 px): full name, no kind in the name, a kind chosen by hand is kept, a name change drops old guesses, plain name saved as Other / 3 years, full name saved with every part, Edit panel boxes follow the row.

## Admin Resource links: filter by university, faculty, department, degree and semester (N-03)

- New **Where it is set and semester** panel under the search row (opens by itself when a filter is on, with a count): **University** (shown only when there is more than one), **Faculty**, **Department**, **Degree** (shown only for a department with two or more degrees) and **Semester or tab** (COM, Pre-academic, 1-8).
- Choosing a **Faculty** narrows the Department list to that faculty; choosing a department narrows the Degree list. A filter shows the links chosen for that place **or anything inside it** (a faculty filter also lists links chosen for its departments and degrees). Links everyone can see are under *Who sees it → Everyone*.
- Works together with Category, Batch, Who sees it, status and search; the status chips and the pager keep the place and semester; **Clear** removes everything. Wrong or old ids in the address are ignored. The edit drawer keeps the filters after saving.
- New `lib/resource-audience-filter.js` (pure, tested); `getAdminResources` takes `audience` and `semester`. No schema change.
- Tests: `tests/resource-audience-filter.test.js` (10). Chromium (desktop and 390 px): faculty narrows department, the degree box appears only for department 13, university box appears (two universities), semester 0/1/2/3 lists only that tab, no sideways scroll.

## Profile & settings: calmer tab bar (N-11)

- The three blue blocks (Profile details / Password & security / Account controls) are now an underline tab bar: an icon, a title and a short hint on each tab, a coloured underline on the active one, red for "Account controls".
- Colours come from the theme tokens, so it follows light, dark and every tone (rose, lavender, ocean, forest, sunset, eye-care, sepia). The old per-theme rules that painted the tabs as filled blocks were removed from `theme.css` and `styles.css`.
- Phone width: one scrolling row (hints hidden), the active tab is scrolled into view. Arrow keys / Home / End and the `?tab=` link work as before (same `data-settings-tab` markup).
- `ULLMS-UPDATE-REPORT.md` removed again (it was merged into this file; a test expects it gone). `account.css` raw-colour baseline lowered 151 → 148.
- Not done yet from the same list: N-03, N-04, N-05/06, N-07/08/09 (see `plan.md`).

## About and Services: hide, show, add and delete parts

- Admin > Site pages: every part of About and Services has a **Hide / Show** button, and so does every card and step. A hidden part keeps its text and can be shown again.
- **Extra sections:** the admin adds up to 8 sections of their own (small heading, title, text, optional button) to About or Services, reorders, hides or deletes them. They appear just above the bottom box.
- The top banner stays (it holds the page's main title). Content saved earlier shows everything as before.
- Address boxes that accept a site path (`/page`) no longer use the browser's https-only check.
- The long name is now **University Learning Links Management Space** (the short name ULLMS is unchanged).

## Rebrand: ULLMS (University Learning Links Management Space)

- The project is now **ULLMS** (long name **University Learning Links Management Space**) everywhere: page titles, headings, e-mails, the install manifest, the footer, the About, legal and API texts, the package name, the docs and the file names.
- No page, link or default now points to one university. The sentences saying that a student built the project, and that it is not an official university site, stay.
- **Home university:** the flag column on `portal_universities` is now `is_home`. `supabase/schema.sql` renames the old column once, and so does the app on its first start (schema step v32), so older databases keep their data. A new database starts with one university called "Home University"; an older database keeps its own and the admin can rename it. The users filter uses `home` for it.
- **Starter list:** the default faculties, departments and degrees are now "the starter list" (`lib/starter-degree-seed.js`, `scripts/build-starter-seed-sql.js`, the admin button "Load the starter list"). Edit the list to match your own university.
- **Sign-up e-mail suggestion** now uses the new setting `HOME_EMAIL_DOMAIN` (empty = no suggestion).
- Stored keys now start with `ullms-` (visitors choose their theme and language once more). The default MongoDB database name is `ullms_support`, the backup marker in Redis starts with `ullms:`, and the default public address is `https://ullms.ypcs.com.lk` (set `PUBLIC_BASE_URL` to change it).
- `scripts/check-brand.js` now checks the ULLMS spelling and that the old name does not come back.

## Sign-up and password reset: a personal recovery e-mail next to the university e-mail

- **Sign-up** now asks for the **University e-mail address** first (the ULLMS suggestion from the index number is kept; the sentence under the box follows what the site can really send) and then a separate **Recovery e-mail (personal)** box with a notice: use a personal e-mail you check often, it must be different from the university e-mail, and the password reset link is sent there. The recovery e-mail is compulsory at sign-up.
- **Forgot password:** the student still types the university e-mail. If the account has a recovery e-mail the one-time link goes there (the mail says so), otherwise to the university e-mail as before. The page answer stays the same for every address, so it never shows whether an account exists or what the recovery address is.
- **Settings > Password & security:** a new **Recovery e-mail** form to add, change or remove it. It needs the current password and is limited to 10 tries an hour. Older accounts have no recovery e-mail until they add one; saving the profile never touches it.
- Schema step v31: `portal_users.recovery_email` (TEXT, optional, `IF NOT EXISTS`). New `lib/recovery-email.js`; `findUserByUniversityEmail` and `getStudentProfile` return the column, new store function `updateRecoveryEmail`. The privacy notice (date 23 November 2026) and the translator phrase list describe the new field.
- Not done on purpose: the recovery e-mail is not verified, so a mistyped address would receive the reset link. Changing it needs the password, and verifying it (a link sent to it) is the next step if wanted.
- Tests: `tests/recovery-email.test.js` (+ updated schema-version, store-split, sign-up notice and profile tests). Chromium (static render of the sign-up and settings forms, desktop and phone width): both e-mail boxes in order, notice visible, no sideways scroll. The full server tests need the packages from `npm ci` and were not run here.

## Sign-up: the e-mail sentence no longer promises a link the site cannot send

- Before, the sign-up page always said *"We send your verification link here"*, even when no mail system was connected. The sentence under the **Email address** box now follows what the site can really do:
  - **Mail connected and verification on:** *Important: we send a verification link to this address, and you must verify it before you can sign in. Please enter a correct address that you can open.*
  - **Mail connected, verification off:** *Please enter your correct e-mail address. It is used if you forget your password.*
  - **No mail system connected (today):** *Important: please enter your correct e-mail address. No verification e-mail is sent at the moment, but in future you may be asked to verify this address before you can use the system.*
- It is worked out on the server for every render of the page (also the error pages after a failed sign-up) from the same rule the sign-up already uses (`effectiveSettings`: mail keys set and verification switched on). New `lib/signup-email-notice.js`; the component keeps a neutral default sentence. No database change.
- Tests: `tests/signup-email-notice.test.js`. Checked on a running server in all three states.

## Sign-up: the campus e-mail is suggested from the index number

- Under the **Email address** box one quiet line appears, like the address suggestions in Gmail: `Suggested: bst20b118@university.example` (from `BST/20/B1/18`) or `20456879@university.example` (from `20456879`). The address is an underlined link; pressing it fills the e-mail box. Capital letters, slashes and hyphens are removed.
- **Only for the home campus.** It shows once the campus is chosen and an index number is typed, goes away if another campus is chosen, and is never filled by itself. Once the box holds the suggestion the line hides; a different address typed later brings it back.
- New `pages/js/signup-email-hint.js` (the rule is also offered as `window.ullmsEmailFromIndex`) and `pages/css/signup-email-hint.css` (tokens only, loaded on the sign-up page only). The campus list marks the home university option (`data-home`) from the existing `is_home` flag; no server or database change.
- Tests: `tests/signup-email-hint.test.js`. Chromium: shows after ULLMS, hides for Peradeniya, fills on press, mobile width.

## Batch on resource links, and a Category + Batch filter in the admin list

- **Batch (optional)** is a new box on *Add resource* (admin, one link and the file import: a "Default batch" box and an optional `batch` column) and on both Representative forms (one link and a bundle). Examples: `20/21`, `24`. Letters, numbers, spaces and `/ - . , & +` only, up to 20 characters; a wrong one is named instead of being saved.
- **Students** see it small on the link card (`Watch on YouTube · Batch 24`). The **ⓘ** panel starts with one sentence: *Uploaded by the Admin for the 24 batch*, and has a Batch row. A link with no batch shows nothing extra.
- **A representative's batch** is kept with the submission, shown on My submissions and on the admin review card, and copied to the published link on approval.
- **Admin Resource links** has a **Category** select; once one is chosen a **Batch** select appears and lists only the batches that exist in that category (newest first, each with its count, plus "No batch recorded"). It keeps the other filters, the status chips and paging, and a batch that no longer exists falls back to "All batches". Each row shows its batch, search finds it, and **Edit** has a Batch box (empty clears it).
- Schema step v30: `portal_resources.batch` and `portal_representative_submissions.batch` (both optional, `IF NOT EXISTS`) and an index on `(category, batch)`. New `lib/resource-batch.js` (reading, label, order, "no batch" value); `lib/resource-admin-store.js` gained `getResourceBatches` and `category` / `batch` filters.
- Tests: `tests/resource-batch.test.js` (+ updated store / form / insert tests). Chromium: add with batch, bad batch refused, filter appears only after a category, newest first, edit from the drawer, mobile width.

## Representative panel, part 2: my submissions, a bell that counts, calmer sign-in

- **My submissions** is the third tab of Add resources: every link sent, newest first, with *All / Under review / Needs changes / Published* and their counts, 20 at a time, the admin's note, and **Send again** which opens the One link form filled in. Sending again marks the old link "Sent again" (new column `resent_at`).
- **Admin chat** no longer shows reactions that were never saved, a "•••" button that did nothing and a one-item conversations list.
- **The bell** shows how many updates are unread, newest first (link published, link needs changes, message from the admin team), and **Mark all read** is saved on the account (new column `updates_read_at`), so it stays read on every device. On a phone it uses the screen's width.
- **Changing screen** moves focus to the new screen's heading, announces it to a screen reader and updates the page title.
- **Sign-in, sign-up and Request access** use the calm look from a new token-only `representative-auth.css` (the old story panel was painted like the site sidebar; the "Show" password button was unstyled). `representative.css` is 713 lines (was 859).
- Schema step v29: `portal_representative_submissions.resent_at`, `portal_representative_requests.updates_read_at` (both optional, `IF NOT EXISTS`). New `GET /api/representative/submissions` and `POST /api/representative/updates/read`.
- **Fixed in this zip:** the previous zip left out every `.png` (icons were missing); this one has them.

## Representatives: calmer workspace, the "Who should see it?" choice fixed, clearer submissions

- **Bug fixed (seen in a real screenshot):** in "Add learning resources" the choices under "Who should see it?" were drawn as huge circles. The text-box rules (`.rep-form input`, full width and 47 px tall, and `.rep-form label > input`, a whole row) also caught the radio buttons and checkboxes. They are now small custom controls inside **choice cards** (the chosen card is marked, the keyboard focus ring is clear), and the text-box polish skips radios and checkboxes.
- **Both forms are three steps:** 1 What is it? (category, semester, subject) · 2 The link (link type, button label, address, preview) · 3 Who should see it? (+ note). Field names, ids and the draft saving are unchanged. The action bar stays in view while the form is long (on a phone it sits above the bottom tabs).
- **Dashboard:** it starts with **What needs you today**: new admin messages, links that need changes (jumps to the list), links under review (information only), or "You are all caught up". The empty "This week" placeholder is removed, the little wins are folded away, the daily note no longer changes by itself every 12 seconds (text that moves cannot be paused).
- **Submissions say what to do:** "Needs changes" has its own chip (before it looked like "Under review") and shows the admin's note, or "Please check the link and send it again." The status column keeps its room (a long subject used to push the status out of sight).
- **Tidier edges:** the top bar and the degree-course name in the sidebar keep to one or three lines instead of wrapping into many.
- New `pages/css/representative-calm.css` (tokens only, no raw colour; every theme and Dark follow it); Representative CSS is now about 37 KB of the 40 KB budget. Tests: `tests/representative-calm.test.js` (7).

## Privacy Notice and Terms of use rewritten for what the site stores now

- Both pages now cover the degree course (picked or described), what is recorded while using the library (sign-in times, pins, opened links, announcements read), who can see what (students, admins, developer, representatives see only totals, support staff), representatives, the support chat, passwords, the session cookie (24 hours, 30 days on a trusted device), the two-year device cookie (only keyed hashes stored, no readable IP address), browser storage, emails, outside services (Supabase, MongoDB Atlas, Google Fonts, YouTube thumbnails), and what a student can do (deactivate, delete).
- **A "how long is it kept" table** on the privacy page, filled from the live retention policy (`lib/retention.js`), so a limit changed by the project shows on the page.
- The Terms add degree courses and who sees what, representatives, the support chat, automatic blocking and the admin's right to deactivate or remove an account.
- **One place for the words and the date**: `lib/legal-text.js` holds the text, the "Last updated" date and the Terms version recorded with each new account (before it was typed in three files). `lib/legal-page.js` draws both pages; `lib/site-phrases.js` builds the translator list from the same text, so a changed sentence is translatable at once (a test checks that every sentence on both pages is in the list). New `pages/css/legal.css` (theme tokens only).

## Representatives: panel bugs fixed

- **A link that was sent showed "draftKey is not defined"**, no thank-you and a live button, so it could be sent twice. The send now clears the saved draft, keeps the button off until the page reloads, and a refused send keeps the draft.
- **Admin messages were marked read by the page itself** (when the dashboard opened and on every 15 s refresh). They are now marked read only when the chat screen is open (`GET /api/representative/messages?read=1`); the unread number and the menu dot clear at that moment.
- **Long chats arrived out of order**: the page loaded only the last 6 messages and the refresh added the older ones at the bottom. It now loads the last 100 and places each message by its number.
- The old name "Student Hub Admin" is now "ULLMS Admin" (old stored messages are shown with the new name).
- Enter no longer sends while a Sinhala (or other) input method is still composing; a screen opens at the top and can be opened from `#send` or `#chat`; Escape closes the notifications; the request-access page is `noindex`.
- Tests: `tests/representative-panel-fixes.test.js`, `tests/legal-pages.test.js`.

## Students: announcements bell (unread count, newest first, "Mark all read")

- **A bell at the top right of every student page** (Learning library, Dashboard, Profile & settings) with the number of unread announcements (9+ for more). It opens a panel with the announcements, **newest first**, a **New** marker on the unread ones, the importance in words (Update, Warning, Important) and "2 days ago" style times, and a **Mark all read** button. It closes with Escape, a click outside, or Tab leaving it; on a phone the panel spans the screen width.
- **Unread follows the student, not the browser**: "Mark all read" saves the time on the account (`portal_users.announcements_read_at`, schema step `platform-schema-v28`, also in `supabase/schema.sql`), so another device shows the same. Students who never pressed it see their current announcements as unread once.
- The in-page announcement cards and their **Dismiss** buttons stay as they were; dismissing one also removes it from the bell.
- New: `POST /api/announcements/read` (student, 204); `GET /api/student/portal` now gives each announcement `publishedAt` (ISO time) and `unread`.
- Code: `lib/announcement-store.js` (`markAnnouncementsRead`, unread flag, order by publish time), `api/public.js`, `api/student.js`, `api/registry.js`, `pages/js/portal-menu.js`, `pages/css/account-bell.css` (new, theme tokens only), `pages/account.jsx`, `lib/site-phrases.js`; tests `tests/student-announcement-bell.test.js`.
- Also fixed: two representative tests used a store without `getResourceCategories` (left over from the full add-resource form), and the admin Representatives page now survives a store without it.

## Representatives: the add-resource form now matches the admin's

- **Same details as the admin form**: category (any shown category, not only Lecture videos), semester (COM, Pre-acd, 1 to 8), subject or title, link type (YouTube, Telegram, Drive, WhatsApp, other site), button label, the full https link (any site, no longer only YouTube or Drive) and who should see it. One link, or a bundle of up to 50 (a line may be `Button label | https://link`).
- **Who should see it** stays inside the representative's scope: only their degree course (or whole department), selected degree courses of their department (offered when it has two or more), or "All students", which is only a request.
- **Admin review card** shows every detail (category, period, link type, button label, requested audience, note). Approving publishes the link exactly as sent; for a request wider than the representative's own scope the admin can choose "As requested" or "Only the representative's department / degree course".
- Link type is suggested from the address (youtu.be, t.me, chat.whatsapp.com, drive.google.com) and can be changed.
- Old submissions keep working: missing details fall back to Lecture videos, YouTube or Drive from the address, and the representative's own scope.
- Schema (also in `supabase/schema.sql`): `portal_representative_submissions` gets `category`, `link_type`, `audience_mode`, `audience_course_ids`, and its semester check allows 0 to 9. It runs by itself at start-up.
- Code: `lib/representative-form.js` (new), `api/representative.js`, `lib/representative-store.js`, `component/rep-ui.js`, `pages/js/representative.js`, `pages/team/admin/representatives.jsx`, `pages/js/representatives-admin.js`, `tests/representative-full-form.test.js` (new).

## Document categories: hide, delete and drag to reorder (all of them)

- **Every category can be hidden or shown**, the built-in ones too (Lecture videos, Past papers, Lecture notes, Short notes, Student handbook, Other documents). Hiding deletes nothing: the links stay and come back when the category is shown again.
- **Delete** works for any category that **no link uses**, built-in or custom. A category with links shows "N links" in its row, has no delete button, and a delete request is refused with a plain sentence (hide it, or move or delete the links first). A deleted category goes to the Recycle bin for 30 days.
- **Drag to reorder**: a grip at the start of every row (mouse, finger, or the up / down arrow keys on the grip). The page saves the whole order by itself ("Saved. Students now see the categories in this order."), and the student menu, the learning page tabs and the dashboard follow `sort_order`. Reorders are written to the Audit log.
- A deleted built-in category does **not** come back at the next schema step: the delete writes the slug to the new table `portal_removed_categories`, the seeds skip it, and restoring from the Recycle bin removes the note again. Schema step `platform-schema-v27` (also in `supabase/schema.sql`, which also had broken icon characters in the category seed; fixed).
- Approving a representative's video needs the "Lecture videos" category to be shown; if it is hidden or deleted the admin gets a clear message instead of a video no student can see.
- Code: `lib/resource-meta-store.js` (`reorderResourceCategories`, link count, no built-in lock), `lib/admin-org-pages.js` (`categoriesPage`, `listRow` handle), `pages/js/admin-reorder.js` (new), `pages/css/admin-modern.css`, `pages/team/admin/settings.jsx` (`reorder-resource-categories`). Tests: `tests/category-order-and-visibility.test.js` (new) and the category tests that used to say "built-in categories cannot be switched off" now say the opposite.

## Library: Common (COM) and Pre-academic tabs, who added a link, details panel, sorting, NEW badge, My shelf, Audit log

- **Learning page tabs** run COM, Pre-acd, Sem 1 to Sem 8. COM (common content for every student) can only be added by the admin and never appears in a student's form; Pre-academic can be chosen by a student, with an optional **campus registration date**. Stored as semester 0 (COM) and 9 (Pre-academic) for now (`lib/library-period.js`); schema step v26.
- **Who added a link and when** is recorded (`added_by`, `added_role`, `created_at`); the **(i)** button on every link opens a details panel on the right (a bottom sheet on a phone) with name, subject, location, where it opens, who added it (admin, import or department representative), when, votes and opens.
- **Sort** in the library (A to Z, newest, most helpful), a **NEW** badge for links added since the student's last visit with a "show only new" banner, and **My shelf** for pinned links. A subject with two or more links shows a "N links" pill.
- **Audit log** (System > Audit log): who changed what and when (links, categories, organisation, announcements, Recycle bin), with filters and a CSV download; events are kept 90 days.

## Library cards and link editing

- **Student library cards**: each link is now one big, clear button ("Lecture videos — Watch on YouTube →", Telegram, Drive, WhatsApp each in their own colour); Helpful? 👍👎, Pin and "Link not working?" sit quietly under it. Works in every theme, dark mode and on phones (`pages/css/library-cards.css`, tokens only).
- **Resource links > edit**: the side panel now changes everything about a link: category, semester, subject, link name, link type and address. A new address clears the old link check.

## Admin: Recycle bin, link checker, block reviews, scheduled announcements, Add resource in two pages

- **Recycle bin** (System > Recycle bin): a deleted announcement, university, faculty, department, degree, document category or resource link is kept for 30 days and can be restored (one by one), deleted for good, or the bin emptied. The delete and the copy happen in one statement (`lib/trash-sql.js`), so nothing is lost if one half fails. A link comes back with the departments and degrees it was shown to; if its department/faculty/category was deleted too you are told to restore that first, and a clash (same name or id) is explained. Not restored: students who had hidden an announcement, and a link's pins, ratings and click counts. Student accounts are never copied into the bin.
- **Broken link checker** (Resource links): "Check all links" runs in the background (5 at a time) with a progress bar. Only https; every address the name resolves to must be public (private, loopback, link-local and shared ranges are refused, also after redirects) and the connection is made to the checked address. 404/410 and non-existent sites are "Link broken"; blocked or slow sites are only "could not be checked" (never marked broken); a server without internet does not mark everything broken. New filter "Broken or reported".
- **Students can report a broken link** (button next to each link in the library, one report per student and link). The bell tells the admin; the row shows "Reported by N"; "Clear reports" in the side panel, or a later successful check, clears them.
- **Blocked students can ask for a review**: the blocked sign-in message links to a page where they confirm their password and write a note (one open request each). Students > "Review requests" shows them with Approve (block lifted) / Decline; removing the block yourself closes an open request; the bell counts new requests.
- **Announcements** can start later ("Show from") and be aimed at one university, department and/or semester.
- **Add resource** is now two pages under one tab menu, like Organisation: "Add one link" (/team/admin/submit) and "Import a file" (/team/admin/import). The import panel used a fixed peach colour that clashed in the dark, Sepia and Sunset themes; it now uses theme colours only.
- Schema `platform-schema-v25` (also in `supabase/schema.sql`): blocked_* columns, `portal_blocked_emails`, `portal_block_appeals`, announcement audience/schedule columns, `portal_resources.link_status*`, `portal_link_reports`, `portal_trash`.
- Code: `lib/link-check.js`, `lib/link-check-job.js`, `lib/link-check-store.js`, `lib/block-appeal-store.js`, `lib/trash-sql.js`, `lib/trash-store.js`, `pages/team/admin/trash.jsx`. Tests: `tests/link-check.test.js`, `tests/block-appeal-store.test.js`, `tests/trash-store.test.js` and updates to the Add resource, schema and announcement tests.

## Public banners follow the colour theme

- The big banner on Home, Services, About, Contact and the legal pages stayed navy blue in Rose, Lavender, Eye care, Sepia, Ocean, Forest and Sunset (Ocean/Forest/Sunset used a pale gradient that was hard to read). It now runs from the theme's dark accent to its accent, the text and buttons inside follow, and the Classic / Modern / Professional / Bold / Blossom styles colour it too. White text is 4.6:1 or better in every theme. New file `pages/css/banners.css` (tokens only); the Home eyebrow is lighter in the default theme.

## Admin: hide / delete everywhere, blocking students, announcement clean-up

- **Document categories, Universities, Faculties, Departments, Degrees:** every row has Hide / Show and (when nothing uses it) a Delete button; tick rows or "Select all N that match" (it follows the search and filters) and Show, Hide or Delete them together. "Delete all" never force-deletes: built-in categories, the home university and anything in use (students, links, faculties, departments, degrees) is kept and counted, and the message says to hide it instead. Code: `lib/org-bulk-actions.js`, `deleteDegreeCourse`, `deleteResourceCategory`.
- **Students can be blocked** for a number of days (1 to 3650) or permanently, from the side panel or in bulk. The student is signed out and sees why on sign-in; a temporary block ends by itself. A blocked e-mail address cannot open a new account, even after the student is deleted (an admin can allow it again from the Students page). Schema: `portal_users.blocked_*`, `portal_blocked_emails` (schema v24).
- **Announcements:** list, read, edit, hide / show, delete and delete-all; old announcements are deleted automatically after the number of days you choose (1 to 180, default 180); "Keep permanently" exempts one. Code: `lib/announcement-admin.js`, `lib/announcement-store.js`.
- **Fixes:** the tab menu no longer shows a stray scroll arrow; a button with a name/value (Show, Hide, Delete in the bulk bars) is no longer disabled on submit, which dropped its value.

## Admin: Organisation, Resource links, Students and the notification bell

- **Quick-action buttons are readable in every theme.** Links styled as buttons (for example "Add resource") took the page's link colour, which equalled the button colour. The button rules now win over the link rules, and hover colours follow the theme too (they were one fixed blue or pink, unreadable in the dark themes). Checked in all 10 themes x 6 styles.
- **Notification bell** next to "View site": needs-attention counts plus the latest alerts in a panel (`GET /team/admin/api/notifications`). The Overview keeps only the "Today" strip and the charts.
- **Announcements** have their own page; **Student settings** (account limit, how new accounts are handled) sit next to **All students** under one tab menu.
- **Students:** a table with search, filters and server-side paging (built for 1000+ accounts); "Edit" opens a side panel (index number, semester, department, username and e-mail); tick rows for bulk enable, disable, approve, move to a department, set the semester or delete. "Select all matching" works on the whole filtered list (up to 1000).
- **Organisation** is six pages under one tab menu: Overview (tree and steps), Universities, Faculties, Departments, Degrees, Campus requests. Each has search and filters, a short list, and a side panel to add, rename, switch off or delete. Adding things happens inside the page that lists them. A department that has degrees can no longer offer a delete button that cannot work.
- **Resource links** page: status chips, search, "who sees it" filter, paging, and a side panel with link details, a searchable audience picker (Everyone / Departments grouped University > Faculty / Degree courses), hide and delete.
- **Sign-up and sign-in:** see the two sections above.
- Code: `lib/admin-org-pages.js`, `lib/admin-links-page.js`, `lib/admin-sections.js`, `lib/student-admin-actions.js`, `pages/js/admin-shell.js`, `pages/css/admin-modern.css` (tokens only). `pages/team/admin/settings.jsx` keeps all the POST handling.
- Tests: new `tests/admin-org-links-pages.test.js`; nav, accessibility, calm-workspace, empty-state, error-state, today-strip, paging, settings-sections, store-split and degree tests follow the new pages; colour baseline gains `admin-modern.css: 0`.

## Sign-up: degree length and degree names

- **Honours and General have a standard length.** Choosing Honours (4 years) or General (3 years) shows a small read-only line ("Honours · 4 years · 8 semesters — the standard length") and sends no years; the server uses the standard length. Only **Other** shows the Years and Semesters-in-a-year menus (years x semesters a year, at most 8). "Current semester" follows the result. An older saved degree with a non-standard length keeps its menus.
- **The name after "in" comes from the database.** The menu lists the names the department's degrees and earlier students use ("Used in your department"), then the standard ISCED-F list, then "Other — not in this list, I will type it" with a text box. A typed name is saved in the student's own row (`portal_users.degree_custom`, no new table) and `/api/organization-options` returns the distinct names per department (`degreeFieldNames`, at most 60, case and spaces ignored, checked again before sending), so the next student sees it at once. A typed name that already exists is stored in the list's spelling.
- **Calmer block:** three clear steps, inline messages under the typed boxes, the empty summary box is gone (the full degree name shows only when all three steps are done), mobile-friendly, theme tokens only. The degree styles moved from `account.css` to the new `degree.css`.
- **Fix:** the username `pattern` on the sign-up form is valid for browsers that read it as a `v`-flag expression.
- Tests: `tests/degree-signup-flow.test.js` added; `organization-review-store-split` expects the extra options query; file-size baseline `account.css` 1328 -> 1321.

## UI/UX clean-up: sign-in, sign-up, Overview, Students, Manage links

- **Sign-in and sign-up:** grouped sign-up sections (account, campus, study details, sign-in details), full-width campus menus (no more cut-off text), a framed "describe your degree" panel, one control size and font, Show / Hide on password fields, a live "passwords match" hint, only optional fields are marked, and the index-number example now matches the real format. New `pages/js/auth-form.js`.
- **Admin Overview:** account limit has its own card, quick-action buttons are normal size, stat cards fill their grid, charts show the top 5 rows with students (with "Show all"), popular resources are named by subject, plainer wording.
- **Admin Students:** "Edit details" opens a stacked panel instead of overlapping the table; singular/plural fixed.
- **Admin Manage links:** link details and access are separate blocks with their own save button, access choices are selectable rows, and saving with nothing chosen says what to do.
- **Admin shell:** the extra white sheet around cards is gone, sidebar items are denser and each page has its own icon, links styled as buttons no longer underline.
- Tests: `admin-today-strip` wording updated; colour baseline `account.css` 155 -> 151; size baseline `account.css` 1355 -> 1328.

## ULLMS degree list and degree names that change

- **"Load the starter list"** (admin, Manage departments): adds the degrees of the ULLMS faculty / department / degree PDF to the departments with the same names (ULLMS departments only). It adds only what is missing, so pressing it twice, or after a rename, makes no copy. Departments it cannot find are listed by name; nothing is made up. Each degree gets its award, years (4, 2 semesters a year) and its ISCED-F 2013 code. The list is one file: `lib/starter-degree-seed.js`.
- **Degree names can change without moving any past paper.** A degree keeps one row for its whole life, and papers, notes, representatives and students point at the row, not at the name. A rename or an extension of the name keeps the old name on the row (`previous_names`, at most 10; the admin form has a "Former names" box). The sign-up list shows "— formerly ...", and the loader treats a former name as the same degree.
- **New award:** BET, Bachelor of Engineering Technology (ISCED 2011 level 6). The Faculty of Engineering Technology degrees are listed under it; the PDF's "Bachelor of Technology in ..." is kept as their former name.
- **Default rows in the database.** `supabase/schema.sql` (and the app's own schema step) now also inserts the ULLMS faculties, departments and degree courses of the list, so a new database starts with them. Only what is missing is added, matched by name (a leading "Faculty of" / "Department of", case, spacing and "&" / "and" do not matter, and a former degree name counts); nothing is updated or deleted. The SQL is generated from `lib/starter-degree-seed.js` by `node scripts/build-starter-seed-sql.js`, and a test fails when the copy in `schema.sql` differs. The older default rows (a department named like its faculty, and `BST`) are left as they were.
- **Database:** one more idempotent column step (`previous_names TEXT[]`), in `lib/platform-schema.js` and `supabase/schema.sql`; `schema.sql` ran twice on PostgreSQL 16 without an error, and the loader, a rename and a second load were run against it. **Tests:** `tests/degree-names-and-starter-seed.test.js` (9).

---

## Degree details on sign-up

- Students choose their degree after the department (one degree is chosen for them; several are a list; or they describe it: award, Honours / General, years, semesters a year, name after "in"). The admin's degree forms carry the same parts. Standard codes: ISCED 2011 level of the award, ISCED-F 2013 field code. New columns on `portal_degree_courses` and `portal_users.degree_custom`.

## The admin can correct a student's username and university e-mail

- **Every row in Students has an Edit details button** (username and university e-mail; the password is not on the form). A username already in use, or an e-mail already used by another student, is refused with one plain sentence. After a username change the student's sign-in sessions and password-reset links end, so the student signs in again with the new name; their support chats and handoffs follow the new name. Every change is written to the security events (`student_identity_changed`, no password) with the admin's name. The verified flag of the e-mail is kept, because the admin vouches for it.
- **Database:** one more idempotent schema step makes every key that points at `portal_users(username)` follow a rename (`ON UPDATE CASCADE`). It finds the keys in the catalogue, so a table added later is covered too; it is in `lib/platform-schema.js` and `supabase/schema.sql`. Run on a real PostgreSQL 16 (an old database upgraded by the app twice, a new one from `supabase/schema.sql` twice).
- **Code:** `lib/student-identity-admin.js`, `updateStudentIdentity` in `lib/user-admin-store.js`, `renameStudent` in `lib/support-store.js`. **Tests:** `tests/student-identity-admin.test.js` (5).

---

## Rename a university, faculty or department

- **Every row in Faculties & departments has a Rename button.** The name changes and nothing else: ids stay, so students, resources and degree courses stay attached. Names must be 2 to 100 characters; a name another item with the same parent already uses is refused with one plain sentence; every rename is written to the security events (`organization_renamed`) with the admin's name. The sign-up lists show the new name straight away.
- **Code:** `lib/organization-rename.js` (the form action and the row form), `renameOrganization` in `lib/organization-admin-store.js`. Run on a real PostgreSQL 16 (rename, duplicate, missing, same name under another parent).
- **Tests:** `tests/organization-rename.test.js` (4).

---

## Semester buttons fixed, and Universities & links split into four pages

- **Semester buttons in the learning library work again.** The script wired every element with `data-semester`, including the library frame and the menu list, so a click on a semester tab bubbled up and put the semester back to the first one (and also cancelled the click of every resource link). Only the tab links are wired now.
- **Universities & links is four pages**, each with its own menu entry and one job: Campus requests, Faculties & departments, Document categories, Manage links (`/team/admin/campus-requests`, `/organization`, `/categories`, `/links`). They share one handler, so every form and rule is unchanged; the page only loads the link list when it shows links. The old `/team/admin/settings` address redirects to Faculties & departments, and the links from the Students and Overview pages go straight to Campus requests.
- **Tests:** `tests/library-semester-tabs.test.js` (2), `tests/admin-settings-sections.test.js` (3); three older tests follow the new menu and addresses.

---

## Degree courses: students, resources and representatives

- **A department with several degree courses can now separate them.** When the chosen department has two or more active degree courses, sign-up, profile completion and Settings ask the student for their degree course (nothing is asked for any other department). The server checks that the course belongs to the department and is active.
- **Resources can be shown to selected degree courses.** Add resource, the bulk import and a link's access in Settings have a third choice, "Only selected degree courses". A student sees a resource when it is public, or set for their department, or set for their degree course, faculty or university. The rule is written once in `lib/resource-scope.js` and used by the library, the Pin Board and the representative numbers.
- **One representative per degree course.** The request copies the student's course (a student of such a department must choose one first); the dashboard numbers, course suggestions and approved videos follow that course; the admin pages and the representative header show it. A department with fewer than two courses keeps one representative for the department.
- **Database:** three optional `degree_course_id` columns (students, representative requests, representative submissions) and one new table, `portal_resource_scopes` (with row-level security). Everything is `IF NOT EXISTS`, in `lib/platform-schema.js` and `supabase/schema.sql`. Run on a real PostgreSQL 16 on an empty and an upgraded database, twice each. MongoDB holds no student profile, so only two starting bot answers changed (new knowledge bases only); Redis has no new key (the library memory key carries the course).
- **Tests:** `tests/degree-course-scope.test.js` (18) and the opt-in `tests/postgres-degree-scope.test.js` (its header names the one setting that points it at an empty test database that already has `supabase/schema.sql` applied).
- **Not built yet:** faculty and university pickers in the admin screens (the store already supports them), changing an approved representative's degree course, and degree course in the admin student list.

---

## Support chat control in the admin panel, with a timed pause

- **New admin page `Support chat`** (Admin → Communication, `/team/admin/chat-control`). The admin can **pause the student support chat for 15 minutes, 1 hour, 4 hours or 24 hours** (it opens again by itself), **open it now**, **switch it off until the admin switches it on**, and switch it on again. It shows the state in plain words (Open, Paused, Switched off) and how long a pause still lasts. Chats that are already open stay open for the team to answer. The admin does not have to go into the support workspace for this.
- **Students see a kind sentence.** While the chat is paused the chat panel says "Support chat is paused until about <time in their own clock>. Please come back then." and a message sent in that time is refused with a short JSON answer that carries the end time. When the end time passes the chat is open again with no action from anyone (every read decides again; the remembered 15-second copy keeps only the stored end time).
- **No table or column was added.** The end time is one setting, `support_chat_paused_until`, in `portal_system_settings`. Every change writes a security event (`support_chat_control`) with the admin's name.
- **The old chat switch on the support Bot page no longer undoes a pause by accident.** It shows the real switch (not the paused state) and changes the chat only when the choice differs from the stored switch.
- **New permission line** `admin.supportchat.control` (admin only), asked by the page before anything runs.
- **Tests:** `tests/support-chat-control.test.js` (9) and `tests/support-chat-control-page.test.js` (2, runs the real page with fake stores; skips itself when `esbuild` is not installed).

---

## The API as one strict contract, and an index page at /api

- **`/api` now works.** `pages/api/index.jsx` shows every API route (method, address, who may call it, what it answers) as a page; `Accept: application/json` or `?format=json` returns the same list as JSON. It needs no database and stays open in maintenance mode. The list lives in `api/registry.js`.
- **Unknown API addresses answer JSON.** Before, `/api/anything` returned the HTML 404 page, a wrong method (POST on a GET route) returned HTML 404 too, a broken JSON body returned Express's HTML error page, and with the database down every API call returned an HTML "database" page. Now: 404 `API_ROUTE_NOT_FOUND`, 405 `API_METHOD_NOT_ALLOWED` with `Allow`, 400 `API_BAD_JSON`, 413 `API_BODY_TOO_LARGE`, 500 `API_ERROR` and 503 `API_DATABASE_DOWN`, all with the request id and never a stack. A cross-site call to an API address gets a JSON 403.
- **Strict input.** New `lib/api-validate.js`. The student routes (rating, pins, click, dismiss) used `Number(value)`, so `true`, `[5]`, `" 7 "` and `"1e1"` were accepted as resource ids; they are refused now. A rating needs a real true or false. A chat message must be a string (an object used to be saved as the text "[object Object]"). A representative semester and the developer console row limit are read the same way (limit 1 to 500). `toInt` in `lib/support-constants.js` is the same strict reader.
- **Right status codes.** A student route called without a session answered 400; it answers **401** now (nothing in the site's scripts depended on the 400).
- **A 503 of a public list was cached for a minute** (`/api/organization-options` set its cache header before the database call, so the error kept it). Every public list now sets the cache header only on success and sends `no-store` with a 503.
- **Downloads:** the developer export, audit export and backup set `Content-Disposition: attachment` before writing the audit row, so a failing audit write sent a JSON error that the browser saved as a file. The audit row is written first now; the download headers come last.
- **Developer console:** the sign-in check ran outside the `try`, so an error in it left the request hanging (Express 4 does not catch async errors); it is inside now. The dashboard and schema answers are `no-store`.
- **Scheduled jobs:** the `CRON_SECRET` is compared in constant time.
- **Tests:** new `tests/api-contract.test.js` (26 tests): the registry equals the real routes, every address a script or page calls is a registered route, strict readers, 404 / 405 / 400 / 413 / 500 as JSON, the `/api` page and JSON, the maintenance gate, 401 vs 400, ids, uncached 503, chat input, downloads, the console, cron, the cross-site guard.

---

# Release log (newest first)

## The admin edits degree courses, and a friendlier "Add a learning resource" page

- **Degree courses under each department** (Admin → Universities & links → Manage departments). Each department has a quiet **Degree courses** line that says what it offers ("One degree course (the department itself)" or "2 degree courses · 1 turned off"). Open it to **add**, **rename**, change the **code** and the **length** (4 years = 8 semesters, 3 years = 6), and **turn off / on**. Nothing is ever deleted. A department that offers one degree needs nothing added. After a change the same department stays open, on the right page of the list. A short line explains how it fits together: a university has one or more faculties, a faculty one or more departments, a department one or more degree courses.
- **New permission line `admin.handbooks.manage`** (admin only). The three form actions ask it before they call the store. A failed course list does not break the page; the block says it could not be loaded instead of guessing.
- **One query for the whole list** (`getAllDegreeCourseRows`), not one per department.
- **Add a learning resource is now four calm steps:** ① what and which semester, ② the link (title, address, type, button label, with a hint under each), ③ who can see it, ④ a plain sentence before saving ("Will appear under Timetable → Semester 3, for students of Software Engineering and 2 more departments."). Departments are grouped by faculty, can be searched, and ticked or cleared one faculty at a time. **Nothing is pre-ticked any more** (the first department used to be ticked for the admin), and when a save does not go through the page keeps what was typed. The bulk import is one quiet closed section that opens after an import. The fields, the https-only rule and the messages are the same.
- **Styles:** a small block in `admin-calm.css` on the theme tokens (no raw colour). Admin CSS is 37.0 KB of the 40 KB budget.
- **Tests:** new `tests/degree-course-admin.test.js` and `tests/admin-add-resource-steps.test.js`; the permission table test and the admin guard test know the new line.

## Degree courses: the groundwork (no screen yet)

- **Study periods as one number line.** New `lib/study-period.js`: a year has two semesters, so year = ceil(semester / 2); a 4-year Honours degree has 8 semesters, a 3-year degree 6. Helpers name a period ("Semester 3", "Year 2 (semesters 3–4)", "Whole degree programme") and say which periods a student in semester S sees (this semester, this year, the whole programme). Input is strict, and a bad duration falls back to 4 years so no semester is ever hidden by mistake.
- **Degree courses under a department.** New table `portal_degree_courses` and `lib/degree-course-store.js` (list, add, rename, years, turn off; nothing is deleted). **A department with no active course is its own single course**, so ULLMS needs no data and no new question; a second course is only added where a department really has different degrees. The sign-up will ask for a degree course only when a department has two or more.
- **A department that still has degree courses cannot be deleted** (the admin gets the same "no" as for a department with students, not a database error).
- **Two new collections for students:** *Degree handbook* and *Timetable*. They are ordinary categories (the admin can rename or switch them off in Settings), they sort after the six old ones, and a category the admin already made with the same name is not duplicated. Each has a proper heading on the student page.
- **Database:** the schema version is raised, so a database that is already prepared runs the new statements once. Row Level Security is on for the new table. `supabase/schema.sql` and the start-up schema say the same.
- **Nothing existing changed for a student's data:** no resource, student or department row is touched.
- **Tests:** new `tests/study-period.test.js` (14 tests) and `tests/degree-course-store.test.js` (26 tests): the rule, strict input, hostile names stay parameters, rename and turn off, the schema text of both files, the version in both places, the two categories and the six old ones untouched. The SQL was also run on a real PostgreSQL 16: an empty database twice, the start-up statements twice, an old database upgraded, and every store statement.

## A calm error page for the admin pages

- **When an admin page cannot load, the admin sees a proper page** instead of one bare sentence on a white screen: the same admin shell and menu (the page's own entry is marked), the heading "This page did not load", one plain sentence about what could not be done, "Nothing you did caused this, and nothing was lost.", a **Try again** button, **Back to Overview**, and the **Reference** number (the `X-Request-Id`), so a screenshot leads straight to one log line. Nothing from the error itself is printed.
- **Nine pages use it:** Overview, Representatives, Universities & links, Site pages, Data & storage, Add resource, Translator, Students and the Developer messages page. The sentences and the status codes (500 for a fault, 503 for a service that is down) are the ones the pages had before.
- **Size:** admin pages 36 KB of the 40 KB budget; support pages unchanged.
- **Tests:** new `tests/admin-error-state.test.js` (7 tests): shell and menu entry, the sentences and buttons, an unsafe id or message cannot break the page, the retry script, the nine pages, the status codes, token-only styles.

## Kinder empty lists on the admin pages

- **Empty lists say what is true and what to do next.** Overview (alerts: "All quiet. New alerts will appear here."; announcements: write one above and students will see it), Active sessions, Universities, Faculties, Departments, campus requests ("You are all caught up.") and the Students table ("Try a different search, or clear the filters.").
- **A quiet box** (dashed border, soft surface, muted text, all theme tokens) is used for the two lists on the Overview; the other lists already had the shared box.
- **Nothing else changed:** no query, no new element, no behaviour.
- **Tests:** new `tests/admin-empty-states.test.js` (5 tests): each sentence, the old bare sentences gone, the shared box on the Overview, token-only style, no blaming words or exclamation marks.

## "Today" strip on the admin Overview

- **A short "Today" block under the welcome:** three numbers the page already loads (locked accounts, new alerts, student accounts against the limit), each one a link, and three quick actions: Add resource, Post announcement, Representative requests. A number that needs the admin gets a warning-coloured border.
- **A calm sentence:** when no account is locked and no alert is new, the block says "Nothing needs you right now. You can take a breath."; otherwise it says "One at a time is fine." Singular and plural are right ("1 locked account").
- **No new database query.** The alerts and announcements sections got an `id` so the links can jump to them.
- **Size:** admin pages 35.8 KB of the 40 KB budget; support pages unchanged.
- **Tests:** new `tests/admin-today-strip.test.js` (6 tests): order on the page, same five queries, link targets, the calm sentences, plural forms, token-only styles.

## Grouped admin menu and a calm sign-in page

- **The admin menu is in five groups** instead of one flat list of twelve: Overview, People (Students, Representatives), Content (Add resource, Universities & links, Site pages, Translator), Communication (Developer messages, Support requests), System (Data & storage, Active sessions, My sign-in). Each group has a small quiet label; the Overview stands alone. Every page is still one click away, the open page is still marked, and the two new-message badges work as before.
- **Calm admin sign-in page.** The sign-in card follows the theme tokens (surface, text, border), with the same soft wash as the workspace, a roomy 16 px card and a short fade-in (off with reduced motion). The sign-in behaviour is unchanged.
- **Size:** the admin pages are 35.6 KB of the 40 KB budget; support pages are unchanged.
- **Tests:** new `tests/admin-nav-groups.test.js` (6 tests): five groups in order, one group per link, every old address once, labels and order, one open page and the badges, token-only label styles, the sign-in page loads the calm layer last.

## A calm admin workspace

- **New stylesheet `admin-calm.css`**, loaded last on every admin page. The admin pages are quieter and roomier: a soft wash of the theme colour at the top of the page, a light sidebar (the heavy dark block is gone) where the open page is a soft pill, rounder cards with soft shadows, larger numbers, pill buttons, softer notices, a slightly larger base text size and a calm 320 ms fade-in of the page.
- **Every colour is a theme token.** The older admin palette (`--admin-bg`, `--admin-text`, ...) now points at the tokens, so the admin pages follow Light, Dark, Night and every tone (Rose, Lavender, Eye care, Sepia, Ocean, Forest, Sunset) and stay inside the contrast contract. The file has no raw hex colour; motion uses the duration tokens, so reduced motion switches it off; focus rings use the focus token.
- **Overview opens with a welcome block:** "Administrator · ULLMS", a greeting by the hour of the person's own clock (Good morning / afternoon / evening) and one calm sentence. No numbers are invented; the figures below stay as they were.
- **Size:** the new file is 1.6 KB gzip; the admin pages are 35.4 KB of the 40 KB budget. The support pages do not load it (38.5 KB, unchanged).
- **Tests:** new `tests/admin-calm-workspace.test.js` (10 tests): link order, no raw colours, old palette on the tokens, allowed text-on-surface pairs, button pair, motion and focus tokens, welcome block, size budget.

## Sign-in busy state, sign-in and staff-page tests, two more stylesheets on the tokens

- **Admin sign-in button:** while the sign-in is sent the button shows a small spinner inside itself and carries `aria-busy="true"`. The text and the width do not change, the button is not disabled (it would leave the tab order mid-request), a second send is stopped, and coming back with the Back button clears the busy state. The spinner stops turning when the person asked for less motion. The page now links `admin-a11y.css`, where the spinner is styled (tokens only).
- **Tests for sign-in behaviour:** `tests/signin-behaviour-and-staff-isolation.test.js` renders the real admin sign-in page and checks: password-manager attributes, first field focused, username kept and password never echoed after a wrong password, the lock message counting down from the real wait, the Caps Lock hint, Show / Hide, the busy state, and the same attributes on the support sign-in. The page's inline script runs against a small fake page, exactly as shipped.
- **Staff pages carry no student scripts, for the whole list:** every page file of the admin, developer and support spaces, the `/team` hub and collaboration matches the staff-page pattern; the representative, public and student addresses do not; no staff file or shell asks for `site-preferences.js`, the chat panel or the language list; the server and the boot script hold the same pattern.
- **Design tokens:** `admin-storage.css` and `site-editor.css` use `--sp-*` and `--r-*` for every gap, margin, padding and radius that is on the scale (4, 8, 12, 16, 24, 32 px; 6, 10, 16 px and the pill). Off-scale values (14, 18, 20 px and similar) were left as written, so nothing looks different. A test fails if an on-scale pixel value comes back.
- **Design tokens:** `team.css` (support and `/team` hub) and `workspace-chat.css` (collaboration chat) now use `--sp-*` and `--r-*` for every gap, margin, padding and radius that is on the scale (73 and 21 values). Off-scale values are left as written, so nothing looks different. The support CSS stays under its 40 KB gzip budget (38.5 KB).
- **Admin log out confirm page:** the no-JavaScript fallback of the Log out button is drawn in the shared admin layout (shared head, top bar, skip link, one `<main id="admin-main">`) instead of its own HTML document. A person who is not signed in is sent to the sign-in page. The sign-in page itself is still its own document.
- **Clear messages when a representative shares video links:** the message now names what is wrong instead of one general sentence: "Add a title for the video.", "Add the course name.", "Choose a semester from 1 to 8.", and for the link "Paste a video link.", "The link must start with https:// (not http://).", "That is not a web address…" or "Only YouTube and Google Drive links are accepted.". Several problems are told together. With many links, course and semester are checked once, each bad link says its line ("Line 2: …"), and the limit message says how many were added. Which links are accepted did not change.
- **Support pages: G then I, D or B** go to Inbox, Dashboard and Bot and replies (`G` waits 1.5 seconds for the second key). The keys click the matching link of the support menu, so the loader works as for a mouse click; they are off while typing, with Ctrl, Alt, Meta or Shift, and while the list is open, and they do nothing on pages without the support menu. The `?` list shows them.
- **Tests:** the token test covers four stylesheets; two new tests for the log out confirm page; new tests for the link messages and for the go-to keys.

## Sign-in forms, default-details warning, representative accessibility, browser test file

- **Show / Hide password:** the admin and developer "choose your own sign-in details" forms have a Show / Hide button on the current, new and confirm fields (not on the verification token). The buttons and hints are plain browser code written once in `lib/staff-account-form.js`; nothing is sent anywhere.
- **Live hints:** a strength line under the new password ("Too short: 4 more characters needed.", "Add at least one letter and one digit.", "Too easy to guess", "Strong password.") and a line under the confirm field that says whether the two passwords match. It is advice only: the server rules in `lib/staff-credentials.js` stay the only judge. Both forms now put the label and the field side by side (`<label for>`), because a button must not sit inside a label.
- **Deep health check:** `/healthz?deep=1` and `/team/develop/health` (developer session only) now add `staff` (`own` / `default` / `unknown` per role) and `warnings` (one sentence per role that still signs in with the `.env` default). It is a warning, not a failure: `ok` and the status code do not change. The public `/status` page does not get this part. The warning is not in `lib/config.js`: that file runs before any database exists, so it cannot know.
- **Representative workspace accessibility:** the skip link now lands on a `<main tabindex="-1">` on the workspace, the "request access" page and the sign-in page (no ring around the whole page); the side navigation has a name; the submissions table has a screen-reader caption and `scope="col"` headings; three `<aside>` elements inside `<main>` (quick actions, send-page side column, chat list) are a labelled section / plain blocks now, so no loose complementary landmark is left.
- **Browser test file prepared:** `tests/e2e/accessibility.e2e.js` (Playwright + axe-core) opens the public pages and the sign-in pages at desktop and phone size in light and dark and fails on serious or critical findings. `npm run test:e2e` runs it; it is skipped, with a reason, unless `E2E_BASE_URL` is set and the two packages are installed (`npm install --no-save`). `npm test` does not run it and `package.json` gains no dependency.
- **Tests:** new `tests/staff-form-and-health-warning.test.js` (14), `tests/representative-accessibility.test.js` (7), `tests/e2e-prepared.test.js` (6).

## Admin and developer sign-in details in the database (second part)

- **Audit labels:** the admin name written into audit rows, notifications and team chat now comes from the stored admin username (`adminUsername(store)`), not from `.env`, in `server.js`, `api/representative.js` and the admin, support and collaboration pages. The support sign-up and staff pages also refuse the stored admin name.
- **Reset:** `npm run reset:staff -- admin|developer` deletes the stored row after a typed confirmation (`--yes` skips it) and writes a security event; the role then signs in with the `.env` default and must choose new details. On the developer's "My sign-in" page, a second form resets the **admin** (never the other way round) and asks for the developer's password and verification token again; it ends every admin session, writes an event and raises an alert.
- **Alerts:** changing admin or developer details, or resetting the admin, raises a developer notification and, when `DEV_EMAIL` and SMTP are set, an e-mail.
- **Warning:** the developer system page has two checks ("Admin / Developer sign-in details chosen") that stay red while a role still uses the `.env` default.
- **Passwords:** a short list of common passwords, passwords with three or fewer different characters, number runs and passwords that contain the username are refused.
- **Tests:** `tests/staff-credentials.test.js` now has 11. Whole suite: 744 tests, 740 pass, 3 fail (the same 3 as before), 1 skipped.

## Admin and developer sign-in details in the database (first part)

- **Where the details live:** new table `portal_staff_credentials` (one row per role: `admin`, `developer`) with the username, a salted scrypt hash and a `must_change` flag. The plain password is never stored. The table is created with the other platform tables and is also in `supabase/schema.sql`.
- **`.env` is the default, not the login:** `ADMIN_USERNAME` / `ADMIN_PASSWORD` and `DEV_USERNAME` / `DEV_PASSWORD` are used only while a role has no row (first start, or after a reset). The first sign-in with them stores a row that must be changed. Once a row exists, the `.env` password no longer opens the door, so a leaked `.env` is not a way in after the first change.
- **Forced first change:** an admin or developer who signed in with the default details can open only the account page (`/team/admin/account`, `/team/develop/account`). Every other admin page, admin route, support lookup, developer page and developer API refuses until new details are saved.
- **Changing details:** the current password is always asked; the developer also types the verification token again. Wrong attempts count toward the sign-in throttle and the device block. After a change every session of that role ends and the person signs in again. A security event is written.
- **Rules for new details:** username 4-40 characters; password 12-128 characters with a letter and a digit; the `.env` defaults cannot be kept; the username must differ from the other role's, and the password from the other role's default and from the verification token.
- **Sessions follow the database name:** `lib/admin-auth.js` and `lib/developer-auth.js` compare the session with the stored username, so a renamed admin or developer stays signed in under the new name only.
- **Still open:** audit labels that still read `ADMIN_USERNAME` from `.env`, a reset command, e-mail alerts on a change, health-page warning while defaults are in use.
- **Tests:** `tests/staff-credentials.test.js` (9); four older tests updated (eleven admin shell pages, the permission table, the direct session check list, the admin sign-in fake store). Whole suite: 742 tests, 738 pass, 3 fail (the same 3 as before), 1 skipped.

## Developer and support shells: skip link, main target, table captions

- **Developer shell** (`lib/developer-ui.js`): a "Skip to main content" link at the top of every developer page, and `<main id="dev-main" tabindex="-1">` as its target. The side navigation already had a label.
- **Support shell** (`component/team-ui.js`): it already had a skip link; its `<main id="main">` now takes focus (`tabindex="-1"`), so the link really moves the keyboard to the page.
- **Tables:** the nine developer tables (accounts, overview audit, database, hacker hall x2, security x4) and the four support tables (inbox, bot answers, staff x2) have a screen-reader-only caption and `scope="col"` headings; an empty heading cell now holds the hidden word "Action".
- **Styles:** both shells load the small `pages/css/admin-a11y.css` (made for the admin shell). Its skip-link rule is written as `body a.admin-skip-link` so the developer shell's `.dev-body a` colour cannot make the link unreadable.
- **Tests:** `tests/staff-shell-accessibility.test.js` (3). Whole suite: 733 tests, 729 pass, 3 fail (the same 3 as before), 1 skipped.

## Developer pages and APIs ask the permission table

- **`developerAuth.require(req, res, { api, capability })`** now asks `lib/permissions.js` after the session check. Without a `capability` it asks `developer.console.use`. A capability the developer does not hold, or one that is not in the table at all, answers **403** (JSON for an API, "Not allowed." for a page) and returns nothing; not signed in is still a redirect (page) or 401 (API).
- **Six new developer-only capabilities:** `developer.accounts.view`, `developer.database.view`, `developer.security.manage`, `developer.sql.run`, `developer.data.export` (JSON export, audit export, backup) and `developer.settings.manage`. The developer pages, `api/developer.js`, the deep health route, the settings route in `server.js` and the developer side of the team conversation each name theirs. The downloads and the SQL query no longer share the console capability, so a later change (such as a fresh password check, DEV-12) has one place to start.
- **Same answers as before** for a signed-in developer and for a visitor who is not signed in.
- **Tests:** `tests/developer-capability-guards.test.js` (4) and an updated `tests/permissions.test.js`. Whole suite: 730 tests, 726 pass, 3 fail (the same 3 as before), 1 skipped.

## Admin pages, routes and APIs ask the permission table

- **`adminMay(req, store, capability)`** (in `lib/admin-auth.js`) is true only for a valid admin session **and** a capability that `lib/permissions.js` lists for the admin role. All ten admin pages, the admin routes in `server.js` (announcements, account limit, notifications, add resource), `api/admin.js` and the admin routes of `api/representative.js` use it instead of `isAdminAuthenticated`. Same answers as before (sign-in redirect for pages, 401 for APIs); the difference is that a rule now changes in one table.
- **Eight new capabilities** in the table, all admin-only: `admin.students.manage`, `admin.representatives.manage`, `admin.storage.view`, `admin.sessions.manage`, `admin.resources.add`, `admin.settings.manage`, `admin.site.edit`, `admin.translator.manage`.
- **Not changed:** the developer pages and APIs and the support staff lookup in `lib/team.js` (an admin who signed in is accepted as support staff there, then every support page asks `can(...)` as before).
- **Tests:** `tests/admin-capability-guards.test.js` (4) and an updated `tests/permissions.test.js`. Whole suite: 726 tests, 722 pass, 3 fail (the same 3 as before), 1 skipped.

## Admin accessibility: skip link, landmarks, table captions

- **Skip link.** Every admin page (and the developer-messages page that uses the admin shell) starts with a "Skip to main content" link. It stays off-screen until it gets keyboard focus, then moves focus to `<main id="admin-main">`. The skip link and the screen-reader-only class live in the new `pages/css/admin-a11y.css` (theme tokens only), linked from `adminHead`.
- **Landmarks.** The side menu `<nav>` now has its own label ("Admin sections"). The two paging bars (student list and link list) were a `<div>` with an `aria-label`, which a screen reader ignores; they are `<nav>` elements now.
- **Tables.** The four admin tables (students, languages, data retention, database tables) have a caption that only a screen reader shows, and every column heading has `scope="col"`.
- **Sorting.** No admin table sorts by clicking a column heading (the translator page sorts with a drop-down), so there is nothing that needs `aria-sort`.
- **Tests:** `tests/admin-accessibility.test.js` (6). Whole suite: 722 tests, 718 pass, 3 fail (the same 3 as before: no `.github/` folder, old report file still in the zip), 1 skipped.

## Developer session warning five minutes before the end

- `lib/developer-auth.js` sets a second cookie `devSessionEnds` (the end time in milliseconds, path `/team/develop`, not HttpOnly, nothing secret) at sign-in and clears it at sign-out. `pages/js/developer-session.js` (loaded by the developer shell) shows a banner with a countdown from five minutes before the end, with a "Sign in again" link that opens the sign-in page in a new tab; a new sign-in changes the cookie and the banner goes away; at the end it says the session has ended. Styles in the new `pages/css/developer-session.css` (tokens only; `developer.css` is at its size limit).
- **Tests:** `tests/developer-session-warning.test.js` (4). Whole suite: 716 tests, 712 pass, 3 fail (the same 3 as before), 1 skipped.

## Shortcut list under "?", bars stay still in the cross-fade, menus ask the permission table

- **Keyboard shortcuts on staff pages (`pages/js/staff-shortcuts.js`).** `?` shows or hides a list, `/` jumps to the search box (only where the page has one; the list shows it only then), `Esc` closes. Nothing happens while typing in a field or with Ctrl, Alt or Meta held. The list is a dialog (focus goes in and returns to where it was). Loaded on staff pages only.
- **Cross-fade:** the student nav bar, the staff top bars and the floating controls get a `view-transition-name`, so they stay still while the page fades.
- **Permissions:** the Escalations and Staff links, the Admin link, the bot settings card, "Send to admin", the Backup card and the escalation answer form now ask `can(role, capability)`; same results as before.
- **Tests:** `tests/staff-shortcuts-and-role-checks.test.js` (6). Whole suite: 712 tests, 708 pass, 3 fail (the same 3 as before: no `.github/` folder, old report file still in the zip), 1 skipped.

## Page cross-fade, prefetch on hover, Back keeps the scroll place, friendly empty inbox, one permission table

- **Cross-fade between pages (`pages/css/loading.css`).** `@view-transition { navigation: auto; }` with a 0.18 s fade, only inside `prefers-reduced-motion: no-preference`. Browsers without cross-document view transitions load the next page as before. Checked in Chromium: a transition runs on the next page with normal motion and none with reduced motion.
- **Prefetch on hover (`lib/speculation.js`, `server.js`).** Student and public pages carry one `speculationrules` script: `prefetch`, eagerness `moderate` (only when the pointer rests on or presses a link). Skipped: `/api/*`, anything with `logout`, `signout`, `export`, `download` or `backup` in the path, every `/team/*` address, and links marked `download`, `nofollow` or `target="_blank"`. Staff pages never get the tag (opening a conversation page marks messages as seen). The report-only CSP allows `'inline-speculation-rules'`. Checked in Chromium: of seven links only the normal one (with its query) was fetched.
- **Back / Forward keep the scroll place (`pages/js/scroll-memory.js`).** The student library and dashboard draw from the API after the page loads, so the browser restored the scroll position before the content existed and Back landed at the top. The position is kept in `sessionStorage` (`ullms-scroll-v1:<address>`, so sign-out clears it with the other `ullms-` keys) and put back after each drawing, only on Back / Forward. Checked in Chromium on a page that draws 400 ms late: 1800 px before, 1800 px after Back, 0 on a fresh visit.
- **Support inbox empty states (`lib/inbox-empty.js`).** Instead of "Nothing here right now." each filter has its own line in English and Sinhala ("Inbox zero — nice work."), and a search that finds nothing shows the words (escaped) it looked for. The Sinhala lines are a first draft for a Sinhala speaker to read.
- **One permission table (`lib/permissions.js`).** Five roles, 13 capabilities; `can`, `isAllowed`, `rolesFor`. `req.team.allow(res, ...)` now takes a capability name (an array of roles still works). The bot switch, staff management, escalation review, chat export and the admin / developer chat clear now ask the table; the answers are the same as before (all admin-only).
- **Tests:** four new files, 25 tests: `permissions.test.js` (every role × capability), `inbox-empty-state.test.js`, `scroll-memory.test.js`, `prefetch-and-page-transition.test.js` (rules as data, the real server's student and staff pages). Whole suite: 706 tests, 702 pass, 3 fail, 1 skipped; the 3 failures are the same as before this change (the zip has no `.github/` folder and still holds `ULLMS-UPDATE-REPORT.md`).

## Signing out clears the kept copies: one place, tested

- The copies the student pages keep in `sessionStorage` (library, menu, dashboard) are removed on sign-out by `pages/js/app-runtime.js`, which every page loads: it removes every key that starts with `ullms-`, on the logout form of this tab and on the logout event from another tab, then goes to sign-in. All three kept keys start with `ullms-`.
- Removed the second, duplicate logout listener from `pages/js/library.js`.
- **Tests:** `tests/student-logout-clears-kept-copies.test.js` (3): every kept key has the prefix and nothing goes to `localStorage`; `app-runtime.js` clears them on both logout paths and leaves other keys; `library.js` has no listener of its own.

## The dashboard is a frame too: every student page now draws from the API

- **New route `GET /api/student/dashboard`** (`api/student.js`, in `api/registry.js`): `{ name, semester, department, faculty, university, stats, categories, bySemester }`; text and numbers only (no index number, no e-mail). 401 / 403 (profile not complete, with the page to go to) / 503, always `no-store`; the three reads (activity, library, categories) are asked together.
- **`/account` sends only a frame** (hero, empty boxes with ids, the menu frame) and the scripts `portal-menu.js` then new `pages/js/dashboard.js`, which keeps the last answer in `sessionStorage`, draws the profile card, the four number cards, the category cards and the semester bars with `textContent`, and moves to sign-in / complete-profile on 401 / 403. The welcome-back note stays on the server (it holds no data). `portal-menu.js` also fills the dashboard's own Pin Board box.
- **`lib/dashboard-stats.js`**: the number functions moved out of `pages/account.jsx` unchanged (plus `buildDashboard`).
- **Removed dead code from `pages/account.jsx`:** the server-drawn menu (`renderPinBoard`, `renderAnnouncementBanner`, the category links, the default category list); `renderStudentSidebar` is the frame only.
- **Tests:** `tests/student-dashboard-api.test.js` (4), one more in `tests/student-menu-script.test.js`; the dashboard test in `tests/student-self-service.test.js` and the learn test in `tests/student-library-api.test.js` follow the frame.

## The settings page is a frame too

- **`/account/settings` no longer reads the categories** (one database read less on every view and every form post). Its sidebar is the same menu shell as the learning page, filled by `pages/js/portal-menu.js` from `GET /api/student/portal`; the script is added at the end of the page. The form, tabs and checks are unchanged.
- `portal-menu.js` works without a notice box (settings has none) and takes the semester for the category links from the address, else from the student's own semester (`data-semester` on the menu list), else 1.
- The dashboard still draws its own menu on the server: its category cards, Pin Board panel and notices need the same data in the page.
- **Tests:** two more in `tests/student-menu-script.test.js` (8 in all).

## The learning page is a frame: the menu comes from the API

- **`/account/learn` no longer reads the database for the menu.** The three reads (categories, Pin Board, announcements) are gone from the page; it sends the frame (sidebar shell, notice box, semester tabs, search box) and two scripts. New `pages/js/portal-menu.js` asks `GET /api/student/portal`, shows a kept copy from `sessionStorage` at once and replaces it with the fresh answer, and draws everything with `textContent`; a pin link that is not `https` goes nowhere; dismissing a notice drops the kept copy.
- **`pages/js/library.js`** reads the category links again whenever they are needed, takes menu clicks from the menu list, listens for the `ullms-menu-ready` event, and falls back to the first category when the one in the address is not in the menu. The address category is only checked for its shape on the server.
- The dashboard and the settings page still draw their own menu on the server (same function, `shell` off).
- **Tests:** `tests/student-menu-script.test.js` (6).

## One sign-in rule for every student route, and the menu data route

- **The older student routes now use the same sign-in check as the account pages** (`getSessionUsername`): rating, pins (add and remove), click, announcement dismiss (`api/public.js`) and `GET /api/birthday` (`api/birthday.js`). Before, they only looked at the session, so an account that still had to verify its e-mail could rate, pin and click; it now gets **401** (the birthday route answers `signedIn: false`) when e-mail verification is required and mail works. A site with no mail service behaves as before.
- **New route `GET /api/student/portal`** (`api/student.js`, listed in `api/registry.js`): what the student menu shows, as `{ categories, pins, announcements }` (pins at most 5, announcements at most 10, only the fields the menu needs, an unknown severity becomes `info`). No session (or e-mail not verified) is **401**, a profile that is not complete is **403** with the page to go to, the database down is **503**; always `no-store`. The three reads are asked together. No page uses it yet.
- **Tests:** `tests/student-routes-one-signin.test.js` (12) and `tests/student-portal-api.test.js` (3).

## The learning library gets its data from the API

- **New route `GET /api/student/library`** (`api/student.js`, new; listed in `api/registry.js`): the library of the student's department and the ids the student pinned, as `{ database, pinnedIds }`. It uses the same sign-in check as the account pages (an account that still has to verify its e-mail is not let in), so no session is **401**, a profile that is not complete is **403** with the page to go to, the database down is **503**; always `no-store`. The two reads are asked together and the department's library is kept in memory for 30 seconds (`lib/library-data.js`, moved unchanged out of the account page; the dashboard uses the same copy).
- **`pages/account.jsx`** (learning page) no longer reads the library or embeds it in the page: it asks for the menu data only (categories, pins, announcements) and sends a frame. The 150-line inline script moved to **`pages/js/library.js`** (a static file): it shows the last answer from `sessionStorage` at once, replaces it with the fresh answer, goes to sign-in on 401 and to the profile page on 403, and shows "The library could not be loaded" when nothing could be shown. Headings are built from each menu link's `data-label` with `textContent` (no markup from data). `pages/account.jsx` is 1,649 lines (was 1,869).
- **Tests:** new `tests/student-library-api.test.js` (10 tests); `tests/student-pages-parallel.test.js` now expects three reads and no library read.

## About, Services and Contact get their text from the API

- **New route `GET /api/site-content?page=about|services|contact`** (public, `api/public.js`, `api/registry.js`): answers `{ page, html }`, the finished `<main>` block built by `lib/site-content.js` from what the admin saved (text escaped, links checked). A missing or other `page` is a 400 JSON (`no-store`); a failing build is a 503 JSON (`no-store`); a good answer is cached for a minute. The admin's Save and Reset still clear the memory copy, so an edit shows at once in the API.
- **`pages/about.jsx`, `services.jsx`, `contact.jsx`** are frames now: they no longer call the site-content store; they keep the `<title>`, description, menu and footer, and send an empty `<main id="siteMain">` with a "Loading…" line and a `<noscript>` line. **`pages/js/site-main.js`** (new) asks the API and puts the block in; on failure it shows "This page could not be loaded. Please reload."
- **`pages/js/story-switch.js`** waits for the text: it starts at once if the story is on the page, otherwise when `site-main-ready` fires.
- **Trade-off to know:** the text of these three pages is no longer in the first HTML, so a search engine that does not run scripts sees only the title and description; the first paint shows "Loading…" for about one request.
- **Tests:** new `tests/site-content-api.test.js` (9 tests).

## Home page notices come from the API (first page moved to "pages hold no data")

- **New route `GET /api/announcements`** (public, in `api/public.js` and `api/registry.js`): up to 3 notices as `{ id, severity, title, message }`; `severity` is always one of `info`, `success`, `warning`, `critical`; a missing text is an empty string. Cached for a minute on success, `no-store` with a 503.
- **`pages/index.jsx`** no longer reads the database or escapes text: it sends an empty hidden banner and one script. The page is the same for everybody and does not depend on the database, so the edge cache can keep it. **`pages/js/public-announcements.js`** (new) asks the API and writes each notice with `textContent` (never as HTML); if the API fails or answers nothing, the banner stays hidden.
- **`pages/css/global.css`:** `.public-announcement-banner[hidden]` is `display: none` (the banner is a grid, which would otherwise ignore `hidden`).
- **Tests:** new `tests/home-announcements-api.test.js` (7 tests); `tests/public-edge-cache.test.js` now checks that the home page holds no data.

## Small clean-ups: one username rule, a pinned escape helper, an honest header comment

- **`pages/team/admin/users.jsx`** no longer keeps its own copy of `normalizeUsername`; it imports the one in `lib/student-profile.js` (a test compares the old private rule with the shared one on 18 values: same answers).
- **`pages/account.jsx` `escapeHtml`** was left as it is. A new test pins what it does (it escapes the five characters in a string and **throws** on a number, `undefined`, `null` or an object) and shows that `lib/html.js` `escapeHtml` answers differently for those values, so the two must not be swapped without checking each call.
- **`lib/support-store.js`** header comment fixed (it said `portal-store.js` is about 3,000 lines; it is now a small base file) and now points to `lib/support-schema.js`.
- **Tests:** new `tests/small-cleanups-and-escape.test.js` (6 tests).

## Student sign-in helpers moved out of the account page

- **`lib/student-signin.js`:** `SESSION_TTL_SECONDS`, `startSession`, `makeSessionCookie`, `getSessionToken`, `getSessionUsername`, `effectiveSettings` and `verifyPassword` moved out of `pages/account.jsx` **unchanged** (the moved text was compared with the old file; the functions only got `export`). They write no markup; they use the request, response and store they are given. The password hashing that sign-up, reset and settings do inline stayed in the page (it was not part of this block); `timingSafeEqual` is no longer imported by the page.
- **`pages/account.jsx`** is 52 lines shorter (1,921 to 1,869); its limit in `tests/file-size-baseline.json` was lowered.
- **`tests/session-table.test.js`** and the first row of the session table in `ARCHITECTURE.md` now point to the new file for the cookie text and the lifetime.
- **Tests:** new `tests/student-signin-split.test.js` (8): cookie flags and lifetime (Secure behind HTTPS); the token read only from `sessionToken`; not signed in for no cookie, an unknown token or an unverified e-mail (and the legacy account exception); the mail fallback; a started session (43-character token, 24 hours or 30 days, user agent and address hash handed to the store, matching cookie); the password check with a right, wrong and broken hash; the page imports them, bundles with esbuild and loads; the lowered limit.

## Student sign-up and profile rules moved out of the account page

- **`lib/student-profile.js`:** `normalizeUsername`, `validateStudentProfile`, `normalizeOrganizationRequestName`, `isStudentProfileComplete`, `normalizeUniversityIndexNo`, `normalizeUniversityEmail`, `normalizeTelephone`, `isValidBirthDate` and the `GENDER_OPTIONS` list moved out of `pages/account.jsx` **unchanged** (the moved text was compared with the old file; the functions only got `export`). They read nothing but their arguments and write no markup, so the page looks and behaves the same. The page imports the four it uses; pages are bundled, so the import resolves like the other `lib/` imports.
- **`pages/account.jsx`** is 140 lines shorter (2,061 to 1,921); its limit in `tests/file-size-baseline.json` was lowered.
- **Tests:** new `tests/student-profile-split.test.js` (10): the gender list and username rule; index number, email and organization-name cleaning (including that a line break becomes a space, as before); telephone and birthday rules; a good profile accepted and cleaned; each refusal message in its order; "Not listed" choices; the completeness test field by field; the page imports them, **bundles with esbuild like the page renderer and loads**, and defines none of them; the lowered limit.

## Support accounts table setup moved to its own file

- **`lib/support-schema.js`:** the Supabase side of the support store (`SCHEMA_SQL`, the two schema markers `support-schema-v1` and `support-schema-v2`, `SUPPORT_TABLES`, `applyV2` and `ensure`) moved out of `lib/support-store.js` **unchanged** (the moved text was compared with the old file; the only edited line is `store.ensurePlatformSchema()` becoming the handed-in `ensurePlatformSchema()`), built by `createSupportSchema({ getPool, ensurePlatformSchema })`. The support store hands both in as small functions that look the real ones up when they run, so a store that is replaced later is still used. `SUPPORT_TABLES` is still exported from `lib/support-store.js`.
- **`support-store.js`** is 73 lines shorter (836 to 763). It is under the 800-line general limit now, so it left `tests/file-size-baseline.json`.
- **Tests:** new `tests/support-schema-split.test.js` (9): the exact function list and the table list; a prepared database costs the platform check plus two cheap reads, no transaction, and is remembered; a new database is prepared in one transaction in the same order and then gets the approval column; only the second step missing needs no transaction; a failed step rolls back, returns the connection and is tried again; a failing platform check is not remembered and calls made together share one run; the markers are in `supabase/schema.sql`; the real support store looks the platform check up when it runs; the store file holds no schema text and left the baseline.

## Database schema preparation moved to its own file

- **`lib/platform-schema.js`:** `ensurePlatformSchema` (with `applyHardening`, the schema version number `PLATFORM_SCHEMA_VERSION` and the `PROTECTED_TABLES` list) moved out of `lib/portal-store.js` **unchanged** (the moved text was compared with the old file: identical), built by `createPlatformSchema({ getPool, insertSitePhrases })`. The phrase insert belongs to the site content piece, which is built after the schema piece (that piece needs the schema check), so the store hands it in as `(...args) => insertSitePhrases(...args)`; it is looked up only when the schema runs, which is after the store is built. The old Redis import stays in the store. **To add a column or table, edit `lib/platform-schema.js` now** (the recipes in `ARCHITECTURE.md` and the comment in `supabase/schema.sql` say so).
- **`portal-store.js`** is 454 lines shorter (876 to 422). It is under the 800-line general limit now, so it left `tests/file-size-baseline.json`; the older split tests accept that (`baseline[...] ?? 800`).
- **Tests:** new `tests/platform-schema-split.test.js` (9): the exact function list; a prepared database costs one query, no transaction, and is remembered; a new database is prepared in one transaction in the same order (lock, tables, phrases, indexes, security, version row, commit); all 22 index statements and Row Level Security for every listed table; a failed step rolls back, returns the connection and is tried again next time; calls made together share one preparation; the version equals the one in `supabase/schema.sql`; the real store reaches the real phrase insert; the store file holds no schema text and is under the limit. Two older tests that read `portal-store.js` as text now read the new file.

## Resource reading and saving moved to their own file

- **`lib/resource-store.js`:** `getPortalDatabase` (with its loader), `saveResourceInTransaction`, `saveResource` and `bulkSaveResources` moved out of `lib/portal-store.js`, built by `createResourceStore({ getPool, memo, memoSeconds, ensureLegacyImport, getResourceCategories, validateVisibility })`. The code is unchanged except that the 30-second memory time is handed in as `memoSeconds` instead of read from the store's constant. The piece is built after the resource meta piece (it reads the categories); the representative piece still receives `saveResourceInTransaction`. The result is unpacked into the same names.
- **`portal-store.js`** is 125 lines shorter (1,001 to 876); its limit in `tests/file-size-baseline.json` was lowered.
- **Tests:** new `tests/resource-store-split.test.js` (8): the exact function list, the department list kept in memory per department and grouped by category, semester and subject (same subject in any letter case), one save in one transaction, a save to chosen departments checking they are active, a failed save rolled back, the bulk import limits and row numbering with only the first 25 errors kept, the real store offers the three public ones, and the lowered limit.

## Organization lists and request review moved to their own file

- **`lib/organization-review-store.js`:** `getActiveDepartments`, `getSignupOrganizationOptions` (with their two loaders), `getPendingOrganizationRequests` and `reviewOrganizationRequest` moved out of `lib/portal-store.js`, built by `createOrganizationReviewStore({ getPool, memo, memoSeconds })`. The code is unchanged except that the 60-second memory time is handed in as `memoSeconds` instead of read from the store's constant. The import of `getOrCreateOrganizationId` moved with them. `deleteOtherStudentSessions` sat between them but needs the session memory, so it stays in the store. The result is unpacked into the same names.
- **`portal-store.js`** is 131 lines shorter (1,132 to 1,001); its limit in `tests/file-size-baseline.json` was lowered.
- **Tests:** new `tests/organization-review-store-split.test.js` (8): the exact function list, both lists kept in memory for the handed-in time, pending requests with the student count, an unknown request rolled back, rejecting without moving anything, approving moving the waiting students in one transaction, the real store offers all four, and the lowered limit.

## Developer console queries moved to their own file

- **`lib/developer-console-store.js`:** `exportTable`, `runReadOnlyQuery` and `getConsoleSchema` moved out of `lib/portal-store.js` **unchanged**, built by `createDeveloperConsoleStore({ getPool, ensurePlatformSchema })`. The import of the console checks (`lib/dev-console.js`) moved with them, so the store no longer imports that file. The result is unpacked into the same names, so the developer console, export and backup code did not change.
- **`portal-store.js`** is 64 lines shorter (1,196 to 1,132); its limit in `tests/file-size-baseline.json` was lowered.
- **Tests:** new `tests/developer-console-store-split.test.js` (7): the exact function list, the export refusing an unlisted table and capping at 10,000, a non-read refused before a connection is taken, a read running READ ONLY with the timeout cut to its range, capped, rolled back and the connection returned, the schema grouped by table, the real store offers all three, and the lowered limit.

## Admin resource queries moved to their own file

- **`lib/resource-admin-store.js`:** `getAdminResources` (plain and paged), `updateResourceDetails`, `setResourceActive`, `deleteResource` and `updateResourceVisibility` moved out of `lib/portal-store.js` **unchanged**, built by `createResourceAdminStore({ getPool, ensurePlatformSchema, validateVisibility })`. The visibility checker stays in the store (the resource save uses it too) and is handed in. The result is unpacked into the same names, so the admin pages, the cache clearing around these functions and the API list did not change.
- **`portal-store.js`** is 202 lines shorter (1,398 to 1,196); its limit in `tests/file-size-baseline.json` was lowered.
- **Tests:** new `tests/resource-admin-store-split.test.js` (8): the exact function list, the plain list, edit / switch / delete reporting one changed row, visibility change checking the chosen departments and committing, an inactive department or unknown resource rolling back, invalid visibility refused before a connection is taken, the real store offers all five, and the lowered limit. The existing `tests/admin-list-paging.test.js` still covers the paged list.

## Admin user list and account actions moved to their own file

- **`lib/user-admin-store.js`:** `getAdminUsers`, `setUserAccountActive`, `selfDeactivateAccount`, `reactivateSelfDeactivated`, `recordStudentLogin`, `getStudentActivity` and `deleteUser` moved out of `lib/portal-store.js` **unchanged**, built by `createUserAdminStore({ getPool, ensurePlatformSchema })`. One contiguous block that needs only those two shared things. The result is unpacked into the same names, so the admin pages, sign-in and the student settings page did not change.
- **`portal-store.js`** is 213 lines shorter (1,611 to 1,398); its limit in `tests/file-size-baseline.json` was lowered.
- **Tests:** new `tests/user-admin-store-split.test.js` (8): the exact function list, the plain list's scope fallback, search cut and `LIMIT 1000`, disabling ends sessions and enabling does not, pause and return rules, sign-in history, delete order in one transaction, the real store offers all seven, and the lowered limit. The existing `tests/admin-list-paging.test.js` still covers the paged list.

## Device blocks and the student login lock-out moved to their own file

- **`lib/login-lock-store.js`:** `setDeviceBlocked`, `isDeviceBlocked`, `clearAllDeviceBlocks`, `releaseExpiredAutoLock`, `recordLoginFailure`, `clearLoginFailures` and `approveUserAccount`, with the two timing settings `AUTO_LOCK_MINUTES` and `AUTO_BLOCK_HOURS` (same environment variables, same defaults 15 and 2), moved out of `lib/portal-store.js` **unchanged**, built by `createLoginLockStore({ getPool, ensurePlatformSchema, recordSecurityEvent })`. The student account piece needs `releaseExpiredAutoLock`, so this one is built first. Names the rest of the app uses did not change.
- **`portal-store.js`** is 142 lines shorter (1,753 to 1,611); its limit in `tests/file-size-baseline.json` was lowered.
- **Tests:** new `tests/login-lock-store-split.test.js` (11): the exact function list, device block reason cut to 300 characters / unblock / clear count, the block-hours and lock-minutes defaults, a failed login releasing an old lock first and reporting counts, a new lock ending student sessions, failures cleared only for unlocked accounts, approval with and without unblocking the device and its audit event, an unknown account rolled back with the connection returned, the real store offers the six public ones, and the lowered limit.

## Student account queries moved to their own file

- **`lib/student-account-store.js`:** `findUser`, `findUserByUniversityEmail`, `getStudentProfile`, `createUser`, `updateStudentProfile` and `changeStudentPassword` moved out of `lib/portal-store.js` **unchanged**, built by `createStudentAccountStore({ getPool, ensurePlatformSchema, releaseExpiredAutoLock, resolveOrganization, isRedisConfigured, redisCommand, legacyUserKey, createNotification, hashSessionToken })`. They were one contiguous block. The result is unpacked into the same names, so sign-in, sign-up and the settings pages did not change.
- **`portal-store.js`** is 199 lines shorter (1,952 to 1,753); its limit in `tests/file-size-baseline.json` was lowered.
- **Tests:** new `tests/student-account-store-split.test.js` (9): the exact function list, sign-in lookup releases an expired auto lock and uses the old Redis record only when configured (and rejects a bad record), email and profile lookups, account creation in one transaction, refusal at the limit with a rollback and notices to both roles, old-store accounts never refused and a warning near the limit, a duplicate not created, profile save and password change with the hashed session token, the real store offers all six, and the lowered limit.

## Admin dashboard counters moved to their own file

- **`lib/admin-dashboard-store.js`:** `getAdminDashboardStats` moved out of `lib/portal-store.js` **unchanged**, built by `createAdminDashboardStore({ getPool, ensurePlatformSchema, getResourceAnalytics })`. It reads resource analytics, so the store builds this piece after the resource pieces. The admin and developer overview pages did not change.
- **`portal-store.js`** is 99 lines shorter (2,051 to 1,952); its limit in `tests/file-size-baseline.json` was lowered.
- **Tests:** new `tests/admin-dashboard-store-split.test.js` (4): the exact function list, the six reads and the analytics (10 items, 30 days) joined under their names with the schema checked once, the real store still offers it, and the lowered limit.

## Developer overview queries moved to their own file

- **`lib/developer-overview-store.js`:** `getDatabaseMetrics`, `getSecurityOverview`, `getTrapHall`, `getSystemOverview` and `getDeveloperUsers` moved out of `lib/portal-store.js` **unchanged**, built by `createDeveloperOverviewStore({ getPool, ensurePlatformSchema })`. They only read and sat in four places in the store; none of them calls another store function. The result is unpacked into the same names, so the developer pages and the API list did not change.
- **`portal-store.js`** is 130 lines shorter (2,181 to 2,051); its limit in `tests/file-size-baseline.json` was lowered.
- **Tests:** new `tests/developer-overview-store-split.test.js` (9): the exact function list, database metrics join the summary with the 15 biggest tables, the security overview returns throttles, blocked devices and locked accounts under their names, the hacker hall keeps its period between 1 and 90 days (default 30), the system overview is one query, the account list trims and cuts the search to 100 characters and passes the status, every function checks the schema first, the real store still offers all five, and the lowered limit.

## Platform settings and account limits moved to their own file

- **`lib/settings-store.js`:** `getSystemSettings`, `updateSystemSettings`, `updateAdminUserLimit`, `updateDeveloperUserLimit` and `getUserCapacity` (with the private helpers `normalizeLimit` and `saveSystemSetting`) moved out of `lib/portal-store.js` **unchanged**, built by `createSettingsStore({ getPool, ensurePlatformSchema, recordSecurityEvent, createNotification })`. A limit change records an audit event and notifies the other role, so the store builds this piece after the audit-trail and notification pieces. The result is unpacked into the same names, so callers and the API list did not change.
- **`portal-store.js`** is 168 lines shorter (2,349 to 2,181); its limit in `tests/file-size-baseline.json` was lowered.
- **Tests:** new `tests/settings-store-split.test.js` (10): the exact function list (helpers stay private), safe defaults and each saved row changing only its own field with the rate limits cut to their range, saving writes only the given fields in one transaction, a failed save rolls back and gives the connection back, the admin limit rules (whole number 0 to 10,000,000) with an audit event and a developer notice, an admin cannot change the limit while the developer has set one, the developer limit warns the admin and says so when removed, capacity uses the smaller limit and never a negative remainder, the real store still offers all five, and the lowered limit.

## Retention clean-up, storage report and database ping moved to their own file

- **`lib/maintenance-store.js`:** `purgeExpiredData` (with its private batch helper), `getStorageReport`, `clearRepresentativeMessages` and `pingDatabase` moved out of `lib/portal-store.js` **unchanged**, built by `createMaintenanceStore({ getPool, ensurePlatformSchema, clearMemo })`. The store unpacks the result into the same names, so the cron job, the admin storage page and the health checks did not change.
- **`portal-store.js`** is 77 lines shorter (2,426 to 2,349); its limit in `tests/file-size-baseline.json` was lowered.
- **Tests:** new `tests/maintenance-store-split.test.js` (9): the exact function list (the batch helper stays private), a clean-up with every limit off still removes useless tokens and counters in batches of 5,000 and clears the cache, a limit in days adds its job with the days as a parameter, a full batch asks again up to 20 times and a short one stops, a missing table is skipped while any other error stops the clean-up, the storage report (numbers, 500 MB default, `DB_STORAGE_LIMIT_MB`, bad value), representative chat clean-up for one person or all, the ping is one tiny query, the real store still offers all four, and the lowered limit.

## Session queries moved to their own file

- **`lib/session-store.js`:** the eleven sign-in session queries (create, look up, the remembered lookup used only by read-only polling, remove all / one / by hash, list student and panel sessions, remove other panel sessions) moved out of `lib/portal-store.js` **unchanged**, built by `createSessionStore({ getPool, ensurePlatformSchema, hashSessionToken, sessionCache })`. The store still makes the one session memory (`createSessionCache()`), because `deleteOtherStudentSessions` and `clearSessionCache` clear it too, and passes it in. The result is unpacked into the same names, so callers and the API list did not change.
- **`portal-store.js`** is 118 lines shorter (2,544 to 2,426); its limit in `tests/file-size-baseline.json` was lowered.
- **Tests:** new `tests/session-store-split.test.js` (10): the exact function list, only the hash of a token is stored and browser text is cut (500 and 128), the clean-up of expired sessions one time in twenty, a student session counts only while the account is active, approved and not locked, the cached lookup asks once and never remembers a miss, every remove clears the memory, panel helpers refuse other session types without asking the database, the other-devices helpers keep the current token, the real store still offers all of them, and the lowered limit. One older test now reads the session code from its new file.

## University, faculty and department admin queries moved to their own file

- **`lib/organization-admin-store.js`:** the twelve admin queries for universities, faculties and departments (three lists, add, switch on/off, delete) moved out of `lib/portal-store.js` **unchanged**, built by `createOrganizationAdminStore({ getPool })`. The request review (`reviewOrganizationRequest`) was left in the store on purpose: it uses a database transaction and the organization helpers. The store unpacks the result into the same names, so the code that clears the cache after a change, and the API list, did not change.
- **`portal-store.js`** is 166 lines shorter (2,710 to 2,544); its limit in `tests/file-size-baseline.json` was lowered.
- **Tests:** new `tests/organization-admin-store-split.test.js` (7): the exact function list, the three lists return rows with ULLMS first, an add is true only when a row was added and the parent must be active, ULLMS can never be switched off or deleted, a university / faculty / department still in use is not deleted, the last active faculty or department cannot be switched off (switching on is always allowed), the real store still offers all twelve, and the lowered limit.

## Translator and site-language queries moved to their own file

- **`lib/translation-store.js`:** the nine translator and site-language queries (list phrases, count them, read the language map, save and delete phrases, list / add / switch languages) plus the private map loader moved out of `lib/portal-store.js` **unchanged**, built by `createTranslationStore(...)`, which receives the pool, the schema check, the short read cache, its 60-second setting and its clear. The store unpacks the result into the same names, so the code that clears the cache after a save or delete, and the API list, did not change.
- **`portal-store.js`** is 180 lines shorter (2,890 to 2,710); its limit in `tests/file-size-baseline.json` was lowered.
- **Tests:** new `tests/translation-store-split.test.js` (9): the exact function list (the map loader stays private), the map is cached 60 seconds per language, counts (pending never negative, rounded percentage, empty is zero), the language list and English first, a language added clears the cache only when a row was added, English can never be switched off (no query), a saved phrase always carries English and flags Sinhala only when given, bulk delete keeps unique positive whole numbers up to 100 and sends nothing when none are valid, the real store still offers all nine, and the lowered limit.

## Resource votes, click analytics and categories moved to their own file

- **`lib/resource-meta-store.js`:** the eight queries for resource votes (rate, read the rating), click analytics (record a click, top resources) and resource categories (list, add, rename, switch on/off) moved out of `lib/portal-store.js` **unchanged**, built by `createResourceMetaStore(...)`, which receives the database pool, the schema check and the cache clear. The store unpacks the result into the same names, so callers (the category list is also read while the portal data loads) and the API list did not change.
- **`portal-store.js`** is 106 lines shorter (2,996 to 2,890); its limit in `tests/file-size-baseline.json` was lowered.
- **Tests:** new `tests/resource-meta-store-split.test.js` (10): the exact function list, a vote only for an active resource, an empty rating is zero, a click only for an active resource, analytics limit 1 to 100 and days 1 to 365, inactive categories hidden unless asked, a new category gets a clean slug, label and short icon and clears the cache, a bad category name is refused before the database, a built-in category cannot be switched off, the real store still offers all eight, and the lowered limit.

## Announcement and pin queries moved to their own file

- **`lib/announcement-store.js`:** the five announcement queries (student banner list, admin list, create, switch on/off, dismiss) and the three pin queries (list, pin with a limit of five, unpin) moved out of `lib/portal-store.js` **unchanged**, built by `createAnnouncementStore(...)`, which receives the database pool and the schema check. The store unpacks the result into the same names, so callers and the API list did not change.
- **`portal-store.js`** is 115 lines shorter (3,111 to 2,996); its limit in `tests/file-size-baseline.json` was lowered.
- **Tests:** new `tests/announcement-store-split.test.js` (8): the exact function list, what a student is allowed to see (active, started, not expired, not dismissed, newest first, at most 10), the admin list and its 100 limit, the text cut on a new announcement (160 and 2,000 characters), switching and dismissing return the row or nothing, the five-pin limit, the real store still offers all eight, and the lowered limit.

## Site content, security events and sign-in throttles moved to their own files

- **`lib/site-content-store.js`** (editable About / Services / Contact rows, their translator phrases, public counts), **`lib/security-event-store.js`** (the audit trail; it receives the notification function so a serious event still warns Developer) and **`lib/throttle-store.js`** (request limits and sign-in back-off) moved out of `lib/portal-store.js` **unchanged**. The store unpacks their results into the same names, so callers, the API list and the schema step (which still seeds the translator phrases) did not change.
- **`portal-store.js`** is 173 lines shorter (3,284 to 3,111); its limit in `tests/file-size-baseline.json` was lowered.
- **Tests:** new `tests/site-security-throttle-store-split.test.js` (8): exact function lists, a saved page gives a version stamp and offers each phrase once, rows / meta / counts shaped for the pages, an empty phrase list sends nothing, a failing audit write never breaks the caller, the event list limit stays 1 to 500 and filters travel as parameters (never inside the SQL text), the request limit answer with seconds left, the throttle threshold is at least 1 and clearing nothing asks nothing, the real store still offers everything, and the lowered limit.

## Developer sign-in challenges and one-time account tokens moved to their own files

- **`lib/developer-login-store.js`:** the six queries of the developer second sign-in step (create, check the code, count a failed try, check open, use up, delete).
- **`lib/account-token-store.js`:** the eight queries for password reset and email verification (create, read, use up, delete; the reset also sets the new password and ends student sessions). Tokens are stored only as a hash; the hash function is handed in by the store.
- Both moved out of `lib/portal-store.js` **unchanged**; the store unpacks their results into the same names, so callers and the API list did not change. `portal-store.js` is 173 lines shorter (3,457 to 3,284); its limit in `tests/file-size-baseline.json` was lowered.
- **Tests:** new `tests/login-and-token-store-split.test.js` (9): the exact function lists, expired challenges removed first, a right code used up once and a wrong one counted (limit 5), hashed tokens only (the plain token never reaches the database), the one-minute rule for a new verification mail, the password reset (new password, student sessions ended, works once), the real store still offers all fourteen, and the lowered limit.

## Notification and team-chat queries moved to their own file

- **`lib/inbox-store.js`:** the nine queries for notifications and for the admin/developer team chat (create, list, count unread, mark read, add and clear messages) moved out of `lib/portal-store.js` **unchanged**, built by `createInboxStore(...)`, which receives the database pool and the schema check. The store unpacks the result, so the code in the store that raises notifications (security events, user limits) and the API list are untouched.
- **`portal-store.js`** is 118 lines shorter (3,575 to 3,457); its limit in `tests/file-size-baseline.json` was lowered.
- **Tests:** new `tests/inbox-store-split.test.js` (8): the nine functions, the notification text limits and the "was it new" answer, the list limit between 1 and 200, the unread count, the message rules checked before the database, clearing returns the row count, the real store still offers everything, and the lowered limit.

## Representative queries moved to their own file

- **`lib/representative-store.js`:** the fourteen representative-workspace queries (access request, dashboard, courses, video submissions, messages, admin review of requests and submissions) moved out of `lib/portal-store.js` **unchanged**. They are built by `createRepresentativeStore(...)`, which receives the four things they share with the store (the database pool, the schema check, the resource-save helper and the cache clear). The store spreads the result into its API, so no caller changed.
- **`portal-store.js`** is 408 lines shorter (3,983 to 3,575); its limit in `tests/file-size-baseline.json` was lowered.
- **Tests:** new `tests/representative-store-split.test.js` (5): exactly the fourteen functions are returned, a read checks the schema first and asks for that user only, a bad submission count is refused before any database work, the real store still offers every one of them, and the store no longer defines them.

## Legacy Redis helpers moved to their own file

- **`lib/legacy-redis.js`:** the settings check, the one-command request to Upstash, the parser for the old database text, the link check used by the import and the old account key moved out of `lib/portal-store.js` **unchanged**. The import itself still lives in the store (it uses the open database connection), now importing these helpers. When the old data is confirmed to be in Postgres, this file can be deleted together with the import.
- **`portal-store.js`** is 56 lines shorter (4,039 to 3,983); its limit in `tests/file-size-baseline.json` was lowered.
- **Tests:** new `tests/legacy-redis-split.test.js` (7): both settings needed, a command without settings refused before any request, the request (POST, trimmed address, bearer token, body), HTTP and Redis errors raised, the old text parsed (also stored twice) and bad shapes refused, only https links of known types accepted, the account key format.

## First piece split out of the big database file

- **`lib/portal-organization.js`:** the three functions that find, request or create a campus, faculty and department (`resolveOrganization`, `getOrCreateOrganizationId`, `normalizeOrganizationName`) moved out of `lib/portal-store.js` **unchanged**. The store imports them; nothing else calls them. `portal-store.js` is 125 lines shorter (4,164 to 4,039) and its limit in `tests/file-size-baseline.json` was lowered to match.
- **Tests:** new `tests/portal-organization-split.test.js` (8) runs the moved functions against a fake database client: name clean-up, a chosen department, a department that is no longer active, an existing typed name, one pending request for an unknown name, creating and re-activating on approval, and the right parent column for faculty and department.

## Print stylesheet, back/forward cache guard, file-size limit, staff pages checked for student scripts

- **Printing:** every page now has a print stylesheet (`print.css`, loaded for print only, so screens are unaffected). Paper is always light whatever theme is chosen; menus, the display and chat buttons, the loader and the birthday card are left out; table rows and list items are not cut across pages; a link to another site is followed by its address. A block can opt out with `data-no-print`.
- **Back/forward cache:** a test now fails if any script adds an `unload` listener. The one `beforeunload` (unsaved translations) is checked to do nothing when nothing is unsaved.
- **File size:** a new file over 800 lines fails the tests, and the nine long files may not grow (`tests/file-size-baseline.json`).
- **Staff pages:** a test starts the real server and checks that `/team`, admin, support and developer pages load no student preferences script, chat button or language list, and still have the loader and the runtime.
- **Tests:** new `tests/print-bfcache-size-staff-bundle.test.js` (14).

## Translated loading and status texts, clearer admin "keep me signed in", support chat panel on shared tokens

- **Translator list:** the texts the loading screen (slow, wait and offline sentences, Retry, Cancel, "Loading your workspace…"), the page-arrival line ("Loaded:") and the public status page add are now in the phrase list, so the site translator can translate them. The arrival line is written as two parts, the fixed word and the page title.
- **Admin sign-in:** "Trust this device for 30 days" is now "Keep me signed in on this device (30 days)" with one explanatory line (own device only, otherwise signed out after 8 hours, can be ended under Active sessions). The form field and the server rule are unchanged.
- **Support chat panel stylesheet** reads the spacing, radius and shadow tokens where the value is on the scale (a few 6 px gaps became 8 px; the panel shadow is the shared large shadow). Values that are off the scale were left as written.
- **Tests:** new `tests/translator-phrases-and-widget-tokens.test.js` (7); the arrival test follows the two-part line.

## Sign out in one click, chat tab count, page-arrival announcement, loading screen on shared tokens

- **Admin sign out:** the button in the admin top bar signs out in one step and the sign-in page says "You have been signed out." (a status line, not an alert). The `?signedout=1` flag only chooses that sentence; it grants nothing (a signed-in admin who opens it still goes to the dashboard). The old confirm page stays as the no-JavaScript fallback.
- **Support chat tab title:** on the staff conversation page, messages from a student or guest that arrive while the tab is hidden show as `(2) Chat … · Support · ULLMS`. Staff replies and internal notes are not counted; the number clears when the tab is visible again. (The student chat panel does not poll while hidden, to save database reads, so it has no count.)
- **Page arrival:** after a click or a form, the next page announces "Loaded: <page title>" in a polite status line and the focus moves to the main area (without scrolling). A first visit, a reload, back/forward, a page that already placed the focus and an address with a `#hash` are left alone. If storage is blocked nothing is announced and nothing breaks.
- **Loading screen on the shared tokens:** spacing, radii, shadow and fade time in `loading.css` now read `--sp-*`, `--r-*`, `--elev-3`, `--dur-base` and `--ease`. Looks the same (a few gaps moved onto the 4 px scale). The z-index (5000) and the two looping animations stay as written on purpose.
- **Tests:** new `tests/signout-chat-title-arrival-tokens.test.js` (14).

## Public status page

- **`/status`:** a public page that says in plain words whether the website, the accounts and learning resources, and the support chat are working (Working, Slow, Not working, Not available) with one sentence on top. It also says when the site is in maintenance. It shows no service names, times, error codes or settings text, and is `noindex`. A link "Status" is in the footer of every public page.
- **Cheap for the databases:** one shared check is kept for 30 seconds and a check that is already running is joined, so many visitors cause at most one small question per half minute per server instance. A check that fails is shown as "Not working", never as working.
- **Open in maintenance and when the database is down:** the maintenance gate lets `/status` through, because that is exactly when it is needed. Plain `/healthz` is unchanged.
- **Rule written down:** a page file must not import a library that needs an npm package (pages are bundled without `node_modules`); the shared check is built in `server.js` (see `ARCHITECTURE.md`).
- **Tests:** `tests/status-page.test.js` (8) and one more route smoke test (the real server answers `/status` with 200 and "Not working" when there is no database).

## Loading screen: slow-load message with Retry and Cancel, buttons that keep their width

- **Slow loads:** a navigation still running after 8 s no longer hides the loader silently. It says "This is taking longer than usual", offers **Cancel** (stops the load) and, for link clicks only, **Retry** (a form is never retried automatically, so nothing is sent twice). An offline browser gets its own sentence. Keyboard focus moves to the first button and returns afterwards.
- **No loader for downloads:** links to `/api/...` and `.../export` and links marked `data-no-loading` never show the loader (the page does not change, so it would only spin). A click that another script cancels also clears the loader.
- **Submit buttons:** the text is no longer replaced by "Loading…". The button keeps its text and width and a small ring turns over it (still, without motion, when the system asks for reduced motion).
- **Accessibility:** `<body>` carries `aria-busy` while a navigation is running.
- **Tests:** new `tests/loader-slow-and-buttons.test.js` runs the real `loading.js` against a fake page and a fake clock (8 tests).

## App icons and a complete web app manifest

- **Icons:** `public/icons/` holds a 192 and a 512 px icon (transparent), a 512 px maskable icon (solid background, logo inside the safe circle) and a 180 px iPhone touch icon, all made from the existing logo (`public/fevicon.png`, unchanged).
- **`pages/manifest.webmanifest`:** now lists the icons and has `id`, `scope`, `lang` and `categories`, so browsers can offer a proper install prompt. Name, start page and colours are unchanged.
- **`server.js`:** every page gets `<link rel="apple-touch-icon">` (never doubled if a page writes its own).
- **Tests:** `tests/app-icons.test.js` (manifest fields, true PNG sizes, no transparency in the iPhone icon) and one more check in `tests/route-smoke.test.js` (icons served as PNG, one touch-icon link and one manifest link per page).

## Shared spacing, radius, motion and layer tokens; status document checked against the code

- **`pages/css/tokens.css`:** new tokens that are not colours: a 4 px spacing scale (`--sp-1` to `--sp-8`), three radii and a pill, three shadows, three durations (120 / 200 / 320 ms) with one easing, and the layer numbers (`--z-*`). The durations become about 0 when the system asks for reduced motion. No component was changed; new CSS should use them.
- **`docs/DESIGN-SYSTEM.md`:** section 2.1 describes every one of them; a test fails when a token is missing there.
- **`ROADMAP_STATUS.md`:** an audit section read from the code (what is DONE, PARTIAL or TODO, each line naming its file); two stale lines fixed.
- **`tests/no-version-labels.test.js`:** fails when any file except `plan.md` carries a build number (the old leaks in `ROADMAP_STATUS.md` and `CHANGES.md` were removed).

## CI file, maintenance gate in its own file, package fix

- **`.github/workflows/check.yml`:** every push and pull request runs `npm ci`, `npm run check` and `npm run audit` (no secrets, no database).
- **`lib/maintenance-gate.js`:** the maintenance middleware moved out of `server.js` and is tested. `/api/cron/*` now stays open during maintenance (the nightly backup still runs); look-alike paths such as `/teammates` are no longer treated as staff pages.
- **Packages:** `npm audit fix` updated `compression` and `on-headers` (a high-severity denial-of-service finding). `npm run audit` reports 0 vulnerabilities.

## `npm run check`

- **`npm run check`:** brand lint, theme contrast checker and the whole test suite in one command, one `PASS` / `FAIL` line per step; a failing step prints the end of its output. `--fast` skips the tests.

## Route smoke test with no database

- **`tests/route-smoke.test.js`:** starts the real server with an empty environment and checks the public, sign-in and private pages: no bare 500, one branded `<title>`, a request id, `noindex` on private areas, a redirect to sign-in for private pages, and 401 (with no service details) for the deep health routes.
- Measured: with no database the public pages answer a themed 503 page with a request id. A made-up URL also answers 503 while the database is down (the maintenance check runs first). Nothing was changed for this; it waits for a decision (see `plan.md`).

## Brand spelling lint, theme lists in the documents

- **`node scripts/check-brand.js`:** fails on a wrong spelling of the brand name (it must be written exactly as in the brand rule in the README) in code, pages and documents. Lowercase `ullms` in addresses and code names is allowed. `npm test` runs it.
- **`README.md`:** the theme sentence now names Night and the five page styles. Tests keep `README.md`, `ARCHITECTURE.md` and `docs/DESIGN-SYSTEM.md` in line with `tokens.css` and `theme-boot.js`.

## Live check card, session table, no-dead-files guard

- **Developer System page:** a "Live check" card with a button that calls `/team/develop/health` and shows Postgres, MongoDB and Redis (answering, slow, not answering, not set up) with the time in ms.
- **`ARCHITECTURE.md`:** one table of sign-in sessions (cookie name, path, lifetime for student, admin, support staff, developer). `tests/session-table.test.js` fails if the table and the code disagree.
- **`tests/no-unused-files.test.js`:** fails when a file in `lib/`, `component/`, `pages/js/` or `pages/css/` is used by nothing. Nothing was unused today.

This is the one release log. The older `ULLMS-UPDATE-REPORT.md` was merged into the end of this file (section "Earlier updates"); nothing was dropped.

## Deep health check, one release log, `.env.example` check

- **`/team/develop/health`** (browser) and **`/healthz?deep=1`** (tools that send the developer cookie; the cookie is only sent under `/team/develop`): asks Postgres, MongoDB and Redis one small question each, at the same time, and shows how long each took (`ok`, `slow` from 1.5 s, `down` with a short code, or `off` when the service is not set up). It needs the developer session, so a stranger cannot make the databases work. Plain `/healthz` is unchanged: free, no database, `{"ok":true}`. Only Postgres being down makes the whole answer `503`; MongoDB and Redis are optional. The answer never contains a connection string, token or raw error text. Each question is cut off after 4 s. Code: `lib/health.js`, `server.js`.
- **One release log (DOC-05):** `ULLMS-UPDATE-REPORT.md` is merged into this file and removed; `ROADMAP_STATUS.md` points here and has a Session 4 section.
- **`.env.example` (IMP-06):** now lists every name in `lib/config.js` (it was missing the e-mail settings, `DEV_EMAIL`, `MONGODB_DB_NAME`, `APP_BASE_URL`, `CONTACT_EMAIL`, `SECURITY_HASH_SECRET`, `SENTRY_DSN` and `SUPABASE_DB_CA_CERT_FILE`). A test fails when a setting is added to `config.js` and not to the file, or when a real value is put into it.
- **Tests:** `tests/health-and-env-example.test.js`.

---

## Runbook, README story, sample settings file

- **`docs/RUNBOOK.md`:** where each part runs, the settings, deploy, the 5-minute check after a deploy, roll back, cold-start check, the two cron jobs, what the backups do not cover, the monthly restore drill and a first-look table for failures. It says plainly that `/healthz` does not test any database.
- **`README.md`:** short story of why the site exists, the ULLMS brand rule, where the faculty and department list is, the support capacity targets, links to the other documents.
- **`.env.example`:** the setting names with empty values (the README already linked to it, but the file was missing).
- **`tests/runbook-and-readme.test.js`:** the runbook names every cron path in `vercel.json` and every backed-up table; README links point to files that exist.

---

## Design system document

- **`docs/DESIGN-SYSTEM.md`:** the switches on `<html>`, every theme token and the colour it pairs with, the ten themes, the rules (token with fallback, text and background move together), the checks, how to add a theme and how to migrate a stylesheet.
- **`tests/design-system-doc.test.js`:** fails when a token or a theme block of `tokens.css` is missing from the document, or the brand spelling or a version label slips in.

---

## Chat widget follows the theme tokens

- **`pages/css/support-widget.css`:** the light base rules (panel, text, bubbles, rating, inputs) read the `--t-*` tokens (51 → 35 raw hex left, old colours kept as fallback). The dark rules and the green student bubble stay as they were.
- `styles.css` was read and left alone: almost all its colours are the five template palettes (Classic, Modern, Professional, Bold, Blossom), which are palette definitions, not component colours.

---

## Student pages follow the theme tokens

- **`pages/css/account.css` (student pages)** now reads the `--t-*` tokens for text, muted text, links, cards, soft chips and borders (111 colours moved, 266 → 155 raw hex left). Every token keeps the old colour as fallback.
- **Left on purpose:** the sign-in page palette (paper and lime), buttons on the accent colour, gradients, status colours and the three rules where a light fixed background sits under text (they would clash in Dark).
- Colour ratchet baseline lowered (`tests/css-colour-baseline.json`), one more test in `tests/css-colour-ratchet.test.js`.

---

## Public pages (About, Services, Contact) follow the theme

- **`pages/css/content.css`** now reads the theme tokens for text, muted text, links, cards, borders, soft chips and accent buttons (72 colours moved, 123 → 51 raw hex left; the hero gradients, their white text and the coloured service icons keep their own colours on purpose). Each token keeps the old colour as fallback.
- **Result in Dark and Night:** the accent button ("Browse resources" in the call-to-action) used a blue that no longer matched its forced white text, so an old rule in `theme.css` that forced `color: #fff` in Dark was removed; the button now uses the theme accent with the matching dark text. Muted grey text on white (4.28:1) now uses the theme's muted colour (at least 4.5:1), so 19 low-contrast text elements on About, Services and Contact are fixed in Light, Rose, Lavender, Eye care, Ocean, Forest and Sunset, and 5 in Sepia.
- Colour ratchet baseline lowered (`tests/css-colour-baseline.json`), one more test in `tests/css-colour-ratchet.test.js`.

---

## Shell stylesheet uses theme tokens; colour ratchet

- **`pages/css/global.css` (page, navigation, sidebar, content card, subject card, announcements, error page)** now reads the `--t-*` theme tokens instead of fixed colours. Every token has the old colour as its fallback (`var(--t-surface, #fff)`), so the admin, developer and support pages, which do not load `tokens.css`, look exactly as before. On student and public pages the shell follows the chosen theme: the sidebar and its links, the content card, the subject cards and the announcement colours (success, warning, danger now use the status tokens). Side effect that is a fix: the active sidebar link was white on `#007bff` (3.98:1) in every theme; it now uses the theme accent (at least 4.6:1 in all ten themes).
- **`tests/css-colour-ratchet.test.js` + `tests/css-colour-baseline.json`:** the number of raw hex colours per stylesheet may only go down. A hex inside a token fallback is not counted. `global.css` went from 32 to 14. A new stylesheet must start in the baseline.

---

## Smooth theme switching

- Choosing a theme in the display panel now fades the colours (220 ms) instead of jumping. `theme-boot.js` has `ullmsTheme.switchTheme()`: it puts the class `theme-changing` on `<html>` for 260 ms and `theme.css` transitions only colour properties (background, text, border, fill, stroke, shadow) while the class is there, so nothing moves. A new choice restarts the timer and the class always ends. Page load, Auto and "reduce motion" never use it (no fade-in flash).
- Tests: `tests/smooth-theme-switch.test.js` (6 tests).

---

## Theme token foundation and contrast check

- **`pages/css/tokens.css` (new):** the one place where theme colours are defined. It holds Light (the base), Dark, Night and the seven tone palettes (Rose, Lavender, Eye care, Sepia, Ocean, Forest, Sunset) as `--t-*` tokens, plus new status tokens (`--t-success/-soft/-text`, the same for warning and danger), `--t-overlay` and `--t-focus`. The seven tone palettes were **moved** out of `pages/css/theme.css` unchanged; Light, Dark and Night are written down for the first time and equal the colours the loading screen, error pages and birthday card already used as fallbacks (the only change you may see: the birthday card in Dark/Night now uses the Dark/Night surface colour, and the plain-light loading bar uses `#1d4ed8` as its dark blue). It loads before `theme.css`, and the service worker pre-caches it.
- **Contrast contract (`scripts/check-theme-contrast.js`):** reads `tokens.css` and checks 20 colour pairs per theme (text and muted text on page, card, muted card and soft backgrounds; text on the accent colour; accent as large text; focus ring; status text on its soft background). Body text must reach 4.5:1 and large text 3:1; 7:1 is only reported. Run it with `node scripts/check-theme-contrast.js`; `npm test` runs it too. All 10 themes pass today, so no colour had to change.
- Tests: `tests/theme-tokens.test.js` (8 tests). Three older tests now read the palettes from `tokens.css`, and the two CSS-size tests count `tokens.css`.
- `.github/dependabot.yml` was missing from the project folder and was written again (weekly, npm and GitHub Actions, minor and patch grouped).

---

## Server-side list paging and CSS budget audit

- **Admin resource management (`/team/admin/settings#link-access`):** `store.getAdminResources` now supports server-side pagination (default 25 per page, clamped between 1 and 100) and SQL-level filtering (`query` matching subject/label/url/category/departments, `visibility` matching public/selected, and `status` matching active/inactive). Filter toolbar now queries the database with `LIMIT` and `OFFSET` and renders Previous and Next links under `#resourcePagination`. Resource detail edits, visibility updates and toggle forms carry hidden inputs for active filters and page to preserve the user's view upon submitting.
- **Admin student accounts (`/team/admin/users`):** `store.getAdminUsers` now supports `page` and `pageSize` (default 25) with `COUNT(*)` in SQL. Server-side pagination controls render "Showing X–Y of Z students", Previous, Next, and Page indicator. Action forms (approve account, toggle account, delete account) retain the active page number and search criteria. Backward compatibility is retained for un-paged calls (such as the admin dashboard).
- **CSS budget audit (SPD-07):** Evaluated loaded CSS across all system spaces against the 40 KB gzip budget:
  - Public pages: 17.76 KB gzip (pass)
  - Student account: 22.38 KB gzip (pass)
  - Developer workspace: 18.58 KB gzip (pass)
  - Admin workspace: 29.79 KB gzip (pass)
  - Support workspace: 35.35 KB gzip (pass)
  - Representative workspace: 35.29–41.91 KB gzip (flagged for CSS split in token migration).
- Tests: `tests/admin-list-paging.test.js` (8 tests).

---

## Public pages can be kept by the host's CDN (anonymous visitors only)

- Home, About, Services, Contact, Privacy and Terms now send `Cache-Control: public, max-age=0, s-maxage=60, stale-while-revalidate=300` to a visitor with **no session cookie**, and skip the device cookie so the CDN is allowed to keep the page. Any request that carries `sessionToken`, `staffSessionToken`, `adminSessionToken`, `devSessionToken` or `devChallenge` gets `private, no-cache` and goes through the normal device check. One rule in `lib/public-cache.js` serves the six page files and `server.js`.
- The pages hold no per-visitor text (checked: the home page only reads announcements for everybody). The birthday greeting still works on a cached page: a 300-byte script loads the birthday files when this browser has already run the birthday check.
- **Back/forward cache (read, not changed):** `/team/*` and `/account` pages keep `no-store` on purpose, so Back after sign-out on a shared university computer never shows the old page. A change needs a session re-check on `pageshow` for each role; see the open decision in `ARCHITECTURE.md`.
- **Lists (read, not changed):** the admin student list is already paged (25 per page); the admin settings page (`getAdminResources`) and the student learning page load every row. Paging for the admin one is the next list work.
- Tests: `tests/public-edge-cache.test.js` (10 tests).

---

## Database queries give up after 15 seconds

- A slow database query no longer makes the page hang: the connection pool now stops waiting after `DB_QUERY_TIMEOUT_MS` (default 15000 ms, allowed 1000 to 120000) and the visitor gets the themed error page with a request id. It is a client-side limit on purpose, so it works with the Supabase transaction pooler (port 6543).
- `ARCHITECTURE.md` has a new **Quota guide** table (what each feature costs on Vercel, Supabase, MongoDB and Upstash).
- Tests: `tests/db-timeouts.test.js` (4 tests).

---

## Admin "add resource" page asks its reads together

- The admin add-resource page asked the system settings first and then the departments and categories. The three reads now start together (about one wait instead of two). A page switched off by the developer still answers 503.
- Read and left alone because they were already parallel or must wait: admin dashboard, users, representatives, storage, settings and all developer pages (`Promise.all` already); the translator page reads the language list first because it decides which language is shown.
- Tests: `tests/admin-submit-parallel.test.js` (3 tests).

---

## Student pages ask their reads together

- The learning page and the settings page ask their independent database reads in one go instead of one after another (about one wait instead of four on the learning page, the most visited student page).
- Tests: `tests/student-pages-parallel.test.js` (4 tests). `npm test`: 202 pass, 1 skipped (MongoDB).

---

## Parallel conversation queries and page warm-up

- The support conversation page and the staff chat poll ask their independent queries together instead of one after another.
- Pages are now really compiled at start-up: `warmUp()` existed in `lib/page-renderer.js` but nothing called it. It is called after the server starts and on a serverless cold start (about 0.3 s for all 44 pages).
- Tests: `tests/parallel-queries.test.js` (5 tests). `npm test`: 198 pass, 1 skipped (MongoDB).

---

## Staff session memory and a poll load model

- Support-staff pages remember the session lookup for 45 seconds like the chat poll does (the staff row, `active` flag and role are still read fresh; disabling a member, changing a staff password and sign-out clear it). Admin and developer sessions are never remembered.
- `node tests/load/poll-load.js` models 150 open chat panels: about 12.5 requests per second on average (the 15 req/s line) and under 3 Postgres session lookups per second.
- Tests: `tests/staff-session-and-poll-load.test.js` (4 tests). `npm test`: 193 pass, 1 skipped (MongoDB).

---

## Chat polling, lazy translator, development files

- **Fewer database calls from the chat poll.** The student chat poll remembers "which student is this session" for 45 seconds in memory (`lib/session-cache.js`), so a poll makes no Postgres query. Sending a message always asks the database fresh. Sign-out and "sign out other devices" clear it at once.
- **Calmer polling.** 3 s while someone is in the chat, 10 s while waiting, 30 s when quiet, each with a random ±20 % spread; no timer at all while the tab is hidden or the panel is closed.
- **Lighter first load for English visitors.** The display panel is built on the first press of the gear, and the translator (`pages/js/site-translator.js`) is downloaded only when the saved language is not English or the panel is opened. English visitors make no language-list or translation request.
- **Development files.** `.nvmrc` (Node 20), `npm run audit`, `.github/dependabot.yml`.
- **Tests**: new `tests/session-cache-adaptive-poll-and-lazy-translator.test.js` (9 tests); four older tests were updated to read the new file layout. `npm test`: 189 pass, 1 skipped (MongoDB).

---

## Bug, UI, theme and template fixes (found by checking every page in a real browser)

I rendered the real pages (login, sign-up, dashboard, settings, home, representative sign-in and workspace, admin Data & storage and Representatives) in headless Chromium, in all 6 styles x light / dark / Eye care / Sepia / Rose themes, at 1280, 768, 390 and 360 px wide, and measured text contrast, horizontal overflow and JavaScript errors. Result after the fixes: 0 measurable contrast failures, 0 overflow, 0 script errors.

**Theme bugs (they were in the Standard look too)**
- Dark and Night (also the "Auto" theme in the evening): the Pin Board, announcement banners and settings sections stayed WHITE while their text turned light, so "Pin Board", "Exam notice", "Learning library" and the Log out button were invisible (contrast about 1.1:1). Fixed in `theme.css`.
- Muted text (hints, "Optional", dashboard stat labels, login hints, footers) was below 4.5:1 in most themes; the "Your profile" label ignored dark mode because `account.css` forces it with `!important`. Fixed, plus the Sepia login hints.

**Template (style) bugs in my previous update**
- Blossom, Modern and Professional button/link colours failed 4.5:1 (white on pink 4.1:1, pink links on Sepia 3.5:1). Every style now has a button colour (`--st-primary`) and a separate, darker text-link colour (`--st-link`); a test checks all of them against white and Sepia.
- Links and eyebrow labels were being recoloured in dark mode on cards that stay light; text recolouring is now light-theme only.
- The dark-navbar styles (Classic, Professional, Bold) made the active "Home" link and the representative "Send a video link" button unreadable (dark text on a dark gradient). Fixed.
- The sidebar's active item stayed blue in every style, and the login page's dark panel ignored the style. Both now follow the chosen style.
- Blossom's dashboard banner used white text on pastel pink; it now uses a deeper rose-to-violet gradient.
- The profile card kept its own gradient but my style replaced it with a flat colour; it is left alone now.
- `birthday.css`: two `font:` declarations were invalid, so the ribbon and the "Thank you" button lost their weight and size. Fixed.

**Phone layout**
- Student dashboard: the stat cards forced a sideways scroll below about 450 px wide (`minmax(210px, ...)`). Fixed with `min(210px, 100%)`.
- Admin top bar overflowed on phones on every admin page (only the Representatives page had a fix). Now global.
- The display-preferences panel (now taller with the Style row) scrolls on very short screens.

**Tests**: 4 new tests (style colour contrast, dark-theme cards, birthday CSS validity, phone layout). `npm test`: 114 pass, 1 skipped (MongoDB).

---

## Free-tier operations, UI styles, birthday look (this update)

**Data stays small (Supabase 500 MB, MongoDB 512 MB, Redis 256 MB)**
- `lib/retention.js`: one policy for how long each kind of data is kept (team chat 30 d, representative chat 60 d, closed support chats 30 d, bot-only chats 3 d, stale open chats 60 d, security log 60 d, read notifications 30 d, click history 365 d ...). Change any limit with an env variable, for example `RETENTION_SUPPORT_CLOSED_DAYS=14` (all names are listed in `RETENTION_RULES`).
- Nightly clean-up: `GET /api/cron/maintenance` (new Vercel cron, 03:30 UTC, needs `CRON_SECRET` like the backup cron). Deletes in small batches so it never hogs the connection pool.
- MongoDB removes support messages (120 d), bot misses (60 d) and spam state (24 h) by itself with TTL indexes (schema version 3, created on first use). The old random 2% purge is replaced by a once-per-6-hours safety net plus the cron.
- **Admin > Data & storage** (`/team/admin/storage`): how full Supabase / MongoDB / the Redis backup are, the retention table, "Run clean-up now", and clear-chat buttons (admin only, type CLEAR): developer-admin chat, all representative chats, closed or all support chats, answered or all support-admin escalations. One representative's chat can be cleared from Representatives > Messages > "Clear chat". Every clear is written to the security log.
- Bug fix: the nightly Redis backup could exceed Upstash's 1 MB request limit and fail every night; it is now skipped with a warning in the security log when too large.

**Built for 3,000+ students, 100-200 online at once**
- Bug fix / big saving: every `/api` request used to cost a Supabase write (rate-limit counter). The busy scopes (`api`, `workspace-message-poll`) are now counted in memory; sign-in, sign-up and chat scopes still use the database. This is what keeps the free connection pool free.
- Reminder for Vercel: use the Supabase **pooler** connection string (port 6543) and keep `DB_POOL_MAX` at 1-3.

**Support chat spam protection** (`lib/spam-guard.js`, wired into `POST /api/support/message`)
- Minimum gap between messages, hourly cap, a third copy of the same text is blocked, link limit (guest 1, student 2), spam phrases, character floods, shouting. Three strikes mute the person for 15 minutes (doubling up to about 4 h). Guests are also capped per network address (15 new chats a day). State is one tiny Mongo document per person that expires after 24 h.

**UI styles**: gear panel > Style: Standard, Classic, Modern, Professional, Bold (deep blue, sharp) and Blossom (soft pink and lilac). Works with every theme (dark, eye care, sepia ...), also colours the representative workspace, and downloads a web font only for the style that is chosen. `pages/css/styles.css`.

**Birthday look**: on a student's or representative's birthday (Sri Lanka time, 29 Feb handled) the site shows a ribbon, a greeting card once and confetti once, with festive accents (`pages/js/birthday.js`, `pages/css/birthday.css`, `GET /api/birthday`, which only answers about the signed-in student and is asked about once every 6 hours per browser).

**Tests**: `tests/free-tier-operations.test.js` (12 tests). The old representative API test was never running (a test nested inside a finished test); it now runs. `npm test`: 110 pass, 1 skipped (MongoDB, needs `MONGODB_TEST_URI`).

Not run against real services (no network from the build sandbox): the new SQL in `purgeExpiredData` / `getStorageReport`, the MongoDB TTL index creation and `dbStats`. They are written defensively (missing table is skipped, each side of the clean-up is isolated), but press "Run clean-up now" once after deploying and read the result.

---

## Support chat moved to MongoDB

- `lib/support-store.js` now keeps conversations, messages, the bot knowledge base, canned replies, bot misses and handoffs in MongoDB. Support-team accounts (`portal_staff`) stay in Supabase.
- New: `lib/mongo.js`, `mongodb/support-chat-schema.js`, `npm run setup:support-db`, `tests/support-mongo.test.js` (runs when `MONGODB_TEST_URI` is set).
- `supabase/schema.sql` no longer creates the chat tables. `supabase/drop-support-chat-tables.sql` removes them from an existing database (old chat history is not copied).
- New environment variables: `MONGODB_CONNECTION_STRING`, optional `MONGODB_DB_NAME`, `MONGODB_POOL_MAX`.

# What changed — session 3

## 1. Deactivate or delete own account — `/account/settings` (bottom)
- **Deactivate**: needs the current password, signs the student out everywhere, nothing is deleted. Signing in again with the password reactivates the account automatically (lands on the dashboard with a "welcome back" note).
- **Delete**: needs the current password **and** typing `DELETE`; removes the student row (sessions, reset/verification rows go with it). They can sign up again later.
- An account an **admin** disabled is *not* reactivated by signing in (only self-deactivated ones are). Admin enable/disable clears the self-deactivated flag.
- Both actions are rate limited and written to the security log (`account_deactivated_by_student`, `account_deleted_by_student`).
- New columns on `portal_users`: `self_deactivated_at`, `last_login_at`, `previous_login_at`, `login_count` (schema marker `platform-schema-v5`, created automatically on first request; also appended to `supabase/schema.sql`).

## 2. Student dashboard — `/account/dashboard`
Member-for days, total sign-ins + last visit, number of subjects/links for the current semester (per category, linking to the library), subjects per semester bars, profile-completeness %. No new tables: library numbers come from the existing cached resource list. Link added to the library sidebar and settings page.

## 3. Two new themes: Rose (soft pink) and Lavender (soft purple)
Display panel -> Theme. Pill buttons/tabs, gradient hero, soft shadows. Saved in the browser like the other themes. CSS at the end of `pages/css/theme.css`.

## Tests
`tests/student-self-service.test.js` (7 tests): dashboard, wrong/right password for deactivate and delete, DELETE word, reactivation rules, theme presence. `npm test` = 34 passing. Database SQL for the new functions was **not** run against a real Supabase database (no connection from the sandbox).

---

# What changed — session 2

## 1. Supabase CA certificate is now an environment variable (no file)
- `certs/` folder and the `readFileSync` fallback are removed; `vercel.json` no longer ships it.
- `SUPABASE_DB_CA_CERT` accepts the certificate pasted any way: real new lines, literal `\n`, one line with spaces, with quotes, or just the base64 body (`normalizeCaCertificate()` in `lib/config.js`).
- Startup warns (names only) when the variable is missing for a Supabase URL or does not contain a readable certificate.
- Local development: put the same text in `.env`.

## 2. Student profile & settings — `/account/settings`
- Students can change: **their name** (new `display_name`, shown in the welcome line), university index number, **campus / faculty / department** (new entries still go to admin approval), semester, gender, birthday, telephone, and **password** (current password required, other devices are signed out).
- E-mail is shown but stays read-only (changing it needs re-verification; ask an admin). Link added in the library sidebar.
- New column `portal_users.display_name` (created automatically, also in `supabase/schema.sql`).

## 3. Admin-editable About, Services and Contact pages — Admin > **Site pages**
- Admin edits all text, and adds / removes / reorders: About steps, **Services cards**, Services steps, Contact side links; Contact has e-mail, phone, WhatsApp, Telegram, address, hours (empty = hidden). `CONTACT_EMAIL` env still works as a fallback.
- Services cards are generated from the list: a card either opens a library category (link built automatically) or any https / site address, and can show “N resources available” (counts only, refreshed every 5 minutes).
- Every save is validated in `cleanContent()` (https links only, length limits, max items), escaped on output, and written to the security log. “Reset to original text” restores the defaults.
- New table `portal_site_content` (created automatically).

## 4. Speed: server-rendered, cached public pages
- The finished HTML of About / Services / Contact is kept in memory; content is read memory -> Redis (if configured) -> database, and a database outage still shows the last good copy or the original text.
- These three pages skip the per-visitor device cookie so the host CDN may cache them: `Cache-Control: public, s-maxage=60, stale-while-revalidate=600`. After an admin saves, visitors see the change within about a minute.

## Files
New: `lib/site-content.js`, `lib/site-pages.js`, `pages/team/admin/site.jsx`, `pages/js/site-editor.js`, `pages/css/site-editor.css`, `tests/site-content.test.js`.
Changed: `lib/config.js`, `lib/portal-store.js`, `lib/admin-layout.js`, `server.js`, `pages/about.jsx`, `pages/services.jsx`, `pages/contact.jsx`, `pages/account.jsx`, `pages/js/organization-selector.js`, `pages/css/account.css`, `pages/css/content.css`, `supabase/schema.sql`, `vercel.json`, `.env.example`, `ARCHITECTURE.md`, docs.
Removed: `certs/`.

## Vercel steps
1. Add `SUPABASE_DB_CA_CERT` (Production + Preview) with the certificate text. Remove unused `SUPABASE_URL`, `SUPABASE_HOST`, `SUPABASE_ANON_KEY` if you like (the app ignores them).
2. Redeploy. The first request creates the new table/column automatically.
3. Optional: `CONTACT_EMAIL`.

## Not verified here
The sandbox had no network, so `npm install` was impossible: the new tests for config / content / caching ran and pass (8), but the page-compile test and the database SQL were **not** run. Run `npm install && npm test` once, then open /team/admin/site, /account/settings and /services on staging.

---

# Session 1 (earlier)

Name: **ULLMS** (short: **ULLMS**).

## Done in this session
**Name** — new name in titles, nav, footer text, e-mails, admin/developer layout, README, package.json (`lib/config.js` holds `APP_NAME` / `APP_SHORT_NAME`).

**E-mail is optional (P0, S28)**
- `lib/mail-service.js`: `isConfigured()`; `SMTP_PASS` accepted as well as `SMTP_PASSWORD`.
- Sign-up no longer fails when SMTP is missing. If an admin asked for e-mail verification but mail is off, the new account is created and **waits for admin approval** instead (`effectiveSettings()` in `pages/account.jsx`, `requireApproval` in `createUser`).
- Developer sign-in: the e-mailed code is used only when `DEV_EMAIL` is set **and** SMTP works. If SMTP is missing or sending fails, sign-in falls back to username + password + `DEV_VERIFY_TOKEN` (the challenge is marked in the database; a blank code is accepted only for such a challenge).
- E-mail address is **required** on the sign-up form and any domain is accepted (ULLMS students and other campuses). Wording changed from "university email" to "email address".

**Config (P0, I25, S16)**
- `lib/config.js`: required vs optional variables, trims stray spaces in variable names (`SUPABASE_HOST =`), warns about half-configured SMTP / developer / Redis, `envReport()` lists names only.
- `.env.example`, `.gitignore` (the real `.env` / `_env` must never be zipped or committed).
- Supabase CA certificate: see session 2 (now read from the `SUPABASE_DB_CA_CERT` variable; `certs/` removed).

**Developer console**
- New **SQL console** (`/team/develop/console`): read-only (SELECT / WITH / EXPLAIN / SHOW), one statement, READ ONLY transaction, 5 s timeout, 500-row cap, secret columns hidden, login-secret tables blocked, every query written to the security log. Code suggestions for keywords, tables and columns (context aware), history, example queries, CSV download (formula-safe).
- Rules live in `lib/dev-console.js` (tested).
- System page now reports SMTP as optional.

**Themes and accessibility (all pages)**
- Display panel: Auto (time of day), Light, **Eye care** (warm, low blue light), **Sepia**, Dark, **Night** (dark + warm); text size Normal / Large / Extra large; visible keyboard focus; respects "reduce motion".

**Tests** — `npm test`: 18 tests (config, mail optional, SQL console rules, read-only transaction, console page, developer fallback sign-in).

## NOT done yet (see ROADMAP_STATUS.md)
Almost all of P1–P6 is still open: CSRF tokens, CSP, MFA, multi-admin, audit log, student profile editing page, favourites/search, bulk CSV import, store split, staging/CI, etc. They are planned for the next sessions, one phase at a time.
# What changed — Phase 0 quick fixes

## Loading, caching and scheduled backup safety
- Fixed navigation loading feedback so hash-only links, modified clicks, external/protocol links and cancelled submissions do not leave the loading screen stuck. Back/forward cache restores now hide it, and an 8-second safety timeout restores disabled submit buttons.
- Versioned CSS and JavaScript assets now receive the documented one-year immutable cache header from the static middleware.
- Scheduled Redis backups no longer include `portal_sessions` and therefore do not copy session token material. When Redis is not configured, the cron performs only `SELECT 1` and does not build a discarded student-data dump.
- The injected loading screen now uses `APP_NAME` rather than a hard-coded product name.

Tests for the loading and backup policies are included. `npm test` requires the dependencies from `package.json` to be installed.

## Audit fixes (security review of 6 Nov 2026)
- **Student lock-out is temporary.** 5 wrong passwords pause the account for `AUTO_LOCK_MINUTES` (default 15) and it unlocks by itself. Admin locks never expire. A password reset clears only the automatic lock. Auto device blocks expire after `AUTO_BLOCK_HOURS` (default 2); manual blocks stay.
- **Same login message** for unknown username and wrong password (no attempts-left hint).
- **Password reset** checks the token before scrypt, and `/account/reset-password` is rate limited (20/hour per address).
- **xlsx removed.** Bulk import uses `read-excel-file` (.xlsx) and a built-in CSV reader, with row/column/cell limits. Old binary `.xls` is no longer accepted.
- **Developer SQL console:** secret columns cannot be named (no aliasing), JSON row functions are refused, and output is masked by value shape (long hex) and by JSON key as well as column name.
- **Fail-open removed for sign-in routes:** if the rate-limit database check fails, sign-in/reset routes use a stricter in-memory limit; POSTs to /account and /team return 503 if the device-block check cannot run. General API traffic still fails open.
- **Hacker trap:** at most 20 stored hits per address per minute; query-string payloads no longer count toward blocking a device (only probe paths do).
- **CSRF:** a POST with cookies but no Origin / Sec-Fetch-Site / Referer is refused.
- Admin "trust this device" cookie now lasts 30 days like the server session. `TRUST_PROXY` env sets the proxy hop count.
- Support: bot on/off + greeting are admin-only (server-side); staff escalation page renamed "Support escalations".
- UI: bulk-import visibility controls scoped per form; preferences work with blocked storage; `<html lang>` follows the language; support handoff/close/rating show errors and can be retried; "Connection interrupted" status after repeated poll failures.
- Not done: synchronizer CSRF tokens, enforced CSP (needs nonces), distributed trap jail, live staging penetration test.

## Representative workspace – gear theme + UI fixes
- The representative workspace now follows the site-wide gear (Display preferences → Theme): Light, Rose, Lavender, Ocean, Forest, Sunset, Eye care, Sepia, Dark and Night each have their own palette in `pages/css/representative.css`. The old gender-based (girl/boy) theme, the separate moon/sun toggle and the `rep-mode`/`rep-gender` cookies were removed.
- `site-preferences.js`: Ocean, Forest and Sunset were never applied (`data-tone` was set to `none`); fixed.
- Fixed: required `*` dropping onto its own line in forms; chat panel overflowing into the footer; "No submissions" empty state showing beside real rows; low-contrast text in dark mode; shared `aside`/heading dark rules leaking into the workspace; floating gear/chat buttons covering the mobile tab bar.
- Fixed JS: bulk-link validation threw a ReferenceError on load (`isSupportedUrl` out of scope); chat "typing" indicator never hid; video form referenced an undefined `typing`.

---

## Earlier updates (formerly `ULLMS-UPDATE-REPORT.md`)

### ULLMS — Update Report

Base (latest): your `ULLMS-api-split.zip` (API split, MongoDB chat, staff sign-up with approval and account limit). Result: 58 tests pass (1 needs MongoDB and is skipped), plus a page-by-page comparison and a PostgreSQL run described in Update 4.

#### 1. Done in this update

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

#### 1b. Update 2 — Support team UI and student chat box fixes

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

**Update 2b — fixes after the screenshots from the live site (ullms.ypcs.com.lk)**
- **Root cause of the broken support pages:** the pages used CSS classes that had no styles anywhere (`.admin-topnav`, `.admin-table`, `.admin-table-wrap`, `.admin-button.secondary`, and labels/inputs inside `.admin-form`). That is why the top menu ran together ("InboxDashboardBot…"), the search box collapsed beside a full-width button, form fields sat in one line, tables lost their layout and Edit/Delete buttons stacked. All of these now have proper styles in `team.css` (pill-style menu with an active state, stacked labels with full-width fields, real tables, outlined secondary buttons, red outline for delete/close actions).
- **Empty left gap:** `admin.css` pushes every page after the top bar 280 px to the right for the admin sidebar. Support pages have no sidebar, so the content was off-centre. Fixed (centred, max 1100 px).
- **Service worker error** (`Failed to convert value to 'Response'` on `/team/support/bot`): when a request failed and nothing was cached, the worker answered with nothing. Now `/team/*` and `/api/*` are never intercepted (always straight to the network), and any other failed request gets a proper offline response. Cache name bumped to `v3`.
- **CSP console message** about `static.cloudflareinsights.com`: the host injects that script. It was only a report-only warning, but the address is now allowed in the report-only policy so the console stays clean.
- Staff page shows "No support staff yet" instead of a header with no rows; the top bar shows `admin` once instead of `admin · admin`.
- **Still to verify by you:** after deploying, hard-refresh once (Ctrl+Shift+R) or close and reopen the tab so the new service worker and CSS load.

**How this was checked (honest):** JS syntax of every changed file, and a smoke test that loads `lib/team.js`, registers all 34 routes and renders the sign-in page. In this sandbox `npm install` is not possible, so 4 test entries could not load (`esbuild` / `nodemailer` missing). That is the environment, not the code. The live server, PostgreSQL and a real browser were **not** run here. Please run `npm install && npm test`, then open `/team/support` and the chat box once on a phone and once in dark theme.

#### 1c. Update 3 — Support account sign-up with admin approval, and an account limit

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

#### 1d. Update 4 — Support workspace rebuilt as small page files and components (Next.js style)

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

#### 1e. Update 5 — Two items from your idea list (#8 and #14)

- **#8 Bot misses become answers (done).** On `/team/support/dashboard`, every "question the bot could not answer" has an **Add answer** link. It opens `/team/support/bot` at the "Add an answer" form with the question already in the Title field (escaped, cut at 120 characters). Files: `dashboard.jsx`, `bot.jsx`.
- **#14 Download all support chats as JSON (done, admin only).** A **Download all chats (JSON)** button appears on the dashboard for admins. It posts to `/team/support/export` (new `pages/team/support/export.jsx`) and returns one file with chats, messages, bot answers, saved replies and hand-offs. Support staff get "Not allowed". Each download is written to the security log. New store function `exportAll()` in `lib/support-store.js`. This closes the gap that the Supabase backup does not include MongoDB.
  - The file contains student e-mails and chat text: store it privately.
  - It reads the whole chat in one request, which is fine at free-tier size; if the chat grows very large, split by date before it hits the Vercel time limit.
- **How I checked it (honest):** syntax of every changed file, and a run of the three pages against fake data (admin sees the button, support staff do not, prefilled title is escaped, support staff are refused, admin gets a JSON attachment, a GET redirects). **Not run:** the real MongoDB export and a real browser. Please log in as admin, open the dashboard and press the download button once.

#### 1f. Update 6 — Security fixes, hacker trap, hacker hall, dark staff pages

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

#### 1g. Update 7 — Fixes from the full audit report (6 Nov 2026) and the footer button overlap

Source: `ULLMS-Full-Audit-Report.md`. Each finding was checked in the code first; all the items below were confirmed and fixed. Result: **58 tests pass**, plus a run against a real PostgreSQL 16 and a Chromium check.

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

#### 2. Not done (honest list)
- A single shared sign-in for admin/developer/support (each workspace still has its own login and session, by design for security).
- Redis/Upstash caching layer (B-04) and shared (cross-server) rate limits; in-memory settings cache only.
- Realtime push (WebSocket/SSE); chat uses short polling.
- E-mail notification when staff reply to a guest (mail stays optional; nothing sent today).
- TV / big-screen mode, audit-log viewer, bulk approve, favourites/search, developer UI rework, service-worker/manifest rework (B-06), and the remaining items in `ULLMS-IMPROVEMENT-PLAN.md` not listed in section 1.
- Browser visual check of the support pages and chat box (still not done in a real browser; see section 1b); please look at them on mobile and in dark theme.
- CSP is report-only: not enforced yet.

#### 3. Improvements worth doing next
- Replace `unsafe-inline` scripts, then enforce CSP.
- Add attachments (screenshots) to chat, with size limits and storage choice.
- Per-staff working hours and "away" auto-reply.
- ~~Surface "bot could not answer" questions with a one-click "turn into answer" button.~~ Done (Update 5).
- Dark theme for the staff pages (the chat box has it now; the team pages are light only).
- Sound or browser notification when a new chat is waiting for staff.
- Unread badge on the chat button (not added on purpose: it needs polling while the panel is closed, which the free tier avoids).
- Export conversations (CSV) for reports.

#### 3b. Feature ideas you sent (#8 and #14 built, rest not yet)
You pasted a list of 17 ideas for admin, support and developer screens. Update 5 built #8 and #14; the others are still open. Suggested order, from your own list:
1. **#8 Turn bot misses into answers (Small). DONE in Update 5.** The bot already records unanswered questions on `/team/support/dashboard`. Add a button that opens the "Add an answer" form on `bot.jsx` with the question filled in. With the new page files this is one link in `dashboard.jsx` plus reading `?title=` in `bot.jsx`.
2. **#13 One health page for Supabase, MongoDB and Redis (Medium).** Put it in the developer area; warn at about 80% of the free storage.
3. **#14 Download support chat as JSON (Small to Medium). DONE in Update 5.** The Supabase backup does not include the MongoDB chat, so this closes a real gap.
4. **#1 Broken-link checker (Medium, daily cron).** Also #9 waiting-time alerts and #10 rating when a chat closes (both small).
Everything else (#2-#7, #11, #12, #15-#17) is medium or large; keep polling low on free tiers, and keep cron jobs to once a day on Vercel free.

#### 4. Future improvements
- Realtime chat (Supabase Realtime) when traffic justifies it.
- Role-based admin sub-roles (support lead, content editor).
- Satisfaction survey on close; SLA targets and alerts.
- Multi-campus routing (send chats to the campus's own team).

#### 5. Before you deploy
1. **Rotate every secret that was shared in chat** (DB password, admin, developer, SMTP).
2. Set `MONGODB_CONNECTION_STRING` (the support chat needs it) and run `npm install`.
3. Use different `ADMIN_PASSWORD` and `DEV_PASSWORD` (12+ chars) and a `DEV_VERIFY_TOKEN` of 16+ chars; the app warns/refuses otherwise.
4. First start creates the staff tables automatically (markers `support-schema-v1` and `support-schema-v2`) and the MongoDB collections on first use; or run `supabase/schema.sql` and `npm run setup:support-db`.
5. Create support staff at `/team/support/staff` (sign in via `/team/admin/login` first).

#### 6. More improvements to ask for later (14 ideas)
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

#### 7. Not done yet — full list (32 items)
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

#### 8. Guide: how to ask the AI so credits last (free tier)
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
   > Project: ULLMS (zip attached). Task: do item 6.5 (saved reply variables) only. Touch only the support files that must change. Keep the .jsx-without-React style and my beginner-friendly comments. Return only changed files + a 5-line change list + what I should test. No full report, no extra features.

#### 9. System guide (what this project is, in one page)
**What it is.** A student learning portal for ULLMS: students sign up, browse resources, use a pin board and a chat; admins manage students and site pages; developers watch the system; support staff answer chats.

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


## 2026-12-12 handoffs 500 fix
- `/team/admin/handoffs` returned 500: `pages/team/admin/handoffs.jsx` imports `lib/relative-time.js`, which did not exist. Added it (ago/agoText), `component/team-ui.js` now re-exports from it.
- New `tests/imports-resolve.test.js`: every relative import must resolve.
- Stale tests updated to the current code (admin shell counts, store-split names, starter seed rename, schema v36).
- `/team/admin/handoffs`: styled with the existing admin classes (filter chips, cards, status pills, forms); the old classes had no CSS.
