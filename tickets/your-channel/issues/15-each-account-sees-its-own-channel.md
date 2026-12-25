# 15: Each signed-in account sees its own channel

**What to build:** The owner on 2026-12-25, after ticket 14: "update also some features that are based on the channel" and "no, follow what account is signed in". So the Google account that is signed in to youtubeIQ decides which channel shows, and every feature about a channel uses that channel's own data. Sign in with the account of Deks Clips: Deks Clips, its competitors, keywords, drafts and numbers. Sign in with the account of Agent Desk: Agent Desk with all of its own.

And: "it depends on what account's channel, not on what you know as accounts and channels". So no channel, account or niche is built in: Agent Desk and Deks Clips are only examples here, and any account that signs in works the same way.

**Blocked by:** None.

**Status:** done

- [x] The channel belongs to the signed-in account (email), not to the whole app. Two accounts signed in at the same time, in two browsers, each see their own channel, also on two server processes.
- [x] Nothing is built in: `AGENT_DESK_HANDLE`, `DEFAULT_NICHE` and other names of one channel no longer decide what anybody sees. A test with made-up accounts and channels proves it.
- [x] Whoever signs in and has no channel yet goes straight on to Google's permission page for that same account, once. After that, signing in shows their channel without any other step. They can cancel and still use the app, with a clear "Connect your channel" instead of another account's channel.
- [x] Several connections at the same time: signing in with, connecting or removing one never touches another's connection or data.
- [x] These are kept per channel: competitors, dismissed suggestions, first steps skipped, For You topics and ideas, saved keywords, niche keywords (Most Viewed), Rising "my niche", drafts and Calendar, Feed cards, Optimize list, Milestones, Year in Review, Audit, Best time to post, live numbers, top search terms, the examples of the AI tools.
- [x] Outliers of followed channels, breakout cards and Telegram alerts use only the competitors of the channel they are for; an alert says which channel it is for.
- [x] A channel that is new here has something to show at once: its videos, first counts and topics are read right after connecting, not at the next hourly or nightly run. Its competitors start empty, with suggestions from its own topics.
- [x] The hourly, 15-minute and daily jobs work for every connected channel, one after the other; one that fails doesn't stop the others. The day's units and searches stay one shared limit.
- [x] What exists now goes to the right channel: competitors, saved keyword, parked topics and parked cards to Agent Desk; the connection and what was made since to Deks Clips. Nothing is lost.
- [x] Tests at the seam cover the points above, among them two accounts side by side.

## Decided

The owner doesn't want to be asked (DECISIONS #32). Record these under the next free number in `docs/DECISIONS.md`; they replace "one channel at a time, for the whole team" in #45 and the shared space in #16.

- **Which account:** the email of the session, however it signed in (Google, password, Claude). The permission page gets `login_hint=<that email>`, so Google offers the same account. A channel picked there under another Google account still counts for the signed-in email: it is the owner's own click.
- **Later sign-ins** need nothing more: the saved connection of that email is used until Google ends it; then the page asks to re-authenticate.
- **Two emails with the same channel** share that channel's data; each has its own link to it.
- **Members** (`ALLOWED_EMAILS`, no owner) work the same way: their own account, their own channel, and they may change what belongs to it. What belongs to the whole app (the list of who may sign in, shared limits) stays with the owner. Nobody can change or upload to a channel of another account.
- **Who may sign in at all** stays the allowlist. Opening it to everybody would let strangers use the shared daily limits, so that is not part of this.
- **No sign-in** (laptop app, branch preview): the channel connected last there; none connected: no channel, with "Connect your channel". `AGENT_DESK_HANDLE` becomes optional and is only read once, to give the old data its channel.
- **Shared by all, because it is public or a limit:** quota and search counts, the cache of public searches, Most Viewed charts, Rising "all keywords", stored videos and counts of followed channels (each counted once, however many channels follow it), jobs, Account Settings.
- **Removing a competitor** takes it from this channel only. Its videos are deleted when no channel follows it any more.

