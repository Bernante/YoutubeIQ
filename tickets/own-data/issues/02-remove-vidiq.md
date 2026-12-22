# 02: Remove vidIQ

**What to build:** The app without vidIQ: no connection, credits, plans, locked rows, vidIQ pages, vidIQ names or vidIQ colours.

**Blocked by:** 01.

**Status:** ready-for-agent

- [ ] The live vidIQ connection is ended with the app's own Disconnect before its code is removed, so no token stays in the database. The `vidiq_*` tables stay (adding only).
- [ ] `server/vidiq*.ts`, their routes, jobs (daily claim, competitor pull), settings, fixtures and tests are gone. Feature code that lived there and is still needed moves to a file named after the feature. Routes that tickets 03 and 05 rebuild answer "not available yet" and no page button leads to a dead end.
- [ ] Pages removed: Upgrade/Plans, Affiliate Center, Learn, Coaches, Subscribers, the MCP usage page, the credit ring and its window. Old links lead to Research > For you.
- [ ] Account Settings keeps what is ours: who is signed in, the team, Google channel connection, topics, daily limits. The sidebar shows the signed-in person, not a vidIQ account.
- [ ] Colours, fonts and sign-in page follow DECISIONS #13 (mint/amber on navy, Space Grotesk + Inter). Text contrast passes WCAG AA.
- [ ] No page shows the word vidIQ. A test fails if the server sends a request to a `vidiq.com` address.
- [ ] README and `docs/PARITY.md` describe the independent app; docs only about vidIQ access are marked as history.
