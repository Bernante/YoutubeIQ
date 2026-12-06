# 06: Trend alerts + quota warning on Telegram

**What to build:** After each hourly run I get a Telegram message for each tracked video that breaks out (3x its channel median and at least 1,000 views), at most 5 per day, strongest first, never twice for the same video. I also get one Telegram warning per day when quota use passes the warning level (8,000 units by default).

**Blocked by:** 05 (Outliers page).

**Status:** ready-for-agent

- [ ] Alert candidates: score >= 3.0 and views >= 1,000, not alerted before.
- [ ] Max 5 alerts per Pacific-time day, highest score first; leftovers are dropped, not sent the next day.
- [ ] Each alert has title, channel, views, VPH, score and a YouTube link.
- [ ] A video is alerted at most once ever.
- [ ] Quota warning sent once per day when today's units pass the configured level (default 8,000).
- [ ] A failed Telegram send is logged in the job run and does not stop the job.
- [ ] Tests at the seam cover: thresholds, daily cap, ordering, no repeats, leftovers dropped, warning once per day, failed send.
