# 02: Badges on video cards

**What to build:** VPH, outlier and subscriber chips on home, search, subscriptions and watch pages, a "Small channel" label and the publishing date on Shorts.

**Blocked by:** 01 (Extension foundation).

**Status:** ready-for-agent

- [ ] Uses stored and cached numbers first; new videos are asked in batches of 50 (1 unit), and outlier scores only for channels we know.
- [ ] Scores of unknown channels load on hover or click, with the cost in the tooltip.
- [ ] Outlier chip only at 2x or more; capped at ">100x".
- [ ] A daily unit limit for the extension, set in settings (default 2,000); reached: badges pause and say so.
- [ ] "Hide badges" turns them off with a note where to turn them on.
- [ ] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- YT-28 Inline video badges (VPH, outlier score, subscriber count)
- YT-29 In-page Hide badges (turns off VPH + Outlier)
- YT-32 Shorts creation date chip
