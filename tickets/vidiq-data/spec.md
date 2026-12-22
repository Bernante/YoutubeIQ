# Spec: vidIQ's own data in youtubeIQ

Status: history. Replaced by `tickets/own-data/` (`docs/DECISIONS.md` #31); its code was removed in own-data 02.

Sources: `docs/DECISIONS.md` #27 and #28 (win on any conflict), `docs/vidiq-access.md` (research), `docs/PARITY.md`.

## Problem Statement

youtubeIQ copies vidIQ's pages, but many numbers come from our own sources (YouTube API, our formulas), so they differ from what vidIQ shows: search volume, competition, keyword score, outliers across all of YouTube, history older than 30 days, AI scores. I want every number to be vidIQ's own number, "no matter what".

## Solution

youtubeIQ signs in to vidIQ's MCP server (`mcp.vidiq.com`) once, with the owner's vidIQ account, the same way Claude or ChatGPT connect to vidIQ. The server keeps that connection alive by itself (encrypted token, automatic refresh) and asks vidIQ's tools for the data each page needs. Pages keep vidIQ's layout and now show vidIQ's numbers. Where vidIQ's MCP server has no tool for a page, youtubeIQ asks vidIQ's web API the same way the vidIQ web app does. Every call spends vidIQ credits from the owner's account, so youtubeIQ keeps replies for a while, never asks twice for the same thing, and shows the credits left the way vidIQ does.

## User Stories

1. As the owner, I want to click "Connect vidIQ" once and sign in at vidIQ, so that youtubeIQ can read vidIQ's data for me.
2. As the owner, I want the vidIQ connection to keep working without me, so that the hourly job and my team get vidIQ's numbers every day.
3. As the owner, I want a Telegram message when the vidIQ connection stops working, so that I reconnect before the team notices.
4. As a team member, I want the credit balance shown like vidIQ ("Credit balance: X of Y credits remaining"), so that I know how much is left.
5. As the owner, I want youtubeIQ to reuse a recent reply instead of paying again, so that credits last the month.
6. As a team member, I want keyword search volume, competition, overall score, related keywords, matching terms and questions to be vidIQ's, so that my research matches vidIQ.
7. As a team member, I want outlier videos, Shorts, trending videos and similar videos to be vidIQ's, so that I see all of YouTube, not only tracked channels.
8. As a team member, I want channel search, breakout channels, similar channels and channel history to be vidIQ's.
9. As a team member, I want view history, VPH, title and thumbnail change history and earnings estimates to be vidIQ's, including history older than 30 days.
10. As the owner, I want my own channel's analytics, best time to post and comments from vidIQ's tools, like vidIQ shows them.
11. As a team member, I want title and thumbnail scores and AI titles, chapters and comment replies from vidIQ.
12. As the owner, I want my YouTube channel connected once in Channel Settings, with a channel switcher, the way vidIQ does it, instead of a button on one page.
13. As the owner, I want youtubeIQ to show exactly what vidIQ shows for my vidIQ plan (3 rows on Free where vidIQ shows 3), so that the account stays honest.

## Implementation Decisions

- **One seam:** a server module `server/vidiq.ts` with `callTool(name, args)` (MCP JSON-RPC over Streamable HTTP) and, only where needed, `webRead(path)`. Every feature goes through it; tests replace it with a fake vidIQ.
- **Connection:** OAuth 2.1 with dynamic client registration (public client, PKCE S256) against `https://mcp.vidiq.com/mcp`; redirect `PUBLIC_URL + /api/vidiq/callback` (laptop: `http://localhost:4545/api/vidiq/callback`). One connection per team, made by an owner. Tokens encrypted with `TOKEN_KEY` (same as the Google token, ticket vercel-supabase 11), stored in the database. Refresh 120 s before expiry (vidIQ web app's rule); save every token the refresh returns.
- **Credits:** reply cache in the database keyed by tool + arguments, kept 24 h for research tools (vidIQ's data changes daily) and 1 h for live stats; a daily team-wide credit limit in Settings (owner sets it; default 20 a day = 600 a month); refused calls show "Daily vidIQ credit limit reached".
- **Plan gates:** show the rows vidIQ shows on the account's plan; read the plan from vidIQ, never unlock hidden rows.
- **30-day rule (#7):** vidIQ's history is vidIQ's data, read on demand and cached 24 h; the 30-day limit still holds for what we collect from the YouTube API ourselves.
- **Fallback:** while the vidIQ connection is missing or broken, pages show today's own-data numbers with the line "vidIQ not connected: numbers are youtubeIQ's own" (never silently).

## Testing Decisions

- Test at the seam: HTTP routes and `jobs.run` with a fake vidIQ MCP server (records calls, returns saved replies from `test/fixtures/vidiq/`).
- Real replies are saved once from the owner's account in ticket 01 (`tools/list`) and per feature ticket (one real call each, with its credit cost noted).
- No test spends real credits.
- **Live check first (mandatory, user 2026-12-19):** before building, open the matching vidIQ page live (signed-in debug Chrome, port 9333) and compare with the ticket; the REA reports are only a map. Write differences into the ticket before coding. No clicks that spend credits, buy or write to YouTube.

## Out of Scope

- Paying for a vidIQ plan (owner's choice; Free gives 150 credits a month).
- Instagram, TikTok and other non-YouTube tools.
- Using the read-only MCP API key (OAuth covers reading and writing).
