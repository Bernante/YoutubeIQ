# 14: My channel is the one I connect

**What to build:** The owner asked on 2026-12-25, after "Another channel: you picked Deks Clips at Google, but youtubeIQ is for @agentdesklab": "fix this, when I log in, whatever the channel is, that one should show." So the channel picked at Google becomes the channel youtubeIQ shows, instead of being refused.

**Blocked by:** None.

**Status:** done

- [x] Any channel of mine can be picked at Google. From then on every page and job takes it as my channel, and it is followed on Competitors at once.
- [x] Google always asks which account, so another channel can be picked.
- [x] Picking another channel later switches to it. What belongs to the channel before (drafts, topics, Feed cards about it) waits and comes back when it is picked again; nothing of it shows, or can be uploaded, for the other channel.
- [x] Private data of the connection before goes, as when a connection is removed.
- [x] When YouTube can't say which channel it is, or the account has none, nothing changes.
- [x] Before a channel was ever picked, it stays the one of `AGENT_DESK_HANDLE`.
- [x] Tests at the seam cover the points above.

Not in it: a channel of its own for each person who signs in. The sign-in only gives Google's name and email, and the whole team shares one channel (DECISIONS #16).

## Built (2026-12-25, merge `17fbec4`)

- **Any channel can be picked** at Channel Settings > Connect / Re-authenticate. Google always shows the account list first. The picked channel is saved as setting `my_channel` (ID and handle), followed on Competitors, and shown everywhere. "Another channel" is gone.
- **Switching** (`switchChannel` in `server/app.ts`): drafts and Feed cards about the channel before get its ID in `kept_for` (migration 021), its topics move to `topics_...@<channel ID>`; all come back when it is picked again. Private data goes as at "Remove connection". For You's ideas are made anew by the next run.
- **Work under way during a switch** is thrown away: `unlessSwitched` in `server/settings.ts` (every `mine:` cache entry, the Optimize list, the start of an upload), and the Feed's `keep` checks the channel.
- **All boxes at Google are needed now**, else nothing changes. A connection from before without the video permission goes on working.
- **A channel without uploads** gives empty lists. A followed channel that YouTube says has videos is still reported when its list fails.
- For code about my channel: `await channels.own()` for `youtube.getChannel`, `channels.mine()` for ID and uploads list; `channels.myHandle` is gone.
- Not checked: the switch with the real Google (stand-in only; it needs the owner's consent), and the pages on the live site, because they need a sign-in.
