# 07: Most Viewed

**What to build:** A Most Viewed page showing US popular-chart videos ranked by VPH, with quick filters for all categories, Science & Technology (28) and Entertainment (24), plus channel-size and period filters. The hourly job pulls the charts. When YouTube has no chart for a category, the page shows all-categories videos filtered by my niche keywords and says so.

**Blocked by:** 03 (Hourly job: uploads, snapshots, VPH).

**Status:** implemented on branch `ticket-07-most-viewed`

- [x] The hourly job pulls `chart=mostPopular`, regionCode US, for all categories, 28 and 24, and snapshots those videos so they get VPH.
- [x] List ranked by VPH; quick filters all / 28 / 24; filters for channel size and period (48 h, 7 d, 30 d).
- [x] Tracked channels' videos that qualify are mixed in and marked.
- [x] If a category chart errors or is empty, the page uses the all-categories chart filtered by the niche keyword list and shows a "fallback" notice.
- [x] Niche keywords are editable in settings and kept across restarts.
- [x] Loading, empty and "last updated" states; layout matches vidIQ's Most Viewed page side by side (manual check).
- [x] Tests at the seam cover: VPH ranking, category filters, period and size filters, fallback with notice, quota cost of the chart calls.

## Comments

**2026-12-17, built from the vidIQ capture.** vidIQ's own Most Viewed page is documented in the REA report `Agent_Desk\Research\vidIQ\rea-2026-12-14\VIDIQ_EXTENSION_FULL.md` (YT-15; screenshot and request in `extension-live2\YT-15_MostViewed`).

- Copied from vidIQ: past week and views per hour by default, sort by views or views per hour, keyword filter, format (Any / Shorts / Long form), channel subscribers, result count, cards 3 across with views and VPH on the thumbnail, card and compact view.
- Left out: country (US only, DECISIONS #11), periods up to 6 months (30-day storage rule), vidIQ Score (vidIQ's own number). vidIQ lists 10,000 videos from its own database; we list YouTube's charts (up to 200 each) plus tracked channels.
- Checked on the real API on 2026-12-17: all three US charts exist, 200 videos each. So each pull reads 4 pages per chart, not 1 as the spec's budget said: about 12 units an hour, plus 1 per 50 channels once a day for subscriber counts (about 300 of the 10,000 daily units).
- Chart videos are stored apart from tracked videos, so they never reach Outliers, Competitors or the Telegram alerts. Only the two latest view checks are kept (enough for VPH; a full hourly history would fill Supabase's free 500 MB), so their video window has no views-over-time chart.
- A tracked video joins a category once its next view check has stored YouTube's category for it.
- The new database tables need `npm run migrate` online; the laptop database migrates itself on the next start.
