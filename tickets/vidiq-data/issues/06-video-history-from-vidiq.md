# 06: Video history from vidIQ

**What to build:** view history and VPH (`vidiq_video_stats`, hourly/daily/monthly), title and thumbnail change history (`vidiq_video_change_history`), earnings estimate (`vidiq_video_earnings_estimate`) and video details (`vidiq_get_videos_by_ids`), for the keyword trend chart (keyword-extras 03), extension video panel (extension-youtube 03, 04) and badges.

**Blocked by:** 02.

**Status:** ready-for-agent

- [ ] One server route per need, all through the cache (1 h for hourly stats, 24 h else).
- [ ] Badges on video cards (extension-youtube 02): one `vidiq_get_videos_by_ids` call per page of up to 50 cards (5 credits), cached 1 h; never one call per card. The video panel opened by a click uses `vidiq_video_stats`.
- [ ] Fixtures + tests; PARITY.md rows updated.
