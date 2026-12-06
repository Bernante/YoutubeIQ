# 03: Hourly job: uploads, snapshots, VPH (+ Task Scheduler)

**What to build:** A scheduled hourly job picks up new uploads of tracked channels and takes view snapshots on the age-based schedule, so every video has a real views-per-hour (VPH) number. Both scheduled jobs (`hourly` and `daily`) are registered in Windows Task Scheduler by an install script and taken out by a remove script. The Competitors page gains the top-videos list sorted by views or VPH, and a one-click CSV export of a channel's video tags.

**Blocked by:** 02 (Add and track competitor channels).

**Status:** ready-for-agent

- [ ] A CLI command runs a named job (`hourly` or `daily`); a lock stops two runs of the same job overlapping; each run is logged (start, end, units used, errors) and visible through the API.
- [ ] The `daily` entry exists and runs (logged) even though its work lands in ticket 04.
- [ ] An install script registers both jobs in Windows Task Scheduler (hourly every hour; daily once a day, at night), running whether the page is open or not; running it twice does not create duplicates.
- [ ] A remove script deletes both scheduled tasks and leaves the data alone.
- [ ] Install and remove scripts checked by hand on the laptop (not covered by automated tests).
- [ ] The hourly job reads each channel's uploads playlist and stores new videos (title, publish time, duration, tags, thumbnail).
- [ ] Snapshots are due by age: under 7 days hourly, 7-30 days every 6 hours, older once a day; due videos are batched 50 per `videos.list` call.
- [ ] After a gap (laptop off) the next run snapshots only what is due, with no duplicates.
- [ ] VPH = views gained between the two latest snapshots / hours between them; with one snapshot, views / hours since publish.
- [ ] Videos of 3 minutes or less are flagged as Shorts.
- [ ] Top-videos list on Competitors: title, thumbnail, channel, publish date, length, Short/video, views, likes, comments, VPH; sort by views or VPH; link opens the video on YouTube.
- [ ] CSV export of a channel's video tags downloads in one click.
- [ ] Tests at the seam cover: new upload picked up, schedule by age, catch-up after a gap, VPH both ways, Short flag, lock, CSV export.
