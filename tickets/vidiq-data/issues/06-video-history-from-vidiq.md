# 06: Video history from vidIQ

**What to build:** view history and VPH (`vidiq_video_stats`, hourly/daily/monthly), title and thumbnail change history (`vidiq_video_change_history`), earnings estimate (`vidiq_video_earnings_estimate`) and video details (`vidiq_get_videos_by_ids`), for the keyword trend chart (keyword-extras 03), extension video panel (extension-youtube 03, 04) and badges.

**Blocked by:** 02.

**Status:** built, waits for the user's OK to merge

- [x] One server route per need, all through the cache (1 h for hourly stats, 24 h else).
- [x] Badges on video cards (extension-youtube 02): one `vidiq_get_videos_by_ids` call per page of up to 50 cards (5 credits), cached 1 h; never one call per card. The video panel opened by a click uses `vidiq_video_stats`.
- [x] Fixtures + tests; PARITY.md rows updated.

## Built (2026-12-20)

Server only, no new page: the chart, change list and badges are drawn by extension-youtube 02-04 and keyword-extras 03. Code: `server/vidiq-history.ts`.

| Route | Tool | Credits |
|---|---|---|
| `/api/videos/:id/history?period=24h\|7d\|28d\|all` | `vidiq_video_stats` | 5 (hourly kept 1 h, daily and monthly 24 h) |
| `/api/videos/:id/changes` | `vidiq_video_change_history`, and `vidiq_video_stats` when something changed | 5 or 10 (the "All" chart then reuses the numbers) |
| `/api/videos/:id/earnings` | `vidiq_video_earnings_estimate` | 5 |
| `/api/videos/details?ids=` (1 to 50) | `vidiq_get_videos_by_ids` | 5 for all cards not seen in the last hour |

Seen live on a YouTube watch page (debug Chrome with vidIQ's extension, Free plan, no credits spent):

- The four chart tabs ask for: 24 hours = hourly up to 26.4 hours; 1st 7 days = daily up to 8 days; 1st 28 days = daily up to 29 days; All = hourly under 2 days old, monthly from 2 years, else daily. Read from the extension's code and matched to its calls.
- "VPH up N%" is worked out in the extension, not sent by vidIQ: the mean of 3 days after against 3 days before, with a correction for a video already slowing down. Our copy gives 44% for `oTsIa7hxnzc`, as the panel shows.
- The first title or thumbnail vidIQ saw is the start, not a change.

Open:

- **No real reply of the four tools was saved:** youtubeIQ's own daily limit (20 credits) was already used that day, so nothing was spent. Fixtures are vidIQ's web replies of the same video in the shape the tools publish; the earnings example is made up (no free call shows it). Check each route once with the live connection.
- Without vidIQ, tracked videos show youtubeIQ's own view counts; changes and earnings need vidIQ.
