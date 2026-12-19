# 16: The rest of vidIQ's sign-in page

**What to build:** what is still missing from the copy of vidIQ's `/auth/login` (see `sendSignIn` in `server/auth.ts`, measured 2026-12-19 at 1426x788).

**Blocked by:** None.

**Status:** built 2026-12-19 on branch `vidiq-data-16-sign-in`; waits for the keys and the user's OK to merge

- [x] Email + password: "OR" divider, Email field ("Enter your email"), password ("Create a password", show/hide button), "Create account", "Already have an account? Log in" (switches to log-in). Real accounts: hashed passwords, only `ALLOWED_EMAILS` / `OWNER_EMAIL` may sign up; same session as Google sign-in. Measure every element live first.
- [x] Satoshi font (Fontshare, free licence: check the licence text, then self-host it for the sign-in page).
- [x] ChatGPT and Claude buttons: research whether OpenAI / Anthropic offer a real "sign in with" for outside apps. Build only if real; no dead buttons.
- [ ] Terms line: only once youtubeIQ has its own terms and privacy pages.

**Not copied (told to the user 2026-12-19):** the creator quotes (real people endorsing vidIQ would look like they endorse youtubeIQ) and vidIQ's logo (its brand mark).

## Built (2026-12-19)

Read and measured live, signed out, at 1426x788. Empty, email typed, wrong email, log-in, and password-only states compared element by element: same within 1 px, except the card is 52 px shorter (no terms line).

- **Seen live:** the password field unfolds once something is typed; the button wakes up with the password alone; "Enter a valid email address."; "Forgot your password? Click here to reset it." inside the fold in log-in mode; the Forgot your password? and Reset request sent pages.
- **Not visible without a vidIQ account, so ours:** the reset page, the password rule (8 characters), the emails, the place of the "We sent a confirmation email" text (the words are vidIQ's).
- **Claude:** real (Anthropic's beta "Sign in with Claude"). The button fills the row because ChatGPT is missing beside it.
- **Safety:** scrypt hashes, 5 wrong passwords lock email log-in for 15 minutes (Google still works), one email a minute per address, a reset ends all sessions.
- **Known:** sign-up tells whether an email is on the list, as Google sign-in already does. Not tried with real Resend or Claude keys yet.
- **Migration 008** is applied by GitHub when the branch is pushed (preview database) and merged (live database).
