# 05: Channels from vidIQ

**What to build:** channel search and breakout channels (`vidiq_channel_search`), similar channels (`vidiq_similar_channels`), channel stats with history (`vidiq_channel_stats`, `vidiq_channel_videos`, `vidiq_get_channels_by_ids`), and the competitor list kept in step with vidIQ's (`vidiq_list_competitors`, `vidiq_update_competitors`, 0 credits).

**Blocked by:** 02.

**Status:** ready-for-agent

- [ ] Breakout channels tab and channel filters (size, growth, format, country, language) from vidIQ; replaces the data part of keyword-extras 04.
- [ ] Competitors page: 60-day and 12-month history from vidIQ's `vidiq_channel_stats` (removes "blocked by the 30-day rule" from PARITY.md for this page).
- [ ] Adding or removing a competitor in youtubeIQ also follows/unfollows it on vidIQ for the Agent Desk channel (plan caps: show vidIQ's refusal text).
- [ ] Suggested competitors (your-channel 11) from `vidiq_similar_channels`.
- [ ] Fixtures + tests; PARITY.md rows updated.
