# 02: Bulk keyword search and Compare

**What to build:** The Keywords search box takes several keywords as chips ("Add more..."). Results show one row per keyword, and Compare shows them side by side.

**Blocked by:** 01 (Related, Matching terms and Questions).

**Status:** ready-for-agent

- [ ] Enter or comma adds a chip; at most 10 keywords; a reload keeps them.
- [ ] Before searching, the page says how many are not cached and what they cost; nothing is spent until I confirm.
- [ ] Results table and a Compare view with demand, competition, overall and word count.
- [ ] When the 50 a day run out halfway, finished rows stay and the rest say why.
- [ ] Export covers all rows.
- [ ] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- Bulk keyword search (web report)
