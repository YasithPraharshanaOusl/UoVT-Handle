# UoVT runbook

Deploy, check, roll back, back up and restore the UoVT Student Learning Space Handle. Written from the code (`vercel.json`, `api/cron.js`, `lib/backup-policy.js`, `server.js`). Lines marked **Confirm** depend on your accounts: fill them in once.

## 1. Where things run

| Part | Service | Confirm |
|---|---|---|
| Website and API | Vercel (`server.js` as one Node function, `@vercel/node`) | Plan: Hobby or Pro? Region of the function: ______ |
| Student, staff and resource data | Supabase Postgres | Region: ______ |
| Support chat | MongoDB Atlas (free tier, about 512 MB) | Region: ______ |
| Cache and backup copy (optional) | Upstash Redis | Region: ______ |

A function that is far from its databases pays that distance on every query. Keep all four in one region, as close to Sri Lanka as the free plans allow (Singapore or Mumbai).

## 2. Settings (environment variables)

**Required:** `SUPABASE_DB_CONNECTION_STRING`, `ADMIN_USERNAME`, `ADMIN_PASSWORD`. Use the Supabase **transaction pooler** string (port 6543) on Vercel.
**Needed for the nightly jobs:** `CRON_SECRET`. Without it both cron routes answer 401 and nothing runs.
**Optional:** `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` (cache, and the backup copy), MongoDB settings for chat, `SUPABASE_DB_CA_CERT` (certificate text), SMTP settings, `PUBLIC_BASE_URL`, `DB_POOL_MAX`, `DB_QUERY_TIMEOUT_MS`. The full list with meanings is in `ARCHITECTURE.md`. Never put a real value in the zip or in Git.

## 3. Deploy

1. Run `npm ci && npm test` on your machine. Everything must pass.
2. Push to the branch Vercel watches (or run a Preview deploy first and open it).
3. After the deploy, run the checks in section 4 on the new address.
4. Write one line in `CHANGES.md` for what shipped.

The service worker names its cache after the deploy id, so a release never keeps an old stylesheet.

## 4. After every deploy (5 minutes)

1. `GET /healthz` answers `{"ok":true}`. **This only proves the function is up. It does not test any database.** To test the databases, sign in to the developer console in the same browser and open `/team/develop/health` (`/healthz?deep=1` gives the same answer to tools that send the developer cookie): Postgres, MongoDB and Redis each show `ok`, `slow`, `down` or `off` with the time in milliseconds.
1a. `GET /status` is the page students can open when they think something is wrong. It shows three plain rows and asks the databases at most once every 30 seconds. If it says *Not working* for accounts and learning resources, treat it as an outage: open the developer console, **System → Run live check**, and look at the database provider.
2. Open `/`, `/about`, `/services`: pages load, one correct tab title.
3. Sign in as a student and open `/account/learn`: the library loads (this proves Supabase).
4. Open the chat button and send a message to the bot: it answers (this proves MongoDB).
5. Open `/team/admin/login` and sign in: the overview loads.
6. Vercel dashboard, Logs: no red errors in the last 10 minutes.

If one of these fails, roll back (section 5) first and investigate afterwards.

## 5. Roll back

1. Vercel dashboard, project, **Deployments**.
2. Pick the last deployment that passed section 4 and choose **Instant Rollback** (promote that deployment to production). **Confirm** which older deployments your plan lets you roll back to.
3. Run section 4 again.
4. A database change (new column) is not undone by a rollback. Columns are only ever added, so the old code keeps working with the new schema.

## 6. Cold-start check

A function that has been idle starts slowly on its first request.
1. Wait 15 minutes without visiting the site.
2. Time the first request to `/about` and `/account` (browser DevTools, Network). The target is 2 s or less.
3. Pages are compiled when the server starts (about 0.3 s in total), so a slow first request usually means the database connection or the region, not the pages.
4. A free uptime monitor that calls plain `/healthz` (not `?deep=1`, which needs a sign-in) every 5 minutes keeps the function warm. Because `/healthz` does not touch the databases, it does not use database quota.

## 7. Scheduled jobs (`vercel.json`)

| Job | Time (UTC) | What it does |
|---|---|---|
| `/api/cron/backup` | 02:00 daily | Reads `portal_users`, `portal_resources`, `portal_system_settings`, `portal_security_events` and stores a copy in Redis, only when Redis is configured and the copy is under 900 KB. |
| `/api/cron/maintenance` | 03:30 daily | Deletes expired rows and old chats (retention rules in `lib/retention.js`). |

Both need `Authorization: Bearer <CRON_SECRET>`. To run one by hand:
`curl -H "Authorization: Bearer $CRON_SECRET" https://<your-site>/api/cron/backup`
Check the result in Vercel, Logs.

## 7a. What the backups do not cover

- The Redis copy holds only the four tables above, not the support chat.
- The support chat lives in MongoDB. Use Atlas's own backup or an export; the developer dashboard warns about this.
- A backup that was never restored is not a backup. Do section 8 every month.

## 8. Monthly restore drill

1. Create a scratch Supabase project and a scratch Atlas cluster (free tier).
2. Load the latest Supabase backup (developer console, Backup, or the Redis copy) into the scratch project. Run `supabase/schema.sql` first.
3. Start the app on your computer with the scratch connection strings: `npm run dev`.
4. Sign in as admin, open `/account/learn` as a test student, send one chat message.
5. Write the date and the result at the bottom of this file. Delete the scratch projects.

| Date | Result | By |
|---|---|---|
| | | |

## 9. When something breaks

| What students see | First look | Likely cause |
|---|---|---|
| Themed page "cannot reach our data" (503) | Supabase dashboard status, then Vercel Logs for the Reference id on the page | Database down, wrong connection string, pool full (`DB_POOL_MAX`) |
| Themed maintenance page | Admin, Settings, Maintenance | Maintenance mode is on |
| Chat does not answer | Atlas dashboard, then `/api/support/poll` in Logs | MongoDB unreachable or quota full |
| A page is slow only the first time | Section 6 | Cold start or distant region |
| Old look after a release | Hard reload; DevTools, Application, Cache Storage shows one `uovt-shell-…` cache | Browser kept an old cache |
| Locked out of admin | Wait for the lock timer on the sign-in page, or fix `ADMIN_USERNAME` / `ADMIN_PASSWORD` in Vercel and redeploy | Too many wrong passwords |

Every error page carries a **Reference** (request id). It equals the `X-Request-Id` response header and starts the matching log lines, so ask a student for a screenshot and search the logs for that id.

## 10. Quotas to watch

See the quota table in `ARCHITECTURE.md`. Limits that matter first: the function pool (`DB_POOL_MAX`, 3 per instance), the chat poll rate, Supabase 500 MB, MongoDB 512 MB, Upstash daily commands.
