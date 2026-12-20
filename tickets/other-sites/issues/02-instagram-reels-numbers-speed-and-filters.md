# 02: Instagram Reels: numbers, speed and filters

**What to build:** Outlier and VPH badges, playback speed, and a Discovery grid with filters and presets.

**Blocked by:** extension-youtube 01 (Extension foundation).

**Status:** needs-info

- [ ] First step, with the owner signed in to Instagram: check what the page shows; write it in the ticket before building.
- [ ] Outlier against the creator's loaded reels, labelled as such.
- [ ] Discovery works on reels seen while browsing, not on all of Instagram; presets: just dropped, engagement, breakout, viral velocity, hidden outliers.
- [ ] Choose 1 to 4 numbers to show; next / previous player.
- [ ] Saving a reel: only my own.
- [ ] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- PO-30 Options: Instagram settings (Speed, Outlier/VPH badges, Download)
- OS-12 Instagram Reels playback speed button
- OS-13 Instagram reel Outlier + VPH badges
- OS-14 Instagram reel/feed video download button
- OS-15 Instagram Reels Filters entry buttons
- OS-16 Instagram Reels Discovery grid (filters panel)
- OS-17 Instagram filter presets (built-in + custom)
- OS-18 Instagram reel card stat chooser
- OS-19 Instagram reel focus player + new reels pill

Added by vidiq-data 12: OS-30 Instagram audio fetch is an inner step of the Reels download; build it only if the download needs it.
