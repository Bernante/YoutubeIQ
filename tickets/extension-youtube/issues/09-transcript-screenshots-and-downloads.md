# 09: Transcript, screenshots and downloads

**What to build:** Video Actions button in the player and a menu on cards: thumbnail, screenshot, copy transcript, embed code, playback speed on Shorts.

**Blocked by:** 01 (Extension foundation).

**Status:** ready-for-agent

- [ ] Transcript comes from YouTube's own transcript panel on the page; copy plain or with times; nothing is sent to our server without a click.
- [ ] Screenshot of the current frame; thumbnail in the sizes YouTube has.
- [ ] Embed code builder: size, start, autoplay, captions, loop, privacy mode, live preview.
- [ ] Shorts speed 1x to 2x, remembered.
- [ ] The same actions in the card menu, the three-dot menu and the hover preview.
- [ ] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- YT-25 Thumbnail hover More Tools menu
- YT-56 vidIQ section in YouTube three-dot menu
- YT-62 Transcript panel: Copy Transcript + Ask AI menu
- YT-63 Video Actions button in player (Gallery, Screenshot, Transcript, Summarize, Download thumbnail)
- YT-66 Advanced Embed generator
- YT-78 Shorts playback speed button
- YT-79 Hover-preview player tools
