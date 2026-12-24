# 06: Channel audit

**What to build:** Channel Score with a category breakdown (upload consistency, SEO, engagement rate, views per subscriber, posting recency), quick wins, and the last 28 days against the 28 before.

**Blocked by:** 02 (Optimize: list of my videos).

**Status:** done (2026-12-24)

- [x] Each category shows its score, the rule behind it and the number it came from.
- [x] Last 28 days vs the 28 before: views, watch time, subscribers gained and lost, retention, traffic sources, top search terms, end screen and card clicks. (End screens: views that came from them, see "Built". Google's reports have no end screen clicks.)
- [x] Items to improve (few tags, no chapters, short description, low retention) link to the video's drawer.
- [x] Works for any public channel with the public categories only, and says what is missing.
- [x] Too little data says so instead of showing 0.
- [x] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- Video audit (web report)
- YT-16 Channel Audit
- ST-59 Channel Audit button on dashboard

## Built

2026-12-24, branch `your-channel-06-channel-audit`, live with merge `98526bb`. No database migration.

- **Opening:** More tools > Channel Audit (`#/audit`). `?channel=<handle, link or ID>` checks another channel, `?video=<id>` opens that video's drawer over the page (`auditLink` in `web/src/route.ts`). Page: `web/src/ChannelAudit.tsx`; scores, rules and reports: `server/channel-audit.ts`.
- **Score:** five categories with fixed rules: upload consistency (20), SEO (20), engagement rate (25), views per subscriber (20), posting recency (15). Each shows its points, the number they came from and its rule. A category with too little data says what is missing and is left out of the 100; with fewer than 3 of 5 there is no score. Where the scales come from: `docs/calibration.md`.
- **Quick wins:** the SEO checks the 10 newest videos fail, and publishing again, each with the points it brings.
- **Videos to improve:** of the 50 newest public videos, the ones with a title outside 20 to 60 characters, a short description, few tags, no chapters (only longer than 3 minutes) or low retention (under 0.75 of the usual for my videos of the same kind). Mine open the drawer, others open YouTube. A change published from the drawer shows at once.
- **28 days against the 28 before** (my channel): views, watch time, subscribers gained and lost, retention, traffic sources, top search terms, cards. A percentage needs at least 10 before. One report that fails doesn't take the others along.
- **End screen clicks can't be had:** Google's YouTube Analytics reports have no such number (checked in its documentation on 2026-12-24). The page says so and shows the views that came from an end screen instead. Clicks exist only in Google's bulk files (Reporting API, `channel_end_screens_a2`), which need a daily download job. Not built.
- **Any public channel:** the same five categories; the page names what YouTube shows only to a channel's owner.
- **Routes and cost:** `GET /api/audit?channel=` and `POST /api/audit/refresh`, for members too. 3 units, then free for 24 hours. My Analytics numbers are kept 24 hours and go with "Remove connection".
- **Not built here:** the button on YouTube Studio's dashboard (ST-59) needs the Chrome extension: moved to extension-studio 07. The new title that vidIQ's "Video audit" suggests is ai-tools 02.
- **Tests:** `test/channel-audit.test.ts` (23), one more in `test/route.test.ts`. 516 pass.

**Checked with the real YouTube** (on the Vercel preview): Agent Desk gets 68, from 3 of 5 categories: 24 of 26 SEO checks, 1.4% engagement, last video 11 days ago; its rhythm (20 days old) and views per subscriber (19 subscribers) can't be judged yet. Another channel, @nateherk, gets 70 from all five.

**Not checked:** the 28-day part with the real Google (tested with a stand-in; card numbers were never asked from the real one before), and the page on the live site itself, because it needs a sign-in. The preview has no Google connection.
