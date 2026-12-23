# 03: Keyword trend: views per hour over time

**What to build:** The keyword page gets a Views per hour number and a chart over time for saved and recently searched keywords, from the daily snapshots that v1 ticket 14 takes.

**Blocked by:** v1-data-core 14 (Rising keywords).

**Status:** done

- [x] Views per hour = views the keyword's top 10 videos gained between two daily snapshots, per hour; chart of up to 30 days.
- [x] Keywords without two snapshots say "collecting since <date>".
- [x] Trending Keyword card data: the fastest-growing tracked keyword with its score, growth % and a small chart.
- [x] No extra search units.
- [x] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## Built

2026-12-23.

- **On the keyword page** (`web/src/KeywordTrend.tsx`), under the score tiles: Views per hour, its change in 7 days, and a line of up to 30 days with a table below it. Until there are two daily counts it says "collecting since <date>".
- **`GET /api/keywords/trend?q=...`** (`trend` in `server/rising.ts`) reads only the daily counts, so it costs no search and no units. A keyword is followed for 30 days after a search. One searched today is counted from the next daily job on. `since: null` means it isn't followed, or YouTube has no videos for it; the page then shows nothing.
- **`GET /api/keywords/trending`**: the Trending Keyword card's data, `{ trending: { keyword, score, vph, growth, history } }`. It is the followed keyword (Saved, For you, searched) whose views per hour grew most against 7 days before; `trending: null` while none grew. No page shows it yet: the card is on the Feed (your-channel 10).
- **Views per hour is measured better, on Rising too:**
  - It uses the real hours between two counts (migrations 012 and 013 keep the time of each count). GitHub starts the daily job up to some hours late, and a missed day used to double the number.
  - A video counts only when both counts saw it. Before, one that came back into the top 10 put all its views since then on one day.
  - Growth compares the same videos, so a changed top 10 is not growth. Each day of the line says how many of the videos it covers.
  - Two counts less than 12 hours apart are not compared (a run just before and one just after midnight). Growth from under 1 view an hour is left out as noise.
- The 7-day change needs 9 daily counts.
- Tests: `test/keyword-trend.test.ts`. Checked in a browser with a fake YouTube at 1440 px and phone width: a full line, a changed top 10, a keyword still collecting, one without videos.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- Trending Keyword card (web report)
