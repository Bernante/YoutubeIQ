# 06: Filters on YouTube pages

**What to build:** A Filters button and inline chips on home, search, subscriptions, channel and playlist pages.

**Blocked by:** 02 (Badges on video cards).

**Status:** done

- [x] Filter by type, views, subscribers, VPH, outlier score, length and date; search by title; sort; CSV.
- [x] Presets on channel pages: outliers 2x+, top hits, evergreens, hidden gems, blowing up, recent hits.
- [x] "Hide Shorts" switch.
- [x] Videos YouTube labels "Made with AI": show, blur or hide.
- [x] Loads more until enough match, with a stop button and an upper limit.
- [x] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## Built (2026-12-31, merge `27ee6aa`)

- **A bar above YouTube's videos** (version 1.5) on home, search, subscriptions, a channel's videos, Shorts and live streams, and playlists: **Filters** (title, type, views, subscribers, views per hour, outlier score, length, date), presets, sorting, **Hide Shorts**, **AI videos: Show / Blur / Hide**, CSV and Reset.
- **Presets on channel pages:** Outliers 2x+, Top hits, Evergreens, Hidden gems, Blowing up, Recent hits. Elsewhere: Outliers 2x+, Blowing up, Small channels, Last 7 days. Pointing at one shows its rule.
- **Loads more** until 12 videos match, at most 10 pages for one click, with Stop and Load more.
- **Outlier scores on a channel page** come from the videos on it, for no extra units. Elsewhere a button works out 10 missing scores and names the cost.
- **Switches:** one for the bar, one for each kind of page, and Hide Shorts, in the extension's settings under "Filters above videos".
- **Code:** `extension/src/filters.ts` (the page), `filter-rules.ts` (the rules), `filters-view.ts` (the bar), `labels.ts` (YouTube's AI label), `numbers.ts` (one question for badges and filters). The answer of `/api/extension/videos` also has the length, the channel's name and "likely an ad". No migration. Rules: DECISIONS #69.

### Known limits

- **AI videos** are only those I opened in this browser with the extension on, and only while YouTube is in English: YouTube shows its label nowhere else.
- Scores on a channel page change a little while more videos load, and are missing under YouTube's "Popular".
- Rows of Shorts inside a list are filtered, but stand after the sorted videos.
- The Tab key follows YouTube's order, not the sorted one.
- For up to a day after this went live, a video asked before has no length yet, so a length filter leaves it out.

### Checked

- 1,058 tests, 35 of them new (`extension/test/filters.test.ts`, `filter-rules.test.ts`, and some in the older files), types of both parts, and the build. One new test runs the built script as Chrome does.
- In Chromium on the laptop, signed out, on the real YouTube with real numbers: a channel's videos (270 loaded) and Shorts, search, a playlist of 182 videos, sorting, CSV, blur, a real AI label, swiping through Shorts, 1440 and 760 px, dark.
- On the preview with its real database: the numbers route, and version 1.5 to download.
- Two reviews; their findings are fixed or stand under "Known limits".
- **Not checked:** the home page and Subscriptions on the real YouTube (empty when signed out), YouTube while signed in, the owner's own Chrome, and the bar against the live site itself, because it needs a sign-in.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- YT-38 Video filters button + modal
- YT-39 AI content filter (Show / Blur / Hide Made with AI)
- YT-40 Feed inline filters (incl. Hide Shorts)
- YT-41 Channel inline filters + outlier sort
