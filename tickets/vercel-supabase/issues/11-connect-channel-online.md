# 11: Connect my channel online

**What to build:** "Connect my channel" (Top Search Terms) works on the online address with the Web OAuth client, and keeps working on the laptop with the Desktop client. The saved Google token is encrypted with a dedicated `TOKEN_KEY`, so it survives a change of OAuth client.

**Blocked by:** 07 (Vercel entry and preview deploys).

**Status:** built on branch vs-11-connect-online; the real Google round trip on the live address is checked in ticket 12

- [x] Sign-in on (public address): connect uses `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` and `PUBLIC_URL` + the analytics callback; sign-in off (laptop): the Desktop client and localhost, as today. The "laptop only" refusal is removed (tests updated).
- [x] The token key comes from `TOKEN_KEY` when set; the laptop keeps today's derived key when it isn't. Test: a token saved with `TOKEN_KEY` still reads after the OAuth client secret changes.
- [x] Refresh and revoke use the same client the token was made with.
- [x] The 6-day Telegram reconnect reminder still works (existing test).
- [x] Setup guide: add the analytics callback of the Vercel address to the Web OAuth client, and the YouTube Analytics scope to the sign-in app.

## Notes (2026-12-18)

- A branch preview refuses to connect (Google can't know its changing address, DECISIONS #22); the live app refuses until `TOKEN_KEY` is set.
- The saved token records its client (`desktop` or `web`, migration 005). A token made with a client this place lacks (a laptop token copied online at switch-over) shows "Reconnect": connect once on the live app after switch-over.
- Setup steps: README > Online (Vercel) > Connect my channel online.
