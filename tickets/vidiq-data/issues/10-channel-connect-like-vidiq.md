# 10: Connect the channel once, like vidIQ

**What to build:** the YouTube channel is connected once, at account level, like vidIQ: a Channel Settings page and a channel switcher in the sidebar account menu, instead of the "Connect my channel" button on Top Search Terms (parity gap found 2026-12-18).

**Blocked by:** 01.

**Status:** ready-for-agent

- [ ] Page `/channel-settings` (owners), vidIQ's wording and order: "Channel Settings", block "YouTube Authentication" (channel name, "Re-authenticate", "Remove this channel"), block "Instagram Authentication" ("No Instagram account connected.", "Connect Instagram" shown disabled: other-sites tickets).
- [ ] Sidebar account menu (email, plan): channel list with a check on the current channel, "Connect your YouTube channel"; Free shows 1 channel and "Upgrade to connect" (vidIQ's `user.channels.max`, read from vidIQ when connected).
- [ ] Channel list = vidIQ's connected channels (`vidiq_user_channels`); "Connect your YouTube channel" starts vidIQ's own connect (`vidiq_connect_youtube_channel`); "Re-authenticate" also redoes our Google Analytics connection (ticket vercel-supabase 11) so the fallback keeps working.
- [ ] Pages that need the channel and find none show vidIQ's gate: "This channel isn't connected to vidIQ", "Connect your YouTube channel", "Or switch to a connected channel".
- [ ] Remove the Connect button from Top Search Terms (keep its 6-day reconnect reminder, now from Channel Settings).
- [ ] Tests at the routes; layout checked side by side with vidIQ at the same window size (`docs/layout-check.md`).
- [ ] PARITY.md: "Connect channel" row Same.
