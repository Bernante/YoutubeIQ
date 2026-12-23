# 02: Bulk keyword search and Compare

**What to build:** The Keywords search box takes several keywords as chips ("Add more..."). Results show one row per keyword, and Compare shows them side by side.

**Blocked by:** 01 (Related, Matching terms and Questions).

**Status:** done

- [x] Enter or comma adds a chip; at most 10 keywords; a reload keeps them.
- [x] Before searching, the page says how many are not cached and what they cost; nothing is spent until I confirm.
- [x] Results table and a Compare view with demand, competition, overall and word count.
- [x] When the 100 a day (was 50, DECISIONS #31) run out halfway, finished rows stay and the rest say why.
- [x] Export covers all rows.
- [x] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## Built

2026-12-23.

- **Search box** (Research > For You and Keywords, `web/src/KeywordBox.tsx`): Enter or comma makes a chip, a pasted list with one keyword a line makes one chip each, Backspace in the empty box removes the last. At most 10; what doesn't fit stays typed, with a message. The chips are in the link (`#/research/keywords?terms=a&terms=b`), so a reload or a bookmark keeps them.
- **Changed for one keyword too:** Enter now only makes a chip and the page shows the cost; Enter again (or the button) searches it. So a typed keyword takes two Enters, and typing several with Enter never spends one by accident. A keyword searched in the last 24 hours opens at once. Links with "1 search" on them still search with one click.
- **Cost first:** `GET /api/keywords/bulk?terms=...` is free and says per keyword whether a score costs a search (`free`: scored or rank-checked in the last 24 hours). `POST /api/keywords/bulk` with `{ keywords, cost }` scores them one after the other. `cost` is what the page showed: when it takes more by now (a page left open overnight), nothing is spent and the page shows the new cost.
- **Results and Compare:** the same columns as the other keyword tables; Compare has one column per keyword and marks the best of each number. A keyword without a score says why in both. Copy and Export cover every keyword; the file has a Note column with the reason.
- No filters here: the list has 10 keywords at most.
- Tests: `test/bulk-keywords.test.ts` and `test/route.test.ts`. Checked by hand in a browser with a fake YouTube at 1440 px and phone width: running out halfway, one failing keyword, 12 pasted keywords, adding a chip while scoring, reload, Export. On the Vercel preview with the real YouTube: the free list, a refused click, and one scored keyword (1 search).
- Known limit: a second click from another tab while the first is still scoring can search the same keyword twice, because "make it once" works per server process (true for every search since v1).

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- Bulk keyword search (web report)
