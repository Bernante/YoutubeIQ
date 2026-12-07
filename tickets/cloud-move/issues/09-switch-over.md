# 09: Switch-over from the laptop

**What to build:** The laptop's existing database is copied to the server once, the laptop's scheduled jobs are removed, and the first hourly run and Telegram alert on the server are confirmed.

**Blocked by:** 01 (Merge ticket 04), 04 (Owner and member rights), 08 (Cloud setup wizard).

**Status:** ready-for-human, on hold until ticket 08 is done (DECISIONS #20)

- [ ] The laptop server and jobs are stopped before the copy, so the file is complete.
- [ ] The laptop database is uploaded and opens on the server with all competitors and history.
- [ ] `npm run tasks:remove` has removed the laptop jobs.
- [ ] The next hourly run on the server succeeds and shows on the jobs list.
- [ ] Quota used today on the server matches what YouTube shows.
