# 16: Channel analysis on first run

**What to build:** After connecting, an analysis of positioning, audience and best formats, which I correct.

**Blocked by:** 06 (Daily Ideas), your-channel 06 (Channel audit).

**Status:** done

- [x] Uses the last 50 videos and analytics; says what each conclusion rests on.
- [x] I can edit every line; ideas and the coach use my version.
- [x] Can be run again later.
- [x] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- Onboarding v2 AI channel analysis (web report)

Added by vidiq-data 12 (was "Skip"):

- [x] **Left out on purpose (DECISIONS #63).** It tells a company where its customers come from. youtubeIQ has one owner and the people the owner invites, and nothing here would use the answer. The entry was: the welcome question at `/survey`, live 2026-12-20: card with "Welcome", "How did you discover vidIQ?", Continue (off until one is picked), "Skip for now", and a list (Facebook / Instagram, AI Tools like ChatGPT, Google Search, TikTok, Online Courses, Friend or Family, vidIQ's YouTube Channel, Other YouTube Channels, more below). Shown to a new member once; nothing is sent to vidIQ.

## Built (2026-12-28, merge `86778f1`)

- **Page:** **Channel Analysis** under More tools (`#/analysis`, `web/src/ChannelAnalysis.tsx`), and a third step in "First steps" on the home page. Three parts: what the channel is about, who it is for, which formats work. Every line has **Change** and **Remove** (with Undo), every part **Add a line**.
- **What a line rests on** stands under it: the videos it names, facts from YouTube Analytics, and for formats our own count (median views of those videos against my usual for the same type).
- **The AI only sorts and words** (`server/analysis-rules.ts`): it names videos and facts by number. A line with fewer than 3 videos, or with a number nobody gave, is left out, and the page says how many were.
- **Too little data:** under 5 public videos no question is asked; a format without 3 settled videos (7 days old or more) or without a usual of its type gets "Too little data to compare"; under 100 views in 90 days the page says it can't tell who watches.
- **First run:** starts by itself when the owner's channel is connected. It costs about 3 YouTube units and one AI question, no search. Until the laptop's AI answers, the page says it is waiting.
- **Again later:** **Run it again** replaces only the AI's own lines. What I changed or wrote stays, and what I corrected or removed is not said again. A text being typed while an answer arrives is kept.
- **Used by:** Daily Ideas (all of my version), the AI Coach (the public part in every chat, the rest through its lookup `channel-analysis`).
- **Private:** lines from YouTube Analytics are answered only by the laptop and go with the Google connection. The numbers behind any line go after 30 days, the words stay.
- **Owner only** (DECISIONS #48): a member doesn't get the page's data, and connecting their channel asks nothing.
- **Routes:** `GET`/`POST /api/ai/analysis`, `POST /api/ai/analysis/lines`, `POST /api/ai/analysis/lines/<id>`. Tables `channel_analyses` and `channel_lines`: migration 036.

## Known limits

- Two starts at the same moment (two browser windows) can ask the AI twice. It costs one extra question, no line is doubled.
- A line about the channel may hold an adjective such as "Filipino" that came from the Analytics facts: only the facts' own words are recognised.

## Checked

- 868 tests, 15 of them new (`test/channel-analysis.test.ts`, `test/accounts.test.ts`), types and build.
- In a browser with a local app, 1211 px and 375 px wide, with 50 real public videos of another channel and made-up Analytics: waiting, the answer, change, remove and undo, a second run while a line was being typed.
- The wording, with a Sonnet subagent's answer to the real question: 13 lines, none left out.
- On the preview with its real database: the empty analysis. On the live site: 200, the new build's files, both tables, and 401 without a sign-in.
- Reviewed against the repo's rules and this ticket; the findings are fixed.
- **Not checked:** answers through `claude` on the laptop (its login is refused, see "Waiting for the owner" in the handoff), the Analytics reports by age, gender, country and subscription from the real Google, and the page on the live site itself, because it needs a sign-in.
