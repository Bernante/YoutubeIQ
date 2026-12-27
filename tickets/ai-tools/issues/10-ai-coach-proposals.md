# 10: AI Coach proposals

**What to build:** The coach proposes changes (title, description, tags, calendar entries, competitors to track); I accept or reject each.

**Blocked by:** 08 (AI Coach), your-channel 03 (Video details).

**Status:** done

- [x] A proposal shows before, after and cost.
- [x] Accept runs the same publish path with its checks; nothing runs on its own.
- [x] Several proposals can be accepted together after one list.
- [x] A script in a chat opens in the Script Writer.
- [x] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- Proposals, coach handoff, script document (web report)
- IQ assistant thread (updates, tasks, deliverables) (web report)

## Built (2026-12-27, merge `e015286`)

- **Proposals** stand under an answer in New Chat (`web/src/CoachProposals.tsx`): a new title, description or tags for a video of mine, a plan for the Calendar (saved as an idea), or a channel to track. Each card shows what is there now, what comes, why, and what it costs: 51 YouTube units for a video (all its accepted changes go out together), 1 for a channel, nothing for the calendar.
- **Accept** opens the confirm step: a list with old and new of every change, each with a tick box when there are several. Only the click there does it (`POST /api/ai/chats/<id>/proposals` with `turn`, `ids`, `what`: accept, reject or reopen). A video goes through `publish` of `server/video-editor.ts`, as from its own page, with the old version in History.
- **Never over somebody's change:** a field that changed on YouTube since the coach read it is not published, and the card says so. Another field that changed stays as it is there. For descriptions and tags the coach must have read the video in the same answer, and they must still be what it read.
- **Our code checks** (`server/coach-proposals.ts`): YouTube's limits (`problems` in `server/video-text.ts`), the video is mine, no title of somebody else, no amount, percentage or result I never told, the date exists and is ahead, the channel exists and isn't tracked. What fails is left out, and a line under the answer says why. A new description names the links it adds or drops, and says when the chapters are gone.
- **Scripts:** a script the coach writes stands in the chat, with "[check this]" behind claims my own words don't prove. **Open in Script Writer** keeps it there as a first version.
- **Suggested competitors** are a new lookup of the coach, so it knows channels to propose.
- **Proposals go with their answer:** after 30 days, with the Google connection, and with "Answer again". They are never on a shared link.
- Migration `031_coach_proposals.sql`.

## Not built, on purpose

- Moving a plan or a scheduled video: the Calendar does that with one drag.
- Changing the text of a proposal: ask the coach for another one, or open the video.
- Thumbnails, clips and composed videos: no free source.

## Known limits

- A script deleted in the Script Writer can't be opened from its chat a second time; its text still stands there.
- If the server stops in the middle of an accepted calendar entry or script, the card opens again after 2 minutes and says it was interrupted: look first whether it is there already.

## Checked

- 774 tests, 14 of them new (`test/coach-proposals.test.ts`), with the stand-in Google only. No real video was changed.
- The page at 1440 px and phone width, with made-up data: accepting 4 of 5 changes at once, and a script opened in the Script Writer.
- Three real questions with real data of Agent Desk from the preview database (a video's texts and two plans, a script, channels to track), answered by a Sonnet helper because the laptop's `claude` is refused: all fitted the form, passed our checks and read well. The test chats are deleted.
- **Not checked:** answers through `claude` on the laptop, the page on the live site itself (it needs a sign-in), and accepting a change with the real YouTube (it needs the owner's own click).
