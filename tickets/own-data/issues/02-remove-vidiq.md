# 02: Remove vidIQ

**What to build:** The app without vidIQ: no connection, credits, plans, locked rows, vidIQ pages, vidIQ names or vidIQ colours.

**Blocked by:** 01.

**Status:** done (2026-12-23)

- [x] The live vidIQ connection is ended with the app's own Disconnect before its code is removed, so no token stays in the database. The `vidiq_*` tables stay (adding only).
- [x] `server/vidiq*.ts`, their routes, jobs (daily claim, competitor pull), settings, fixtures and tests are gone. Feature code that lived there and is still needed moves to a file named after the feature. Routes that tickets 03 and 05 rebuild answer "not available yet" and no page button leads to a dead end.
- [x] Pages removed: Upgrade/Plans, Affiliate Center, Learn, Coaches, Subscribers, the MCP usage page, the credit ring and its window. Old links lead to Research > For you.
- [x] Account Settings keeps what is ours: who is signed in, the team, Google channel connection, topics, daily limits. The sidebar shows the signed-in person, not a vidIQ account.
- [x] Colours, fonts and sign-in page follow DECISIONS #13 (mint/amber on navy, Space Grotesk + Inter). Text contrast passes WCAG AA.
- [x] No page shows the word vidIQ. A test fails if the server sends a request to a `vidiq.com` address.
- [x] README and `docs/PARITY.md` describe the independent app; docs only about vidIQ access are marked as history.

## Built

2026-12-23, branch `own-data-02-remove-vidiq`. No database migration.

- **Connection ended:** the live database had no vidIQ connection any more (0 rows, 0 cached replies). One test connection was left in the preview database; it was ended with the app's own Disconnect (`DELETE /api/vidiq/connection`), which also emptied its reply cache. The laptop database had none. The `vidiq_client` setting (an app id and a return address, no token) stays in both online databases, unused. vidIQ offers no way to cancel the access on its side: the token is forgotten here and runs out there.
- **Gone:** `server/vidiq*.ts`, their routes, the daily credits claim and credits warning, the daily credit limit, `test/fixtures/vidiq/`, `scripts/vidiq-tools-doc.mjs`, the Satoshi font download. The `vidiq_*` tables stay, unused; `copy-to-supabase` skips them.
- **Moved:** `server/my-channel.ts` (analytics, traffic sources, my public videos: from the Google connection and our own data) and `server/video-history.ts` (a followed video's history, card numbers).
- **"Not available yet" (501):** `/api/my-channel/comments`, `/curve`, `/audience`; `/api/videos/:id/changes`, `/transcript` (own-data 03); `/api/ai/title-score`, `/thumbnail-score`, `/titles`, `/chapters`, `/comment-replies` (own-data 05). No page calls them.
- **Not coming back:** earnings estimate, niche-wide comment insights, AI-made thumbnails.
- **Pages:** Account Settings is one page: signed in, team (`GET /api/team`, owner only), YouTube channel, topics, daily limits. Channel Settings shows the same channel card. The side menu's foot shows who is signed in. Also removed there: the Help link to vidIQ, the language list, and two switches that did nothing.
- **Look:** sign-in pages in our colours and fonts; one grey (`--muted`) for quiet text, because the fainter one could not be read. `test/look.test.ts` checks every text colour against every background, and that the sign-in pages use the app's exact colours.
- **Guards:** `test/harness.ts` fails any test file whose server asks a `vidiq.com` address; `test/independent.test.ts` fails when a page says vidIQ.

For own-data 03: the rule for how much a title or thumbnail change moved views per hour, and the reader of timed captions, are in git: `git show 877be19:server/vidiq-history.ts` (`pairChanges`, `vphChange`) and `git show 877be19:server/vidiq-my-channel.ts` (`timedLines`).

Old links: removed pages lead to Research > For you. Tabs of the old Account Settings (admin, team, email preferences) open Account Settings, because that page still exists.
