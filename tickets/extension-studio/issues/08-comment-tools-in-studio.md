# 08: Comment tools in Studio

**What to build:** Filters, labels, subscriber counts, templates, Generate Reply, saved comments and replying to several comments.

**Blocked by:** 01 (Score bar), extension-youtube 11 (Comment tools on YouTube), ai-tools 12 (AI comment tools).

**Status:** ready-for-agent

- [ ] Filter by subscribers, questions, replies, author and words.
- [ ] Labels from comment insights with "Keep".
- [ ] Template or AI draft fills the reply box; I press Reply.
- [ ] Several comments: one list to check, one confirm, sent through the Comments inbox one by one with progress and cost; stops at the first error.
- [ ] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- ST-70 Studio comment filter (studioCommentFilter page-world helper)
- ST-71 Per-comment insight tags + Keep
- ST-72 Commenter subscriber count (Studio)
- ST-73 Comment templates + Generate Reply on comment actions (Studio)
- ST-74 Reply box tools (Generate / Templates / Save / Copy) (Studio)
- ST-75 Bulk reply to selected comments
