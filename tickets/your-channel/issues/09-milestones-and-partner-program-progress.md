# 09: Milestones and Partner Program progress

**What to build:** Race to 4K as a progress page (subscribers to 1,000, public watch hours to 4,000 or Shorts views), plus achievements.

**Blocked by:** 06 (Channel audit).

**Status:** ready-for-agent

- [ ] Progress bars with "on pace for <date>" from the last 28 days.
- [ ] Thresholds are checked against YouTube's current Partner Program page when built, and dated on the page (the REA report mentions a change on 2027-02-01).
- [ ] Milestones for subscribers, views, uploads, likes, hours watched and comments, with the date each was reached.
- [ ] "Share this win" makes a picture to download; nothing is posted.
- [ ] No contest, leaderboard or prizes: those are vidIQ's.
- [ ] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ's own data (vidiq-data 09, 2026-12-20)

vidIQ's web API answers youtubeIQ's server for this page: read it with `webRead` (`server/vidiq.ts`, 0 credits, kept 1 hour) and show vidIQ's content. Where a point above makes the content itself (own ideas, own formulas, "no contest"), vidIQ's version wins (DECISIONS #27); our own version is only for when vidIQ is not connected. Check the page live first.

- Read: `/v2/achievements/milestones?metrics=subscribers,views`, `/creators/race-to-4k/leaderboard?limit=25` (`&filter=movers`), `/creators/race-to-4k/finishers?limit=25`. `/creators/race-to-4k/me` answers 401 "No access". Other people's names and channels: read live, never in the repo.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- Channel stats header with milestone progress (web report)
- Milestones / achievements cards (web report)
- Race to 4K (web report)
- YT-03 Monetization progress card
- YT-11 Achievements
