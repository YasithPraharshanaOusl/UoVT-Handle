# ULLMS — University Learning Links Management Space

A small, server-rendered student resource portal built with Node.js, Express, plain HTML templates and CSS. It does not use React or Next.js. The `.jsx` files contain ordinary JavaScript functions and HTML template strings, so you can edit the page text and layout directly.

> **New here?** Read [`ARCHITECTURE.md`](./ARCHITECTURE.md) first – it explains the folders, how to add a page or a database column, and what keeps the site fast.

## Multi-University Academic Term & Scoping Architecture

Each degree names its study periods (**Term Naming Label**) and sets its length (**Years × Periods per year**). Admins set both in the degree form; a student who describes an own degree sets them at sign-up or in settings.

| Period type | Example tabs | Usual periods a year |
| --- | --- | --- |
| Semester (default) | Semester 1 – 8 | 2 |
| Trimester | Trimester 1 – 9 | 3 |
| Quarter | Quarter 1 – 12 | 4 |
| Term | Term 1 – 9 | 3 |
| Year / Level | Year 1 – 6 | 1 |
| Session | Session 1 – 8 | 2 |
| Block / Module | Block 1 – 16 | 4 |
| Custom | Phase 1, Stage 1, Cycle 1 ... | chosen by you |

- **Limits:** 1–6 years, 1–6 periods a year, at most 24 periods in total.
- **Universal tabs:** `Pre-academic` and `Common` come first at every institution. The numbered tabs after them follow Years × Periods per year.
- **Scoping:** the label only changes the words. A resource is stored against a period number, so a link shared by a Semester degree and a Trimester degree appears in period 2 of both.
- **Backward compatibility:** a record with no label is read as `Semester`. Stored codes are unchanged (`0` Common, `9` Pre-academic, `1–8` and `10–25` for periods 1–24).
- **Upgrade:** schema `platform-schema-v38`. PostgreSQL / Supabase upgrades itself on start (or run `supabase/schema.sql`); for MySQL run `database/install/mysql/004-flexible-degree-checks.sql` once.
- **Where the label shows:** the degree form, sign-up and settings (with a live preview), the student Learning Library tabs and dashboard, the admin Add resource and Bulk import pages, the representative form (period names and number of periods follow the representative's degree, or the department's degrees), the admin Students list, the Students CSV import (the file column can also be called `period`, `term`, `trimester`, `quarter` and so on), Announcements audience and the admin Resource links list and filters.
- **Sinhala (v2.3):** the period names and the texts built from them have built-in Sinhala (`lib/site-phrases-si.js`), so a Sinhala visitor sees `ත්‍රිමාස 3` or `වත්මන් කාර්තු` without the admin typing anything first. A numbered name such as `Trimester 3` is translated from the word and the number, and a sentence with a period word is translated from one template with `{term}` (one period word) or `{period}` (a numbered period), for example `Your {period} library`. In **Admin → Translator** these templates appear like any other phrase; a translation saved there always replaces the built-in one, and the placeholders must stay in the text. A custom name (`Phase`) is translated when the admin translates that name.

- **Whole-year resources (v2.4):** a resource added for "Year 2" belongs to every period of that year, and a year has as many periods as the degree says (`periodsPerYearOf` in `lib/study-period.js`): three for Trimester, four for Quarter, one for Year / Level. A degree with no information keeps the old two periods a year.
- **Pages that are not about one degree:** when every active degree uses the same label (for example all Trimester) those pages use it; when the degrees use different labels they say `Period` (`Period 3`) instead of a wrong word. A site with no degrees keeps `Semester`.

## Why this exists

ULLMS (University Learning Links Management Space) began with one student recording his lectures so he and his friends could watch them again. The recordings moved from Google Drive to unlisted YouTube playlists and a Blogger site, and then to this website, so that any department can share lecture video links, past papers and important links with its own students. The full story, in English and Sinhala, is on the site's About page and can be edited in Admin, Site pages.

**Brand rule:** the product is written **ULLMS** (all capitals; long name *University Learning Links Management Space*) in every title, text and document. Stored keys that start with `ullms-` are code names and stay as they are.

