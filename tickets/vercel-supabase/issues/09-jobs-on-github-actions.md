# 09: Hourly and daily jobs on GitHub Actions

**What to build:** The hourly job (uploads, view checks, outlier alerts, quota warning) runs every hour and the daily job (channel stats, cleanup, reconnect reminder) at 03:00 Manila time, from a GitHub Actions schedule against the production database. Failures reach Telegram. The daily job warns when the database nears Supabase's free limit.

**Blocked by:** 06 (Connect to Supabase).

**Status:** ready-for-agent

- [ ] Workflow: hourly at minute 0, daily at 19:00 UTC, plus a manual "Run workflow" button with a job choice.
- [ ] It runs the existing job entry point with secrets from GitHub; the job log on the page shows each run.
- [ ] Overlapping runs are skipped by the existing job lock; a late or missed run catches up on the next one (existing behaviour, still tested).
- [ ] A job that ends in error sends one Telegram message with the job name and the first error line (test at the jobs seam).
- [ ] The daily job reads the database size and logs a warning above 400 MB (test with a fake size).
- [ ] The setup guide notes GitHub's 60-day rule for scheduled runs on public repositories.
