# 03: Move keywords, sign-in sessions, analytics and backup to the new store

**What to build:** Keyword search (cache, 50-a-day cap, saved keywords), Google sign-in sessions, the own-channel analytics connection and the nightly backup use the waiting-style store from ticket 01. Everything works exactly as before.

**Blocked by:** 01 (Waiting-style store, step 1).

**Status:** ready-for-agent

- [x] These modules and their callers await database calls.
- [x] The 50-searches cap keeps its one-statement guarantee; a refunded search still gives the count back.
- [x] Sign-in sessions still extend at most once a day and end when an email leaves `ALLOWED_EMAILS`.
- [x] All existing tests pass; no test is weakened.
