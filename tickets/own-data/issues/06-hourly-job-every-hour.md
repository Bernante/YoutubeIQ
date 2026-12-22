# 06: The hourly job really runs every hour

**What to build:** The hourly job starts every hour again. GitHub's schedule has started it only every 4 to 9 hours since 2026-12-18, so views per hour are rough and the best hour to post has too little data.

**Blocked by:** None (can start immediately).

**Status:** ready-for-agent

- [ ] A free way starts the job every hour with the laptop off, on the accounts that exist today. First choice to check: Supabase's own scheduler (`pg_cron` with `pg_net`) starting it. Compare with a Windows scheduled task as a second starter. Write down why the chosen one won.
- [ ] Whatever starts it online proves it is allowed to with a secret that is not in the repository. A request without it is refused and does nothing.
- [ ] The job fits the time limit of the place it runs in (measured on live data), or runs in parts that do.
- [ ] GitHub's schedule stays as a backup. Two starts at once never count twice: the job lock already does this; a test shows it.
- [ ] If no hourly run happened for 3 hours, one Telegram message says so, once.
- [ ] Two real runs an hour apart are seen on the live site and noted here.
- [ ] Tests at the seam cover the points above; README and the handoff describe the new start.
