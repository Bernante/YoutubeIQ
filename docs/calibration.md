# Calibration against vidIQ's real numbers (2026-12-17)

How our scores were fitted to numbers vidIQ showed us (REA captures of 2026-12-14/15 and `docs/keywords-rea.md`). vidIQ's formulas run on its servers, so these rules are found by testing, not read from its code.

## Outlier score: found

**Views / median views of the channel's 10 videos of the same kind (Shorts, or longer videos) ending with the video itself.**

Tested on 252 captured scores from about 220 channels, with the channels' public upload lists from the YouTube API:

| Rule | Typical error | Within 2% | Within 10% |
|---|---|---|---|
| Our old rule: median of the 30 newest | 62% | 3% | 13% |
| Median of the 10 videos before it | 12% | 28% | 46% |
| **Latest 10 including itself** | **1.4%** | **56%** | **77%** |
| Latest 9 / latest 11 including itself | 11-16% | 11-14% | 40-51% |

It holds the same on two separate halves of the channels. The badge colour matches on 90% (old rule: 58%). Videos under 3 weeks old match less, because their views grew between vidIQ's capture and our check.

- The video must be compared with the videos **just before it**. With only a channel's newest 50 uploads the typical error is 43%, so the YouTube search reads further back (up to 200 uploads, from YouTube's separate lists of long videos and Shorts).
- Live check in the app ("claude code", Videos and Shorts): 26 results had a captured vidIQ score; 21 are within 10%, typical error 5.6%. The misses are mostly days-old videos.
- Limit: a newly tracked channel starts with its newest 50 uploads, so the oldest few of those are compared with the 10 oldest we have.
- Limit: a search result more than 200 uploads back is compared with the 10 oldest videos read, not the ones just before it.
- Telegram alerts use the same score, so they can come a little more or less often than before.
- Kept ours: likely ads get no score and don't count in the median, and a channel needs 5 videos. Whether vidIQ leaves ads out was not tested.

## Keywords: closer, not found

46 keywords with vidIQ's volume and competition.

| | Before | Now |
|---|---|---|
| Overall score within 10 points of vidIQ | 61% | 89% |
| Overall score, typical error | 7.3 | 4.6 |
| Competition, average error | 12.5 | 8.1 |

- **Rarely searched = volume 0.** YouTube's autocomplete gave fewer than 10 ideas for 5 of the 46 keywords. vidIQ shows 0 searches for all 5, and the rule flags none of the 38 that do get searches. 3 other keywords vidIQ shows as 0 are missed.
- **Volume is otherwise unchanged.** A fitted formula looked better on the first 35 keywords but did worse on 11 unseen ones (9.7 points off against 4.8, leaving out one keyword both got wrong), so it was dropped.
- **Competition** = 33.2 + 1.41 x ln(monthly views of the top 50 results that have every word of the keyword in their title, also inside longer words; matching whole words only was slightly worse, 8.4 against 8.1). The old fit came from 12 keywords and did worse than always guessing the average. The new one is only a little better than the average (8.1 against 9.0), so treat competition as a rough guide.
- **Searches per month can't be derived.** It is vidIQ's own estimate; the page keeps showing demand from views.

## Repeating this

Scripts and the captured vidIQ numbers: `Agent_Desk\Research\vidIQ\rea-2026-12-14\calibration\`. The YouTube data is not kept there (30-day rule, DECISIONS #7); the scripts fetch it again for about 1,300 units (outliers) and 4,600 units (46 keywords).

## Our own estimates on my channel (own-data 03, 2026-12-23)

Neither is compared with an outside number, because there is none to compare with. The limits below are our choice.

**Best hour to post** (`server/best-time.ts`): every view gain between two checks at most 90 minutes apart, divided by what the same video got per hour over the 24 hours around it. 1 = an average hour.

- A video's first day is left out: views fall so fast then that early hours look busy whatever the time is. With views falling as 1 / age from the second day on, a flat audience stays within 10% of 1 at every hour (tested).
- It takes 1,000 views on 3 videos and 3 checks at every hour of the day. Below that: "too little data".
- The best hour starts the busiest 3 hours in a row. They must bring at least 1.25 times an average hour, else: "no hour stands out".

**Effect of a title or thumbnail change** (`vphChange` in `server/video-looks.ts`): views per hour in up to 3 days after the change against up to 3 days before, in percent.

- A video already slowing down is compared with where it was heading: 0.6 of its own decay, never faster than halving every 24 hours.
- The hours of the check that found the change are left out. Whole days only, or the time of day would look like an effect.
- No percentage without a full day of checks on both sides, or with fewer than 100 views before the change.
- It can't tell two changes within 3 days apart, or a change from anything else that happened then.

## Title and thumbnail scores (own-data 05, 2026-12-23)

Both are checklists, not forecasts of views, and every answer says so.

**Title score** (`server/title-score.ts`): length 30, search phrase 25 (left out when none is given), a number 15, clarity 30. The points are our choice, because the data gives little to go on. On the 777 scored videos of the 12 channels we follow, share that got at least twice the usual views:

| | Long videos (369) | Shorts (408) |
|---|---|---|
| With a number / without | 19% / 16% | 24% / 13% |
| 21 to 60 characters / 61 or more | 16-20% / 19% | 15-18% / 7% |
| One dash, colon or bar / none | 15% / 18% | 11% / 17% |
| One word in capitals / none | 19% / 18% | 23% / 16% |

Emoji, hashtags and several capital words were too rare to measure (under 10 videos each); they cost points because they make a title harder to read.

**Thumbnail score** (`THUMBNAIL_RULES` in `server/ai-tools.ts`): Claude rates text, subject, contrast, curiosity and fit from 0 to 20; our sum is the score. Asked twice about the same 10 thumbnails, the two scores were 0 to 3 points apart. It does not follow views: the channel's one hit (14 times its usual views) got 66, the others 57 to 72. Whether it picks the better thumbnail more often than chance is thumbnails-video 01's test.

## Channel audit (your-channel 06, 2026-12-24)

`server/channel-audit.ts`. A checklist, not a forecast: the weights (20, 20, 25, 20, 15) and limits are our choice. Two scales were set with the public numbers of the 20 channels in `docs/competitors.md`, read from YouTube's API on 2026-12-24 (3 units each):

| | Lowest | Middle | Highest | All points from |
|---|---|---|---|---|
| Likes and comments per 100 views, 10 newest videos | 0.9 | 1.7 | 3.7 | 3 |
| Median views of 10 videos of at least 7 days old, per 100 subscribers | 0.6 | 4.6 | 92 | 10 |

So a usual channel of this kind gets about half the points on both. A category without enough data gets no points and is left out of the 100: under 28 days since the first video, 100 views, 100 subscribers or 3 videos of 7 days old. Under 3 of 5 categories there is no score. A percentage of change needs 10 before. Low retention is under 0.75 of the median of my own videos of the same kind (3 with 50 views in 28 days): Google gives no outside number to compare with.

## Best time to post (your-channel 08, 2026-12-25)

`server/posting-times.ts`. Every video gets "times the usual views": mine by the views at 48 hours against the middle one of my measured videos of the same kind (at least 5), other channels' by the outlier score (views so far against the 10 latest videos of the kind at that time), 7 days to 12 months old. A block of the map shows the middle video.

Tried on the public numbers of the 20 channels in `docs/competitors.md`, read on 2026-12-25 (60 units): 999 videos, 819 usable. "By chance" is the average of 300 maps with the same videos whose results were shuffled within each channel and kind, so that no time can matter.

| Block | Blocks with 3 videos | At least 1.25 times usual | The same by chance | Peaks by our rule | The same by chance |
|---|---|---|---|---|---|
| 1 hour | 99 of 168 | 19 | 21.6 | 0 | 0.0 |
| 3 hours | 51 of 56 | 5 | 7.6 | 0 | 0.0 |

- **So the time of posting had no effect we can see** on these channels. A map that marks everything above 1.25 would have shown 5 "best times" that are pure luck.
- **Peak** = at least 3 videos, a middle one of at least 1.25 times the usual views, and so many videos above their usual that chance does it with at most 5%, for the whole map together (sign test, times the number of blocks judged). With 51 blocks judged it takes 10 of 10 videos, or 18 of 20; with 2 blocks 6 of 6.
- **Score of a time**: 50 x times the usual views, 100 at most. It is a description, not a forecast.
- The views at 48 hours lie on a straight line between two checks at most 12 hours apart; without those the video is not counted.
- **Days of the week** come from YouTube Analytics (Pacific days): each day against the others of its own week, then the middle of the last 12 whole weeks. Weeks under 70 views don't count, and it takes 4.

## View prediction of an idea (ai-tools 06, 2026-12-27)

`predict` in `server/idea-rules.ts`: the middle outlier score of the videos an idea is made from and of every counted video of the same kind that shares at least two main words with its title. Very high from 3 times (5 videos or more), High from 2 (2 or more), Medium from 1, else Low.

Tried on the videos we count on the live site (read only, at least 3 days old): each was treated as an idea and judged by the others, for each connected channel with the channels it follows.

| Rule says | Videos | Middle score they really got | Got twice the usual views or more |
|---|---|---|---|
| Very high | 2 | 1.57 | none |
| High | 24 | 1.13 | 17% |
| Medium | 411 | 1.07 | 20% |
| Low | 256 | 0.93 | 14% |
| No prediction | 102 | 0.94 | 13% |

- **So it is a weak sign,** and the page says so. Low and Medium differ a little; High and Very high are too rare to judge.
- Sharing one word instead of two, or leaving out words that stand in more than 5%, 10% or 20% of the titles, was no better.
- One video gives Medium at most, because the videos an idea is made from were picked for having done well.

## Forecast of a video's first 14 days (ai-tools 13, 2026-12-27)

**Not built: it was no better than "my usual views".** The rule was fixed before looking at any result: my usual views (the middle one of my last 10 videos of the same kind that were at least 14 days old) times the middle outlier score of similar videos (`predict` in `server/idea-rules.ts`). For each old video only counts from before it came out were used.

**My own videos: none can be tested.** Of the 31 videos of both connected channels, 9 have a count of ours at day 14, and for none of those were 5 earlier videos already 14 days old and counted when it came out. The channels are too new. YouTube Analytics would add the first 14 days of older videos, but not what similar videos had back then, which we count only since 2026-12-06: at most 2 videos more. So 10 can't be reached, and nothing was stretched to get there.

**The same test on the channels we follow** (12 channels, 64 videos, public counts only):

| | Videos | Usual views: typically off by | Forecast: typically off by | Within half to double: usual / forecast | Forecast closer / further |
|---|---|---|---|---|---|
| All | 64 | 1.74 times | 2.03 times | 56% / 50% | 24 / 30 |
| Shorts | 40 | 1.41 times | 1.70 times | 68% / 60% | 15 / 18 |
| Long | 24 | 2.26 times | 2.34 times | 38% / 33% | 9 / 12 |

- With the similar videos counting half (their square root) it was off by 1.77 times, so no better either.
- It fits what was found for ideas above: similar videos are a weak sign.
- Worth another look when 10 of my own videos have everything known before they came out: a channel with 5 videos older than 14 days, all counted by us, and then 10 more that reach day 14.
