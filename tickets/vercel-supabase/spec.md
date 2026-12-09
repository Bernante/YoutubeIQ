# Spec: move youtubeIQ to Vercel + Supabase

Status: ready-for-agent

Sources: `docs/DECISIONS.md` #16, #21 (wins on any conflict), `tickets/cloud-move/spec.md` (sign-in and team rights are reused from it), `tickets/v1-data-core/spec.md`.

## Problem Statement

youtubeIQ runs only on my laptop. I can't open it on my phone, and when the laptop is off or asleep the hourly view checks stop, so outliers and Telegram trend alerts come late or never. The planned Google Cloud server needs a $30 prepayment I don't have (DECISIONS #20). I want youtubeIQ online all the time, open on my phone and any computer, for me and the few people I choose, at no cost, without losing the data and work done so far.

## Solution

youtubeIQ moves to two free services:

- **Vercel** serves the pages and runs the server code at a free `https://<name>.vercel.app` address.
- **Supabase** holds the database (Postgres) in Singapore, close to Manila.

Everything else works as it does today. Visitors sign in with Google, the owner manages competitors and settings, and members view and search. The hourly and daily jobs run on a GitHub Actions schedule, because Vercel's free plan only runs scheduled jobs once a day. Every push to `main` goes live, and every other branch gets its own preview address with its own test database, so I can try a change before it goes live. At switch-over, the laptop's data is copied into Supabase once and the laptop's scheduled jobs are removed. A copy of the database is saved every night for 14 days.

## User Stories

### Reaching the app

1. As the owner, I want youtubeIQ at one `https://` address, so that I can open it on my phone and any computer.
2. As the owner, I want hosting and the database to cost nothing, so that I don't need the $30 Google Cloud prepayment.
3. As the owner, I want youtubeIQ to keep working while my laptop is off, so that view checks and alerts never stop.
4. As the owner, I want the pages to load fast on my phone, so that checking outliers on the go is quick.
5. As the owner, I want the database close to Manila, so that pages answer quickly.
6. As the owner, I want `npm start` on the laptop to keep working without internet or a Supabase account, so that I can still develop and test locally.

### Signing in and rights

7. As a visitor who is not signed in, I want a sign-in page instead of the dashboard, so that no data shows to strangers.
8. As a team member, I want to sign in with my Gmail account, so that I need no new password.
9. As the owner, I want only emails in `ALLOWED_EMAILS` (plus `OWNER_EMAIL`) to get in, so that the app stays closed to everyone else.
10. As someone not on the list, I want a clear "no access" page, so that I know to ask the owner.
11. As a team member, I want to stay signed in for 30 days, so that I don't sign in on every visit.
12. As a team member, I want to sign out, so that I can leave a shared phone or computer safely.
13. As the owner, I want removing an email from `ALLOWED_EMAILS` to end that person's access at their next request, so that I can take access away quickly.
14. As the owner, I want only me to add or remove competitors, connect or disconnect the channel, and change settings, so that the team's data stays as I set it.
15. As a member, I want to see every page and run keyword searches, so that I can do research too.

### Data

16. As the owner, I want all my tracked channels, videos, snapshots, saved keywords, alert history and job log copied from the laptop into Supabase, so that no history is lost.
17. As the owner, I want the copy to be checked (row counts per table match), so that I know nothing went missing.
18. As the owner, I want the copy to be safe to run again, so that a failed copy can simply be retried.
19. As the owner, I want the 30-day cleanup of YouTube data to keep working, so that the app follows YouTube's storage rule.
20. As the owner, I want the database to stay inside Supabase's free 500 MB, so that it never needs a paid plan.
21. As the owner, I want a warning in the job log if the database grows past 400 MB, so that I find out before the limit.
22. As the owner, I want the saved Google Analytics sign-in stored encrypted, so that a leaked database or backup can't read my channel's analytics.

### Scheduled jobs

23. As the owner, I want the hourly job (new uploads, view checks, outlier alerts, quota warning) to run every hour, so that alerts arrive on time.
24. As the owner, I want the daily job (channel stats, cleanup, reconnect reminder) to run at 03:00 Manila time, so that it runs at the same time as today.
25. As the owner, I want two runs of the same job never to overlap, so that YouTube units aren't spent twice.
26. As the owner, I want a missed or late hourly run to catch up on the next run, so that a GitHub delay loses no data.
27. As the owner, I want each run's result in the job log on the page, so that I see whether jobs work.
28. As the owner, I want a Telegram message when a job fails, so that I notice problems without opening the app.
29. As the owner, I want the jobs to keep the free Supabase project awake, so that Supabase never pauses it for inactivity.

### Deploys and previews

30. As the owner, I want every push to `main` to go live after the tests pass, so that updates need no manual step.
31. As the owner, I want a failed test or build to block the deploy, so that a broken version never goes live.
32. As the owner, I want every other branch to get its own preview address, so that I can test a change on my phone before it goes live.
33. As the owner, I want previews to use a separate test database, so that testing never changes real data.
34. As the owner, I want database changes (new tables or columns) applied before the new code goes live, so that a deploy never runs against an old database.
35. As the owner, I want to go back to the previous version in one click in Vercel, so that a bad deploy is quick to undo.

### Backups

36. As the owner, I want a copy of the database saved every night, so that a mistake or a Supabase problem doesn't lose my history.
37. As the owner, I want copies kept for 14 days, so that I can go back to before a problem I noticed late.
38. As the owner, I want the copies encrypted, so that nobody who can see the GitHub repository can read them.
39. As the owner, I want a written way to restore a copy, so that I can recover without guessing.
40. As the owner, I want a Telegram message when a backup fails, so that I know when I'm unprotected.

### Own-channel analytics

41. As the owner, I want "Connect my channel" to work on the online address, so that Top Search Terms works from my phone too.
42. As the owner, I want Connect to keep working on the laptop for local testing, so that I can try it without deploying.
43. As the owner, I want the 6-day Telegram reconnect reminder to keep working, so that the 7-day Testing-mode limit doesn't catch me out.

### Setup and switch-over

44. As the owner, I want a step-by-step setup guide for the Supabase and Vercel accounts and settings, so that I can do the parts only I can do.
45. As the owner, I want every secret to live in Vercel's and GitHub's secret settings, never in the repository, so that nothing leaks.
46. As the owner, I want the laptop's scheduled tasks removed only after the online version is checked, so that there is never a gap in the jobs.
47. As the owner, I want the old Google Cloud server plan retired cleanly (tickets, deploy files, backup code), so that the project has one hosting setup.

## Implementation Decisions

- **Hosting:** Vercel Hobby plan. The built page is served as static files. All `/api/*` and `/auth/*` requests go to **one** Node function that wraps the existing request handler, so the routes, guards and sign-in code stay as they are. Function region Singapore, to sit next to the database.
- **Database:** Supabase free plan, region Singapore. Two projects: production and preview (the free plan allows two). The server and the jobs connect through Supabase's connection pooler in transaction mode (needed for short-lived functions), with prepared statements off.
- **Database module (the store):** becomes asynchronous and hides which engine is underneath. The same interface (run a statement, read one row, read all rows, run a transaction) has two implementations: Postgres over the network when `DATABASE_URL` is set, and PGlite (Postgres compiled to run inside Node) otherwise. The laptop and the tests use PGlite, so `npm start` keeps working offline and the tests check real Postgres SQL. Every module that uses the database (channels, tracker, keywords, quota, alerts, jobs, auth sessions, analytics) awaits its database calls.
- **Schema:** the same tables and columns, translated to Postgres: ISO date strings stay text (so comparisons and the 30-day cutoffs keep working unchanged), auto-numbered ids become identity columns, `INSERT ... ON CONFLICT` stays, SQLite-only checks (`PRAGMA`, `sqlite_schema`, `VACUUM INTO`, `rowid`) are replaced. Saved keywords get an explicit added-order column in place of `rowid`.
- **Migrations:** numbered SQL migration files, applied by a migrate command that records which ones have run. The deploy runs it against the right database before the new version goes live. The laptop and the tests apply them to PGlite on start.
- **Concurrency:** the job lock and the 50-searches-per-day counter keep their single-statement guarantees, rewritten as Postgres conditional upserts. Transactions become real Postgres transactions.
- **Scheduled jobs:** a GitHub Actions workflow runs `hourly` every hour and `daily` at 19:00 UTC (03:00 Manila), with a manual "Run workflow" button. It runs the existing job entry point against the production database using GitHub secrets. Vercel cron is not used.
- **Deploys:** Vercel's GitHub connection deploys `main` to production and every other branch to a preview. A GitHub Actions workflow on push runs typecheck, tests and build, then the migrations (production DB for `main`, preview DB for branches). Vercel waits for that check to pass before it promotes the deploy. The old VM deploy workflow, Caddy, systemd files and VM setup scripts are removed.
- **Backups:** a nightly GitHub Actions job dumps the production database, encrypts the dump with a key kept only in GitHub secrets (`BACKUP_KEY`), and stores it as a workflow artifact kept 14 days. A short restore guide replaces the Cloud Storage one. The Cloud Storage backup module is removed. A failure sends a Telegram message.
- **Sign-in:** unchanged from the cloud-move tickets. `PUBLIC_URL` is the Vercel address; the existing "youtubeIQ server" Web OAuth client gets that address's callback added. Session cookies stay HttpOnly, Secure and SameSite=Lax.
- **Connect my channel:** uses the Web OAuth client (`GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`) when sign-in is on (public address), and the Desktop client (`YOUTUBE_OAUTH_*`) on the laptop. The callback is `PUBLIC_URL` + `/api/analytics/callback`. The token encryption key comes from a dedicated secret, `TOKEN_KEY`, so it doesn't change when the OAuth client does. The laptop keeps the current derived key when `TOKEN_KEY` is not set. After switch-over the owner connects once more.
- **Data move:** a one-time copy command reads the laptop's SQLite file and inserts every row into Supabase, table by table, in one transaction. Existing rows are skipped, so a rerun is safe. It prints row counts for both sides and stops on a mismatch. The analytics connection is not copied (it is encrypted with a laptop-only key), so the owner reconnects.
- **Settings:** the required settings grow by `DATABASE_URL`, `TOKEN_KEY`, `PUBLIC_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `OWNER_EMAIL` and `ALLOWED_EMAILS` online. They are set in Vercel (server) and GitHub secrets (jobs, migrations, backups). `.env` stays the laptop's only settings file.
- **Size guard:** the daily job reads the database size and logs a warning above 400 MB.
- **Old plan:** cloud-move tickets 08 (setup wizard) and 09 (switch-over) become `wontfix`. Decisions #17-#20 are marked replaced by #21.
- **New dependencies:** a Postgres client for Node (server and jobs) and PGlite (laptop and tests). Nothing else.

## Testing Decisions

- A good test drives the app only from outside: HTTP requests to the server and calls to the job entry point. It checks responses, what the API shows afterwards, quota used and Telegram messages sent. It never reads tables directly, except where a security property can only be seen in storage (for example, the encrypted token).
- **Seam 1 (unchanged):** the server's HTTP edge plus `jobs.run`, as today. The test harness starts the app on a fresh in-memory PGlite database with the migrations applied, a fake clock and a fake fetch. All existing tests keep their behaviour and must pass on Postgres. This is the main safety net for the move.
- **Seam 2 (new, thin):** the Vercel function entry. One or two tests send a request through it and check that it reaches the same routes (a page route, an `/api` route, an `/auth` route).
- **Migrations:** a test applies all migrations to an empty PGlite database and checks the app starts. A second test checks that running them twice changes nothing.
- **Data move:** a test fills a small SQLite file with known rows, runs the copy into PGlite, and checks the counts, a few rows through the API, and that a rerun copies nothing new.
- **Concurrency:** the existing tests for the job lock and the 50-search cap stay. A new test fires two lock attempts at once and checks that only one wins.
- **Not tested automatically:** the real Supabase pooler, Vercel's platform and GitHub's scheduler. A manual checklist in the switch-over ticket covers these once (open on the phone, sign in, run each job by hand, check the job log, restore one backup into the preview database).
- **Prior art:** `test/harness.ts` (the app started with fakes), `test/jobs.test.ts` and `test/daily.test.ts` (jobs through `jobs.run`), `test/rights.test.ts` and `test/sign-in.test.ts` (sign-in and rights at the HTTP edge), `test/top-search-terms.test.ts` (OAuth with a fake Google).

## Out of Scope

- A custom domain (the free `vercel.app` address is used; a domain can come later).
- Turso, Google Cloud, Oracle Cloud and the home server.
- Supabase features beyond the database: Supabase Auth, storage, realtime and row-level security for browser access. The browser never talks to Supabase directly; only the server and the jobs do.
- New features or page changes. This spec only moves youtubeIQ to the new hosting.
- Google app verification (the sign-in app stays in Testing mode, with the 7-day reconnect).
- Paid plans of Vercel, Supabase or GitHub.

## Further Notes

- **Free-plan limits to watch:**
  - Supabase free: 500 MB database. It pauses after 7 days without activity (the hourly job prevents that) and has no downloadable backups (hence our own nightly copy).
  - Vercel Hobby: for personal, non-commercial use. If youtubeIQ becomes a team tool for a business, the Pro plan may be needed.
  - GitHub Actions: scheduled runs can start a few minutes late, and on public repositories they are turned off after 60 days without commits. The repository's visibility should be checked during setup.
- **Order:** the store and schema change comes first (everything else depends on it). Then the Vercel entry, migrations and deploy workflow; then jobs and backups on GitHub Actions; then Connect on the online address; then setup and switch-over.
- **Switch-over safety:** the laptop keeps running its scheduled jobs until the online version has run a full day of hourly and daily jobs without errors. Then the data is copied again (a rerun only adds new rows), and `npm run tasks:remove` turns the laptop jobs off.
- **Branches and previews:** each change is built on a branch and tried on its preview address. It goes live only after the owner's OK.