**Faculties and departments:** the list for the database (4 faculties, 18 departments, with the older department names kept as search words) is in section 17 and Appendix A of [`plan.md`](./plan.md).

**Support capacity targets:** 150 chat panels open at the same time, about 40 active human chats, one agent up to 12 conversations at once, and a chat poll answer in 300 ms or less (95th percentile). The load model is `node tests/load/poll-load.js`.

**More documents:** [`ARCHITECTURE.md`](./ARCHITECTURE.md) (how it is built), [`docs/DESIGN-SYSTEM.md`](./docs/DESIGN-SYSTEM.md) (colours and themes), [`docs/RUNBOOK.md`](./docs/RUNBOOK.md) (deploy, roll back, backup, restore).

## Run it on your computer

1. Install Node.js 20 or newer.
2. Open this project folder in VS Code.
3. Open the VS Code terminal and run `npm install`.
4. **Pick the database.** The app talks to its database only through the reusable [`database/`](./database/README.md) folder, which supports **MySQL / MariaDB** and **PostgreSQL** (Supabase, Neon, a VPS ...). Nothing else in the app knows which one runs underneath.

   - **Local MySQL / MariaDB (XAMPP, WAMP, MySQL Server) is the default for a fresh install.** With nothing configured in development the app uses `127.0.0.1:3306`, user `root`, empty password, database `ullms`. That default exists for development only: in production nothing is assumed and every setting must be written.
   - **PostgreSQL / Supabase keeps working unchanged:** set `DATABASE_URL=postgresql://...` (or `DB_ENGINE=postgres` with `DB_HOST`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`). The older `SUPABASE_DB_CONNECTION_STRING` / `SUPABASE_DB_URL` names still work for PostgreSQL.
   - An explicit `DB_ENGINE` always wins. Without `DB_ENGINE` the URL decides (`mysql://` or `postgresql://`); with no URL it is the local MySQL. A MySQL install ignores any old PostgreSQL / Supabase URL still lying around (the start-up check says so).

   Copy [`.env.example`](./.env.example) to `.env.local` and set at least the admin sign-in (and the database, unless you use the local MySQL default):

   ```text
   ADMIN_USERNAME=choose-an-admin-name
   ADMIN_PASSWORD=choose-a-long-unique-password
   # These two are only the DEFAULT sign-in: the first admin sign-in asks for your own username and password, which are then kept (hashed) in the database.
   # DATABASE_URL=mysql://root:@127.0.0.1:3306/ullms          (MySQL / MariaDB)
   # DATABASE_URL=postgresql://USER:PASSWORD@HOST:5432/ullms  (PostgreSQL / Supabase)
   ```

   Keep these values private; do not put them in browser code or commit `.env.local`.

   The **support chat** is kept in **the same database as everything else by default**, so a MySQL-only install runs the whole site, chat included. MongoDB is optional: set `MONGODB_CONNECTION_STRING` (and `MONGODB_DB_NAME`, default `ullms_support`) and the chat moves there; or force the choice with `SUPPORT_CHAT_DB=database` / `SUPPORT_CHAT_DB=mongodb`. `SUPPORT_CHAT_CONNECTION=<name>` puts the chat tables in another named database connection (see [`database/README.md`](./database/README.md), "More than one database"). The chat is the same either way (escalation tickets, ratings, spam guard, clean-up). For MongoDB in Atlas open **Network Access** and allow `0.0.0.0/0` (Vercel has no fixed IP address); indexes and the starting bot answers are created the first time the chat is used (or run `npm run setup:support-db`). The MongoDB layout is in `mongodb/support-chat-schema.js`; the chat tables of the database backend are in [`lib/support-chat-sql.js`](./lib/support-chat-sql.js).
5. **Create the tables once** in the empty database: run `npm run setup:db`. It reads the settings (`ullms.conf`, `.env.local`, `.env`), creates the database if it does not exist, and runs the SQL files of the engine in use from `database/install/mysql/` or `database/install/postgres/`. It never drops anything and is safe to repeat. **The app does not create the first tables by itself**: without this step the pages answer 503 ("run `npm run setup:db`"). Later additions on PostgreSQL are applied by the app on its own; on MySQL they come with a new install file (run `npm run setup:db` again; existing data is kept).

   **Without Node tools, with phpMyAdmin:** open phpMyAdmin, run (or import) `database/install/mysql/001-create-database.sql`, choose the `ullms` database, then import `002-schema.sql` and `003-seed-data.sql` in that order. Importing again is harmless (`CREATE TABLE IF NOT EXISTS`, `INSERT IGNORE`). For PostgreSQL paste `database/install/postgres/002-schema.sql` into the SQL editor (`supabase/schema.sql` is the same file under its older name).

   **A database on your own computer or VPS:** a database on this same computer (`localhost`, `127.0.0.1`, a socket folder) is connected without TLS by itself, also in production; any other host always uses a verified TLS connection.

   **One settings file instead of `.env`:** copy [`ullms.conf.example`](./ullms.conf.example) to `ullms.conf` (next to `server.js`, or `/etc/ullms/ullms.conf`, or set `ULLMS_CONF`) and keep it private (`chmod 600`). It says which database is the base, whether it is a URL or a local database, and where the support chat lives. Already have a `.env`? Run `npm run conf:from-env` once: it writes `ullms.conf` from it (old Supabase names become the neutral ones; it prints names, never values). Order of strength: real environment variables (a host's dashboard) > `ullms.conf` > `.env.local` > `.env`. `ullms.conf` is never committed or zipped.
6. Start the website with `npm run dev`, then open `http://localhost:5000`.

The database connection is enough for student accounts, student profile details, sessions, learning resources and the support chat. Upstash Redis is optional and never needed: without it, the app uses its in-memory/database fallbacks and the scheduled job performs only a cheap database health ping. If you have old resources or student accounts in the previous Redis store, configure both `UPSTASH_REDIS_REST_*` values to let the app import those records into the database.

Admins and developers can message each other in the shared **Team conversation** (`/team/admin/collaboration` or `/team/develop/collaboration`). The private thread is stored in PostgreSQL, polls for new messages, and is available only to authenticated Admin and Developer workspace sessions. Unread messages show a count in each workspace's navigation; the Admin navigation also shows open Support escalation requests.

The signup form asks for a username, university index number, university/faculty/department, current semester, gender, birthday and university email; telephone is optional. Degree-course settings support 1–6 years and 1–4 terms per year, with a maximum of 16 semesters. General (3×2), Honours/Accord (4×2), Medicine (5×2 or 6×2) presets are available alongside Custom. Students choose from the semesters configured for their selected course; an unconfigured department keeps the compatible 8-semester default. Students choose their campus first, then the matching faculties and departments appear. If a campus, faculty, or department is missing, they can request it by entering the missing name(s). These details remain pending until an admin reviews them; duplicate requests are grouped, and matching student accounts receive library access after approval. Index numbers are unique within each university; university email addresses are unique across the portal.

Email verification is required by default for new sign-ups. Configure SMTP using `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, and `SMTP_FROM`, and set `APP_BASE_URL` to `http://localhost:5000` locally or the public HTTPS address of the deployed website. Verification links expire after 24 hours, are single-use, and are stored as hashes. Students sign in with their username and password after verifying; unverified accounts can request another link from the login page. If verification is made optional, students can register and sign in without an email link.

To enable **Forgot your password?**, use the same SMTP configuration. Reset links expire after 30 minutes, can only be used once, and are stored as hashes. Never use a request's Host header to build verification or password reset links.

Run the updated [`supabase/schema.sql`](./supabase/schema.sql) in Supabase SQL Editor (it also turns on Row Level Security so the public Supabase API cannot read your tables, and repairs older databases that are missing columns) to add profile fields, the password-reset table, the university/faculty/department hierarchy, resource visibility and link activation to an existing database. You can run the schema again safely when you install later updates. An older database keeps its data: the home-university flag column is renamed once (schema.sql does it, and so does the app on its first start). Existing users keep their account and password; their existing departments are placed under the home university and their records are retained. The BST department is stored under Engineering Technology, not as a separate faculty. On their next visit to the library, students whose organization details are incomplete are asked to finish their profile and accept the current Terms and Conditions before continuing.

The app also applies a small, additive migration for email verification and developer settings when first needed. Existing accounts are marked verified so they retain access; new accounts begin unverified. The database connection must be allowed to add a column and create tables. You should still run the full schema above when upgrading an older database to install the other features.

## Developer control center

Open `/team/develop` and sign in with `DEV_USERNAME`, `DEV_PASSWORD`, and `DEV_VERIFY_TOKEN` (plus the optional e-mail code when SMTP and `DEV_EMAIL` are configured). The dashboard provides live account and registration charts, account verification totals, database/email/Redis configuration indicators, and a suggested integration roadmap. Its controls let the developer make email verification required or optional, switch the student-facing application into maintenance mode, and edit the notice shown to visitors. Developer and admin pages remain accessible during maintenance. SMTP and database credentials are never displayed in the dashboard.

The same schema also creates the translation and language tables. English is always enabled and is the default site language. Open **Admin → Translator** to enable Sinhala or add another language, then work through phrases one language at a time. The dashboard reports real translation progress, searches source and translated text, filters by translation status, sorts by phrase or update time, and pages through 10, 25, 50, or 100 entries. Phrase edits are saved individually; use **Ctrl/Cmd+Enter** to save and **Alt+Down** to move to the next editor. Unsaved edits are protected when changing filters or pages. Admins can select and delete up to 100 phrases at once; deletion removes the phrase and all its language translations. Saving one language keeps the other language translations unchanged. Visitors can choose from enabled languages in **Display settings**; untranslated text remains in English.

If the login or sign-up page says **“Student accounts are not connected yet”**, the server cannot see a database connection setting. Check that `DATABASE_URL` is present in `.env.local` (local development) or in the hosting provider's environment-variable settings (deployed site), then restart the local server or redeploy.

If it says the **database connection certificate needs setting up**, copy your database CA certificate from your database provider's SSL settings (Supabase: **Project Settings → Database → SSL Configuration**) and paste its text (the whole `-----BEGIN CERTIFICATE-----` block) into the `DB_CA_CERT` variable (the older `SUPABASE_DB_CA_CERT` also works) (Vercel → Settings → Environment Variables, or `.env` locally). No certificate file is used. The app verifies the certificate and does not disable TLS verification.

## Add a learning resource

### Resource Scoping & Semester Routing Rules

The Add resource and Import a file forms use exactly three scope choices:

- **A semester** — choose from Semester 1 through the highest configured degree-course semester (up to 16; 8 when no course plan is configured). The student Learning Library shows the resource in that semester's tab.
- **Pre-academic** — for orientation and pre-academic resources. It is stored as semester code `9` and appears in the Pre-academic tab.
- **Common** — for resources shared across all semesters or that cannot be assigned to one semester. It is stored as semester code `0` and appears in the Common tab.

The Semester dropdown is shown only for **A semester** and contains at least Semester 1–8, extending to the longest configured active plan (up to 16). For Pre-academic and Common, the selected scope supplies the matching semester code automatically, including when an import row's semester cell is blank. Common stays code `0` and Pre-academic stays code `9`; academic Semesters 9–16 use codes `10`–`17` so existing records remain compatible. In CSV imports, plain `9` retains its legacy Pre-academic meaning; write `Semester 9` to select academic Semester 9. Defaults apply only to blank cells; invalid nonblank semester or category values are not silently replaced. Do not add separate whole-year or whole-degree scope controls; these three choices are the complete resource-scoping model.

On `/team/admin/submit`, Step 4 uses the same subject-card renderer and shared card stylesheet as the student library. It shows a STUDENT PREVIEW badge beside the live resource card, plus the audience/readiness checklist and direct Edit links for the earlier steps.

1. Sign in with the admin username and password from `.env.local` at `/team/admin/login`. The admin home page is `/team/admin/dashboard`; its enrollment charts refresh automatically.
2. Open **Universities & settings** to manage organizations and review pending campus requests. A home university is already set up (it is called “Home University” on a new database; rename it in the admin settings). Students can also request a missing campus, faculty or department during signup; approve a request to match/create its organization entries and unlock the related student profiles.
3. Use **Add resource**, choose a category and scope, then enter the subject, button label and a complete `https://` link.
4. Links default to **Selected departments**. You can assign one link to multiple departments, or choose **Public** to show it to every signed-in student, including students from other universities.
   The student library loads the signed-in student's resource list once per page visit; changing its category or semester switches locally in the browser without another server request.
5. In **User management**, filter students by university, department, pending campus approval, account status or search text. The pending-campuses filter links directly to the grouped review queue in **Universities & settings**. Admins can disable accounts (which signs the student out) or permanently delete accounts after confirmation; large user lists are paginated.
6. In **Universities & settings → Manage links**, search for a saved link, edit its subject or link name/type/address, change its audience, deactivate or reactivate it, or permanently delete it. Large lists are paginated and collapsed so they stay manageable.
7. Universities, faculties and departments can be deactivated without losing accounts or links. Deleting an organization is blocked while it is still referenced, to prevent accidental data loss.
8. Use **Translator** to enable the languages approved by the admin and add or update phrase translations. Choose a target language, search or filter for phrases that need work, and page through the results. English remains the default and cannot be disabled.

Resources already in Supabase when the updated schema is run, and resources imported later from the old Redis `portal_database`, are assigned to the **BST** department by default. The migration keeps existing profile and resource records and places existing faculties under the home university. Create other universities in the admin settings before adding their faculties and departments.

## Where to edit things

- [`pages/index.jsx`](./pages/index.jsx) — home page shell and announcement lookup.
- [`pages/about.jsx`](./pages/about.jsx), [`pages/services.jsx`](./pages/services.jsx), [`pages/contact.jsx`](./pages/contact.jsx) — project information, student resources, and project contact page.
- [`pages/privacy.jsx`](./pages/privacy.jsx), [`pages/terms.jsx`](./pages/terms.jsx) — plain-language privacy notice and usage guidelines.
- [`pages/account.jsx`](./pages/account.jsx) — student library, categories, semesters and subject search.
- [`pages/team/admin/submit.jsx`](./pages/team/admin/submit.jsx) — resource submission form.
- [`pages/team/admin/dashboard.jsx`](./pages/team/admin/dashboard.jsx) — live admin enrollment dashboard and charts.
- [`pages/team/admin/users.jsx`](./pages/team/admin/users.jsx) — student account search, filters and account controls.
- [`pages/team/admin/settings.jsx`](./pages/team/admin/settings.jsx) — university, faculty, department and saved-link visibility management.
- [`pages/team/admin/translations.jsx`](./pages/team/admin/translations.jsx) — admin phrase translation editor.
- [`pages/js/site-preferences.js`](./pages/js/site-preferences.js) and [`pages/css/theme.css`](./pages/css/theme.css) — the display buttons and saved light/dark display preferences. [`pages/js/site-translator.js`](./pages/js/site-translator.js) — the translator, downloaded only for a non-English saved language or when the display panel is opened.
- [`pages/css/tokens.css`](./pages/css/tokens.css) — every theme palette as `--t-*` tokens; `node scripts/check-theme-contrast.js` checks that text stays readable in all 10 themes.
- `tests/load/poll-load.js` — a no-database model of 150 open chat panels (`node tests/load/poll-load.js`).
- `.nvmrc` (Node 20), `npm run audit` (known-vulnerability check of production packages) and `.github/dependabot.yml` (weekly update pull requests).
- [`pages/js/support-widget.js`](./pages/js/support-widget.js) and [`pages/css/support-widget.css`](./pages/css/support-widget.css) — the student and guest support chat panel. They are downloaded only when the chat button is first pressed.
- [`database/`](./database/README.md) — the reusable database module: engines (MySQL / MariaDB, PostgreSQL), the SQL translator, named connections, the CLI behind `npm run setup:db`, and the install SQL.
- [`database/install/postgres/002-schema.sql`](./database/install/postgres/002-schema.sql) (same text as `supabase/schema.sql`) and [`database/install/mysql/002-schema.sql`](./database/install/mysql/002-schema.sql) — the same tables for each engine (a test keeps them identical); `003-seed-data.sql` holds the starter rows for MySQL.
- [`lib/support-store.js`](./lib/support-store.js), [`lib/support-chat-mongo.js`](./lib/support-chat-mongo.js), [`lib/support-chat-database.js`](./lib/support-chat-database.js) — support accounts and settings, and the two interchangeable chat backends.
- [`component/nav.comp.jsx`](./component/nav.comp.jsx) — top navigation.
- [`component/footer.comp.jsx`](./component/footer.comp.jsx) — footer.
- [`component/home-hero.comp.jsx`](./component/home-hero.comp.jsx) — home page hero text and buttons.
- [`component/home-features.comp.jsx`](./component/home-features.comp.jsx) — home page feature cards.
- [`pages/css/global.css`](./pages/css/global.css) — shared navigation and layout styles.
- [`pages/css/content.css`](./pages/css/content.css) — home page styles.
- [`pages/css/account.css`](./pages/css/account.css) — student library and sign-in styles.
- [`lib/portal-store.js`](./lib/portal-store.js) — the shared store base; every query goes through the [`database/`](./database/README.md) module (MySQL / MariaDB or PostgreSQL).

Restart `npm run dev` after changing server-side page code. CSS changes are usually visible after refreshing the browser.

### Quick component editing

The files inside [`component/`](./component/) are small, reusable HTML sections. You do not need to know React: each file exports a function that returns an HTML template string.

1. Open the component file you want to change, for example `component/home-hero.comp.jsx`.
2. Edit the visible text, links, or HTML structure inside the template string.
3. Keep the component name and the matching tag unchanged. For example, `home-hero.comp.jsx` is used as `<home-hero.comp></home-hero.comp>`.
4. Save the file and refresh the browser. During `npm run dev`, component changes are picked up automatically.

To create a new shared section, add `component/my-section.comp.jsx`, export a default function, and place `<my-section.comp></my-section.comp>` in a page. Keep user-provided values escaped with `escapeHtml()`; do not put passwords or other secrets in components.

To publish a project contact email, optionally add `CONTACT_EMAIL=your-project-email@example.com` to `.env.local` and your hosting provider's private environment settings. Without this setting, the contact page clearly says that no project contact email has been published; it does not invent an address or claim to be university support.

To switch on the sign-up e-mail suggestion (the index number turned into `indexnumber@your-university-domain`, shown only when the home university is chosen), set `HOME_EMAIL_DOMAIN=university.edu` the same way. Without it nothing is suggested.

### Reuse this as a different web system

The public, student, admin and developer shells share one runtime identity and theme layer. Set these optional variables to rebrand the UI without editing every page:

```text
APP_NAME=Your Web System
APP_SHORT_NAME=Your System
APP_MARK=YS
APP_ADMIN_LABEL=Administration
APP_DEVELOPER_LABEL=Developer Console
```

Visitors can choose light, dark, night (dark with a warm tone), eye-care, sepia, rose, lavender, ocean, forest or sunset themes, and one of five page styles (templates: classic, modern, professional, bold, blossom), from **Display settings**. The selected palette also follows admin and developer workspaces, while developer-specific dark-sidebar styling remains isolated.

## Security, lockout and the developer console

**Student sign-in protection.** After `LOGIN_MAX_ATTEMPTS` (default 5) wrong passwords the account is *locked* and the device that did it is *blocked*. A locked account stays locked, even for the correct password, until an admin opens **Admin → User management → Locked (needs approval)** and presses **Approve** (or **Approve + unblock device** when the real student was locked out by typos). A device (private cookie) with 10 failed student sign-ins across any accounts is blocked automatically; admin-login devices are blocked after 6 failures and developer-login devices after 3. A blocked device sees a "device blocked" page on every route. Shared-address (campus) traffic is only slowed down, not blocked, so one bad student cannot lock out a whole campus. Sign-in forms are also rate limited per address.

**Notifications.** Admins see alerts on **Admin → Overview** when an account is locked, when the account limit is near/reached, and when the developer changes the limit. The developer gets the security alerts on **/team/develop/dashboard**.

**Account limit.** Admins can set a student account limit on their dashboard. When the developer sets one at **/team/develop/accounts**, admins can see it but cannot change it, and they are notified. If both are set the lower one applies. Accounts imported from the old Redis store are never refused.

**Developer console (`/team/develop`).** Completely separate from the admin panel (admin sessions do not open it) with its own pages: Overview, Security, Accounts & limits, Database, System. Sign-in needs `DEV_USERNAME` + `DEV_PASSWORD`, then `DEV_VERIFY_TOKEN`, plus an e-mailed 6-digit code when `DEV_EMAIL` is set. If any of the three variables is missing or weak the console is locked. Sessions last 2 hours, one at a time. If you block your own device by typing the password wrong 3 times, clear your browser cookies for the site, or run `delete from portal_blocked_devices;` in the Supabase SQL editor.

**Database page.** Shows the database size against your plan (set `DB_PLAN`; the older `SUPABASE_PLAN` also works), connections, the largest tables, and a rough estimate of how many more accounts fit. Free = 500 MB (paused after 1 week idle, 5 GB egress); Pro from $25/month = 8 GB disk, 250 GB egress. Egress is only visible in the Supabase dashboard.

Run the updated schema (`npm run setup:db`, or the install file for your engine) once; it is safe to repeat. On PostgreSQL the app also applies the same additions itself when first needed.

## Tests

`npm test` needs no browser and no database: it runs the unit tests (the SQL translator, settings, install-file checks, the chat rules, with fake pools where a connection would be). **Real servers are tested separately and only when you ask:** set `ULLMS_TEST_SERVERS` to one or more server URLs (a user that may create and drop databases named `ullms_it_*`) and the same command also runs the app's flows on each server, in a throw-away database built from `database/install/<engine>`:

```text
ULLMS_TEST_SERVERS="mysql://ullms:PASSWORD@127.0.0.1:3306/,postgresql://postgres:PASSWORD@127.0.0.1:5432/" npm test
```

(`tests/real-database.test.js` for the app's store flows and `tests/support-chat-database.test.js` for the support chat; `MONGODB_TEST_URI` does the same for the MongoDB chat in `tests/support-mongo.test.js`.) Without these settings those tests show as skipped, never as passed. Details: [`database/README.md`](./database/README.md), "Tests".

## Browser accessibility check (optional)

For a real-browser check with axe-core, on a machine that has the database: `npm ci`, then `npm install --no-save @playwright/test axe-core` and `npx playwright install chromium`, start the site with `npm start`, and run `E2E_BASE_URL=http://localhost:3000 npm run test:e2e`. It opens the public pages and the sign-in pages at desktop and phone size, light and dark, and fails on serious or critical findings. Without `E2E_BASE_URL` or the two packages it skips itself.

## Lost admin or developer sign-in

Run `npm run reset:staff -- admin` (or `developer`) on the machine that has the `.env`. The stored details are deleted; the next sign-in uses `ADMIN_USERNAME` / `ADMIN_PASSWORD` (or `DEV_USERNAME` / `DEV_PASSWORD`) and must choose new details. A signed-in developer can also reset the admin from "My sign-in".

## Public resources

Students have a **Public** tab (`/account/public`). It lists links set to "Everyone", and links shared with two or more universities that include the student's own. "Everyone" links have no university saved, so they show only under "All universities". In Add Resource and Bulk Import, choose the audience first, then the scope.

### Database-driven category icons (schema v42)

See [Category management](docs/CATEGORY-MANAGEMENT.md) for migrations, icon sources, ordering, standalone preview and verification steps.
