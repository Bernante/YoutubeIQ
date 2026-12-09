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

**Competition: not exact.** Computed on vidIQ's servers from data the reply does not include. On 12 keywords, the strongest link is how old the top results are (younger results mean higher competition, r = -0.74 against log of average age). Views-per-hour of the results is next (r = +0.66). Total views of the results do not matter (r = -0.01). The best simple fit explains about 55 % (mean error about 5 points). It moves in steps of 0.1-0.5, so it is probably a sum of rule points.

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

We can copy the overall and volume formulas exactly. We cannot copy the monthly searches number that feeds volume, because YouTube does not publish it. Competition can be approximated from the top results we already fetch with `search.list` + `videos.list`: their age, views per hour, and how many are under 7 days old.
