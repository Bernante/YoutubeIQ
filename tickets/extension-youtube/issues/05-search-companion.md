# 05: Search Companion

**What to build:** Side panel on search results: keyword score, search term statistics, top channels, related keywords, and tag chips under results.

**Blocked by:** 02 (Badges on video cards), keyword-extras 01 (Related keywords).

**Status:** ready-for-agent

- [ ] Statistics come from the results on the page: highest and average views, average subscribers and age, term in title and description, uploaded in the last 7 days, with captions.
- [ ] The keyword score needs a search (100 units): shown when cached, otherwise a button.
- [ ] "Great opportunity / Solid pick / Hard to rank" with the rule in the tooltip.
- [ ] Each result gets a Keywords chip with the video's tags and Copy all.
- [ ] Each section can be switched off.
- [ ] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- YT-33 Per-result 'Keywords' chip on search results
- YT-34 Search Companion sidebar
- YT-35 Search page settings (gear) + inline keywords
