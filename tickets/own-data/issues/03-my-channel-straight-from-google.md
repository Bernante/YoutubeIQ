# 03: My channel straight from Google

**What to build:** The server routes behind the owner's channel pages, from YouTube's Analytics and Data APIs.

**Blocked by:** 02.

**Status:** done (2026-12-23)

- [x] Analytics, traffic sources, Top Search Terms, per-video numbers and the audience-retention curve come from the Analytics API with the connection that exists today (`yt-analytics.readonly`).
- [x] Public videos and their comments come from the Data API with the API key.
- [x] View history and title/thumbnail changes come from our own snapshots, kept 30 days.
- [x] Best time to post is our own estimate, from the hourly view gains we record; it says so, and says when there is too little data. YouTube's APIs don't give "when your viewers are online".
- [x] Check which routes need a wider Google permission (private and scheduled videos, own captions). Build what works without it. Write the exact owner steps for the rest under "Waiting for the owner" in the handoff; those parts of the page explain what is missing.
- [x] A missing or ended Google connection shows a reconnect line, never empty numbers.
- [x] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## Built

2026-12-23, branch `own-data-03-my-channel`. Database migration 009 (`video_looks`).

| Route | What it gives | Source |
|---|---|---|
| `/api/my-channel/analytics`, `/traffic` | as built in own-data 02 | Analytics API |
| `/api/my-channel/video-numbers?days=` | each video's views, engaged views, watch time, average view, subscribers, likes, comments, shares; 200 videos at most; `missing` says why a title isn't there | Analytics API |
| `/api/my-channel/curve?video=` | audience retention over the video's whole life; says why when YouTube has none | Analytics API |
| `/api/my-channel/videos?pageToken=` | public videos, 50 a page, 2 units; `missing` says which videos are not there | Data API key |
| `/api/my-channel/comments?video=&order=&pageToken=` | public comments, 100 a page, 1 unit, with the first 5 replies of each. By relevance only for one video (YouTube's rule) | Data API key |
| `/api/videos/:id/changes` | title and thumbnail changes of any video we follow, with before, after and the change in views per hour | our own checks, 30 days |
| `/api/my-channel/audience?timezone=Asia/Manila` | best hour to post and how busy each hour is | our own estimate |
| `/api/videos/:id/transcript` | no captions yet: `missing` says which permission they need | - |

- **Thumbnails:** YouTube keeps a video's thumbnail at one address, so each view check asks whether the picture changed (its ETag) and stores the small picture (about 12 KB) when it did. This costs no YouTube units. The first look at a video is the start, not a change, so history begins the day this went live. A/B tests can't be seen.
- **Best hour and the effect of a change** are our own estimates; the rules and limits are in `docs/calibration.md`. With too little data, or when no hour stands out, the answer says so instead of naming an hour. Hours only: days of the week come with your-channel 08.
- **Wider permission:** private, unlisted and scheduled videos and own captions need Google's `youtube.force-ssl` permission. your-channel 01 asks for it; Channel Settings says what is missing until then.
- **Thumbnail click rate** is not in YouTube's Analytics reports for a single request (checked 2026-12-23), so it is not in `/video-numbers`.
- **Not checked with real Google data:** `/video-numbers` and `/curve` (the saved Google sign-in is only on the live site). They follow Google's documentation and are tested with stand-in answers. Checked with real YouTube data in a local app: videos, comments, titles, thumbnails, a thumbnail change, and the error answers.
