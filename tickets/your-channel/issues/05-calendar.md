# 05: Calendar

**What to build:** Calendar page with Board (Idea, Draft, Scheduled, Published) and Calendar (month, week, day) views.

**Blocked by:** 04 (Drafts and scheduling).

**Status:** done (2026-12-24)

- [x] Published and scheduled videos come from YouTube; ideas and drafts are ours.
- [x] Dragging an idea or draft to a day sets its planned date. Moving a scheduled YouTube video asks for the publish confirm.
- [x] Status filter, Today button, month picker, Sunday first, times in Asia/Manila.
- [x] On a phone it is a list per day.
- [x] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- Content Calendar (web report)

## Built

2026-12-24, branch `your-channel-05-calendar`, live with merge `98014b3`. Database migration 018 (`drafts.idea`).

- **Opening:** More tools > Calendar (`#/calendar`). `?view=week|day|board` (month without it) and `&day=2026-12-24` are in the address, and `&video=<id>` or `&draft=<id>|new` opens that drawer over the calendar (`calendarLink` in `web/src/route.ts`). Page: `web/src/Calendar.tsx`; its rules, without a browser: `web/src/calendar.ts`.
- **Month** (Sunday first, up to 3 videos a day, then "2 more"), **week** (cards per day), **day** (24 hours) and **board** (Idea, Draft, Scheduled, Published). Arrows, Today, month picker, status filter. On a phone the calendar is a list per day; a month lists only days that have something, and today.
- **From YouTube:** published, unlisted (marked) and scheduled videos, from the kept list of Optimize, so opening the page is normally free. Private videos without a time have no day: the page counts them and links to Optimize. Without the wider Google permission the page says what is missing.
- **Ours:** an idea is a draft with `idea: true` ("New idea", then "Make it a draft"). Uploading its file makes it a draft too. Ideas and drafts without a time wait under "Without a day".
- **Planning:** dragging an idea or draft to a day keeps its time of day, or takes 12:00 when it has none (today: the next full hour). In the day view a drop takes that hour. The past is refused. The clock on a card does the same with a keyboard or on a phone, and can remove the time.
- **Moving a scheduled video:** a drop, or its clock, only opens the confirm window with old and new time and the price (51 units). `POST /api/optimize/videos/:id/schedule` (owner only) with `opened` and `publishAt`; rules in DECISIONS #38. Premieres and live streams can't move here.
- **Manila time everywhere:** the calendar, and since this ticket also the draft and video drawers and the Optimize cards, whatever the computer's clock says.
- **Fixed on the way:** a video scheduled after the list was read stayed "private" in it until the next refresh (your-channel 04). The tests' own server now keeps an idle connection, which ends the ECONNRESET failures on a busy laptop.
- **For other pages:** `toItems` and `onDay` in `web/src/calendar.ts` give what stands on a day; Best time to post (08) can mark planned times there.
- **Not built:** vidIQ's posting goals and its AI hook. The ticket doesn't ask for them.
- **Tests:** `test/calendar.test.ts` (8), `test/calendar-plan.test.ts` (9), one more each in `test/route.test.ts` and `test/drafts.test.ts`. 492 pass. No real video was changed.

**Not checked:** moving a real scheduled video on the real YouTube, which needs the owner's new Google consent and the owner's own click; what an update keeps and clears was read on Google's page (2026-12-24). Nor the page on the live site itself, because it needs a sign-in. The same build was used locally with a stand-in Google at desktop and phone width, dragging included, and its routes on the Vercel preview.
