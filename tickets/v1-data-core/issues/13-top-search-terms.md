# 13: Top Search Terms (my channel)

**What to build:** The Top Search Terms sub-tab lists the YouTube searches that brought viewers to my channel, with views and watch time, like vidIQ (`docs/keywords-rea.md`). vidIQ reads this from YouTube Analytics with my channel's sign-in; we do the same.

**Blocked by:** 08 (Keywords page).

**Status:** implemented on branch `ticket-13-top-search-terms` (review done, findings fixed). Built: redirect is `/api/analytics/callback` on localhost only (the Desktop client refuses other addresses, so connect is refused on a public address until the cloud move adds a Web client); the refresh token is stored AES-GCM encrypted with a key from `.env`; the daily job sends one Telegram reconnect reminder 6 days after connecting (DECISIONS #16). The real Google round trip is not tested yet (needs the owner to click Connect).

- [x] One-time "Connect my channel" in settings: Google OAuth with the Desktop client already in `.env`, scope `https://www.googleapis.com/auth/yt-analytics.readonly`, redirect to `http://localhost:4545`. The refresh token is stored in `data/` (never in git, never shown on the page); "Disconnect" deletes it.
- [x] Data: YouTube Analytics `reports.query` with `ids=channel==MINE`, `dimensions=insightTrafficSourceDetail`, `filters=insightTrafficSourceType==YT_SEARCH`, `metrics=views,estimatedMinutesWatched`, `sort=-views`, `maxResults=25`. Free (Analytics API, not the 10,000-unit Data API quota).
- [x] Period chips: 7 days (default, same as vidIQ), 28 days, 90 days. Results cached 6 h.
- [x] Table: keyword, views, watch time (minutes); bookmark to Saved; click a term to search it on For you.
- [x] States: "Connect your channel first" with the button; "No search traffic in this period"; expired or revoked token shows "Reconnect".
- [x] Tests at the seam (fake fetch): rows sorted by views, empty period, token refresh, revoked token, not connected.
