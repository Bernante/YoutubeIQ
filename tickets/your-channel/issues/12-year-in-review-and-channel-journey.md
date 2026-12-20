# 12: Year in review and channel journey

**What to build:** Slides for the year: views, watch time, subscribers, best video, best month, uploads; plus a timeline of the channel's firsts.

**Blocked by:** 09 (Milestones).

**Status:** ready-for-agent

- [ ] All numbers come from YouTube Analytics for the year, not our 30-day store.
- [ ] Slides work on a phone; each can be saved as a picture.
- [ ] Timeline: first video, first 100 / 1,000 / 10,000 views, best days.
- [ ] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ's own data (vidiq-data 09, 2026-12-20)

vidIQ's web API answers youtubeIQ's server for this page: read it with `webRead` (`server/vidiq.ts`, 0 credits, kept 1 hour) and show vidIQ's content. Where a point above makes the content itself (own ideas, own formulas, "no contest"), vidIQ's version wins (DECISIONS #27); our own version is only for when vidIQ is not connected. Check the page live first.

- Read: `/youtube/analytics?ids=channel==<id>&metrics=...&dimensions=month&sort=month&startDate=&endDate=`. `/creators/wrapped/eligibility` answers 401 "No access".

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- 2026 Wrapped (web report)
- YouTube Journey (web report)
