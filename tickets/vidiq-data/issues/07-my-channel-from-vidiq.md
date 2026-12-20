# 07: My channel from vidIQ

**What to build:** own-channel numbers from vidIQ's tools: analytics (`vidiq_channel_analytics`), view curve (`vidiq_channel_performance_trends`), best time to post and audience (`vidiq_subscriber_insights`), my videos incl. private (`vidiq_user_videos`), comments (`vidiq_video_comments`), comment insights (`vidiq_comment_insights`), transcripts (`vidiq_video_transcript`). Feeds your-channel 02, 06, 07, 08, 13 and ai-tools 03.

**Blocked by:** 02, 10.

**Status:** done (merged 2026-12-20)

- [x] The channel is the one connected in vidIQ (ticket 10's switcher); `vidiq_user_channels` gives the list.
- [x] Our own Google Analytics connection stays as the fallback when vidIQ is not connected.
- [x] Use `engagedViews` where vidIQ's tool says long-form `views` changed on 2026-08-27 (as the tool text advises).
- [x] Fixtures + tests; PARITY.md rows updated.

## Built (2026-12-20)

Server routes for the pages of your-channel 02, 06, 07, 08, 13 and ai-tools 03; the only page changed is Top Search Terms. Code: `server/vidiq-my-channel.ts`, `callJob` in `server/vidiq.ts`.

| Route | Tool | Credits |
|---|---|---|
| `/api/my-channel/analytics?days=7\|28\|90` | `vidiq_channel_analytics` by day | 5, kept 24 h: both periods in one call |
| `/api/my-channel/traffic?days=` | `vidiq_channel_analytics` by traffic source | 5, kept 24 h |
| `/api/my-channel/videos?pageToken=` | `vidiq_user_videos` | 5 per 50 videos, kept 1 h |
| `/api/my-channel/comments?video=&order=time\|relevance&pageToken=` | `vidiq_video_comments` | 5 per 100 threads, kept 1 h |
| `/api/my-channel/curve` | `vidiq_channel_performance_trends` | 5, kept 24 h |
| `/api/my-channel/audience?timezone=+08:00` | `vidiq_subscriber_insights` | 5, kept 24 h; free while vidIQ is still making the report |
| `/api/comment-insights?niche=&idea=` | `vidiq_comment_insights` (a job, then `vidiq_job_poll`) | 5, kept 24 h; given back when the job fails |
| `/api/videos/:id/transcript` | `vidiq_video_transcript` | 5, kept 24 h |

- `?channel=` takes only a channel of `vidiq_user_channels`; without it the first one.
- Without vidIQ: analytics, traffic and search terms come from our Google connection, my videos from the tracked public ones; the rest says "Connect vidIQ in Settings to see this."
- Periods end at the last day YouTube has counted (about 2 days late), so a half-counted end does not look like a drop. This end day is youtubeIQ's choice; vidIQ's own page was not compared.
- When the two periods lie on both sides of 2026-08-27, the views change is worked out from `engagedViews` (`viewsChangeFrom`), and the averages per view show no change.
- Top Search Terms: Google first (free, the same YouTube numbers), vidIQ when Google is not connected or its 7 days ended, or Google answers with an error. vidIQ's Free plan shows 3 rows. **Replaced by ticket 09 (2026-12-20):** vidIQ first, all 25 rows as on its page, 0 credits; Google when vidIQ fails.

Open:

- **No real reply of these tools was saved** (no credits spent): the fixtures are made from the shapes the tools publish (`tools_list.json`). Check each route once with the live connection (40 credits).
- Free plan: only Top Search Terms is cut to vidIQ's Free rows. What vidIQ's Free pages hide of the other numbers is checked live in each page's ticket. (Since ticket 09 it is not cut: vidIQ shows all 25.)
- Through our own Google connection Top Search Terms still shows all 25 rows, as before this ticket; vidIQ shows 3 only on the For You card (seen live 2026-12-20).
- Across 2026-08-27 a page must label the views change: the totals are `views`, the percentage is from `engagedViews`.
- No tool of this ticket gives end screen and card clicks (your-channel 06) or 15-minute view counts (your-channel 07).
- The layouts are not part of this ticket; each page's ticket checks vidIQ live.
