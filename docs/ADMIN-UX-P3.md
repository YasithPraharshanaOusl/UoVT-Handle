# Admin UX — P3 operational enhancements

P3 is stacked on the P2 admin UX review branch. It keeps the shared admin shell, UI tokens, permission checks, routes, and existing resource/holiday workflows. No schema migration, production data write, image upload, automatic calendar fetch or automatic theme preview is introduced.

| Area | Implementation | Boundaries |
|---|---|---|
| Dashboard | 7/30/90-day signup series and click totals; signup summary; range-specific in-page cache; stale response protection; existing 60-second refresh pauses on hidden tabs | All-time operational cards remain all-time. Signups use database calendar days, resource clicks rolling days; the original API defaults remain 14/30 when no valid range is supplied. |
| Representatives | Distinct assigned departments with active approved representatives, pending submission workload, reviewed submissions history | Not a percentage of institutional coverage. History is read-only, latest 50 by submission date; pending list remains capped at 200. |
| Translators | Actionable and overdue phrase counts from open batches, alongside existing review and publication counts | Overdue means a batch due date before the database's current date, and an actionable phrase not submitted/published. These are workload metrics, not quality ratings. |
| Support | Existing queue counters for active, waiting, unassigned, escalated and closed in 7 days | No live presence estimates or staff rankings. Optional workload failure leaves account management usable. |
| Resource entry | Explicit save, apply and delete of scoped audience presets on single and bulk entry, validated against current choices; copy existing link without editing or publishing | Browser-local, per-admin namespace, up to 20 presets. Old unscoped presets are not imported; no public/admin-only audience presets. Final submission still runs existing server authorization and scope validation. |
| Special days | Toggleable month overview with counts, combined with existing search/status filters; each saved theme preview remains one click | Groups by start month; undated occasions remain accessible. Filtering does not remove inputs from form submission; no automatic preview or network calls. |
| Accessibility | Theme-token focus outlines and small transitions only when reduced motion is not requested | Common workspace dimensions and visual theme retained. |

## Verification and rollout

- Run `npm run check`, `npm run audit` and the P3 focused tests.
- Verify authenticated admin desktop and mobile views with real data, both supported database engines where available, and light/dark themes.
- Exercise date ranges quickly, blocked representative counts, reviewed history, translator due dates, support counts, scoped presets including stale IDs, resource link copying, month filters and saved theme previews.
- Review and merge P1, P2, P3 in order. Main and production are not changed by the P3 implementation.

## Follow-up: remaining regression tests

- Restored the empty-section icon treatment without dimming active categories or text.
- Extracted the sidebar quick-jump controller to its own deferred asset; added tests for correct loading, accessibility, and reduced-motion scrolling.
- Updated DOM fixtures for existing SVG icons and public navigation, preview API registration, schema migration 013, current hero/search/empty-state markup, and the existing file-size ratchet (not an increased limit).
- CSS budget checks now gzip the existing `lowerCss` output served by the legacy-assets middleware, instead of raw source files. The existing 40 KiB limits and bundle membership remain unchanged. Approximate historic admin and student group sizes are 35.2 and 36.4 KiB. These are not total per-route CSS sizes: the broader shared admin group including modern/priority styles is about 45.2 KiB, and the learning page including birthday/public shell styles is about 42.6 KiB. Whole-page CSS optimization remains separate work.
- No database schema, permissions, production data, or deployment changes.
- The combined check command explicitly requests TAP output so its existing failure parser works across Node versions; no tests are filtered or skipped by this change.
