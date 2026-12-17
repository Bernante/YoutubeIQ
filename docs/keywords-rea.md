# How vidIQ's keyword scores work (REA, 2026-12-09)

Captured from app.vidiq.com (Free plan, logged in) per `docs/DECISIONS.md` #15. Method: hooked the page's XHR/fetch, ran searches on Research > Keywords, then called the same endpoint for 12 keywords and fitted the numbers.

## Endpoints

| Call | What it returns |
|---|---|
| `GET api.vidiq.com/xwords/hottersearch?q=<kw>&min_related_score=0&group=v5` | Related keywords (each with scores) + `search_stats` of the top 50 YouTube results + `compvol` for the typed keyword |
| `GET api.vidiq.com/xwords/hottersearch?q=<kw>&skip_recs=true&include_daily_volume=true` | Same `compvol` plus 30 days of `daily_volume` (searches per day, day-over-day growth %) |
| `GET api.vidiq.com/xwords/keyword_vph/?keyword=<kw>` | 28 days of `sumViewCount` per day for videos on that keyword (the "views per hour" chart) |

Free plan gets 3 related keywords; the reply says how many were left out (`omitted`).

## Fields per keyword

`estimated_monthly_search` (raw searches/30 d), `volume` (0-100), `competition` (0-100), `overall` (0-100), `related_score`, `query_shares`, `wc_bonus`, `inc_bonus`, `growth_percentage`, `calibrated_total_searches_30d`, `updated_at`.

## Formulas

**Overall: exact** (matches all 15 keywords seen to the last decimal):

```
overall = 0.6 * volume + 0.4 * (100 - competition)
```

Example: "cursor ai" volume 83.84, competition 62.6, so 0.6*83.84 + 0.4*37.4 = 65.26 (vidIQ: 65.264).

**Volume: exact** (natural log of monthly searches, 100 at 5,000,000):

```
volume = min(100, 100 * ln(estimated_monthly_search) / ln(5,000,000))   // 0 when searches = 0
```

Example: 572,871 searches gives 100 * 13.2585 / 15.4249 = 85.95 (vidIQ: 85.954).

**Competition: not exact** (2026-12-17: the fit below did not hold on more keywords; see `docs/calibration.md`). Computed on vidIQ's servers from data the reply does not include. On 12 keywords, the strongest link is how old the top results are (younger results mean higher competition, r = -0.74 against log of average age). Views-per-hour of the results is next (r = +0.66). Total views of the results do not matter (r = -0.01). The best simple fit explains about 55 % (mean error about 5 points). It moves in steps of 0.1-0.5, so it is probably a sum of rule points.

**Monthly searches:** vidIQ's own estimate, from data YouTube gives nobody else (not in the Data API). This is the one input we cannot copy.

**Related score:** `query_shares[<typed keyword>]` plus bonuses (`wc_bonus` for word count, `inc_bonus` for rising searches). Only ranks the related list; it does not feed `overall`.

## Sample (2026-12-09)

| Keyword | Monthly searches | Volume | Competition | Overall |
|---|---|---|---|---|
| claude code | 41,346,284 | 100 | 63.8 | 74.48 |
| ai agents | 4,663,787 | 99.55 | 72 | 70.93 |
| n8n tutorial | 761,708 | 87.80 | 49.5 | 72.88 |
| how to bake sourdough | 0 | 0 | 44 | 22.40 |
| minecraft | 129,723,176 | 100 | 68 | 72.80 |
| fortnite | 54,634,904 | 100 | 66 | 73.60 |
| python tutorial | 572,871 | 85.95 | 47.5 | 72.57 |
| claude skills | 11,386,227 | 100 | 48.8 | 80.48 |
| cursor ai | 413,440 | 83.84 | 62.6 | 65.26 |
| lofi music | 3,984,241 | 98.53 | 56 | 76.72 |
| vidiq | 14,310,732 | 100 | 61 | 75.60 |
| obsidian notes | 126,330 | 76.15 | 46.4 | 67.13 |

## What this means for ticket 08

