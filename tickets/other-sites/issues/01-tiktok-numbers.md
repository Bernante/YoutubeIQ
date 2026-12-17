# 01: TikTok numbers

**What to build:** Engagement rate, plays, likes, comments and shares on video, profile, search, hashtag and sound pages, with an on/off pill.

**Blocked by:** extension-youtube 01 (Extension foundation).

**Status:** ready-for-agent

- [ ] Engagement = (likes + comments + shares) / plays.
- [ ] Uses only numbers the page shows or has already loaded; what is missing is left out.
- [ ] Average engagement on profiles over the loaded videos.
- [ ] The pill turns all of it off for the session.
- [ ] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- OS-01 TikTok vidIQ on/off pill
- OS-02 TikTok For You / Following feed stats row
- OS-03 TikTok video page stats
- OS-04 TikTok profile grid per-video stat overlay
- OS-05 TikTok profile Avg Engagement Rate badge
- OS-06 TikTok search results stat row
- OS-07 TikTok hashtag page stats + total video count
- OS-08 TikTok music/sound page stats
- OS-09 TikTok fetch interceptor (feed API capture)
