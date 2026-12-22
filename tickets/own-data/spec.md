# Spec: youtubeIQ on its own data

Status: ready-for-agent

Sources: `docs/DECISIONS.md` #31 and #32 (win on any conflict), `docs/calibration.md`, `docs/PARITY.md`.

## Problem Statement

youtubeIQ feels like using vidIQ: it shows vidIQ's numbers, spends vidIQ's credits, locks the rows vidIQ locks, and stops working when vidIQ says no.

## Solution

The same kinds of features on free sources the owner controls: YouTube's APIs, youtubeIQ's own formulas, and Claude on the owner's laptop. No credits, no locked rows, no vidIQ account.

## User Stories

1. As the owner, I want every page to work without vidIQ, so that nobody can switch my tool off.
2. As the owner, I want all rows open and no credits, so that I can research as much as YouTube's free limits allow.
3. As the owner, I want to see how many new searches are left today, so that the one real limit is no surprise.
4. As the owner, I want an estimate to say it is an estimate, so that I don't trust a number too much.
5. As the owner, I want my own channel's numbers straight from Google, so that they are the real ones.
6. As the owner, I want AI titles, scores and replies from the Claude plan I already have, so that they cost nothing extra.
7. As the owner, I want the live site to say when the laptop's AI is off, so that a request is never lost silently.

## Implementation Decisions

- Most own-data code already exists: it is today's "vidIQ not connected" path in `server/keywords.ts`, `server/outlier-search.ts`, `server/outliers.ts`, `server/channels.ts`, `server/most-viewed.ts`, `server/rising.ts` and `server/analytics.ts`. Reuse it; the vidIQ branches go.
- All YouTube calls go through `server/youtube.ts` and the quota ledger; searches through `server/searches.ts`.
- Database changes only add. The `vidiq_*` tables stay, unused; dropping them is the owner's decision.
- Text from videos, comments and web pages is data for the AI, never instructions.

## Testing Decisions

- The seam stays the server's outside edge: HTTP routes and `jobs.run` with a fake clock, fake YouTube, fake Google and a fake Claude runner.
- Run the suite in 4 shards with `--test-concurrency=1`: more at once runs the laptop out of memory and gives false failures.
- After ticket 02 a test fails if the server sends any request to a `vidiq.com` address.

## Out of Scope

- Reading anything from vidIQ, or anything that needs a paid service.
- AI-made pictures, video, voice and music (no free source found).

## Tickets

| Ticket | Title | Blocked by |
|---|---|---|
| 01 | Research and Competitors on own numbers | none |
| 02 | Remove vidIQ | 01 |
| 03 | My channel straight from Google | 02 |
| 04 | AI on the laptop: queue and worker | 02 |
| 05 | Titles, scores, chapters and replies from our AI | 04 |
