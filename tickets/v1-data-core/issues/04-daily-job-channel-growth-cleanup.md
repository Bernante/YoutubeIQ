# 04: Daily job: channel growth + 30-day cleanup

**What to build:** The daily job snapshots every tracked channel's stats and deletes YouTube-sourced data older than 30 days. The Competitors page gains each channel's 7-, 14- and 28-day views gained, growth rate, average daily views, a growth chart from the day the channel was added, a "Normalize" switch, and a Channel Stats table of this week vs the previous week.

**Blocked by:** 03 (Hourly job: uploads, snapshots, VPH).

**Status:** implemented. Live side-by-side layout check pending.

- [x] The daily job stores one stats snapshot per tracked channel per day (subscribers, views, video count).
- [x] 7 / 14 / 28-day views gained, growth rate and average daily views are shown per channel; periods without enough history say so instead of showing a wrong number.
- [x] Growth chart per channel starts on the day it was added.
- [x] "Normalize" divides each channel's numbers by its own average.
- [x] Channel Stats table: this week vs previous week.
- [x] Cleanup deletes snapshots, stats, keyword cache entries and alert log rows older than 30 days; saved keywords and settings are kept.
- [ ] Layout matches vidIQ's Competitors page measured side by side (manual check).
- [x] Tests at the seam cover: daily snapshot, 7/14/28 math, not-enough-history case, normalize, week vs week, 30-day cleanup keeps user data.

Chrome verification at 1440 × 900 matched the recorded column positions and widths in `docs/layout-check.md`. At 820 × 1180 and 390 × 844 the columns stack and wide tables scroll inside their cards. The 30-day retention window limits the chart to available snapshots.
