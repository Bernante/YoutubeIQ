# 03: Video panel: performance and overview

**What to build:** Panel beside the video: outlier score, VPH, engagement, views over time, SEO score with checklist, channel card, video and channel tags with scores.

**Blocked by:** 02 (Badges on video cards).

**Status:** done (2026-12-29)

- [x] Performance: outlier, VPH, engagement; views over time against the channel's usual, for tracked channels, otherwise a Track button.
- [x] Overview: channel stats, SEO score 0-100 with a checklist, video tags and channel tags with copy and CSV. The checks and points are our own (DECISIONS #66); "emotion in the title" and "ranked tags" of the report are left out, with the reasons there.
- [x] Risk words in title, description and tags by category (our own list).
- [x] Collapses, remembers it, and loads after the video starts (one that doesn't start by itself gets its panel after 9 seconds).
- [x] Costs at most 3 units per video page; cached 24 hours. Numbers of new videos are asked again as on the badges, within the 3 units.
- [x] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## Built (2026-12-29, merge `9418f94`)

- **On YouTube** (version 1.2): a panel above the recommendations next to a video; in a narrow window YouTube puts both under the video. Two tabs and a button that closes it. Closed stays closed on the next videos, and then nothing is asked.
- **Performance:** outlier score (for an unknown channel on a click, 4 to 7 units), views per hour, engagement, and views over time against the channel's usual at the same age, with "First day", "7 days", "28 days" and "All" where they differ. For a channel I don't track: a button to our own page, which asks before it tracks.
- **Overview:** the channel's numbers, the SEO score with its checklist, words that can limit ads with the reason, video tags and channel tags with Copy and CSV.
- **Server:** `POST /api/extension/video` with one video ID, for a key or a sign-in of any account (`server/extension-panel.ts`). `server/seo-score.ts` holds the score, `server/same-age.ts` the comparison at the same age, which the Feed uses too, `server/extension-units.ts` the daily limit, taken out of the badges.
- **No new table:** what it reads is kept for a day with the badges' numbers.
- **The next video:** the panel is taken away in the same moment the address changes, and an answer that comes late is dropped.
- **CSV files** of the whole app now also defuse the wide = + - @ of Asian keyboards.

### Known limits

- The channel's picture is left out: loading it would be a request to YouTube from the page (#12), and it stands under the video anyway.
- A tag shows a keyword score only when somebody searched it on youtubeIQ in the last 24 hours.
- Counts go back 30 days, so an old video of a tracked channel shows only its last 30 days, and seldom a usual line.
- When YouTube doesn't answer, each "Try again" costs its units again, up to the daily limit.
- Somebody with a stolen key could see which channels the account tracks and their counts. **Remove** ends the key at once.

### Checked

- 987 tests, 37 of them new (`test/extension-panel.test.ts`, `test/seo-score.test.ts`, `test/csv.test.ts`, `extension/test/panel.test.ts`, one in `extension/test/link.test.ts`), types of both parts, and the build.
- In Chromium on the laptop, signed out, on the real YouTube: from a search to a video, back, and to the next one; normal, 1000 px, narrow and theater; dark; copy and CSV; closed, reloaded and opened again; with videos that play. Once with YouTube's real numbers (15 units), otherwise with made-up ones. The chart was seen with made-up counts.
- On the preview with its real database: a tracked video (2 units, then none) and an unknown one. On the live site: 200, version 1.2 to download, and the refusals.
- Two reviews; their findings are fixed or stand under "Known limits".
- **Not checked:** YouTube while signed in, the owner's own Chrome, and the panel against the live site itself, because connecting needs a sign-in.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- YT-57 Video insights panel (new watch-page scorecard)
- YT-58 Legacy watch-page scorecard (Views / Overview / AI Coach) with SEO checklist
- YT-59 Video tags viewer + copy/export
- YT-60 Controversial / demonetization keywords (watch)
