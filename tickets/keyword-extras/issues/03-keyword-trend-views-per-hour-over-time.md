# 03: Keyword trend: views per hour over time

**What to build:** The keyword page gets a Views per hour number and a chart over time for saved and recently searched keywords, from the daily snapshots that v1 ticket 14 takes.

**Blocked by:** v1-data-core 14 (Rising keywords).

**Status:** ready-for-agent

- [ ] Views per hour = views the keyword's top 10 videos gained between two daily snapshots, per hour; chart of up to 30 days.
- [ ] Keywords without two snapshots say "collecting since <date>".
- [ ] Trending Keyword card data: the fastest-growing tracked keyword with its score, growth % and a small chart.
- [ ] No extra search units.
- [ ] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- Trending Keyword card (web report)
