# Resource Studio · university access

Open `/team/resource-studio` as a system administrator. The workspace uses the existing server-rendered pages, handlers, permissions and theme tokens. No production data is seeded by the Studio.

## Current workflow status

- **Completed in this branch:** Add Resource keeps the existing four-step validation and Access controls, renders the real student-card component as a clearly labelled illustrative preview, and offers an optional inline Academic placement editor when `RESOURCE_PLACEMENTS=on`. A reviewed placement payload is validated against active academic and teaching records and committed in the same transaction as the new resource. Invalid placements or insertion failures roll back the resource. When the flag is off, the existing path remains and supplied placement payloads are refused.
- **Completed in this branch:** Academic access placement edits use a resource row lock, explicit review, duplicate/academic-period checks, and a revision that detects changes to persisted metadata even when row IDs stay the same. Removing a placement does not delete the shared resource or existing broad/direct Access grants.
- **Still deferred:** The ten-view V2 acceptance checklist is not complete. This branch has not established that every screen matches the retained reference, and no mockup-only analytics, calendar, discussion or progress features were added. Existing Library, Bulk import, Covers, Reports, Analytics, Organisation and Category handlers remain the product source of truth; their cross-page and mobile interaction checklists still need explicit review.
- **Still deferred:** URL duplicate matching is not normalized beyond existing database/save-path checks. Do not promise that equivalent provider URLs with different query/format variants are detected as duplicates.
- **Schema limitation:** The academic hierarchy is university → faculty → department → degree. There is no campus entity in the live schema, so placement/access choices use that hierarchy and do not represent individual campuses.
- **Draft/review/scheduling:** No such states were added; the existing schema and permission model do not establish a safe implementation for them.
- **Verification limitation:** The mandatory remote preview URL was unavailable during the earlier inspection. No desktop/tablet/mobile browser screenshots or theme-by-theme visual review have been captured for this continuation. Treat repository tests as code-path evidence only; do not infer unseen reference interactions.

## Ten-view evidence checklist

| View | Existing route | Current evidence | Remaining verification |
|---|---|---|---|
| Overview | `/team/resource-studio` | Existing resource counts and route links; server-rendered. | Compare all interactions with reference; desktop/mobile and three themes. |
| Add resource | `/team/resource-studio/create` | Focused route and workflow tests; placement save is atomic when enabled. | Browser inspection, accessible keyboard flow, real PostgreSQL integration and screenshots. |
| Bulk import | `/team/resource-studio/import` | Existing validation/import handlers and focused regression tests. | Exact preview/confirmation behavior, large-file performance and responsive review. |
| Library / Inspector | `/team/resource-studio/library` | Existing search, filters, editing and resource-card paths; tests cover Studio route behavior. | Cross-page acceptance, drawer keyboard/dirty states, thousands-row pagination and screenshots. |
| Reports | `/team/resource-studio/reports` | Existing report handler and Studio redirect covered by focused tests. | Reviewer notification and end-to-end permission behavior with safe fixtures. |
| Analytics | `/team/resource-studio/analytics` | Existing read-only reports and daily CSV query covered by focused tests. | Query plan/performance, role checks and desktop/mobile visual review. |
| Organisation | `/team/resource-studio/organisation` | Existing organisation handler and hierarchy routes. | All hierarchy CRUD states, permissions and cross-university duplicate-name fixtures. |
| Document categories | `/team/resource-studio/categories` | Existing category handler and route. | Full CRUD, icon order, permissions and responsive visual review. |
| Covers | `/team/resource-studio/covers` | Existing cover retry flow; manual-cover safety remains in the existing store. | End-to-end manual override/preview tests and responsive visual review. |
| Academic access | `/team/resource-studio/access` | Placement validation/conflict tests; “One place for many links” preview now lists exact additions, existing mappings, ambiguous URLs and missing URLs before confirmation. | Real PostgreSQL verification, access isolation integration, responsive review and screenshots. |

These are not claims of complete V2 acceptance. Safe screenshots and browser interaction evidence remain outstanding.

## Enabling extra placements

Leave `RESOURCE_PLACEMENTS` unset for existing university, faculty, department and degree access. The Access page can still search and edit link details. Custom placements are an additional access grant. Removing one does not revoke an existing broad grant.

1. Test `supabase/migrations/resource_placements.sql` on a copy of the PostgreSQL database. Run it on the intended database before turning on reads. Confirm that the server database role can read and write the table with row security enabled.
2. Set `RESOURCE_PLACEMENTS=on` and redeploy. In Access mapping, pick a resource and add a department or degree, year, human semester number and subject. Placement semester 9 maps to library code 10. Library code 9 remains Pre-academic.
3. Check a matching student and an unrelated student. Confirm visibility, saved links, counts and reporting. Bulk preview skips ambiguous active URLs and accepts up to 500 unique URLs.
4. To disable placements, unset the flag and redeploy. Keep the mapping table for later use. The optional rollback SQL deletes all placements. Export before considering it.

## Sharing without placements

The Academic access page can append university, faculty, department and degree selections together, even when semester mapping is disabled. Use **Add access** to search by name or ID, select across levels, review the list and confirm. A parent grant covers future children. Existing direct grants stay in place. Use the Library to change original access. Admin-only and public resources have no additional sharing action.

Studio creation and bulk import skip exact URLs already present. This PostgreSQL path takes a transaction advisory lock for the address. Other existing save paths retain their previous update behaviour. Link sharing does not copy or merge resources based on a subject, degree or lecturer name.

## Placement editor

- **Choose degrees** applies the selected matching leaves as a snapshot. **Entire department** also covers future degrees. Enter a semester for each destination and check the calculated year. The preview shows the complete replacement set, including pre-existing placements. Saving checks the revision under a database lock.
- **Import placements** accepts CSV for one resource. Use the header `departmentId,degreeCourseId,year,semester,subject,code`. A blank degree means all degrees in that department. Each CSV row describes one placement, with up to 100 total per resource. For many existing URLs sharing one destination, use **One place for many links**.
- Apply `supabase/migrations/resource_placement_context.sql` after the base migration to enable optional lecturer assignments and curriculum labels. The editor detects those columns. A lecturer must have an active assignment for that department or degree. These fields describe the teaching context only. Batch remains a resource-level field.
- Library filters match university and semester on the same extra placement. The base scope and period are also searchable. A placement can add access. Removing a placement does not cancel access via another route.

## Insights and checks

Reports reuses the existing ticket handler, decisions, notifications and audit log. Analytics aggregates 7, 28 or 90 calendar days in Asia/Colombo and can export daily counts. Clicks include repeated opens. Distinct accounts exclude anonymous clicks.

The Academic access bulk placement review groups the exact new, already mapped, ambiguous and missing resources. Ambiguous links remain skipped rather than guessed, and only an explicit confirmation submits a write. The review uses existing IDs and schema; no migration was added.

Run `node --test tests/resource-store-split.test.js tests/resource-studio-ui.test.js tests/resource-placements.test.js tests/resource-bulk-placements.test.js tests/resource-studio-multicampus.test.js tests/resource-studio-add-editor.test.js` and the full project checks with dependencies installed. Before rollout, verify the migrations and database role on staging, sign in with two independent student accounts, and test both same-name degrees plus an unrelated third degree. Check report notifications with test accounts. No environment changes are made by this branch.
