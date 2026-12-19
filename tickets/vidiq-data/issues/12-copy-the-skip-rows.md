# 12: Copy the "Skip" rows too

**What to build:** the user wants every part of vidIQ, "not a single part missing" (2026-12-19). PARITY.md has 98 rows rated Skip (20 web app, 78 extension). Re-rate each one live on vidIQ, then copy every one a user can see.

**Blocked by:** 02.

**Status:** ready-for-agent

- [ ] Open each Skip row's page or popup live (app.vidiq.com, the extension on YouTube and Studio) and write what is seen, with the date, into PARITY.md.
- [ ] Copy everything a user sees: Plans page (ticket 11), upgrade popups and locked states (shown exactly when vidIQ shows them for the account's plan, buttons open vidIQ's checkout), credit counters and credit history (from `vidiq_balance` / `GET /quota/events`), sign-in and onboarding screens (youtubeIQ's Google sign-in behind vidIQ's layout), language picker and translations (vidIQ's languages), affiliate page (links to vidIQ's own program).
- [ ] Not copied, with the reason written in the row: ad and analytics trackers (Facebook, X, Google Ads pixels: they report to vidIQ's ad accounts, nothing a user sees), vidIQ's name, logo and artwork (DECISIONS #13).
- [ ] New ticket files for the groups found, added to `tickets/ORDER.md`.
