# 12: AI comment tools

**What to build:** Comment insights (mood, topics, notable commenters, unanswered questions) and Generate Reply drafts.

**Blocked by:** 01 (AI foundation), your-channel 13 (Comments inbox).

**Status:** done

- [x] Insights for one video or the whole channel: mood, topics (questions, requests, corrections, criticism, business, praise, spam), top picks.
- [x] Each label opens the comments behind it; a wrong label can be corrected.
- [x] Generate Reply: 3 drafts in my voice, tone switch, regenerate; I press Reply myself.
- [x] A scan starts only on a click and says how many comments it reads.
- [x] Feed card: Unanswered Comments.
- [x] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- AI comment replies (comment responder) (web report)
- YT-68 Comment insights (watch page)
- ST-69 Comment insights panel (Studio)

## Built (2026-12-27, merge `9fdff4a`)

- **Page:** More tools > Comments > **Insights** (`#/comments?view=insights`, `web/src/CommentInsights.tsx`), for all videos or the one picked at the top. Only for the owner, whose Claude plan reads the comments.
- **A scan** starts only on its button, which says how many comments it reads (the newest 50, 100 or 200). The line under it names the YouTube units. The page can be left meanwhile.
- **The result:** mood, 8 topics, notable commenters, top picks with a reason, and unanswered questions. Each of them opens the comments behind it, in the list of the inbox, with its filters and its Reply.
- **A wrong label** is corrected under the comment. It wins at once and in every later scan, which also gets it as an example.
- **Generate Reply** (the button **Generate reply** in the reply box, `web/src/ReplyDrafts.tsx`): 3 drafts in the way I write, from my last 12 public replies and 5 templates, with 5 tones, and other ones on a click. A draft only fills the box. Posting stays my own click on Reply.
- **A gap instead of a guess:** what only I know stands as `[[what to fill in]]` in a draft. The page and the server refuse to post a reply with a gap in it.
- **Our code checks the AI:** made-up or repeated comments, picks that are spam or answered, and reasons with an unknown number go. Drafts with a link that isn't mine are left out; an unknown website or number is marked.
- **Feed card ("5 comments wait for your answer"):** one at a time, brought up to date by the daily job, comments of 14 days. It opens the inbox with only the unanswered ones, and goes when they are answered.
- **Routes:** `GET|POST /api/ai/comment-scans`, `POST /api/ai/comment-labels`, `GET|POST /api/ai/comment-replies` (now with the comment's `id`, `tone`, `avoid`). Tables: migration 033. Code: `server/comment-insights.ts`, `server/comment-text.ts`. Rules: DECISIONS #59.

## Known limits

- With the laptop off a scan and the drafts wait.
- At most 200 comments in one scan, without the replies under them. Each scan reads all of them anew.
- Hate has no label of its own: it counts as spam.
- Some marked websites are none: any word with a dot in it that isn't in my own texts is marked, but for names of files.

## Checked

- 815 tests, the new ones in `test/comment-insights.test.ts` and `test/comment-insights-text.test.ts`; those of this ticket also over the network driver of the live database.
- The page at 1440 px and phone width, with made-up comments.
- One scan started on the preview with the real public comments of a channel: 14 comments read, the question put, then deleted again.
- The wording, with made-up comments answered by a Sonnet helper, because the laptop's `claude` is refused: the labels made sense, and two instructions hidden in comments were ignored.
- **Not checked:** answers through `claude` on the laptop, a reply posted for real, the Feed card made by the live daily job, and the page on the live site itself (it needs a sign-in).
