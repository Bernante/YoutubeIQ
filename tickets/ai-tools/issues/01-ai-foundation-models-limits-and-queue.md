# 01: AI foundation: models, limits and queue

**What to build:** One module every AI tool uses: large and small model, streaming, structured answers, a daily use counter and a retry queue.

**Blocked by:** None (can start immediately).

**Status:** ready-for-agent

- [ ] The large model is chosen from Groq's current list and written in DECISIONS #9.
- [ ] Daily use is shown like the YouTube quota; a tool refuses politely when the limit is reached.
- [ ] A limit or outage queues scheduled work, retries hourly, and sends one Telegram message.
- [ ] Text from videos, comments and web pages is treated as data; a test includes a comment that tries to give orders.
- [ ] An answer that does not fit the expected shape is retried once, then reported, never shown half.
- [ ] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:


