# 04: AI on the laptop: queue and worker

**What to build:** One way for every AI tool to ask for an answer: the site puts a job in the database, a worker on the owner's laptop answers it with Claude. Replaces ai-tools 01.

**Blocked by:** 02.

**Status:** ready-for-agent

- [ ] A migration adds a jobs table (kind, input, state, answer, error, who asked, times). `POST /api/ai/<tool>` adds a job, `GET /api/ai/jobs/<id>` reads it; the page shows waiting, working, done or failed.
- [ ] `npm run ai-worker` takes one job at a time (two workers never take the same one), runs `claude -p` with the prompt on standard input, no tools, no project files and a time limit, and stores the answer. A job left "working" by a crash is taken again once.
- [ ] Check in the current Claude Code docs which flags keep the subscription login. Never use `--bare` (it skips that login), and never set or ask for an API key.
- [ ] Answers follow a schema; one that does not fit is retried once, then reported, never shown half.
- [ ] Only owners can start AI jobs: the Claude plan is personal.
- [ ] The site knows when the worker was last seen. With the worker off, Groq answers text jobs if `GROQ_API_KEY` is set; otherwise the page says "Your laptop's AI is off" and the job waits.
- [ ] When the Claude plan's limit is reached the job waits and retries hourly, with one Telegram message.
- [ ] A test includes a comment that tries to give the AI orders.
- [ ] A script the owner can run once starts the worker at Windows sign-in; the ticket does not install it, the handoff gives the exact command.
- [ ] One real job is run end to end on the laptop and noted here.
