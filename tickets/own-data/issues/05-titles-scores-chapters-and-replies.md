# 05: Titles, scores, chapters and replies from our AI

**What to build:** The AI tools that vidIQ answered before: title score, thumbnail score with feedback, title ideas, chapters and comment replies, on the queue of ticket 04.

**Blocked by:** 04.

**Status:** ready-for-agent

- [ ] Title score: fixed rules for what can be counted (length, search phrase, number, clarity) plus the AI's reasons; the same title gives the same rules score every time.
- [ ] Thumbnail score and feedback: the worker gives Claude the picture. Only pictures from YouTube's own picture addresses are fetched.
- [ ] Title ideas (5 to 10, under 70 characters) use the owner's best titles and the topic's outlier titles.
- [ ] Chapters need a transcript; without one the tool says so.
- [ ] Comment replies are drafts. Nothing is ever posted.
- [ ] Every answer is labelled as youtubeIQ's own. No tool makes pictures.
- [ ] Checked on 10 real videos of the owner's channel; the results are noted here.
- [ ] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.