## Where it is now (read on 2026-12-25)

- Ticket 14 put the one channel of the whole app into setting `my_channel` and switches it. The entry points: `own()`, `mine()`, `isMine()`, `setMine()`, `track()` in `server/channels.ts`; `callback` in `server/analytics.ts`; `switchChannel` in `server/app.ts`, `drafts.ts`, `feed.ts`, `for-you.ts`; `parkSettings`, `channelNow`, `unlessSwitched` in `server/settings.ts`; `kept_for` (migration 021: NULL is the channel of now).
- One row only: `analytics_connection` has `CHECK (id = 1)`. Its private cache is `mine:...` in `keyword_cache`.
- The table `channels` is both "known channels" and "competitors". `tracker.videos()` without an ID gives the videos of all of them: used by outliers, alerts, breakouts, best time, Most Viewed, AI tools and video history.
- Global keys in `settings`: `suggestions_dismissed`, `setup_skipped`, `niche_keywords`, `topics_*`, `for_you_*`, `feed_tried`. Global tables: `saved_keywords`, `for_you_ideas`. `feed_cards.event` is unique over everything. `DEFAULT_NICHE` in `server/most-viewed.ts` is Agent Desk's niche: a new channel starts from its own topics.
- On Vercel every request makes its own app (`server/vercel.ts`), on the laptop and in tests one app answers many at once. So the channel must belong to the request, for example with `AsyncLocalStorage` around `api()` and around each channel's turn in a job, read by `own()`; never a variable of the app.
- Live: my channel is Deks Clips (`@deksclipstv`), connected on 2026-12-25 at 14:05 UTC. Agent Desk (`@agentdesklab`) and 12 AI channels are followed; those 12 are Agent Desk's competitors. One saved keyword. No drafts.

## Built (2026-12-25, merge `MERGE`)

- **Whose channel:** `server/accounts.ts`. `api()` in `server/app.ts` runs each request inside `actAs(account, ...)`, the jobs run each channel's turn inside it too (`everyChannel` in `server/jobs.ts`). Inside, `me()` is the account, `myChannel()` its channel (without one: status 409, "Connect your YouTube channel first"), `myId()` the ID to look things up with.
- **Tables** (migration 023): `accounts` (one row per email: channel and its own Google connection), `competitors`, `channel_searches`, `channel_keywords`; `channel_id` in drafts, AI jobs, video versions, Feed cards, For You ideas, alerts. Settings of one channel are named `<name>@<channel ID>` (`readMine`, `writeMine` in `server/settings.ts`).
- **First visit** without a channel: `/` sends the email on to Google once, with that email filled in. After a cancel, pages about my channel show the card "Connect your channel"; Keywords, Videos, Shorts, Channels and Most Viewed work without a channel.
- **Right after connecting** the first videos and counts are read before the page opens; topics and ideas follow in the background (up to 10 searches).
- **Topics without AI:** the tags of my videos, then pairs of words that at least 2 titles share. The owner's AI finds better ones later; a member's channel keeps these.
- **What was there** went to the channel it was made for. **The Google connection stayed with Deks Clips' channel, not with an email:** nothing in the database says for sure who made it, and a guess could give somebody a channel that isn't theirs. The jobs go on using it. Each account connects once by itself, then it is that account's.
- **Not as the ticket said:** nothing.
- **Tests:** `test/accounts.test.ts` (made-up accounts and channels side by side, also on two server processes; every way into somebody else's channel is tried with its real IDs), `test/migrations.test.ts` (023 on data like the live one), `test/web-imports.test.ts` (the web app must not import server code that needs Node.js: the page would stay blank, and no other check notices).
- **Not checked:** two real Google accounts on the live site. That needs the owner's own sign-ins and consent (`docs/HANDOFF.md`, "Waiting for the owner").
