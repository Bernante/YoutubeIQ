# 01: Merge ticket 04 (daily job) onto main

**What to build:** `main` has the daily job from `v1-data-core` ticket 04: daily channel growth and the deletion of stored stats older than 30 days (YouTube's storage rule, DECISIONS #7). Today it sits only on the `ticket-04-daily-job` branch.

**Blocked by:** None (can start immediately).

**Status:** implemented (merged on `claude/lucid-fermi-9y28yu`; reaches `main` when that branch is merged)

- [x] The `ticket-04-daily-job` work is merged into `main` with conflicts resolved against tickets 05, 06 and 11.
- [x] All tests pass and typecheck is clean after the merge.
- [x] `node server/job.ts daily` runs the growth step and the 30-day cleanup.
- [x] `v1-data-core` ticket 04's status reflects that it is done.

## Comments

2026-12-07: Merged `ticket-04-daily-job` (319326e) with no conflicts; it was based on the tip of `main`. Typecheck clean, 68/68 tests pass (6 new in `test/daily.test.ts` cover growth and the 30-day cleanup), `vite build` passes. A live `node server/job.ts daily` was not run here: this environment has no `.env` and cannot reach YouTube; the tests drive the same job through the app seam.
