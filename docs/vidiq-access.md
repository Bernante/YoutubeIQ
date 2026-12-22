# How youtubeIQ gets vidIQ's own data (research, 2026-12-19)

> **History.** youtubeIQ has been independent of vidIQ since 2026-12-22 (`DECISIONS.md` #31) and its vidIQ code is gone since own-data 02. Nothing here is used any more.

For DECISIONS #27 and #28. Sources: the 2026-12-14 REA of app.vidiq.com (`Downloads\Agent_Desk\Research\vidIQ\rea-2026-12-14`, web-app bundle `Y1n4Fhy8.js`), vidIQ's public OAuth metadata (fetched 2026-12-19), vidiq.com/mcp, Composio's vidIQ MCP docs (version 20261030_00) and the Activepieces vidIQ MCP guide (2026-11-24).

## Two doors into vidIQ's data

### 1. vidIQ's MCP server: `https://mcp.vidiq.com/mcp` (chosen, DECISIONS #28)

Made by vidIQ for outside apps (Claude, ChatGPT, Cursor...). Read from the live server on 2026-12-19:

| Item | Value |
|---|---|
| Protected-resource metadata | `/.well-known/oauth-protected-resource`: resource `https://mcp.vidiq.com/mcp`, scope `api`, bearer in header |
| Authorization server | `https://mcp.vidiq.com/mcp` (issuer) |
| Endpoints | authorize `/mcp/authorize`, token `/mcp/token`, register `/mcp/register` |
| Client registration | dynamic (RFC 7591), public client: `token_endpoint_auth_methods_supported: ["none"]`; client ID metadata documents also accepted |
| Grants | `authorization_code` + `refresh_token`, PKCE `S256` only |
| Unauthenticated call | `401` with `WWW-Authenticate: Bearer resource_metadata=...` |

Second way in: an **API key** made at app.vidiq.com > Account settings > MCP > "Generate New Key". vidIQ says keys are **read-only** ("API keys cannot edit or publish"). Header format and lifetime are not published. youtubeIQ uses OAuth (needed for write tools such as `vidiq_update_video`), so the key is not used.

Token lifetime and refresh-token rotation are not published: the client must save whatever the token endpoint returns on every refresh (new refresh token included) and refresh shortly before `expires_in` runs out.

**Tools:** vidIQ says "Available tools depend on your connection" and lists 62; Composio lists 67. Names (Composio form) and credits per call:

- Free (0): `vidiq_balance`, `vidiq_user_channels`, `vidiq_trend_categories`, `vidiq_list_competitors`, `vidiq_update_competitors`, `vidiq_bookmarks_*`, `vidiq_jobs_list`, `vidiq_job_poll`, `vidiq_connect_youtube_channel`, `vidiq_authorize_with_youtube`, `vidiq_voiceover_list_voices`, `vidiq_submit_feedback`, Instagram account tools.
- Research (5): `vidiq_keyword_research` (several modes: research, matching terms, questions...), `vidiq_outliers`, `vidiq_trending_videos`, `vidiq_channel_search`, `vidiq_similar_channels`, `vidiq_similar_videos`, `vidiq_similar_thumbnails`, `vidiq_channel_stats`, `vidiq_channel_videos`, `vidiq_get_channels_by_ids`, `vidiq_get_videos_by_ids`, `vidiq_video_stats` (hourly/daily/monthly views, VPH), `vidiq_video_change_history`, `vidiq_video_comments`, `vidiq_video_transcript`, `vidiq_video_earnings_estimate`, `vidiq_earnings_calculate`, `vidiq_youtube_search`, `vidiq_comment_insights`, `vidiq_channel_analytics`, `vidiq_channel_performance_trends`, `vidiq_subscriber_insights`, `vidiq_user_videos`, `vidiq_score_title`, `vidiq_score_thumbnail`, `vidiq_generate_titles`, `vidiq_generate_video_chapters`, `vidiq_generate_comment_replies`, `vidiq_update_video`, `vidiq_update_video_thumbnail`.
- Heavy: `vidiq_generate_thumbnail` / `vidiq_refine_thumbnail` 22, `vidiq_video_watch` 25, `vidiq_generate_music` 25, `vidiq_voiceover_clone` 50, voiceover 14 per 1,000 characters, clips 9 per minute, script 1 per minute, compose / motion graphics 1 per 4 s, video generator priced at submit.

The real list for the owner's account comes from `tools/list` in vidiq-data ticket 01 and is saved to `docs/vidiq-mcp-tools.md`; it wins over the list above.

**Same numbers?** vidIQ: "Keyword search volume, outlier scores, and competitor stats from the same data 30M+ creators use in vidIQ", and the MCP "runs on vidIQ's own data infrastructure, not the YouTube Data API". Composio's tool text says keyword questions and matching terms use "the same ... path as the vidIQ webapp". Ticket 01 checks one keyword against the vidIQ web page.

**Cost:** every research call spends 5 credits from the account's shared pool. Plans (vidIQ, 2026-12-14): Free 150 a month, Pro 1,000, Boost 2,000-3,000, Max 6,000-10,000. The owner's account showed "27 of 230 credits remaining" (Free plus a promo wallet). One keyword search that fills a page can take 1-4 calls.

### 2. vidIQ's web API: `https://api.vidiq.com` (only where MCP has no tool)

What the vidIQ web app does itself (code, `Y1n4Fhy8.js`):

- Sign-in returns a long-lived user key ("UKP", `session.token`) and a JWT pair (`access`, `refresh`, `expires_in`, `lifetimeStartedAt`). Kept in `localStorage["iq"]` (`auth.token`, `jwt`); a cookie `jwt_metadata` holds `{exp, amr}` when the session is cookie-based.
- Every API call carries header `x-vidiq-auth: <access_token>`, plus `X-Vidiq-Client: web <version>`, `X-TimeZone`, `X-Vidiq-Device-Id`.
- Refresh 120 s before expiry: `POST https://account.vidiq.com/oauth2/token?error_format=oauth2`, form `grant_type=refresh_token`, `client_id=vidiq-api`, `refresh_token=...` (sent with cookies). The reply replaces both tokens, so the refresh token **rotates**.
- UKP to JWT: `POST account.vidiq.com/oauth2/exchange?error_format=oauth2` with `Authorization: Bearer <UKP>`.
- A reply with header `x-vidiq-auth-refresh-required: true` makes the app refresh and retry.
- Sign-in needs reCAPTCHA (and Google sign-in for Google accounts), so a server can't sign in by itself.

Problems for a server: the session must be copied out of a signed-in browser, the browser and the server then fight over one rotating refresh token, the session has a lifetime cap, and it looks like a browser pretending. None of that was needed: the MCP token works on `api.vidiq.com` (ticket 01), so youtubeIQ reads this API with it (`webRead`, ticket 09). Only for pages with no MCP tool, only reads that are free on vidIQ's own page, and without `X-Vidiq-Client`, which would say youtubeIQ is vidIQ's web app. A paid MCP tool is never swapped for a free web address just to save credits (DECISIONS #29): the Top Search Terms page has no tool of its own, so it counts as a page without one.

**Plan gates:** youtubeIQ shows what vidIQ shows for the account's plan. Some web replies carry more rows than a Free page shows (outliers 50 for 12): youtubeIQ shows the same 12, never the hidden rows. Top Search Terms shows all 25 on its own tab (3 only on the For You card), seen live 2026-12-20. Which web addresses answer a server: vidiq-data ticket 09.

## What the real connection showed (vidiq-data ticket 01, 2026-12-19)

Connected once from the laptop as the owner's vidIQ account (Free plan, Agent Desk connected).

- **Registration:** `POST /mcp/register` answers with the fixed client id `mcp-tools` (not a new id per app), and **only for `localhost` return addresses**: `https://youtube-iq-azure.vercel.app/api/vidiq/callback` gets `400 {"detail":"redirect_uri is not allowed."}`. So the live app is connected from the laptop straight into the live database (README > Connect vidIQ); refreshing needs no return address, so the live server renews it alone. Connected this way on 2026-12-19.
- **Tools:** 137 tools, each with its credit cost in its own description: `docs/vidiq-mcp-tools.md` (raw reply: `test/fixtures/vidiq/tools_list.json`). Many tools return markdown tables in `content` and no `structuredContent` (`vidiq_keyword_research` does this): later tickets parse the tables.
- **Free replies saved:** `vidiq_balance` (64 credits: 0 renewable of 150, resets 2027-01-06, 64 add-on) and `vidiq_user_channels` (Agent Desk, `@agentdesklab`, and the signed-in email) in `test/fixtures/vidiq/`. Both cost 0 credits, as stated.
- **Does the MCP token work on the web API? Yes.** `GET https://api.vidiq.com/auth/user` answers 200 with the account for `x-vidiq-auth: <token>`, `x-vidiq-auth: Bearer <token>` and `Authorization: Bearer <token>`. But `GET /xwords/hottersearch` (the Keywords page's own call) from the server gets Cloudflare's "Attention Required" page (403): Cloudflare lets only real browsers through on that path. Getting around it would mean disguising the server as a browser, which youtubeIQ does not do. So web-API paths are usable only where Cloudflare lets a server through; ticket 09 tests each path it needs the same way and takes no path that is blocked.
- **Paid check (5 credits, balance 64 to 59):** `vidiq_keyword_research` mode `research`, keyword `claude code`: volume 100, competition 73, overall 71, estimated monthly searches 38,763,400, top markets IN 14%, BR 14%, US 8%, latest day 2026-12-17: 1,080,931 searches (-3.3%). Related rows: claude code tutorial 92 / 59 / 72 (1,449,686), claude code skills 93 / 50 / 75 (1,597,420), claude code for beginners 82 / 58 / 66 (314,712), how to use claude code 96 / 61 / 73 (2,606,142), claude code hooks 70 / 33 / 69 (47,753) (volume / competition / overall (monthly searches)). Reply: `test/fixtures/vidiq/vidiq_keyword_research.json`.
- **The same keyword on the vidIQ web page** (read by the owner on app.vidiq.com > Keywords, 2026-12-19): overall score 71 / 100 "High", monthly searches 38,763,400, competition "High" (the page shows a word, MCP the number 73). **Same numbers as MCP.** The related rows differ: the page's Related tab (Free: 3 rows, sorted by related score) shows claude code video 4,380,864, no code 2,271,526, ollama tutorial 186,040 (all "Medium" competition); MCP `research` mode returned other related keywords (claude code tutorial, skills, ...). Ticket 03 must find which MCP mode or sort gives the page's Related list, and map competition numbers to vidIQ's words.

## Where vidIQ connects the YouTube channel

- The channel is connected **once, to the vidIQ account**, not per page: onboarding step "Connect channel (or skip)", then **Channel Settings** (`/channel-settings`): block "YouTube Authentication" with the channel name, "Re-authenticate" and "Remove this channel"; block "Instagram Authentication" ("No Instagram account connected.", "Connect Instagram").
- Calls: `GET /user/channels` (connected channels), `GET account.vidiq.com/auth/youtube/channels/authentication/url?redirect_to=...&youtubeChannelId=...&scope=...&orgId=...` (start Google sign-in, header `x-vidiq-auth: Bearer <jwt>`), `DELETE /auth/youtube/channels/authentication?youtubeChannelId=...` (owner/admin only), YouTube write MFA `POST /auth/mfa/youtube?redirect_to=...`.
- Channel switcher (extension YT-07, web sidebar account menu): list of connected channels with a check on the current one; Free can connect 1 channel (`user.channels.max = 1`); more need "Upgrade to connect". Gate text on an unconnected channel: "This channel isn't connected to vidIQ", "Connect your YouTube channel", "Or switch to a connected channel".
- MCP twins: `vidiq_user_channels` (connected channels + signed-in email), `vidiq_connect_youtube_channel`, `vidiq_authorize_with_youtube`.

youtubeIQ today: a "Connect my channel" button on Top Search Terms. Ticket vidiq-data 10 moves it to vidIQ's place.

## Sources

- https://mcp.vidiq.com/.well-known/oauth-authorization-server
- https://mcp.vidiq.com/.well-known/oauth-protected-resource
- https://vidiq.com/mcp/
- https://docs.composio.dev/toolkits/vidiq_mcp.md
- https://www.activepieces.com/blog/vidiq-mcp-setup-credits-pricing-2026-guide.md
- `Downloads\Agent_Desk\Research\vidIQ\rea-2026-12-14\VIDIQ_FEATURES_FULL.md` (Auth, Channel settings, MCP settings), `VIDIQ_EXTENSION_FULL.md` (YT-07)
