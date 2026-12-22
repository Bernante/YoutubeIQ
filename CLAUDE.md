# youtubeIQ

## Rules

- Read `docs/DECISIONS.md` first. Where it conflicts with `docs/PLAN.md`, `docs/DECISIONS.md` wins.
- youtubeIQ is independent of vidIQ since 2026-12-22 (`docs/DECISIONS.md` #31): never read data from vidIQ. Older tickets that ask for vidIQ's data, credits or a live vidIQ check: #31 wins.
- One new session per ticket, never `/compact`; end by updating `docs/HANDOFF.md`. Merge to `main` yourself once tests, review and preview are good (`docs/DECISIONS.md` #32).

## Agent skills

Always work through mattpocock's skills on this project (user decision 2026-12-07): grilling for open decisions, `to-spec` / `to-tickets` for planning, `tdd` and `code-review` for building, `wizard` for steps only the user can do. The user is not a developer: make the engineering calls (seams, ticket size, blocking edges) yourself and explain them in plain words; put only product decisions to the user. The feature lists in `docs/PARITY.md` and `docs/LAYOUT.md` still say what each feature does; numbers, words and colours are our own (`docs/DECISIONS.md` #13 and #31).

### Issue tracker

Issues live as local markdown files under `tickets/`. See `docs/agents/issue-tracker.md`.

### Triage labels

Default five-role vocabulary (needs-triage, needs-info, ready-for-agent, ready-for-human, wontfix). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` + `docs/adr/` at the repo root. See `docs/agents/domain.md`.
