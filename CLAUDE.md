# youtubeIQ

## Rules

- Read `docs/DECISIONS.md` first. Where it conflicts with `docs/PLAN.md`, `docs/DECISIONS.md` wins.
- REA, decompiling and network traffic capture on vidIQ are allowed (user decision 2026-12-07, see `docs/DECISIONS.md` #15).

## Agent skills

Always work through mattpocock's skills on this project (user decision 2026-12-07): grilling for open decisions, `to-spec` / `to-tickets` for planning, `tdd` and `code-review` for building, `wizard` for steps only the user can do. The user is not a developer: make the engineering calls (seams, ticket size, blocking edges) yourself and explain them in plain words; put only product decisions to the user. Where a feature mirrors vidIQ, copy how vidIQ's feature works (behaviour and layout, per `docs/DECISIONS.md` #13 and #15).

### Issue tracker

Issues live as local markdown files under `tickets/`. See `docs/agents/issue-tracker.md`.

### Triage labels

Default five-role vocabulary (needs-triage, needs-info, ready-for-agent, ready-for-human, wontfix). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` + `docs/adr/` at the repo root. See `docs/agents/domain.md`.
