# Resource Studio through Part 11

Open `/team/resource-studio` as a system administrator. The workspace reuses existing creation, import, library, organisation and category pages. Covers supports retries. The overview reports resource counts.

## Enabling extra placements

Leave `RESOURCE_PLACEMENTS` unset for existing university, faculty, department and degree access. The Access page can still search and edit link details. Custom placements are an additional access grant. Removing one does not revoke an existing broad grant.

1. Test `supabase/migrations/resource_placements.sql` on a copy of the PostgreSQL database. Run it on the intended database before turning on reads. Confirm that the server database role can read and write the table with row security enabled.
2. Set `RESOURCE_PLACEMENTS=on` and redeploy. In Access mapping, pick a resource and add a department or degree, year, human semester number and subject. Placement semester 9 maps to library code 10. Library code 9 remains Pre-academic.
3. Check a matching student and an unrelated student. Confirm visibility, saved links, counts and reporting. Bulk preview skips ambiguous active URLs and accepts up to 500 unique URLs.
4. To disable placements, unset the flag and redeploy. Keep the mapping table for later use. The optional rollback SQL deletes all placements. Export before considering it.

## Remaining checks

Verify production data, real cover providers, responsive layouts and themes. Custom placement filters, separate per-row import destinations, and dashboard breakdowns by category, activity and engagement remain open.
