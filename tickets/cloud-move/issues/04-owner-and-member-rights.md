# 04: Owner and member rights

**What to build:** Only the owner (`OWNER_EMAIL`) can add, bulk-add or remove competitors and change settings. Members see every page and number and can run keyword searches. A member who tries an owner action gets "only the owner can do this", and the page hides those buttons from members. Mirrors vidIQ's team model (admin plus members).

**Blocked by:** 03 (Sign in with Google).

**Status:** ready-for-agent

- [ ] One rights check before each API route: signed in for all `/api/*`, owner for add, bulk-add and remove competitors (and any later settings route).
- [ ] Members get a 403 with a plain message on owner-only routes.
- [ ] The Competitors page hides add, bulk-add and remove controls for members, using `/api/me`.
- [ ] Keyword searches stay open to members; the 50-a-day limit stays one team-wide count (DECISIONS #16), noted on `v1-data-core` ticket 08.
- [ ] Tests at the HTTP seam: owner allowed, member refused on each owner-only route, member allowed on read routes.
