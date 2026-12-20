# 12: Copy the "Skip" rows too

**What to build:** the user wants every part of vidIQ, "not a single part missing" (2026-12-19). PARITY.md has 98 rows rated Skip (20 web app, 78 extension). Re-rate each one live on vidIQ, then copy every one a user can see.

**Blocked by:** 02.

**Status:** built 2026-12-20 on branch `vidiq-data-12-skip-rows`

- [x] Open each Skip row's page or popup live (app.vidiq.com, the extension on YouTube and Studio) and write what is seen, with the date, into PARITY.md.  (Done for the rows this account shows; the others are listed under "Left open".)
- [x] Copy everything a user sees (web app built here; extension and languages have tickets): Plans page (ticket 11), upgrade popups and locked states (shown exactly when vidIQ shows them for the account's plan, buttons open vidIQ's checkout), credit counters and credit history (from `vidiq_balance` / `GET /quota/events`), sign-in and onboarding screens (youtubeIQ's Google sign-in behind vidIQ's layout), language picker and translations (vidIQ's languages), affiliate page (links to vidIQ's own program).
- [x] Not copied, with the reason written in the row: ad and analytics trackers (Facebook, X, Google Ads pixels: they report to vidIQ's ad accounts, nothing a user sees), vidIQ's name, logo and artwork (DECISIONS #13).
- [x] New ticket files for the groups found, added to `tickets/ORDER.md`.

## Built (2026-12-20)

Of the 98 rows, 34 are "Not copied" (reason in the row). The others are built or have a ticket; PARITY.md names it per row.

Server: `server/vidiq-account.ts` (`/api/account`, `/api/account/emails`, `/api/vidiq/activity`). Pages: `web/src/AccountSettings.tsx`, `McpSettings.tsx`, `Affiliates.tsx`. Tests: `test/account.test.ts`, `test/rights.test.ts`, `test/route.test.ts`. No migration. Everything costs 0 credits, is read on each visit and never stored.

- **Account Settings** has vidIQ's five tabs: My Account, Manage Plan, Apps & Extras, Email Preferences, MCP. Our own vidIQ connection and daily limit moved under My Account.
- **Affiliate Center** window, opened from the account menu.
- vidIQ's old addresses (`/boost`, `/dashboard`, `/refer-a-friend`, `/mcn`, `/onboarding`, `/welcome`) lead to Feed, as on vidIQ.

Differences from vidIQ:

- My Account and Email Preferences are for owners only: the vidIQ account is shared, and its sign-ins and addresses are not the team's business.
- Changing the email, name, password or phone, logging out devices, making API keys, paying and joining the affiliate program open vidIQ's own page. youtubeIQ handles none of these secrets.
- "This device" reads "youtubeIQ": the list is read by our server, so the current sign-in is ours.
- Device names other than "Chrome on Windows", "Connected app" and "Unknown device" were not seen live and are our guess.
- Assistant logos and the affiliate picture are left out or replaced by plain icons.
- Recent Activity and Usage are open to members too, like the credit use on Plans.
- The activity list calls every row "Success": no other state was seen.

## Left open

- The paid version of Manage Plan (invoices, card, cancelling): not visible on a Free account.
- Saving Email Preferences was tested against a fake vidIQ only: a real save changes the owner's account.
- 2-step codes by SMS: vidIQ's page.
- Extension rows that need a signed-out browser, Instagram, or a switch vidIQ has off for this account were not seen live; their tickets say to look first.
