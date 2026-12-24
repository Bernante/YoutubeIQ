# 10: Feed as the home page

**What to build:** The Feed: channel stats header, Latest Video card and an inbox of cards, newest first, made by the daily and hourly jobs.

**Blocked by:** 03 (Optimize: video details and publishing), 09 (Milestones), 11 (Suggested competitors), keyword-extras 03 (Keyword trend).

**Status:** done

- [x] Header: subscribers and views with a bar from the last milestone to the next.
- [x] Latest Video: Underperforming / Average / Overperforming against my usual at the same age; "Too early" under 24 hours.
- [x] Cards without AI: competitor breakout, suggested competitors with Track, trending keyword, missing tags or short description, top search terms, traffic from related videos, milestone, weekly recap.
- [x] A card is made once per event, can be dismissed, leaves after 14 days, and opens the right page.
- [x] `/` opens the Feed; Research stays one click away.
- [x] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ's own data (vidiq-data 09, 2026-12-20)

**Void since 2026-12-22 (DECISIONS #31):** youtubeIQ reads nothing from vidIQ. The Feed is made from our own data only, and no vidIQ address was contacted. The text below stays as history.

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

- [ ] The switch for automatic thumbnails on Feed cards (without its tracking). **Not built, on purpose:** it turned the AI-made pictures in vidIQ's cards on and off. Our cards have none, so the switch would do nothing (DECISIONS #44).
- [ ] The upgrade window vidIQ opens by itself on the Feed, as often as vidIQ does (report: 2 s after load, at most every 2 days). Look for it live first; none came up on 2026-12-20. **Void:** youtubeIQ has no plans to sell (DECISIONS #31).

## Built (2026-12-25, merge `98e62e1`)

- **The page** (`#/feed`, now the home page; `/` and unknown addresses open it): subscribers and views with a bar from the last milestone to the next, First steps (moved here from Research > For You), Latest Video, and the inbox of cards, newest first. Research stays one click away in the rail and under the + button.
- **Latest Video:** Underperforming, Average or Overperforming against the usual views of my earlier videos of the same kind when they were as old. "Too early" under 24 hours. With fewer than 5 earlier videos to compare with, it says how many are missing instead of a verdict.
- **Cards:** breakout video of a followed channel, suggested competitors with Track, trending keyword, a video with missing details, top search terms, views from related videos, milestone, weekly recap. A card is only made when its numbers are there. Each has a button to the right page.
- **Made by the jobs, once per event:** the hourly job on Vercel makes breakouts, and once a day the cards that need my Google connection; the daily job on GitHub makes the rest. A card that fails or takes over 30 seconds is a line in the job's log, never an error.
- **Dismiss** with the X, with Undo, for the owner only. Cards leave after 14 days. Cards made from my Google connection are deleted when the channel is disconnected.
- **Routes:** `GET /api/feed`, `POST` and `DELETE /api/feed/cards/:id/dismissed`. **Migration:** `020_feed_cards.sql` (new table `feed_cards`). **Code:** `server/feed.ts`, `server/feed-rules.ts`, `web/src/Feed.tsx`, `web/src/feed-text.ts`. **Rules and numbers:** DECISIONS #44.
- **Cost:** opening the Feed is normally free. The daily job spends up to a few more units for the suggested channels' numbers and the video details, and no search.
- **Left out:** the switch for automatic thumbnails and the upgrade window (reasons above), and vidIQ's chat box at the bottom of its Feed, which belongs to the AI coach tickets.
- **Checked:** 602 tests; every kind of card, dismiss with Undo and Track in a browser at 1440 px and phone width with made-up data (before the last review fixes; after them the tests and the build only); on the preview database both jobs with the real YouTube (searches blocked): they made two right cards, and `GET /api/feed` on the Vercel preview showed them. Live: the first hourly run after the merge (2026-12-24, 21:13 UTC) was ok in 21.8 seconds with 1.2 seconds of CPU (16.8 and 1.0 in the run before the merge). It made 3 breakout cards and 4 cards from the Google connection, and no card failed.
- **Not checked:** the page on the live site itself, because it needs a sign-in; what the 4 cards from the real Google connection say, and which of the three kinds they are; the daily job on the live site with the new cards (it runs by itself every night).
