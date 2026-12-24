# 07: Real-time stats

**What to build:** My latest videos' public view counts are checked every 15 minutes and shown as 60-minute, 48-hour and 7-day views, with subscribers, like vidIQ's stats bar.

**Blocked by:** 02 (Optimize: list of my videos).

**Status:** done

- [x] Numbers for views last 60 min, 48 h and 7 days, watch time 7 days, subscribers; hover shows a chart.
- [x] I choose which numbers show (at least 3) and exact or rounded values.
- [x] Says plainly: 15-minute steps from public counts; watch time is about 2 days late.
- [x] Under 100 units a day; the job skips when quota is nearly used.
- [x] The extension can read the same numbers later.
- [x] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- YT-01 Toolbar real-time channel stats bar
- YT-02 Toolbar stats settings modal

## Built

2026-12-25, branch `your-channel-07-real-time-stats`, live with merge `683705d`. Migration 019 (`live_checks`), run on the preview and the live database.

- **Every 15 minutes, for real:** Vercel's free plan now takes a schedule every 15 minutes (`live` in `vercel.json`, function `api/live.ts`, private like the hourly one). Why this way: DECISIONS #40.
- **A check** (`check` in `server/live-stats.ts`): the public view counts of my 50 newest videos in one call (1 unit), and the subscribers every 8 hours (1 more): 99 units a day, where it stops. It also stops at the daily warning level of the YouTube units (8,000). New videos come from the hourly job, which looks for uploads anyway. Each check is kept 30 days in its own table, so views per hour, outliers and the best hour to post don't change.
- **The numbers:** views of the last 60 minutes, 48 hours and 7 days, watch time of 7 days, subscribers. They stand in one line under the top bar of every page (`web/src/LiveStats.tsx`). Hover, tap or focus one: the exact number, the times it covers, a bar chart with a table, and the 3 videos that brought most of it.
- **Never more than the checks can say:** a period needs a check within 5 minutes (60 minutes), 30 minutes (48 hours) or 2 hours (7 days) of its start, and a last check of at most 20 minutes, 3 hours or 12 hours ago. Else there is a dash, the reason, and the time the number comes. A missed check loses no views for the longer periods.
- **My choice:** the button at the end of the line: which numbers show (at least 3) and exact or rounded. Saved on the server, by the owner only, so the extension shows the same.
- **For the extension (extension-youtube 08):** `GET /api/live-stats` gives everything, `show` and `exact` included; it asks YouTube nothing. The words for each state are in `web/src/live-text.ts`.
- **Left out:** revenue and engaged views (not in this ticket), a number for Shorts only, and vidIQ's choice of refresh times: the checks come every 15 minutes, and an open page reads them again every 5.
- **Tests:** `test/live-stats.test.ts` (15), `test/live-text.test.ts` (3). 534 pass.

**Checked live:** Vercel started the checks at 17:12:40, 17:27:40 and 17:42:40 UTC on 2026-12-24, all ok, with real growth of Agent Desk's 8 videos (25 and 22 views in the two steps). The hourly job ran as always at 17:13:24. One check takes 0.3 to 0.4 seconds and about 0.5 seconds of CPU: about 0.4 of the 4 free CPU hours a month.

**Not checked:** the line on the live site itself, because it needs a sign-in (looked at locally with a stand-in YouTube, at desktop and phone width), and watch time from the real Google. The first live number for 60 minutes comes on Dec 25 at 2:12 AM Manila time, for 48 hours on Dec 27 at 1:12 AM, for 7 days on Jan 1 at 1:12 AM; until then there is a dash that says so.
