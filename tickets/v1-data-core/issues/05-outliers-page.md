# 05: Outliers page

**What to build:** An Outliers page listing tracked channels' videos sorted by outlier score (views / median views of that channel's last 30 videos of the same kind), with filters, an outlier badge on every video at 3x or more across the app, and a views-over-time chart per video from our snapshots.

**Blocked by:** 03 (Hourly job: uploads, snapshots, VPH).

**Status:** ready-for-agent

- [ ] Outlier score uses only the same kind (Shorts vs normal videos) for the median.
- [ ] No score is shown when the channel has fewer than 5 videos of that kind.
- [ ] List sorted by score, highest first; score shown as "5.0x".
- [ ] Filters: minimum VPH, channel subscriber size, publish date range, video length, Shorts vs videos.
- [ ] Badge at 3x or more shows on Outliers and on the Competitors top-videos list.
- [ ] Opening a video shows its views-over-time chart from snapshots.
- [ ] Loading, empty and "last updated" states; layout matches vidIQ's Outliers page side by side (manual check).
- [ ] Tests at the seam cover: score math, Shorts split, 5-video minimum, each filter, sort order.
