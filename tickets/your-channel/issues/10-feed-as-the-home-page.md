# 10: Feed as the home page

**What to build:** The Feed: channel stats header, Latest Video card and an inbox of cards, newest first, made by the daily and hourly jobs.

**Blocked by:** 03 (Optimize: video details and publishing), 09 (Milestones), 11 (Suggested competitors), keyword-extras 03 (Keyword trend).

**Status:** ready-for-agent

- [ ] Header: subscribers and views with a bar from the last milestone to the next.
- [ ] Latest Video: Underperforming / Average / Overperforming against my usual at the same age; "Too early" under 24 hours.
- [ ] Cards without AI: competitor breakout, suggested competitors with Track, trending keyword, missing tags or short description, top search terms, traffic from related videos, milestone, weekly recap.
- [ ] A card is made once per event, can be dismissed, leaves after 14 days, and opens the right page.
- [ ] `/` opens the Feed; Research stays one click away.
- [ ] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ's own data (vidiq-data 09, 2026-12-20)

vidIQ's web API answers youtubeIQ's server for this page: read it with `webRead` (`server/vidiq.ts`, 0 credits, kept 1 hour) and show vidIQ's content. Where a point above makes the content itself (own ideas, own formulas, "no contest"), vidIQ's version wins (DECISIONS #27); our own version is only for when vidIQ is not connected. Check the page live first.

- Read: `/creators/feed/inbox?channelId=&page=0&pageSize=20&onboarding=false&features=return-locked-cards`, `/creators/feed/channel-stats?channelId=`, `/creators/feed/launch-window?channelId=`.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- Home Feed (inbox of cards) (web report)
- Latest Video (launch window) card (web report)
- Suggested Competitors card (web report)
- Other feed card types (web report)
- YT-08 Notifications feed (Your feed / For You)

Added by vidiq-data 12 (was "Skip"):

- [ ] The switch for automatic thumbnails on Feed cards (without its tracking).
- [ ] The upgrade window vidIQ opens by itself on the Feed, as often as vidIQ does (report: 2 s after load, at most every 2 days). Look for it live first; none came up on 2026-12-20.
