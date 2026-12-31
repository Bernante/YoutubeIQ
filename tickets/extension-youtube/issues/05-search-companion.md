# 05: Search Companion

**What to build:** Side panel on search results: keyword score, search term statistics, top channels, related keywords, and tag chips under results.

**Blocked by:** 02 (Badges on video cards), keyword-extras 01 (Related keywords).

**Status:** done

- [x] Statistics come from the results on the page: highest and average views, average subscribers and age, term in title and description, uploaded in the last 7 days, with captions.
- [x] The keyword score needs a search (1 of 100 a day since #31, not 100 units): shown when cached, otherwise a button.
- [x] "Great opportunity / Solid pick / Hard to rank" with the rule in the tooltip.
- [x] Each result gets a Keywords chip with the video's tags and Copy all.
- [x] Each section can be switched off.
- [x] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## Built (2026-12-31, merge `26b46dc`)

- **Next to YouTube's search results** (version 1.4): the **Search Companion** with keyword score, search term statistics, top channels (by views or subscribers) and related keywords. It stays in view while I scroll, folds, and remembers that.
- **Keyword score:** shows when the term was searched here in the last 24 hours, else a button that says what it costs and how many searches the extension has left.
- **Statistics** of the results on the page, growing while I scroll: highest and average views, average subscribers and age, in title, in description, last 7 days, own captions.
- **Keywords chip under each result:** its tags, each a link to its search, Copy all, Show less.
- **Switches:** the companion, each of its four sections, and the chips, in the extension's settings under "On search results".
- **Server:** `server/extension-search.ts` behind `POST /api/extension/search`, `/search/score` and `/results`. Migration 039 counts the extension's searches: 20 a day.

### Known limits

- Rows of Shorts are not in the statistics. Any other video YouTube puts among the results counts, whatever its shelf is called.
- When no answer comes and only the chips are switched on, they come with the next search or a reload: there is no button to ask again.
- Hidden in windows up to 1,000 px wide.

### Checked

- 1,023 tests, 28 of them new (`test/extension-search.test.ts`, `extension/test/search.test.ts`, `extension/test/link.test.ts`), types of both parts, and the build.
- In Chromium on the laptop, signed out, on the real YouTube, also with real numbers: light and dark, 1440 to 700 px, scrolling, a score, a chip, the next search, to a video and back.
- On the preview with its real database: all three routes, with one real search.
- Two reviews; their findings are fixed or stand under "Known limits".
- **Not checked:** YouTube while signed in, the owner's own Chrome, and the companion against the live site itself, because they need a sign-in.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- YT-33 Per-result 'Keywords' chip on search results
- YT-34 Search Companion sidebar
- YT-35 Search page settings (gear) + inline keywords
