# Missing translations
1. Run `supabase/migrations/missing_phrases.sql` once (Supabase/PostgreSQL only; no MySQL version yet).
2. After changing UI text: `node scripts/scan-phrases.js --manifest > missing.csv`, commit `lib/phrase-manifest.js`, deploy.
3. Reviewer: Missing translations > Import latest scan. Add to library or ignore; translate and publish as usual.

Next: dynamic template editor, translation memory and glossary suggestions in the phrase editor.

The migration creates `portal_missing_phrases` and `portal_missing_phrase_state` (per-language ignore and verification).
New PostgreSQL installs get it from `database/install/postgres/011-missing-phrases.sql`.
Workflow: Assign as task (Reviewer) > draft and submit on the task page > Review & publish > Mark verified.

## Integration notes
- The queue supports PostgreSQL only. MySQL receives an explicit unavailable response; its existing translation tools remain unchanged.
- Apply the migration only to a prepared PostgreSQL database containing the translator/work tables. It adds two queue tables and three indexes; it does not enable public Data API access.
- RLS is intentionally enabled without public policies because the authenticated ULLMS server handles queue access. Verify the deployed server's database role in a preview before release.
- The list computes status counts and page results in one database statement. Ignore/reopen/verify use one conditional bulk upsert.
- A reviewer must choose an active Translator with an enabled assigned language before new source rows are registered. Batch creation rechecks permissions and locks target phrase rows when checking for existing active queue tasks.
- Verification applies to the exact current translation text. Ignoring or reopening a phrase clears its verification marker.
- The queue's normalized lookup is stronger than the original phrase-library unique index. Do not add a new canonical uniqueness index until all phrase writers use a shared conflict rule and existing data has been checked.
- Never set TEST_DATABASE_URL to a production database. The database tests truncate test data. Use a disposable isolated PostgreSQL database.
