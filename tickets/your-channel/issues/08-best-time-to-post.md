# 08: Best time to post

**What to build:** Heat map of day and hour with the best times marked, and a score for a planned time.

**Blocked by:** 05 (Calendar), 06 (Channel audit).

**Status:** done

- [x] Our own measure: first-48-hour views of my videos by publishing day and hour, plus Analytics views by day of week. The page says it is not YouTube's "When your viewers are on YouTube" chart.
- [ ] Once the extension has read that Studio chart (extension-studio 05), the page uses it and says so. Not built here: the extension does not exist yet, so there is no chart to use. The place for it is noted in that ticket.
- [x] With under 10 videos it shows the pattern of tracked channels, labelled as such.
- [x] The Calendar marks planned times as peak or not.
- [x] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- Audience activity histogram (best time to post) (web report)

## Built (2026-12-25, merge `7c8be77`)

- **Page:** More tools > **Best Time to Post** (`#/best-time`, `web/src/BestTime.tsx`). A map of 7 days and 8 blocks of 3 hours in Manila time, for my videos or the channels I follow; a score for any day and time; views by day of the week; views by hour of the day (the estimate of own-data 03).
- **Every block** shows how many videos it rests on; a click names the channels. Under 3 videos: "too few". No video: a dash. Nothing is filled in.
- **My videos** count by their views in the first 48 hours against my usual ones of the same kind, from 10 videos on. Until then, and for blocks where I have too few, the channels I follow stand in, named as such. Their videos are compared by all views so far, because the first 48 hours of older videos are not known.
- **Peak:** at least 1.25 times the usual views, and more than luck for the whole map. On 819 real videos of 20 channels no time passed, and the shuffled maps looked the same: the time of posting had no effect we can see. So "No time stands out" is the likely answer for a while (`docs/calibration.md`, DECISIONS #41).
- **Calendar:** ideas, drafts and scheduled videos with a time ahead say "Peak time", "Not a peak time" or "Peak unknown"; a star marks the peaks. The window to change a time shows the score of the new one.
- **Route:** `GET /api/best-time`, free, no YouTube units. `judgeTime(answer, time)` in `server/best-time.ts` gives the score and the peak; the page's words are in `web/src/best-time-text.ts`.
- **Views by day of the week** come from YouTube Analytics, kept for a day, and go when the connection is removed.
- **Limit:** view counts are kept for 30 days (DECISIONS #7), so my own map covers about the last 4 weeks and needs 10 videos in them.
- **Checked:** 548 tests; the page and the Calendar in a browser at 1440 px and phone width with public numbers of real channels and with made-up ones; the route on the Vercel preview with its real database.
- **Not checked:** the page on the live site itself, because it needs a sign-in; views by day of the week from the real Google (stand-in only).
