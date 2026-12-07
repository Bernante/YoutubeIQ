# 03: Sign in with Google

**What to build:** A visitor who is not signed in sees a sign-in page. They sign in with Google; only emails in `ALLOWED_EMAILS` (plus `OWNER_EMAIL`) get in, others see "this account has no access". Signed-in people stay signed in for 30 days of use, see their email on the page, and can sign out. Every `/api/*` request without a valid session is refused.

**Blocked by:** 02 (Server can run on a network address).

**Status:** ready-for-agent

- [ ] Google OAuth web client, scopes `openid email profile` only; `state` checked on the callback.
- [ ] Only a verified email that is in `ALLOWED_EMAILS` or equals `OWNER_EMAIL` gets a session (case-insensitive).
- [ ] Session: random ID in an HttpOnly, Secure, SameSite=Lax cookie; stored in a new `sessions` table; 30-day expiry, extended on use.
- [ ] The allowlist is re-checked on every request: removing an email ends access at the next request.
- [ ] Sign-out deletes the session and the cookie.
- [ ] `/api/me` returns the email and role (`owner` or `member`); the page shows the email and a sign-out button.
- [ ] Google settings are required only when `PUBLIC_URL` is not localhost; local development works without them.
- [ ] Tests at the HTTP seam with Google faked through fake fetch: success, unlisted email refused, bad `state` refused, expiry, extension, removal from the list, sign-out, `/api/*` without session refused.
