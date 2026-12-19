# 10: Connect the channel once, like vidIQ

**What to build:** the YouTube channel is connected once, at account level, like vidIQ: a Channel Settings page and a channel switcher in the sidebar account menu, instead of the "Connect my channel" button on Top Search Terms (parity gap found 2026-12-18).

**Blocked by:** 01.

**Status:** ready-for-human (review on branch `vidiq-data-10-channel-connect`)

- [x] Page `/channel-settings` (owners), vidIQ's wording and order: "Channel Settings", block "YouTube Authentication" (channel name, "Re-authenticate", "Remove this channel"), block "Instagram Authentication" ("No Instagram account connected.", "Connect Instagram" shown disabled: other-sites tickets).
- [x] Sidebar account menu (email, plan): channel list with a check on the current channel, "Connect your YouTube channel"; Free shows 1 channel and "Upgrade to connect" (vidIQ's `user.channels.max`, read from vidIQ when connected).
- [x] Channel list = vidIQ's connected channels (`vidiq_user_channels`); "Connect your YouTube channel" starts vidIQ's own connect (`vidiq_connect_youtube_channel`); "Re-authenticate" also redoes our Google Analytics connection (ticket vercel-supabase 11) so the fallback keeps working.
- [x] Pages that need the channel and find none show vidIQ's gate: "This channel isn't connected to vidIQ", "Connect your YouTube channel", "Or switch to a connected channel".
- [x] Remove the Connect button from Top Search Terms (keep its 6-day reconnect reminder, now from Channel Settings).
- [x] Tests at the routes; layout checked side by side with vidIQ at the same window size (`docs/layout-check.md`).
- [x] PARITY.md: "Connect channel" row Same.

## Built (2026-12-19)

Seen live on app.vidiq.com (debug Chrome, 1426x788, 2026-12-19): `/channel-settings` = "YouTube Authentication" (channel picture 32 px, name, white "Re-authenticate", pink "Remove this channel") and "Instagram Authentication" ("No Instagram account connected.", "Connect Instagram"); cards 992 px wide, 48 px apart. The account menu marks the channel in use with a raised row (`aria-current`), not a check mark; "Add" next to ACCOUNTS opens an "Add Channel" dialog (360x254): YouTube "Connect via Google account", Instagram "Connect via Instagram handle".

- `POST /api/vidiq/connect-channel` (owners): calls `vidiq_connect_youtube_channel` (0 credits) and returns vidIQ's `authorizationUrl`, opened in a new tab. Reply recorded in `test/fixtures/vidiq/vidiq_connect_youtube_channel.json` (an account with a channel gets `verification_required` first).
- Re-authenticate: vidIQ's connect link in a new tab, and youtubeIQ's Google Analytics sign-in in this tab (it now returns to Channel Settings).
- Remove this channel (after a confirm): opens vidIQ's own Channel Settings in a new tab and youtubeIQ forgets its Google connection. **Gap:** vidIQ removes the channel through its web API (`DELETE /auth/youtube/channels/authentication`), which has no MCP tool, so youtubeIQ cannot remove it from vidIQ itself.
- Channel limit: Free = 1 (from vidIQ's plan name); at the limit, Add Channel > YouTube shows "Upgrade to connect" and opens vidIQ's plans. vidIQ's tools don't give the limit of paid plans (no limit applied there).
- Top Search Terms: no Connect/Disconnect buttons; without the Google connection it shows vidIQ's gate. The 6-day Telegram reminder now says Channel Settings > Re-authenticate.
- Layout: `docs/layout-check.md` (Channel Settings section).
- Reviewed 2026-12-19 (standards + spec). Fixed: only links on vidIQ's own sign-in address are opened, blocked popups, member refusal tested, "Add" for owners only, only the channel in use is raised.
- Not checked live: the real Re-authenticate round trip (vidIQ link + Google sign-in) and what vidIQ's dialog does on Free when YouTube is clicked ("Upgrade to connect" is the extension's text). Switching between several channels is not built: the first channel counts as the one in use (Free has 1).
