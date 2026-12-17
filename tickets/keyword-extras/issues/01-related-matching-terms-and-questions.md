# 01: Related, Matching terms and Questions

**What to build:** Under a searched keyword, three buttons like vidIQ's: Related, Matching and Questions. Related is autocomplete for the keyword, Matching is autocomplete for the keyword plus each letter, Questions is autocomplete for how / what / why / when / can / is + the keyword.

**Blocked by:** None (can start immediately).

**Status:** ready-for-agent

- [ ] Related, Matching and Questions buttons; the first row is always the searched keyword.
- [ ] All three use only autocomplete (no YouTube units); results are kept 24 hours.
- [ ] Matching lists only phrases that contain every word of the keyword; Questions only phrases that start with a question word. No duplicates.
- [ ] Related score column, 0-100, explained on the page as our own measure.
- [ ] Scores show only for keywords already scored; the rest keep "Get scores".
- [ ] The existing filters, Gems, bookmark, Copy and Export work on each list.
- [ ] Autocomplete failing for some letters still shows the rest.
- [ ] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- Related keywords, Matching terms, Questions (web report)
- YT-13 Keyword Inspector
