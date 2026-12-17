# 06: Filters on YouTube pages

**What to build:** A Filters button and inline chips on home, search, subscriptions, channel and playlist pages.

**Blocked by:** 02 (Badges on video cards).

**Status:** ready-for-agent

- [ ] Filter by type, views, subscribers, VPH, outlier score, length and date; search by title; sort; CSV.
- [ ] Presets on channel pages: outliers 2x+, top hits, evergreens, hidden gems, blowing up, recent hits.
- [ ] "Hide Shorts" switch.
- [ ] Videos YouTube labels "Made with AI": show, blur or hide.
- [ ] Loads more until enough match, with a stop button and an upper limit.
- [ ] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- YT-38 Video filters button + modal
- YT-39 AI content filter (Show / Blur / Hide Made with AI)
- YT-40 Feed inline filters (incl. Hide Shorts)
- YT-41 Channel inline filters + outlier sort