We can copy the overall and volume formulas exactly. We cannot copy the monthly searches number that feeds volume, because YouTube does not publish it. Competition can be approximated from the top results we already fetch with `search.list` + `videos.list`: their age, views per hour, and how many are under 7 days old. (Replaced 2026-12-17 by the fit in `docs/calibration.md`.)

# Keywords sub-tabs: For you, Top Search Terms, Rising (REA, 2026-12-09)

Captured from app.vidiq.com (Free plan) in a separate debug Chrome (port 9333, own profile, user signed in). REA attached to the page (`list_browser_targets`, `analyze_web_bundle`, `inspect_web_page`); REA's `capture_browser_scenario` failed without a reason, so the replies were saved with a small CDP script (`Network.getResponseBody`) while it clicked each sub-tab.

## For you

Two calls on page load:

| Call | Reply |
|---|---|
| `GET api.vidiq.com/pyapi/onboarding/topics?channel_id=<my channel>` | `{"detected_topics": ["🔐 Crypto Security", "🧩 Prompt Engineering", "💻 PC AI", "📈 Tech Business", "🤖 AI History"]}`: 5 topics vidIQ detected from my channel |
| `GET api.vidiq.com/creators/channel/<id>/topics-prefs` | `{"categories": [], "keywords": []}`: my own picks (the "Manage" button); empty, so detected topics are used |
| `GET api.vidiq.com/xwords/hottersearch?q=<topic 1>&q=<topic 2>...&min_related_score=1&group=v5` | One call, all 5 topics as repeated `q`. Returns related keywords with the usual fields (volume, competition, overall, estimated_monthly_search, growth_percentage) and `query_shares` saying which topic each came from. Free plan: 3 keywords, `omitted: 120` |

Rows shown sorted by search volume, high to low (prompt engineering 1,153,624; local ai pc 232,935; viral robot video <750). Overall, volume and competition use the same formulas as above.

## Top Search Terms

`GET api.vidiq.com/youtube/channels/top-search-terms?yt_channel_id=<id>&start=<today-7d>&end=<today>` returns `{"columns": ["search", "views", "watch time"], "data": [["how to make ads with claude", 1, 0]], "cached": true}`.

This is YouTube Analytics data for my own channel (vidIQ has my channel's OAuth): YouTube-search terms that brought views, last 7 days, with views and watch time. Same as YouTube Analytics API `reports.query` with `dimensions=insightTrafficSourceDetail`, `filters=insightTrafficSourceType==YT_SEARCH`, `metrics=views,estimatedMinutesWatched`, `sort=-views`. Nothing vidIQ-only here.

## Rising

| Call | Reply |
|---|---|
| `GET api.vidiq.com/xwords/topics/?period=month&limit=10` | Topic dropdown: top 10 topics by `video_count` this month, each with its languages |
| `GET api.vidiq.com/xwords/keyword_trends/?period=month&limit=300&topic=All&language=en` | Rising keywords, each with `competition`, `volume`, `overall`, `estimated_monthly_search`, `period_volume`, `period_estimated_search`, `period_percent_change`, `language`, `search_result_languages`. Free plan: 3 rows |

Volume growth shown on the page = `period_percent_change * 100`, rounded to 2 significant figures: sansad tv live 805.0067 shows "81,000%", jensen huang hearing 398.2 shows "40,000%", voltron trailer 361.6 shows "36,000%". So the field is already a percent and the page multiplies it by 100 again; the real growth is about 805 %, 398 %, 362 %.

All of Rising comes from vidIQ's own monthly search estimates across all of YouTube (the period dropdown is month; topic and language are filters on that list). YouTube gives this data to nobody else, so we can only build a version from our own measurements.

## What we can copy

| Sub-tab | Copy | Ticket |
|---|---|---|
| For you | Same flow: channel topics (Claude reads my video titles) or my own picks, then keyword ideas per topic, scored with ticket 08's formulas, sorted by Demand | 12 |
| Top Search Terms | Exact, from the YouTube Analytics API (needs a one-time channel sign-in) | 13 |
| Rising | Not the data. Our version: snapshot the views of each tracked keyword's top 10 videos daily and rank by 7-day growth (30-day storage rule rules out a monthly view). Growth shown as the real percent, not x100 | 14 |
