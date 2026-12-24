# 07: Studio dashboard and lists

**What to build:** Live stats in the header, links in the left menu, youtubeIQ tabs on Content, Analytics and Comments, latest-video panel, title and thumbnail health, CSV of my videos.

**Blocked by:** 01 (Score bar), extension-youtube 08 (Toolbar).

**Status:** ready-for-agent

- [ ] Header stats are the same as on YouTube.
- [ ] Latest video panel with scores and an Optimize button.
- [ ] Title and thumbnail health: scores of the last 10 to 20 long videos, latest vs older.
- [ ] Today's suggestion from the Feed, with Ask buttons.
- [ ] Tracked competitors filter on Studio's Research page.
- [ ] CSV of all my videos, private ones included, made in the browser.
- [ ] Engaged views columns (extension-youtube 15) where Studio shows views.
- [ ] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- PO-25 Options: Studio AI button hidden - 'Show again'
- ST-54 Studio header toolbar stats
- ST-55 vidIQ AI header button (Today's suggestion / Toolkit)
- ST-56 Use vidIQ in ChatGPT and Claude (connect coachmark / MCP card)
- ST-57 Optimize your latest video (dashboard panel)
- ST-60 Studio left-nav vidIQ shortcuts
- ST-61 Injected vidIQ tabs (Content / Analytics / Community)
- ST-62 Mass CSV export of all own videos
- ST-63 Analytics hub vidIQ buttons
- ST-64 Research tab tracked-competitor filter
- ST-65 Title and thumbnail health
- ST-66 Engaged views in Studio (columns, metrics, realtime toggle)

- [ ] **Channel Audit button** (ST-59, moved here from your-channel 06) next to the title of the Studio dashboard: opens `#/audit` of youtubeIQ in a new tab.
- [ ] **YouTube Education card** (ST-58, moved here from vidiq-data 11), at the bottom of the Studio dashboard after "Recent subscribers": title "How To Grow Your YouTube Channel Using vidIQ in 2026 (Full-Guide)", the video's description line, button "WATCH ON YOUTUBE" opening the video (`oTsIa7hxnzc`, chosen by vidIQ's flag `studio-dashboard-video`). The link in the description is vidIQ's: show it as YouTube shows it.
