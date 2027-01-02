# 07: Channel pages: stats, trending and export

**What to build:** Stats strip, stats window with charts, trending and top videos, top keywords, similar channels, CSV export and Track button on channel pages; a card when hovering a channel.

**Blocked by:** 02 (Badges on video cards).

**Status:** done

- [x] Strip: total views, views gained, subscribers, videos, average length, upload frequency, country; I choose which.
- [x] Growth and history only for tracked channels; others get a Track button instead of guesses.
- [x] Estimated earnings as a range from an RPM I set, labelled as a guess.
- [x] Trending by VPH, most viewed, strongest outliers.
- [x] Top keywords: tags of the listed videos with counts, copy and CSV.
- [x] CSV of all videos with title, date, length, views, likes, comments, tags; cost shown before.
- [x] Similar channels from our searches and tracked lists.
- [x] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## Built (2027-01-02, merge `f280ae8`)

- **A line of numbers on every tab of a channel** (version 1.6): total views, views of the last 7 days, subscribers, videos, average length, upload frequency, country and a guess of the earnings. Each has a switch in the extension's settings under "On channel pages".
- **Channel stats**, a window with five tabs: **Stats** (charts of views a day, total views, subscribers and videos; earnings with my own range; channel tags; compare with my channel), **Best videos** (trending, most viewed, strongest outliers), **Keywords** (tags with counts, Copy, CSV), **Similar**, and **Export** (all public videos as a CSV file, the cost shown first, with Stop).
- **Growth, charts and earnings only for channels I track;** others get a **Track this channel** link to our site.
- **A card at channel names** in search, in lists and next to a video, after the mouse rests there.
- **Cost:** at most 3 YouTube units for a channel, 1 for the card, about 2 for each 50 videos of the file.
- **Code:** `server/extension-channel.ts` (behind `/api/extension/channel`, `/videos`, `/similar`), `extension/src/channel.ts` (the page), `channel-view.ts` (line and window), `chart.ts` (the chart, used by the video panel too). No migration. Rules: DECISIONS #70.

### Known limits

- Best videos and keywords of a channel I don't track come from its newest 50 videos only.
- Charts go back 30 days at most, and start on the day I track a channel.
- No keywords of a playlist, no ranks or categories.
- Names of several channels on one video ("X and 2 more") get no card: YouTube gives them no link.
- Similar channels stay empty until I searched for topics of that channel on youtubeIQ, or track channels with the same tags.

### Checked

- 1,085 tests, 27 of them new (`test/extension-channel.test.ts`, `extension/test/channel.test.ts`, and one in `link.test.ts`), types of both parts, and the build.
- In Chromium on the laptop, signed out, on the real YouTube with real numbers: a big channel's Videos and Home tabs, every tab of the window, 900 of 1,025 videos read into a file in 8 seconds and saved with Stop, the card in search and next to a video, going from search to a channel, 1440 and 760 px. The charts with made-up counts.
- The new routes of a local app on the preview database.
- Two reviews; their findings are fixed or stand under "Known limits".
- **Not checked:** YouTube while signed in, the owner's own Chrome, real daily counts of a tracked channel in the window, and the line against the live site itself, because it needs a sign-in.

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
