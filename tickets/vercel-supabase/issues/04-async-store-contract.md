# 04: Remove direct database use outside the store

**What to build:** Only the store talks to the database. The old direct access is removed from every module, so switching the engine to Postgres (ticket 05) is a change inside the store and its schema only.

**Blocked by:** 02 (batch A), 03 (batch B).

**Status:** ready-for-agent

- [ ] No module outside the store imports the SQLite driver or holds a raw database handle.
- [ ] The app and the scheduled jobs start and run as before.
- [ ] All tests pass.
