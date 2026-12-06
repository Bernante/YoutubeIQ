# 02: Add and track competitor channels

**What to build:** On the Competitors page I can add a channel by URL, @handle or channel ID, or paste a list to add many at once, remove a channel, and see every tracked channel with its subscribers, total views and video count. My own Agent Desk channel is shown and marked as mine. This ticket adds the YouTube client, the only code that calls the Data API, always through the quota ledger.

**Blocked by:** 01 (Walking skeleton).

**Status:** ready-for-agent

- [ ] Adding by URL, @handle or ID resolves the channel with `channels.list` (`forHandle` or `id`, 1 unit), never with search.
- [ ] Bulk add accepts one channel per line and reports which lines failed and why.
- [ ] Adding a channel already tracked does nothing and says so.
- [ ] An unknown channel returns a clear "channel not found" error.
- [ ] Removing a channel stops tracking and deletes its stored data.
- [ ] The channel list shows title, thumbnail, handle, subscribers, total views, video count and an "is mine" mark for Agent Desk.
- [ ] Every API call shows up in the quota counter with its real cost.
- [ ] Loading, empty and error states on the channel table; "last updated" time shown.
- [ ] Tests at the seam cover: add by URL / handle / ID / bulk, duplicate, unknown channel, remove, quota counted.
