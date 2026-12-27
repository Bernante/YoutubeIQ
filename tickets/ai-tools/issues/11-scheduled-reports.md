# 11: Scheduled reports

**What to build:** vidIQ's 8 templates and my own: weekly pulse, breakout creators, competitor uploads, breakout videos, content gaps, hook and format trends, audience questions, YouTube changes.

**Blocked by:** 08 (AI Coach).

**Status:** done

- [x] Create: name, prompt, mode, how often (hourly with a gap, daily, weekdays, weekly, monthly), end date, where to send (Telegram, in the app).
- [x] At most 20 reports, at least 1 hour apart.
- [x] Run now, pause, edit, delete, and a history of results.
- [x] Facts link to their video or channel; "YouTube changes" reads only YouTube's official pages.
- [x] A failed report says so once and runs again next time.
- [x] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- Scheduled (web report)
- Proactive / scheduled jobs (web report)

## Built (2026-12-27, merge `fd8e673`)

- **Page:** More tools > **Scheduled Reports** (`#/reports`, `web/src/Reports.tsx`), only for the owner. 8 templates that fill in the form, or my own: name, what I want to read, up to 5 of 12 sources, how often, time in Manila, last day, Regular or Deep thinking, Telegram or only here.
- **A template is only a filled-in form** (`TEMPLATES` in `server/report-rules.ts`): everything in it can be changed, and nothing starts before Save.
- **One report** (`#/reports?report=<id>`): Run now, Pause / Go on, Edit, Delete, and the results of 30 days.
- **How a run goes:** the hourly job (`runDue` in `server/reports.ts`) starts what is due. Our server reads the sources with the coach's lookups, asks the AI once, and checks the numbers as in the Coach. The answer is taken over when the page opens, every 15 minutes, or in the next hourly run, whichever is first, and then sent.
- **Links:** the AI names the IDs a sentence is about; only those its sources really hold become links, and also every title from the sources that stands in the text.
- **New lookups,** for the Coach too: `new-uploads`, `content-gaps`, `youtube-changes`. The last one (`server/youtube-news.ts`) reads YouTube's policy page, its blog and its channel for creators, nothing else. A page that can't be read is named.
- **Each report knows the last one,** so it tells what is new.
- **Failures:** the first one is sent to Telegram, the next ones only stand in the report, until one works again. The hourly job stays ok.
- **Routes:** `GET|POST /api/ai/reports`, `GET|POST|DELETE /api/ai/reports/<id>`, `POST /api/ai/reports/<id>/run`, `POST /api/ai/reports/<id>/pause` with `{ paused }`. Tables: migration 032. Rules: DECISIONS #58.

## Known limits

- With the laptop off a report waits: it is written when the laptop is on, from what was read at its time.
- A run starts 0 to 15 minutes after its hour, and "every hour" goes by the clock, so two runs can lie a little under an hour apart.
- Hook and format trends sees titles, lengths and numbers only, not the videos.
- YouTube's blog often didn't answer from the laptop's network (2026-12-27). The report then says so.

## Checked

- 793 tests, 19 of them new (`test/reports.test.ts`, `test/route.test.ts`), also over the network driver of the live database.
- The page at 1440 px and phone width, with made-up data.
- One report made, run and deleted on the preview database, with the real pages of YouTube.
- The real question of "YouTube changes" answered by a Sonnet helper, because the laptop's `claude` is refused: every point had its link, and no sentence was left out by our check.
- **Not checked:** answers through `claude` on the laptop, a real Telegram message, a run started by the live hourly job, and the page on the live site itself (it needs a sign-in).
