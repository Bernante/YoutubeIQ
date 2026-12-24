# 09: Milestones and Partner Program progress

**What to build:** Race to 4K as a progress page (subscribers to 1,000, public watch hours to 4,000 or Shorts views), plus achievements.

**Blocked by:** 06 (Channel audit).

**Status:** done (2026-12-25)

- [x] Progress bars with "on pace for <date>" from the last 28 days.
- [x] Thresholds are checked against YouTube's current Partner Program page when built, and dated on the page (the REA report mentions a change on 2027-02-01).
- [x] Milestones for subscribers, views, uploads, likes, hours watched and comments, with the date each was reached.
- [x] "Share this win" makes a picture to download; nothing is posted.
- [x] No contest, leaderboard or prizes: those are vidIQ's.
- [x] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ's own data (vidiq-data 09, 2026-12-20)

**Void since DECISIONS #31 (2026-12-22): built with our own data and Google's only. No vidIQ address was contacted.** The old text stays for the record.

vidIQ's web API answers youtubeIQ's server for this page: read it with `webRead` (`server/vidiq.ts`, 0 credits, kept 1 hour) and show vidIQ's content. Where a point above makes the content itself (own ideas, own formulas, "no contest"), vidIQ's version wins (DECISIONS #27); our own version is only for when vidIQ is not connected. Check the page live first.

- Read: `/v2/achievements/milestones?metrics=subscribers,views`, `/creators/race-to-4k/leaderboard?limit=25` (`&filter=movers`), `/creators/race-to-4k/finishers?limit=25`. `/creators/race-to-4k/me` answers 401 "No access". Other people's names and channels: read live, never in the repo.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- Channel stats header with milestone progress (web report)
- Milestones / achievements cards (web report)
- Race to 4K (web report)
- YT-03 Monetization progress card
- YT-11 Achievements

## Built (2026-12-25, merge `58d101e`)

- **Page:** **Milestones** in the menu (`#/milestones`, `web/src/Milestones.tsx`), where "Race to 4K" was; the old link leads there.
- **Limits**, read on YouTube's own help pages on 2026-12-25; the page links them and shows that date. First step: 500 subscribers, 3 public uploads in 90 days, and 3,000 public watch hours in 365 days or 3 million public Shorts views in 90 days. Full program: 1,000 subscribers, and 4,000 hours or 10 million Shorts views. **The change on 2027-02-01 is real:** new channels then need 8,000 hours or 20 million Shorts views for the full program. The first step stays. Both limits show until then; from that day on only the new ones.
- **What counts**, said on the page: hours of long videos and kept streams that are public now, without Shorts and views from ads; engaged views in the Shorts feed of Shorts that are public now. YouTube also drops low-quality playbacks, which no report shows, so YouTube Studio is named as the official count.
- **"On pace for <date>"** from the last 28 days. It allows for hours older than 365 days dropping out, and goes by the new limit when the date falls after 2027-02-01. No date, with the reason, when the first video is younger than 28 days, when fewer than 7 of the 28 days had anything watched, when our daily subscriber counts don't go back 28 days or show fewer than 10 new ones, or when the pace never gets there.
- **Milestones** (1, 10, 25, 50, 100, 250, 500, 1,000 and so on; views from 100) for subscribers, views, uploads, likes, hours watched and comments, with a bar to the next one. The day comes from YouTube Analytics, else from two of our daily counts in a row, else the page says "Reached, day not known" and why.
- **"Share this win"** draws a square picture in the browser and saves it. Nothing is sent or posted.
- **Left out on purpose:** contest, leaderboard, prizes, "top N% of creators" (no such number exists for us) and share buttons to other sites.
- **Route:** `GET /api/milestones` (`server/milestones.ts`), at most 1 YouTube unit every 6 hours, plus 2 when the video list is over a day old. Analytics numbers are kept for 6 hours and go with the connection.
- **Rules:** DECISIONS #42.
- **Checked:** 567 tests; the page in a browser at 1440 px and phone width with made-up numbers, and the picture; the route on the Vercel preview with the real YouTube (19 subscribers, 15,805 views, 8 uploads, 212 likes, 19 comments).
- **Not checked:** the page on the live site itself, because it needs a sign-in; watch hours, Shorts views and the days of milestones from the real Google (stand-in only, built from Google's documentation).
