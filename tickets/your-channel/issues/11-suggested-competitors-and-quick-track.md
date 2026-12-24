# 11: Suggested competitors and quick track

**What to build:** Suggested competitors from channels that appear in my searches and share my topics, a first-run setup, a link that adds a channel, and Compare with my channel.

**Blocked by:** None (can start immediately).

**Status:** done

- [x] Suggestions: channels seen at least twice in cached searches, not tracked, not dismissed; no extra search.
- [x] Opening the add-competitor link asks to confirm, then tracks; an already tracked channel says so.
- [x] First run with no competitors or topics offers both steps and can be skipped.
- [x] Compare my channel with one competitor: indexed growth % and views side by side.
- [x] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- Add competitor deep link (web report)
- Setup keywords / setup competitors (web report)
- Compare views (web report)
- YT-14 Competitors tool

## Built (2026-12-25, merge `24cbd47`)

- **Suggestions** (Competitors > Track competitor > **Suggested competitors**): channels seen at least twice (two videos, or one video in two searches) in the kept searches of the last 30 days on Keywords, Videos and Shorts, that are not tracked, not dismissed and not mine. Those that share my topics come first. Each card says why: how many videos, in which searches, and which of my topics. "Similar" searches don't count: their words come from one video. No YouTube search is spent; the channels' numbers cost 1 unit, kept 24 hours.
- **Dismiss** with the X on a card, with Undo, and "Bring all back" under the list.
- **A link that adds a channel:** `https://youtube-iq-azure.vercel.app/#/competitors?add=@handle` (also a channel ID or an encoded YouTube address). It shows the channel and asks; only the click on **Track** tracks. A tracked channel, my own channel, a wrong address and a member each get their own sentence.
- **First steps** on the home page (Research > For You), for the owner, while there are no topics or no competitors: both can be filled in there. **Skip** hides it for good.
- **You against one competitor** on Competitors, also in a channel's menu and at `#/competitors?versus=<channel ID>`: growth of views or subscribers in percent from the same first day (line chart, table under it) and the numbers side by side, for 7 or 30 days. Only days counted for both channels are used. What is left out is listed with the reason: days without a count, hidden subscribers, fewer than 10 at the start (no percentage). A note says that YouTube rounds subscribers from 1,000 up.
- **Routes:** `GET /api/channels/suggested` (now with `why` instead of `keywords`, and `dismissed`), `POST` and `DELETE /api/channels/suggested/dismissed`, `GET /api/channels/lookup?input=` (tracks nothing), `GET /api/competitors/pair?with=`, `GET /api/setup`, `POST /api/settings/setup`. Changing ones are for the owner only. No migration: both choices are in the settings table.
- **Rules:** DECISIONS #43. vidIQ's own "setup" and "compare views" addresses only lead to its Feed, so both are our own design.
- **Checked:** 579 tests; all pages in a browser at 1440 px and phone width with made-up channels; on the Vercel preview with the real Postgres: 10 real suggestions with their reasons, no search spent, dismiss and undo, and the look-up of a real channel.
- **Not checked:** the pages on the live site itself, because they need a sign-in, and the comparison with real counts (the preview database follows only Agent Desk). No channel of the owner was tracked, untracked or dismissed on the live site.
- **Limit:** opened while signed out, the add link is lost at the sign-in; open it again afterwards.
