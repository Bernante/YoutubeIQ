# 01: Waiting-style store, step 1 (add it beside the old one)

**What to build:** A database store whose calls all wait for their answer (run a statement, read one row, read all rows, run a transaction), still backed by today's SQLite file. It sits beside the current direct database access, so nothing changes for the app yet. This is the "expand" step of the move to Supabase (spec: `tickets/vercel-supabase/spec.md`): the later engine swap then touches one module only.

**Blocked by:** None (can start immediately).

**Status:** ready-for-agent

- [x] The store offers: run (returns rows changed), one row, all rows, and a transaction that commits on success and rolls back on any error, each one waiting for its result.
- [x] Placeholders and parameter types are the same for every caller, chosen so the Postgres version (ticket 05) needs no caller changes.
- [x] The app creates the store from the same database path as today; the old direct access still works beside it.
- [x] Tests through the existing seam: a transaction that fails leaves nothing behind; a conditional update can report "nothing changed".
- [x] All existing tests pass unchanged.
