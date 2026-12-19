# 04: Outliers, trending and similar videos from vidIQ

**What to build:** Outlier videos and Shorts (all of YouTube), trending outlier mode, similar videos and similar thumbnails from `vidiq_outliers`, `vidiq_trending_videos`, `vidiq_similar_videos`, `vidiq_similar_thumbnails`. Replaces our YouTube-search outliers (ticket 10) and the data part of keyword-extras 05.

**Blocked by:** 02.

**Status:** ready-for-agent

- [ ] Videos / Shorts tabs: vidIQ's results, outlier score and sort; filters map to the tool's inputs (keep vidIQ's filter row).
- [ ] Free plan: show 12 cards with vidIQ's upsell line (vidIQ's Free count).
- [ ] Trending outlier mode and Most Viewed's "trending" source from `vidiq_trending_videos` (`vidiq_trend_categories` for the topic picker, 0 credits). Most Viewed's US chart stays YouTube's (it is YouTube's own chart on vidIQ too).
- [ ] Competitor outlier alerts (hourly job) keep our tracked-channel check (no credits per hour); the score shown on the card is vidIQ's when cached.
- [ ] Fixtures + tests per tool; PARITY.md rows updated.
