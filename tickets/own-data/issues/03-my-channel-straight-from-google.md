# 03: My channel straight from Google

**What to build:** The server routes behind the owner's channel pages, from YouTube's Analytics and Data APIs.

**Blocked by:** 02.

**Status:** ready-for-agent

- [ ] Analytics, traffic sources, Top Search Terms, per-video numbers and the audience-retention curve come from the Analytics API with the connection that exists today (`yt-analytics.readonly`).
- [ ] Public videos and their comments come from the Data API with the API key.
- [ ] View history and title/thumbnail changes come from our own snapshots, kept 30 days.
- [ ] Best time to post is our own estimate, from the hourly view gains we record; it says so, and says when there is too little data. YouTube's APIs don't give "when your viewers are online".
- [ ] Check which routes need a wider Google permission (private and scheduled videos, own captions). Build what works without it. Write the exact owner steps for the rest under "Waiting for the owner" in the handoff; those parts of the page explain what is missing.
- [ ] A missing or ended Google connection shows a reconnect line, never empty numbers.
- [ ] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.
