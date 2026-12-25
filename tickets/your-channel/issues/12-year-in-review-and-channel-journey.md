# 12: Year in review and channel journey

**What to build:** Slides for the year: views, watch time, subscribers, best video, best month, uploads; plus a timeline of the channel's firsts.

**Blocked by:** 09 (Milestones).

**Status:** done (2026-12-25)

- [x] All numbers come from YouTube Analytics for the year, not our 30-day store.
- [x] Slides work on a phone; each can be saved as a picture.
- [x] Timeline: first video, first 100 / 1,000 / 10,000 views, best days.
- [x] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ's own data (vidiq-data 09, 2026-12-20)

**Void since DECISIONS #31 (2026-12-22): built with our own data and Google's only. No vidIQ address was contacted.** The old text stays for the record.

vidIQ's web API answers youtubeIQ's server for this page: read it with `webRead` (`server/vidiq.ts`, 0 credits, kept 1 hour) and show vidIQ's content. Where a point above makes the content itself (own ideas, own formulas, "no contest"), vidIQ's version wins (DECISIONS #27); our own version is only for when vidIQ is not connected. Check the page live first.

- Read: `/youtube/analytics?ids=channel==<id>&metrics=...&dimensions=month&sort=month&startDate=&endDate=`. `/creators/wrapped/eligibility` answers 401 "No access".

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- 2026 Wrapped (web report)
- YouTube Journey (web report)

## Built (2026-12-25, merge `22993c8`)

- **Page:** **Year in Review** under More tools (`#/year`, `web/src/Year.tsx`), with the slides and below them the **Channel journey**.
- **Slides:** views, watch time, subscribers, best video, best month, uploads, and one with all of it. They are swiped or turned with the arrows. A slide is a picture of 1080 x 1350 drawn in the browser (`web/src/slide.ts`), so what is on the page is what "Save as picture" saves. Nothing is sent or posted.
- **Numbers:** YouTube Analytics day by day over the channel's whole life, added up for the year; the best video from its report by video for that year. Every slide says from when to when. Uploads are not in YouTube Analytics: they are my videos that are public now, by their day in Manila.
- **Nothing made up:** without the Google connection, or before YouTube has counted a day of the year, there are no number slides but the reason in words. An empty year shows zeros and no best video or best month. When a private, unlisted or deleted video had the most views, the page says so without naming it.
- **Journey:** first public video; first 100, 1,000 and 10,000 views of the channel with their day, "Day not known" or "Not yet" with the count so far (100,000 and 1,000,000 once reached); and up to 3 best days.
- **Years:** a choice as soon as there is more than one. In January the page opens on the year before.
- **Route:** `GET /api/year` (`?year=2026`; `server/year.ts`), normally free: at most 1 YouTube unit every 6 hours, shared with Milestones. The reports are kept for 6 hours and go with the connection. Reading my channel's whole life moved from `server/milestones.ts` to `server/life.ts`, which both pages use.
- **Left out on purpose:** "created with vidIQ" slides (tools used, thumbnails made), a share page with its own link, engaged views.
- **Rules:** DECISIONS #46.
- **Checked:** 617 tests; the page in a browser at 1440 px and phone width with made-up numbers (a young channel, a big one over two years, an empty one, one without the connection), and saving a slide; the route on the Vercel preview with the real YouTube (8 uploads, first video on Dec 4, 2026, 16,521 views).
- **Not checked:** the page on the live site itself, because it needs a sign-in, and the year's numbers from the real Google (stand-in only: no channel is connected on the live site now).
