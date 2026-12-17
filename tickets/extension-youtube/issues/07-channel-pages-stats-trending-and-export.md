# 07: Channel pages: stats, trending and export

**What to build:** Stats strip, stats window with charts, trending and top videos, top keywords, similar channels, CSV export and Track button on channel pages; a card when hovering a channel.

**Blocked by:** 02 (Badges on video cards).

**Status:** ready-for-agent

- [ ] Strip: total views, views gained, subscribers, videos, average length, upload frequency, country; I choose which.
- [ ] Growth and history only for tracked channels; others get a Track button instead of guesses.
- [ ] Estimated earnings as a range from an RPM I set, labelled as a guess.
- [ ] Trending by VPH, most viewed, strongest outliers.
- [ ] Top keywords: tags of the listed videos with counts, copy and CSV.
- [ ] CSV of all videos with title, date, length, views, likes, comments, tags; cost shown before.
- [ ] Similar channels from our searches and tracked lists.
- [ ] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- YT-42 Channel hover card
- YT-43 Channel stats modal
- YT-44 Channel header buttons (View channel stats, Analyze, trending, CSV)
- YT-45 Channel trending / popular videos
- YT-46 Quick channel stats strip
- YT-47 Channel workspace ('vidIQ channel tools')
- YT-49 Top Keywords button (channel & playlist)
- YT-50 Channel video CSV export
