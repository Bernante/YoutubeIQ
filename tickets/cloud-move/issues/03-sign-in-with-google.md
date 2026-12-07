# 03: Sign in with Google

**What to build:** A visitor who is not signed in sees a sign-in page. They sign in with Google; only emails in `ALLOWED_EMAILS` (plus `OWNER_EMAIL`) get in, others see "this account has no access". Signed-in people stay signed in for 30 days of use, see their email on the page, and can sign out. Every `/api/*` request without a valid session is refused.

**Blocked by:** 02 (Server can run on a network address).

**Status:** implemented

- [x] Google OAuth web client, scopes `openid email profile` only; `state` checked on the callback.
- [x] Only a verified email that is in `ALLOWED_EMAILS` or equals `OWNER_EMAIL` gets a session (case-insensitive).
- [x] Session: random ID in an HttpOnly, Secure, SameSite=Lax cookie; stored in a new `sessions` table; 30-day expiry, extended on use.
- [x] The allowlist is re-checked on every request: removing an email ends access at the next request.
- [x] Sign-out deletes the session and the cookie.
- [x] `/api/me` returns the email and role (`owner` or `member`); the page shows the email and a sign-out button.
- [x] Google settings are required only when `PUBLIC_URL` is not localhost; local development works without them.
- [x] Tests at the HTTP seam with Google faked through fake fetch: success, unlisted email refused, bad `state` refused, expiry, extension, removal from the list, sign-out, `/api/*` without session refused.

## Comments

2026-12-07: Sign-in lives in its own module, switched on only when `PUBLIC_URL` is not localhost; on the laptop `/api/me` says owner and nothing changes. Google's answer is read from its user-info endpoint with the access token (no ID-token parsing needed, since the token comes straight from Google with our client secret). Session cookies are stored only as a SHA-256 hash; sessions extend at most once a day. Unsigned visitors get a plain sign-in page; app files and `/api/*` answer 401. 12 tests in `test/sign-in.test.ts`; also checked end to end in a browser with a fake Google (sign-in page, signed-in email in the sidebar, sign-out back to the sign-in page). Ticket 02's host test now expects 401 (past the host check, needs sign-in) instead of 200.
