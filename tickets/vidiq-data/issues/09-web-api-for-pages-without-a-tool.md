# 09: vidIQ web API for pages with no MCP tool

**What to build:** for the vidIQ pages that `docs/vidiq-mcp-tools.md` shows no tool for (expected: Keywords For you, Rising, Top search terms, Daily ideas, Home feed cards, Race to 4K, Wrapped, and the Script Writer: ticket 08 found no script tool), youtubeIQ calls the same `api.vidiq.com` endpoints the vidIQ web app calls (endpoints per page in the REA report and `docs/keywords-rea.md`).

**Blocked by:** 01 (its probe decides the token).

**Status:** needs-triage (scope fixed after 01's tool list and probe)

- [ ] If 01's probe says the MCP token works on `api.vidiq.com`: `webGet(path)` sends it as `x-vidiq-auth` with `X-Vidiq-Client`, `X-TimeZone`. Done.
- [ ] If not: a web session is needed (`docs/vidiq-access.md` > web API): the owner signs in to vidIQ in a separate browser profile used only for youtubeIQ, a one-time helper reads that profile's session, the server refreshes it with `POST account.vidiq.com/oauth2/token` (`client_id=vidiq-api`), saves each rotated token, and retries once on `x-vidiq-auth-refresh-required: true`. The profile is never opened again (one rotating token, one user). Telegram alert when the session ends.
- [ ] Rows shown = what vidIQ shows for the account's plan (never the hidden rows of a longer reply).
- [ ] One ticket per page after triage, listed in `tickets/ORDER.md`.
