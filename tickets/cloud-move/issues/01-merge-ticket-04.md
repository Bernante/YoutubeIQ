# 01: Merge ticket 04 (daily job) onto main

**What to build:** `main` has the daily job from `v1-data-core` ticket 04: daily channel growth and the deletion of stored stats older than 30 days (YouTube's storage rule, DECISIONS #7). Today it sits only on the `ticket-04-daily-job` branch.

**Blocked by:** None (can start immediately).

**Status:** ready-for-agent

- [ ] The `ticket-04-daily-job` work is merged into `main` with conflicts resolved against tickets 05, 06 and 11.
- [ ] All tests pass and typecheck is clean after the merge.
- [ ] `node server/job.ts daily` runs the growth step and the 30-day cleanup.
- [ ] `v1-data-core` ticket 04's status reflects that it is done.
