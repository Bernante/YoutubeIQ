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

## Find code with the graph first (saves tokens)

`graphify-out/graph.json` maps the code and the Markdown docs. Before Grep or reading whole files, run from the main folder:

- `graphify outline FILE`: a file's functions with line numbers
- `graphify def NAME`, `graphify callers NAME`, `graphify callees NAME`: where it is, who uses it, what it uses. If a name exists more than once, write `FILE:NAME`.
- `graphify query "question" --budget 1000`: broad questions

Then read only the lines it points to. Use Grep for exact text and for SQL migrations, which are not in the graph. Never read `graph.json` or `GRAPH_REPORT.md` whole.

The graph is not in git. In a worktree, add `--graph C:/Users/HUAWEI/Downloads/youtubeiq/graphify-out/graph.json`; it shows `main`, not your branch. After a merge, refresh it in the main folder (no AI, no tokens): `GRAPHIFY_MAX_WORKERS=2 graphify update .`
