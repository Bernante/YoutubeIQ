# 16: The rest of vidIQ's sign-in page

**What to build:** what is still missing from the copy of vidIQ's `/auth/login` (see `sendSignIn` in `server/auth.ts`, measured 2026-12-19 at 1426x788).

**Blocked by:** None.

**Status:** ready-for-agent

- [ ] Email + password: "OR" divider, Email field ("Enter your email"), password ("Create a password", show/hide button), "Create account", "Already have an account? Log in" (switches to log-in). Real accounts: hashed passwords, only `ALLOWED_EMAILS` / `OWNER_EMAIL` may sign up; same session as Google sign-in. Measure every element live first.
- [ ] Satoshi font (Fontshare, free licence: check the licence text, then self-host it for the sign-in page).
- [ ] ChatGPT and Claude buttons: research whether OpenAI / Anthropic offer a real "sign in with" for outside apps. Build only if real; no dead buttons.
- [ ] Terms line: only once youtubeIQ has its own terms and privacy pages.

**Not copied (told to the user 2026-12-19):** the creator quotes (real people endorsing vidIQ would look like they endorse youtubeIQ) and vidIQ's logo (its brand mark).
