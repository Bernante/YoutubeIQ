# 04: Outliers, trending and similar videos from vidIQ

**What to build:** Outlier videos and Shorts (all of YouTube), trending outlier mode, similar videos and similar thumbnails from `vidiq_outliers`, `vidiq_trending_videos`, `vidiq_similar_videos`, `vidiq_similar_thumbnails`. Replaces our YouTube-search outliers (ticket 10) and the data part of keyword-extras 05.

**Blocked by:** 02.

**Status:** ready-for-human (review on branch `vidiq-data-04-outliers`)

- [x] Videos / Shorts tabs: vidIQ's results, outlier score and sort; filters map to the tool's inputs (keep vidIQ's filter row).
- [x] Free plan: show 12 cards with vidIQ's upsell line (vidIQ's Free count).
- [x] Trending outlier mode and Most Viewed's "trending" source from `vidiq_trending_videos` (`vidiq_trend_categories` for the topic picker, 0 credits). Most Viewed's US chart stays YouTube's (it is YouTube's own chart on vidIQ too).
- [x] Competitor outlier alerts (hourly job) keep our tracked-channel check (no credits per hour); the score shown on the card is vidIQ's when cached.
- [x] Fixtures + tests per tool; PARITY.md rows updated.

## Built (2026-12-19)

- Seen live on app.vidiq.com (debug Chrome, Free plan, no credits spent): every filter chip has a lock and opens "Unlock Advanced Filters"; every sort except Best match opens the plans page; 12 videos of which the last row of 4 is blurred, 15 Shorts of which the last 5 are blurred, with "Get Unlimited Outlier Videos" on top; "Similar thumbnails" on every video card (hover), none on Shorts; "Find similar titles" searches the title. youtubeIQ does the same; the locks go away when the vidIQ plan is not Free.
- Matches with vidIQ's page for "claude code": first 20 videos identical in order and score after cutting the tool's reply to US, GB, CA, AU (the tool takes one country, the page sends those four). Shorts: the same 15, two neighbouring pairs swapped.
- Card texts follow vidIQ (scores, VPH, views, ages): the age rule matched all 61 captured cards. Engagement words Bad / Average / Good were read live; the two words above 5% ("Great", "Excellent") are guesses.
- `vidiq_similar_videos` is not in this account's tool list: similar videos = the title search, as vidIQ's button does.
- `vidiq_trend_categories` (fixture saved) has no picker: vidIQ's own pages show none.
- Research now opens on For You (vidIQ's first tab): Videos, Shorts and Thumbnails cost 5 credits per tab when nothing is cached.
- `/api/outliers` (For You rows, tracked channels) never calls vidIQ; it shows vidIQ's score from cached replies. Alerts and the hourly job are unchanged.
- Credits spent on fixtures: 20 (49 to 29 left).
