# Theme Studio — architecture baseline
Status: proposed implementation baseline; not a deployed feature.

## Scope
Create an administrator workspace at /team/theme-studio using the Resource Studio navigation conventions. Preserve /team/admin/special-days, the public API and existing rendering behavior. Staff and birthday effects remain isolated.

## Existing integration points
- lib/special-day-effects.js: authoritative built-in catalogue and timeline normalization (14 occasions).
- lib/special-day-calendar.js: validated calendar snapshots, provider fallback and manual overrides.
- lib/settings-store.js: portal_system_settings, transactional writes.
- pages/team/admin/special-days.jsx: existing scheduling and effect controls.
- api/admin.js: authenticated preview endpoint.
- lib/resource-studio.js and lib/admin-layout.js: workspace conventions.

## Release 1
Read-only overview and library with real catalogue and schedule status; link to existing authenticated preview and scheduling controls. Use admin.settings.manage on every workspace route. GET/HEAD only for read-only views. Escape all dynamic HTML. Reuse shared layout and semantic theme tokens. No schema migration or public rendering changes.

## Release 2
Individual theme editing with explicit save, date/range validation and concurrency protection against stale writes. Retain manual overrides and independent calendar snapshot keys. Separate calendar date, decorative activation window and enabled state. Keep Asia/Colombo and exclusive end semantics. No arbitrary HTML, JS, CSS or remote asset URLs.

## Release 3
Evaluate versioned drafts, publish/rollback, audited changes and asset registry. Custom themes require an approved renderer and validated configuration; do not imply arbitrary themes are supported by the current fixed catalogue. Define data model and migration only after database inspection. Preserve the existing staff exclusion policy.

## UX
Overview, Library, Calendar, Preview, Synchronization; expose Assets, Activity and Settings only when functional. Editor belongs inside Library. Use compact responsive cards, keyboard accessible dialogs, visible focus, real empty/error states and no fake statistics. Standard theme typography, widths, header and footer are immutable. Reduced motion and hidden-tab pausing remain mandatory.

## Release gates
1. Inspect actual schema, route registration, assets and existing tests.
2. Run existing baseline tests before changing runtime behavior.
3. Add authentication, method, escaping, schedule boundary and compatibility tests.
4. Verify desktop/mobile, keyboard navigation and all 14 previews.
5. Run npm run check, npm test and npm run audit; report failures explicitly.
6. Verify Vercel deployment and public API after integration.
No claim of successful deployment without evidence.
