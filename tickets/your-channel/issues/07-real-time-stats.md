# 07: Real-time stats

**What to build:** My latest videos' public view counts are checked every 15 minutes and shown as 60-minute, 48-hour and 7-day views, with subscribers, like vidIQ's stats bar.

**Blocked by:** 02 (Optimize: list of my videos).

**Status:** ready-for-agent

- [ ] Numbers for views last 60 min, 48 h and 7 days, watch time 7 days, subscribers; hover shows a chart.
- [ ] I choose which numbers show (at least 3) and exact or rounded values.
- [ ] Says plainly: 15-minute steps from public counts; watch time is about 2 days late.
- [ ] Under 100 units a day; the job skips when quota is nearly used.
- [ ] The extension can read the same numbers later.
- [ ] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- YT-01 Toolbar real-time channel stats bar
- YT-02 Toolbar stats settings modal
