# Resource Studio · multi-campus access

Open `/team/resource-studio` as a system administrator. The workspace reuses existing creation, import, library, organisation and category pages. Covers supports retries. The overview reports resource counts.

## Current workflow status

- **Completed:** Add Resource validates the existing HTTPS/platform/resource fields, applies the selected Access grants, and previews the student card before saving. After a successful new save, **Continue to Academic access** opens the existing Access page with the resource title prefilled for optional placement setup. Existing grants are not changed by that follow-up.
- **Completed:** Placement editing remains additive and separate from resource creation. Its save uses a row lock, explicit review, duplicate/academic-period checks, and a revision that detects changes to placement metadata as well as row IDs.
- **Deferred:** Placement rows are not part of the initial Add Resource form or one transaction with resource creation. Configure them afterward through Academic access; no new schema or draft/review/publish state is introduced here.
- **Schema limitation:** The academic hierarchy is university → faculty → department → degree. There is no campus entity in the live schema, so placement/access choices use that hierarchy and do not represent individual campuses.
- **Verification limitation:** The mandatory remote preview URL was unavailable to the browser and URL fetch during this work. Treat the repository implementation and its tests as the verification source; do not infer unseen preview interactions.
- **Checks run:** `npm ci` succeeded; focused Resource Studio tests passed (22/22); `npm test` passed (1,936 passed, 9 skipped); `npm run check` passed all three steps; `npm run audit` found 0 vulnerabilities. `ULLMS_TEST_SERVERS` was not configured, and the local MySQL check returned `ECONNREFUSED`, so no real database integration or migration was verified/applied.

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
- Library filters match campus and semester on the same extra placement. The base scope and period are also searchable. A placement can add access. Removing a placement does not cancel access via another route.

## Insights and checks

Reports reuses the existing ticket handler, decisions, notifications and audit log. Analytics aggregates 7, 28 or 90 calendar days in Asia/Colombo and can export daily counts. Clicks include repeated opens. Distinct accounts exclude anonymous clicks.

Run `node --test tests/resource-studio-multicampus.test.js tests/resource-placements.test.js tests/admin-resource-entry-ux.test.js` and the full project checks with dependencies installed. Before rollout, verify the migrations and database role on staging, sign in with two independent student accounts, and test both same-name degrees plus an unrelated third degree. Check report notifications with test accounts. No environment changes are made by this branch.
