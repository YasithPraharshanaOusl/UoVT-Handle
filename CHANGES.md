# What changed in this update

**Speed / server load**
- `lib/page-renderer.js` (new): pages compile once and are cached (was: esbuild + a new module import on every request). Student login page: ~58 → ~390 requests/s locally.
- gzip (`compression`), cache-busted CSS/JS (`?v=hash`, 1-year browser cache), 60 s cache for translations/departments/org options (server + browser), 30 s cache of resource lists, `/healthz`.
- `ensurePlatformSchema()` now runs its DDL once per database (marker in `portal_migrations`) instead of on every cold start. Pool size configurable (`DB_POOL_MAX`, default 3).

**Supabase / database**
- `schema.sql`: fixes crash on older databases (missing `active` / `created_at` / `is_uovt` columns), adds missing indexes, range checks for semester/gender, and **Row Level Security on every table** (the public anon API could previously read `portal_users`).
- The app applies the same indexes/RLS itself on first start.

**Admin UI**
- New shared top bar (`lib/admin-layout.js`) + `pages/css/admin-polish.css`; consistent page titles, `noindex`, responsive menu, dark-mode support, fixed clipped headings and the oversized "Save limit" button.

**Easier to edit**
- Shared helpers `lib/html.js`, `lib/admin-auth.js`, `lib/admin-layout.js` replace 8 copies of `escapeHtml` / `isAdminAuthenticated`; pages can now use normal `import`.
- `ARCHITECTURE.md`, `lib/config.js` startup warnings, `npm test`.

**Roadmap items covered:** S1, S3 (config/doc), S4, S5 (partly), S16 (docs), S21-ish, S25, I14, I22 (partly: helpers split, store not yet split), I24, I25, S23 (basic tests).
**Not done yet (next phases):** split `portal-store.js`, CSRF tokens, CSP, admin audit log, MFA, student features (P3–P6).
