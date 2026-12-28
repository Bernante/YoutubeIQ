# 15: youtubeIQ inside Claude and ChatGPT

**What to build:** Our own MCP server with read tools, a setup page and a sign-in.

**Blocked by:** vercel-supabase 12 (Setup and switch-over).

**Status:** done

- [x] Tools: outliers, keyword scores, competitors and growth, my videos and analytics, ideas, calendar.
- [x] Sign-in through youtubeIQ; owner and member rights apply; access can be removed.
- [x] Setup steps per app (Claude, Claude Code, ChatGPT, Codex, Gemini CLI).
- [x] A tool that costs a YouTube search says so in its description.
- [x] Slack is not built: Telegram covers it unless the owner asks.
- [x] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- MCP settings (web report)
- Slack integration (web report)
- MCP welcome / Claude or ChatGPT sign-in (web report)

## Built (2026-12-28, merge `6b935fb`)

- **Address:** `https://youtube-iq-azure.vercel.app/mcp` (`server/mcp.ts`). It speaks the MCP specification of 2026-07-28 (no handshake) and the older ones of 2025-11-25 and 2025-06-18, without sessions.
- **18 tools, all read-only** (`server/mcp-tools.ts`):
  - Outliers: `outliers`, `search_outliers`. Keyword scores: `my_keywords`, `keyword_score`.
  - Competitors and growth: `competitors`, `competitor_growth`, `competitor_videos`, `new_uploads`, `suggested_competitors`.
  - My videos and analytics: `my_videos`, `my_analytics`, `video`, `channel_audit`, `best_time`, `milestones`.
  - Ideas and calendar: `content_gaps`, `daily_ideas`, `calendar`.
  - 16 of them are lookups of the coach (`run` in `server/coach-lookups.ts`). Left out on purpose: comments, because they are words of strangers, and YouTube's news, because it isn't about the channel.
- **Cost:** only `search_outliers` and `keyword_score` can cost a YouTube search. Their descriptions say so and ask the app to ask first. The day's 100 count them; at 0 the tool says why there is nothing.
- **Sign-in** (`server/app-sign-in.ts`, `server/app-access.ts`): the app registers itself, the person signs in to youtubeIQ as always and sees who asks, what it can read and where the answer goes, then clicks **Allow** or **Cancel**. Whoever isn't signed in signs in first and comes back to the question.
- **Tokens:** only hashes are stored. A code works once and for 2 minutes, an access token 1 hour, a refresh token once and for 30 days. A code or refresh token that was copied and used again ends the whole access.
- **Return addresses:** only Claude's, ChatGPT's, and programs on the person's own computer. Anything else can't even register, whatever it calls itself.
- **Rights:** an app reads for the account that allowed it, so its own channel. Daily Ideas and content gaps are the owner's on the site, so a member's app doesn't have those tools. An email that may no longer sign in, and a password that was reset, end the access of its apps.
- **Page:** **Use youtubeIQ in Claude** in the sidebar, or account menu > **Claude & ChatGPT** (`#/apps`, `web/src/Apps.tsx`): steps and plan for each app from its own help (read on 2026-12-28), and the list of connected apps with **Remove**, which works at once.
- **Slack is not built:** Telegram covers it. No API keys like vidIQ's: the sign-in does that job without a key to copy around.
- **Routes:** `/mcp`, `/oauth/authorize|token|register|revoke`, `/.well-known/oauth-protected-resource[/mcp]`, `/.well-known/oauth-authorization-server`, `GET /api/apps`, `DELETE /api/apps/<id>`. Tables: migration 035. Rules: DECISIONS #62.

## Known limits

- **ChatGPT:** OpenAI's help names only Business, Enterprise and Edu for own servers. For Free, Go, Plus and Pro it says nothing.
- **Gemini CLI:** Google replaced it with Antigravity CLI for free and Google One accounts on June 18, 2026. There are no steps for Antigravity.
- Apps register the older way (dynamic registration). The newer one (Client ID Metadata Documents) isn't offered: all five apps still take the older one, which the specification keeps until at least July 2027. If an app stops registering, add it in `server/app-sign-in.ts`.
- A refresh token that is copied and used within a minute of its real use isn't noticed, because an app may ask again after a lost answer. **Remove** ends it too.
- Restoring a backup brings back the access of apps that was removed after it.

## Checked

- 853 tests, 22 of them new (`test/app-access.test.ts`, `test/mcp.test.ts`, `test/accounts.test.ts`): among them no token, wrong, old and removed ones, wrong return addresses, and a member asking for the owner's data.
- The official MCP client libraries, 1.32 (older specification) and 2.6 (newest), signed in to a local app and read from it.
- In a browser with a local app: the setup page and the question, wide and at phone width, and **Allow** back to a program on the computer.
- On the preview with its real database: the whole sign-in, the refusals, 14 tools, and removing the test access, which stopped at once.
- On the live site: 200 for the site, 401 for `/mcp` without a token and with a wrong one, 400 for a wrong return address.
- A review of the code and one of its security; their findings are fixed.
- **Not checked:** the real apps (Claude, Claude Code, ChatGPT, Codex, Gemini CLI), because connecting them needs the owner's accounts; the page and a sign-in on the live site itself, for the same reason; and `my_analytics` with the real Google.
