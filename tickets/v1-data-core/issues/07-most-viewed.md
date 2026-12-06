# 07: Most Viewed

**What to build:** A Most Viewed page showing US popular-chart videos ranked by VPH, with quick filters for all categories, Science & Technology (28) and Entertainment (24), plus channel-size and period filters. The hourly job pulls the charts. When YouTube has no chart for a category, the page shows all-categories videos filtered by my niche keywords and says so.

**Blocked by:** 03 (Hourly job: uploads, snapshots, VPH).

**Status:** ready-for-agent

- [ ] The hourly job pulls `chart=mostPopular`, regionCode US, for all categories, 28 and 24, and snapshots those videos so they get VPH.
- [ ] List ranked by VPH; quick filters all / 28 / 24; filters for channel size and period (48 h, 7 d, 30 d).
- [ ] Tracked channels' videos that qualify are mixed in and marked.
- [ ] If a category chart errors or is empty, the page uses the all-categories chart filtered by the niche keyword list and shows a "fallback" notice.
- [ ] Niche keywords are editable in settings and kept across restarts.
- [ ] Loading, empty and "last updated" states; layout matches vidIQ's Most Viewed page side by side (manual check).
- [ ] Tests at the seam cover: VPH ranking, category filters, period and size filters, fallback with notice, quota cost of the chart calls.
