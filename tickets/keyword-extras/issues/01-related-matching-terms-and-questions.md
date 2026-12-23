# 01: Related, Matching terms and Questions

**What to build:** Under a searched keyword, three buttons like vidIQ's: Related, Matching and Questions. Related is autocomplete for the keyword, Matching is autocomplete for the keyword plus each letter, Questions is autocomplete for how / what / why / when / can / is + the keyword.

**Blocked by:** None (can start immediately).

**Status:** done

- [x] Related, Matching and Questions buttons; the first row is always the searched keyword.
- [x] All three use only autocomplete (no YouTube units); results are kept 24 hours.
- [x] Matching lists only phrases that contain every word of the keyword; Questions only phrases that start with a question word. No duplicates.
- [x] Related score column, 0-100, explained on the page as our own measure.
- [x] Scores show only for keywords already scored; the rest keep "Get scores".
- [x] The existing filters, Gems, bookmark, Copy and Export work on each list.
- [x] Autocomplete failing for some letters still shows the rest.
- [x] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## Built

2026-12-23. The three lists and their route (`GET /api/keywords/list?tab=related|matching|questions&q=...`) came with own-data 01; this ticket finished them.

- **Related score** (0-100, our own): 50 points for the words an idea shares with the keyword (shared words out of all words in either), 50 for its place in YouTube's autocomplete (first place 50, each later place 5 less). Related is sorted by it; the keyword itself shows "-". The formula is `relatedScore` in `server/keywords.ts`, explained in words under the table.
- **Matching terms** now needs every word of the keyword as a whole word: "maid cafe" no longer matches "ai". A plural counts as another word ("ai agents" is not a match for "ai agent").
- **Questions** starts with how, what, why, when, can or is. YouTube sometimes answers with a question about something else; those stay.
- The page reads all three from the list route, so Related is kept 24 hours too. `GET /api/keywords` gives only the score; its `ideas` are gone.
- Gems, the filters, Copy (new, one keyword a line) and Export work on each list; Copy is also on For you, Saved and Rising. The searched keyword stays the first row whatever the filters. A score filter hides ideas without scores, and the page says so. A new search clears the filters and keeps the chosen list.
- When the search itself fails or the day's 100 are used, the ideas still show, because they are free.
- Tests: `test/keyword-lists.test.ts` and `test/keywords.test.ts`. Filters, Copy, Export and the phone width were checked by hand in a browser: "claude code" gave 9 related ideas, 249 matching terms (with one letter made to fail on purpose) and 51 questions from the real autocomplete.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- Related keywords, Matching terms, Questions (web report)
- YT-13 Keyword Inspector
