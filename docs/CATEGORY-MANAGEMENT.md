# Database-driven document category management

Base: main `3329e913e71b32abd52fcd857d9611e377c1a7cb`.
Foundation: draft PR #80 `ea8e4ae1bf82039aba471a3933e08fb8921bfbb5`, included in this patch; do not apply PR #80 separately on top of it.

## Scope and existing architecture

This keeps the existing ULLMS Admin document-categories page, student navigation shell, route parameters, category slugs, common theme and database abstraction. No dependencies are added to production. No category is renamed, removed, or created by this feature migration.

| Surface | Source | Change |
|---|---|---|
| Relational schema | platform-schema, PostgreSQL install / Supabase, MySQL install | v42 additive icon metadata |
| Data store | resource-meta-store, mysql-queries | validate sources, atomic add/edit and complete-list reorder |
| Admin | settings.jsx, admin-org-pages, admin-shell | existing authorization, audit, forms and drawers; searchable icon picker |
| Browser reorder | admin-reorder.js | stable pointer capture, scroll ancestor, cancellation, save failure rollback |
| Student navigation | student.js, portal-menu.js | exact DB labels and icon choices; existing links, order and session behavior |
| Dashboard / pin board / recent / new | dashboard-stats, announcement-store, student-recent-store, student-new-store | propagate icon metadata and use shared renderer |
| Resource entry, representative, lecturer, public library | existing slug and label consumers | contracts preserved, no unrelated redesign |
| Preview | preview/admin-category-management.html | local sample data, no network calls for CRUD/reorder |

The old sidebar matched display labels to hardcoded icons, overwriting an administrator's chosen label/style. The original reorder query accepted a partial match and MySQL updated every named slug even when the list did not match the full category set. The original pointer handling only scrolled the window, and failed saves left the displayed order looking saved. This update addresses those failure paths.

## Icon contract

- `icon_type`: `library`, `url`, or `symbol`.
- `icon_value`: library key, HTTPS URL (max 1024 characters), or a single Unicode grapheme (max 64 UTF-16 units). Database CHECK constrains the source; write-time validation constrains the value.
- The legacy `icon` column remains, with the symbol or a generic fallback.
- Local SVG markup is fixed, controlled source code. To extend the library, edit the registry in `pages/js/category-icons.js` (paths and metadata); the same code is loaded by the server facade `lib/category-icons.js` and browser. Never accept raw SVG markup from users.
- HTTPS images are fetched by the browser, not proxied by the application. URL credentials, unsupported schemes, whitespace, backslashes and control characters are rejected. Failed images use a folder fallback without inline event handlers. External hosts can still observe requests/IP addresses; prefer local library icons for privacy and performance.
- Existing custom legacy symbols are preserved in the database. Untouched default symbols on known slugs receive a library key, but no new categories are seeded by this migration.
- A visible category can be hidden without deleting resources. Hidden categories remain editable and included in the order; a category with links cannot be deleted. The existing recycle bin remains responsible for restoring deleted rows.

## Deployment (do not run against production until approved)

1. Use a clean branch at the base commit above. Back up your target database. Run `git apply --check ullms-category-management.patch` before applying the patch; then `git apply ullms-category-management.patch`.
2. Run `npm ci`.
3. PostgreSQL/Supabase: application startup runs the v42 schema update on its existing schema connection. For a manually managed upgrade, run `database/install/postgres/009-category-icons.sql` with the existing privileged migration role. Fresh installs use `npm run setup:db`.
4. MySQL/MariaDB: **before launching the new app**, import `database/install/mysql/012-category-icons.sql` into the existing ULLMS database (or use the project's sorted setup flow). It checks for existing columns and constraint and keeps the legacy seed compatible. Do not use the Supabase SQL against MySQL.
5. Run `npm run check`, `npm run audit`, and configured real-engine integration tests on a disposable database. Compare the failure list with the supplied baseline; do not deploy with unexplained regressions.
6. Exercise `/team/admin/categories` and signed-in student Learn/Dashboard on desktop and mobile. Reorder including hidden categories; reload and verify it persisted. Rename a category, change each icon mode, check failed HTTPS fallback, switch visibility, verify deletion protection and recycle-bin restoration.
7. Approve only after MySQL/MariaDB and full authenticated checks pass. Vercel is connected to GitHub; keep this patch in a review branch until then.

Rollback: revert application code to base after backup. Keep the new columns and values in place; old code continues using `icon`. This preserves administrator icon choices if the upgrade is re-applied. There is deliberately no destructive DROP COLUMN rollback script. If the app is reverted after admins have set a library/URL icon, the old code shows the stored generic fallback symbol; custom labels/order remain. Do not delete migration markers or data without a reviewed database-specific rollback plan.

## Cache and concurrency

The store clears the existing process memo on successful add, edit, visibility, deletion and reorder. Student portal fetches fresh data and temporarily shows the current session copy. Other warm serverless processes can have resource cache entries up to the existing 30-second TTL. No distributed invalidation is introduced. Existing concurrent administrators using the same complete slug set have last-successful-write ordering semantics. Stale sets with missing or unknown slugs are rejected. The admin client restores its last committed order on rejection; reload before retrying.

## Preview and checks

Open `preview/admin-category-management.html` directly offline; use Add, Edit, Hide/Show, Delete (unused), icon search, drag and keyboard reorder. Its state is simulated and resets on reload. Regenerate with `node scripts/build-category-preview.js`.
Run focused tests:

```bash
node --test tests/category-icons.test.js tests/category-source-integration.test.js tests/category-order-and-visibility.test.js tests/resource-meta-store-split.test.js tests/install-files.test.js tests/student-portal-api.test.js
```

Optional manual harnesses are in `tests/manual`; install Playwright or PGlite separately in a disposable checkout if needed. The PGlite harness tests the actual numbered PostgreSQL migration against a minimal prior category schema, not the entire deployed database. Real full-engine tests in `tests/real-database.test.js` use the project's documented `ULLMS_TEST_SERVERS` configuration.
