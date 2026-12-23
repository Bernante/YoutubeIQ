# 04: Breakout channels and channel filters

**What to build:** The Channels tab gets the Breakout switch and the filters YouTube has data for.

**Blocked by:** None (can start immediately).

**Status:** done

- [x] Breakout = a channel under 100,000 subscribers with at least one video at 5x or more among the last 24 hours' outlier searches; the rule is written on the page.
- [x] Breakout uses cached searches only and spends nothing; an empty state says to search a phrase first.
- [x] Filters: Subscribers, Views, Avg. views, Country, channel age; they work on loaded results without a new search.
- [x] Filters we have no data for (faceless, growth of untracked channels, type) are removed, not shown as "coming soon".
- [x] For You shows a "Breakout channels for you" row with Track buttons.
- [x] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## Built

2026-12-23.

- **Channels tab** (`web/src/ChannelCards.tsx`): an All / Breakout switch. Breakout has its own link, `#/research/channels?view=breakout`, so opening it never runs the search that All needs. The rule is written above the list.
- **`GET /api/channels/breakout`** (`server/breakout.ts`): reads the scored outlier searches of the last 24 hours (Videos, Shorts, Similar, and the ones AI titles make) and returns the channels under 100,000 subscribers with a video at 5x or more, strongest first, each with that video (`best`). It asks YouTube for nothing: 0 searches, 0 units. An outlier search now keeps its channels' numbers with its results; those were already fetched for the score. Results kept from before this ticket are scored again when their phrase is opened (units, no search). `searches` says how many searches it read, so the page can tell "search a phrase first" from "none found".
- Left out: channels that hide their subscribers (the rule can't be checked) and my own channel. Likely ads have no score, so they never count.
- **Filters** on both lists (`web/src/channel-filters.ts`): Subscribers, Views, Avg. views, Country (only the countries in the list), Channel age. They work in the page, without a request. A channel that hides a number, or gives no country, only shows while that filter is off.
- **Not there:** faceless, type, language and growth filters. YouTube has no data for the first two; growth is known only for channels we count daily and stays on the card.
- **Cards** also show the country and since when the channel exists.
- **For You:** a "Breakout channels for you" row, up to 12 channels with Track buttons (owner only, as everywhere).
- Tests: `test/breakout.test.ts`, `test/channel-filters.test.ts`, `test/route.test.ts`. Checked in a browser with a fake YouTube at 1440 px and phone width: empty, filled, filtered, and the For You row.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- Breakout channels (Channels tab) (web report)
