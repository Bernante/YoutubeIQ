# 05: Script Writer

**What to build:** Idea, Long-form / Shorts, length, tone, reference video; result in an editor with revisions.

**Blocked by:** 01 (AI foundation).

**Status:** done (2026-12-26)

- [x] Follows SCRIPT_GUIDE.md and adds ElevenLabs break tags in the voice version, with the seconds they add.
- [x] Select a part and: shorter, stronger hook, change tone, add a keyword.
- [x] Every change is a revision that can be compared and restored.
- [x] Saved style profiles: name, tone, examples.
- [x] Claims that are not in the given sources are marked "check this".
- [x] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ's own data (vidiq-data 09, 2026-12-20)

**Void since DECISIONS #31:** nothing is read from vidIQ, and there are no credits or models to pick.

vidIQ's web API answers youtubeIQ's server for this page: read it with `webRead` (`server/vidiq.ts`, 0 credits, kept 1 hour) and show vidIQ's content. Where a point above makes the content itself (own ideas, own formulas, "no contest"), vidIQ's version wins (DECISIONS #27); our own version is only for when vidIQ is not connected. Check the page live first.

- Read: `/pyapi/script_generator/scripts?limit=15&script_type=long`, `/pyapi/script_writer/models` (6 models, credits x1 to x3). Making a script is a POST that costs credits (about 1 per minute of script): not tried, ask the user before the first one.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- Script Writer (web report)

## Built (2026-12-26, merge `e84b8de`)

- **Page:** More tools > **Script Writer** (`#/script-writer`, `web/src/ScriptWriter.tsx`), only for the owner, because it uses the owner's Claude plan. Idea, "What you know is true about it", Long-form (3 to 15 minutes) or Shorts (30 seconds to 3 minutes), tone, style, reference video. No YouTube search, at most a few units; 251 more when the reference is my own video, for its captions.
- **Editor** (`#/script-writer?script=<id>`): the script as text with `## part` headings. Select a part: Shorter, Stronger hook, Change tone, Add a keyword. Old and new stand next to each other, with their seconds; nothing changes before "Use the new one". One change is open at a time.
- **Versions:** every save, used change and put-back is a version. Compare shows what went and what came, sentence by sentence; Put back makes a new version, so nothing is ever lost. My unsaved edits are saved as a version of their own first. Two windows can't overwrite each other.
- **Styles:** name, tone and rules, examples, for each channel. The rules of `SCRIPT_GUIDE.md` that are Agent Desk's own are a style to start from ("Start from the Agent Desk style"), in short words of our own: it applies only after a click and "Save the style", and only to scripts it is picked for. The AI's fixed instructions hold a general build, which a style overrules.
- **"Check this":** the AI names for each claim the words in my idea or notes that say it; our code looks them up (`server/script-text.ts`). Marked are: a claim without such words, words that aren't there or have nothing to do with the sentence, and every number that isn't in my notes. The page lists them with "Show" and "It's right".
- **Reference video:** the AI gets title, description, length, and its transcript when I paste it (YouTube gives captions only for my own videos). A sentence with 8 words in a row from it is left out by our code. Its words stay only in the question, which goes after 30 days, and so does its title.
- **Voice version:** `<break time="0.3s" />` between lines of a list, 0.6 between paragraphs, 1.0 at `[pause]` (a result or catch), 0.8 before the closing paragraph; own break tags stay and count. Always shown: length against the length asked for, words, number of tags, seconds they add. Copy, or save as a text file.
- **Routes:** `POST /api/ai/script`, `POST /api/ai/script-change`; `GET /api/ai/scripts?show=50`, `GET|DELETE /api/ai/scripts/<id>`, `POST /api/ai/scripts/<id>/versions` with `{ seen, text, how, detail }`, `GET /api/ai/scripts/<id>/versions/<n>`, `DELETE /api/ai/scripts/<id>/change`; `GET|POST /api/ai/styles`, `POST|DELETE /api/ai/styles/<id>`. Tables: migration 026. Rules: DECISIONS #52.
- **Checked:** 708 tests, also over the network driver of the live database; the routes on the Vercel preview (its test rows are deleted again); the page at 1440 px and phone width with a local app. Seven questions exactly as the app makes them were answered by a Claude Sonnet helper: a Short in the Agent Desk style (62 of 60 seconds), 8 minutes with a reference (490 of 480), a story without notes (60 of 60, all 9 claims marked), and the four changes. All had the right form, and no sentence of the reference was used.
- **Not checked:** answers through `claude` on the laptop (its plan is refused), so also not how long it takes for 15 minutes of script (an 8-minute one is about 8,000 characters of answer; the limit is 3 minutes); and the page on the live site itself, because it needs a sign-in.
- **Known limits:** a claim without a number that the AI doesn't name is not marked, and the page says so. A mark can also be one too many, for a true sentence in other words. Numbers written as words are only known in English. The length goes by 168 words a minute, measured on Agent Desk's voice. The transcript is not kept for "Use this idea again".
