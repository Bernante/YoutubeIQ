# 02: Move channels, tracker, quota, alerts and jobs to the new store

**What to build:** The competitor list, video tracking, the quota ledger, trend alerts and the job runner use the waiting-style store from ticket 01 instead of direct database access. Everything they do, and every page and job that uses them, works exactly as before.

**Blocked by:** 01 (Waiting-style store, step 1).

**Status:** ready-for-agent

- [x] These modules and all their callers (routes, jobs, the YouTube client's quota charge) await database calls.
- [x] The job lock and the quota counter keep their one-statement guarantees (two runs or requests at once can't both win).
- [x] The 30-day cleanup and the channel snapshot migration still run.
- [x] All existing tests pass; no test is weakened.
