# 01: Connect my channel for reading and publishing

**What to build:** Channel Settings page with the YouTube connection: connected channel, what it may do, Re-authenticate, Remove. Adds the permission to read private videos and edit video details.

**Blocked by:** vercel-supabase 11 (Connect my channel online).

**Status:** done (2026-12-23)

- [x] Settings page shows the channel, its permissions and when the connection runs out (7 days while the Google app is in testing).
- [x] Reading works without the publish permission; pages that publish say which permission is missing.
- [x] The Google setup steps are written out click by click.
- [x] Only the owner can connect, remove or publish; members can view.
- [x] Removing the connection deletes the stored token and private video data.
- [x] With the wider permission (`youtube.force-ssl`), `/api/my-channel/videos` adds private, unlisted and scheduled videos, and `/api/videos/:id/transcript` gives own captions as timed lines (`captions.download`, 200 units; reader of timed lines: `git show 877be19:server/vidiq-my-channel.ts`, `timedLines`). Their `missing` texts and the note in Channel Settings go (left open by own-data 03).
- [x] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- Channel settings (web report)

## Built

2026-12-23, branch `your-channel-01-connect-for-publishing`, live with merge `dc2b890`. Database migrations 014 (`analytics_connection.scopes`) and 015 (`ai_jobs.private`).

- **Permissions:** connecting asks Google for `yt-analytics.readonly` and `youtube.force-ssl`. Google shows a box for each, so the app stores what was really ticked. Without the second box everything that worked before still works; without the first one nothing is saved and the old connection stays. The connection from before this ticket counts as Analytics only.
- **Which channel:** with the wider permission the app asks YouTube which channel was picked. Another one than Agent Desk is refused, and the page names it. If YouTube can't answer at that moment, the connection is kept unchecked. An Analytics-only connection can't be checked this way.
- **Channel Settings:** the channel, four lines that say Allowed or Not allowed yet, the day and hour the 7 days end, and the click-by-click steps while a permission is missing.
- **For pages that publish (03, 04, 13):** `GET /api/analytics/connection` gives `missing`: null when youtubeIQ may change videos, else the sentence to show. On the server `analytics.missing()` gives the same (also when nothing is connected), and `myYoutube` in `server/app.ts` is the YouTube client that asks as the owner. No page publishes yet. A route that publishes must be added to `OWNER_ONLY` in `server/app.ts`.
- **`/api/my-channel/videos`:** each video has `visibility` (public, unlisted, private, scheduled) and `publishAt`. Still 2 units a page.
- **`/api/videos/:id/transcript`:** `{ title, durationSec, language, lines, missing: null }`, or `lines: null` with `missing` or `notice`. Costs 251 units (1 + 50 + 200), then free for a day. It takes the captions in the spoken language: written ones first, then YouTube's automatic ones, then any other. Two first requests at the same moment both pay.
- **Chapters:** `POST /api/ai/chapters` with only `video` reads the captions of my own video. Such a job is private: only the laptop's Claude answers it, never Groq.
- **Remove connection** deletes the saved sign-in, the captions and the private AI jobs in one step, then asks Google to end the access. Pasted transcripts and all public data stay.
- **Tests:** `test/connect-channel.test.ts`, with a stand-in for Google and YouTube.

**Not checked with the real Google** (needs the owner's consent, see "Waiting for the owner" in `docs/HANDOFF.md`): the consent screen itself, that the uploads list gives private and scheduled videos to the owner's sign-in, and that YouTube lets the owner download its automatic captions. The page on the live site was not looked at signed in; the same build was checked locally at desktop and phone width.
