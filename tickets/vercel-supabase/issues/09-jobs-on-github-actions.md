# 09: Hourly and daily jobs on GitHub Actions

**What to build:** The hourly job (uploads, view checks, outlier alerts, quota warning) runs every hour and the daily job (channel stats, cleanup, reconnect reminder) at 03:00 Manila time, from a GitHub Actions schedule against the production database. Failures reach Telegram. The daily job warns when the database nears Supabase's free limit.

**Blocked by:** 06 (Connect to Supabase).

**Status:** ready-for-human (built; first real runs once ticket 12 adds the secrets)

- [x] Workflow: hourly at minute 0, daily at 19:00 UTC, plus a manual "Run workflow" button with a job choice.
- [ ] It runs the existing job entry point with secrets from GitHub; the job log on the page shows each run.
- [x] Overlapping runs are skipped by the existing job lock; a late or missed run catches up on the next one (existing behaviour, still tested).
- [x] A job that ends in error sends one Telegram message with the job name and the first error line (test at the jobs seam).
- [x] The daily job reads the database size and logs a warning above 400 MB (test with a fake size).
- [x] The setup guide notes GitHub's 60-day rule for scheduled runs on public repositories.

## Comments

**Notes (2026-12-14):**
- `.github/workflows/jobs.yml`: cron `0 * * * *` (hourly) and `0 19 * * *` (daily), plus "Run workflow" with a job choice. It installs only the app's own packages and runs `server/job.ts` on `DATABASE_URL_PRODUCTION`. Time limit 60 min, matching the job lock's 1 h. Without that secret it skips with a notice (`shortcut:`), so it never runs on a throwaway database.
- Overlaps and catch-up: unchanged, covered by the existing tests in `test/jobs.test.ts` (second run skipped, killed run doesn't block, a gap checks each due video once).
- Failure message (`server/jobs.ts`): one Telegram message with the job name and the first error line **when it is news**: the run before worked, failed with a different first line, or never finished. Reason: with the YouTube quota used up, every hourly run fails until the daily reset and would otherwise send up to 24 messages. Owner OK 2026-12-14 (ticket 09 review). A killed or crashed run is reported once when the next run finds it. A failed send or database error while reporting is only printed, never fails the run. The backup job keeps its own message. Two alert tests now count this extra message.
- Size guard: the daily job adds "Database size: N MB of the free 500 MB" to its log line above 400 MB; the run still counts as ok, so no failure message. Tests pass a fake size through `databaseBytes`; otherwise the app asks the database (`pg_database_size`), checked on PGlite and the Postgres client by the existing daily tests.
- 60-day rule, GitHub's late scheduled runs and the free-minutes budget (private repo: about 750 of 2,000 minutes a month for the hourly job) are in README "Online (Vercel)". Ticket 12's guide links there.
- Not built: a Telegram message for a run that can't start at all (database unreachable, bad setting): GitHub marks that run failed and emails the owner.
- Checked: typecheck, 148/148 tests on PGlite and on the Postgres client, workflow parses as YAML. Not run on GitHub yet.

**Review (2026-12-14):**
- Box 2 ("runs the existing job entry point") stays open until the first real run on GitHub (ticket 12 adds the secrets).
- Tidied: the size check is a step of the daily job; its query is `databaseBytes` in `server/store.ts`; the 400 MB warning is 80% of a named 500 MB; one error-to-text helper (`reason` from `server/alerts.ts`); the workflow runs `npm run job:hourly|daily`, and any schedule other than the hourly one is the daily job, so the daily time is written once.
- Status word: finished tickets say `done`, as ticket 06 did (not one of the five triage roles; kept for consistency).

