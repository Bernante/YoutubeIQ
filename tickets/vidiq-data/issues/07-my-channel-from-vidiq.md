# 07: My channel from vidIQ

**What to build:** own-channel numbers from vidIQ's tools: analytics (`vidiq_channel_analytics`), view curve (`vidiq_channel_performance_trends`), best time to post and audience (`vidiq_subscriber_insights`), my videos incl. private (`vidiq_user_videos`), comments (`vidiq_video_comments`), comment insights (`vidiq_comment_insights`), transcripts (`vidiq_video_transcript`). Feeds your-channel 02, 06, 07, 08, 13 and ai-tools 03.

**Blocked by:** 02, 10.

**Status:** ready-for-agent

- [ ] The channel is the one connected in vidIQ (ticket 10's switcher); `vidiq_user_channels` gives the list.
- [ ] Our own Google Analytics connection stays as the fallback when vidIQ is not connected.
- [ ] Use `engagedViews` where vidIQ's tool says long-form `views` changed on 2026-08-27 (as the tool text advises).
- [ ] Fixtures + tests; PARITY.md rows updated.
