# 02: Badges on video cards

**What to build:** VPH, outlier and subscriber chips on home, search, subscriptions and watch pages, a "Small channel" label and the publishing date on Shorts.

**Blocked by:** 01 (Extension foundation).

**Status:** done (2026-12-29)

- [x] Uses stored and cached numbers first; new videos are asked in batches of 50 (1 unit), and outlier scores only for channels we know.
- [x] Scores of unknown channels load on hover or click, with the cost in the tooltip.
- [x] Outlier chip only at 2x or more; capped at ">100x".
- [x] A daily unit limit for the extension, set in settings (default 2,000); reached: badges pause and say so.
- [x] "Hide badges" turns them off with a note where to turn them on.
- [x] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## Built (2026-12-29, merge `432d8ed`)

- **On YouTube** (version 1.1): a row of badges on every video card of home, search, subscriptions and next to a video, Shorts included: views per hour, outlier score, subscribers or "Small channel", and on Shorts the day. Pointing at a badge, or clicking it, opens a small window with what the number means and **Hide badges**.
- **Outlier score:** from 2x, at most ">100x". By itself for the channels my account follows. Else a badge "Outlier?": its window names the cost, 4 to 7 units, and only a click asks. Then "Under 2x" or "No score" are answers too.
- **Hide badges** takes all of them away and says where they are turned on again, with "Show them again". Settings has one switch for all and one for each kind.
- **Server** (`server/extension-badges.ts`): `POST /api/extension/videos` (1 to 50 video IDs) and `POST /api/extension/score` (one ID), for a key or a sign-in of any account; `POST /api/extension/limit`, for the signed-in owner only. Our stored videos first, then answers up to an hour old for new videos, 6 hours from 7 days on and a day from 30 days on, then YouTube: 1 unit for 50 videos and 1 for their channels.
- **Daily limit** (DECISIONS #65): 2,000 units, table `extension_units` (migration 038), set on **Install extension** > **YouTube units for badges**. One database statement counts and stops, so many questions at once can't pass it.
- **Cards** (`extension/src/cards.ts`): each card with badges is watched, and badges of the old video go before the page is drawn again. New cards are looked for only for 10 seconds after I move, scroll or click. Playlists, mixes and kinds of cards it doesn't know are left alone.
- **Faster lists on the site too:** the query for followed videos (`LATEST` in `server/tracker.ts`) took 0.3 to 0.8 seconds in the live database, now about 0.02, with the same rows.

### Known limits

- Badges come 1 to 2 seconds after the cards: YouTube shows cards in waves, and gathering them halves the units.
- For videos nobody follows, views per hour are the average since they came out, so an old video that takes off again looks slow.
- After raising the limit, open YouTube tabs keep saying "Badges pause" until they are reloaded.
- Somebody with a stolen key could store up to about 100,000 small rows a day at the normal limit. They go after a day, the daily job warns from 400 MB on, and **Remove** ends the key at once.

### Checked

- 950 tests, 41 of them new (`test/extension-badges.test.ts`, `extension/test/badges.test.ts`, two in `extension/test/link.test.ts`), types of both parts, and the build.
- In Chromium on the laptop, signed out, with a local youtubeIQ and YouTube's real numbers: search with Shorts, scrolling to 137 cards, a video and the next one without loading the page, a score by click, hide and show, the pause line, the settings, light and dark, 1440 px wide. 22 units. Scrolling had no more long pauses than with badges off.
- On the preview with its real database: numbers, a score (6 units), the second question free, followed videos, and the refusals. On the live site: 200, version 1.1 to download, and the refusals.
- Two reviews; their findings are fixed or stand under "Known limits".
- **Not checked:** the home page and Subscriptions on the real YouTube, because signed out they show no videos (saved pages with the same kind of card are tested), YouTube while signed in, the owner's own Chrome, and badges against the live site itself, because connecting needs a sign-in.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- YT-28 Inline video badges (VPH, outlier score, subscriber count)
- YT-29 In-page Hide badges (turns off VPH + Outlier)
- YT-32 Shorts creation date chip
