# 01: Connect vidIQ

**What to build:** an owner clicks "Connect vidIQ" (Settings), signs in at vidIQ, and youtubeIQ keeps an encrypted, self-refreshing connection to vidIQ's MCP server. Then it saves vidIQ's real tool list and answers two questions the next tickets need.

**Blocked by:** none (vercel-supabase 11 gave `TOKEN_KEY`).

**Status:** ready-for-human

**Progress (2026-12-19):** built on branch `vidiq-data-01-connect-vidiq`. Left for the user: read the `claude code` numbers on the vidIQ Keywords page (server can't: Cloudflare, see `docs/vidiq-access.md`), OK the merge, then Connect vidIQ once on the live app.

**Needs the user once:** sign in at vidIQ with the account that has Agent Desk connected (mexc1203). Claude gives the click-list (wizard style).

- [x] Migration 006: table `vidiq_connection` (client_id, encrypted access/refresh token, expires_at, connected_by, connected_at, last_error).
- [x] Register the client once at `https://mcp.vidiq.com/mcp/register` (redirect `PUBLIC_URL/api/vidiq/callback`; laptop `http://localhost:4545/api/vidiq/callback`), save the client_id.
- [x] `GET /api/vidiq/connect` (owners only): PKCE S256 + state, redirect to `/mcp/authorize` with `scope=api` and `resource=https://mcp.vidiq.com/mcp`. `GET /api/vidiq/callback`: check state, swap the code at `/mcp/token`, save encrypted.
- [x] `server/vidiq.ts` `callTool(name, args)`: MCP `initialize` + `tools/call` over Streamable HTTP with `Authorization: Bearer`; refresh 120 s before expiry; save every returned token (rotation); on `401` refresh once and retry.
- [x] Refresh refused: mark broken, one Telegram message "vidIQ connection stopped: reconnect in Settings", Settings shows "Reconnect".
- [x] "Disconnect" (owners): delete the tokens.
- [x] Settings block "vidIQ": Connected as (email from `vidiq_user_channels`), channels, Disconnect.
- [x] Tests with a fake vidIQ server: connect round trip, refresh, rotation saved, refresh failure alert, members can't connect.
- [x] One real run (0 credits): save `tools/list` to `docs/vidiq-mcp-tools.md` (name, description, input schema, credits), `vidiq_balance` and `vidiq_user_channels` replies to `test/fixtures/vidiq/`.
- [x] Probe (0 credits): does the MCP access token work on the web API (`GET https://api.vidiq.com/auth/user` with `x-vidiq-auth`)? Write yes/no in `docs/vidiq-access.md`.
- [ ] One paid check (5 credits): `vidiq_keyword_research` for one keyword vs the vidIQ web page for the same keyword; write both numbers in `docs/vidiq-access.md`.
- [x] README: Online > Connect vidIQ.
