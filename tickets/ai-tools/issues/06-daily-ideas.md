# 06: Daily Ideas

**What to build:** Daily Ideas page: New today / Saved / Dismissed, ideas with a view prediction, and customised ideas for a niche I type.

**Blocked by:** 01 (AI foundation).

**Status:** done (2026-12-27)

- [x] The nightly job writes 10 ideas from my topics, outliers, keywords and past videos; each shows why and its sources.
- [x] View prediction Very high / High / Medium / Low from similar outliers' scores; the rule is explained.
- [x] Save, dismiss, "more like this"; dismissed ideas steer later ones.
- [x] I can type my own idea and get title directions for it.
- [x] An idea goes to the Title Generator or Script Writer with one click.
- [x] Too few good sources: fewer ideas, not made-up ones.
- [x] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ's own data (vidiq-data 09, 2026-12-20): void by DECISIONS #31

vidIQ's web API answers youtubeIQ's server for this page: read it with `webRead` (`server/vidiq.ts`, 0 credits, kept 1 hour) and show vidIQ's content. Where a point above makes the content itself (own ideas, own formulas, "no contest"), vidIQ's version wins (DECISIONS #27); our own version is only for when vidIQ is not connected. Check the page live first.

- Read: `/creators/ideas/<channel>/recommended_v2` (Free: 3 ideas, `hidden_count` 47, `new_ideas_at`), `/favourites?from=0&to=51&order_by=created_at&order=desc`, `/dismissed?from=0&to=51`, `/pyapi/daily_ideas/?channel_id=`, `/features/custom-ideas-configuration/quota`. Save and dismiss are POST / DELETE on the same addresses plus the idea's id: not tried.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- Daily Video Ideas (web report)
- Idea validation (web report)
- Daily ideas language and custom ideas config (web report)
- YT-55 Daily Ideas

## Built (2026-12-27, merge `2437be6`)

- **Page:** More tools > **Daily Ideas** (`#/ideas`, `web/src/DailyIdeas.tsx`), only for the owner, because it uses the owner's Claude plan. New today / Saved / Dismissed. An idea has a title, what the video shows, why, its sources with links, Long-form or Shorts, and a view prediction. Ideas of earlier nights I haven't decided about are folded in below; they go after 30 days.
- **At night:** the daily job puts one question in the queue for each channel of the owner (`nightly` in `server/ideas.ts`), without a search: 2 or 3 units for my own titles. None while one waits, one a day (Manila), none when no AI ever ran here. A question that fails is a new try the next night, never an error of the job or a Telegram message. "Get today's ideas now" asks by hand.
- **Sources** (`ideas` in `server/ai-tools.ts`): at most 20 videos of the channels I follow with at least twice the usual views (3 a channel), my 5 best videos, 10 keywords by demand, my topics. As many ideas as good sources, 10 at most; without any it says what to do instead of asking.
- **Checked by our code** (`ideasFrom` in `server/idea-rules.ts`): an idea names sources by number, and one without a real source is dropped; so are copies of somebody's title, repeats of my videos and of every earlier, saved or dismissed idea, and titles with money, percentages or "times" that nothing of mine says.
- **View prediction:** our fixed rule, `predict` in the same file: the middle outlier score of the videos the idea is made from and all counted videos that share two main words with it. Very high / High / Medium / Low, or none without a similar video. The page explains it and says how weak it is: `docs/calibration.md`.
- **My own idea or niche:** up to 6 directions, 1 search (free again for 24 hours). **More like this:** up to 6, no search. Both appear above today's ideas.
- **Get titles / Write a script** open those pages with the idea filled in (`ideaLink` in `web/src/route.ts`); nothing is asked by opening. The Script Writer says that the AI wrote the idea, because it counts an idea as my facts.
- **Kept:** saved and dismissed ideas for good; after 30 days titles and scores of videos are taken out of them, only the video's ID stays.
- **Routes:** `POST /api/ai/ideas` with `{}`, `{ own, type }` or `{ like }`; `GET /api/ai/ideas?state=new|saved|dismissed&show=50`; `POST /api/ai/ideas/<id>` with `{ state }`. Tables: migration 027. Rules: DECISIONS #53.
- **Checked:** 718 tests, also over the network driver of the live database; the route on the Vercel preview; the page at 1440 px and phone width with a local app on real data of 7 followed channels (test rows deleted again). Two questions exactly as the app makes them were answered by a Claude Sonnet helper: 10 daily ideas (one near-copy dropped by our code) and 6 directions for "AI agents for teachers". All had the right form and only real sources.
- **Not checked:** answers through `claude` on the laptop (its plan is refused; the first live nightly run on 2026-12-27 was ok and asked one question for each of the two channels, both failed for that reason), and the page on the live site itself, because it needs a sign-in.
- **Left out:** a Feed card (a new one every day is against "few, not many" of #44) and a language setting (ideas come in the language of my own titles, or of what I type).
