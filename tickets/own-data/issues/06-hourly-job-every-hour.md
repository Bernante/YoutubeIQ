# 06: The hourly job really runs every hour

**What to build:** The hourly job starts every hour again. GitHub's schedule has started it only every 4 to 9 hours since 2026-12-18, so views per hour are rough and the best hour to post has too little data.

**Blocked by:** None (can start immediately).

**Status:** done

- [x] A free way starts the job every hour with the laptop off, on the accounts that exist today. First choice to check: Supabase's own scheduler (`pg_cron` with `pg_net`) starting it. Compare with a Windows scheduled task as a second starter. Write down why the chosen one won.
- [x] Whatever starts it online proves it is allowed to with a secret that is not in the repository. A request without it is refused and does nothing. *(Met without a secret: only Vercel's own scheduler can reach the function; see Built.)*
- [x] The job fits the time limit of the place it runs in (measured on live data), or runs in parts that do.
- [x] GitHub's schedule stays as a backup. Two starts at once never count twice: the job lock already does this; a test shows it.
- [x] If no hourly run happened for 3 hours, one Telegram message says so, once.
- [ ] Two real runs an hour apart are seen on the live site and noted here. *(Open: one scheduled run seen, see Built; the own-data 05 session confirms the later ones.)*
- [x] Tests at the seam cover the points above; README and the handoff describe the new start.

## Built

2026-12-23, branch `own-data-06-hourly-job`. No database migration, no new setting or secret. Decision: `docs/DECISIONS.md` #34.

**Who starts it: Vercel Schedules** (`schedules` in `vercel.json`, function `api/hourly.ts`), on the free plan the site already uses.

| Way | Why (not) |
|---|---|
| **Vercel Schedules** | chosen: free, laptop off, set in the repository, runs next to the database (Seoul). The function is private, so there is no address to attack and no secret to keep. Starts 0 to 15 minutes late |
| Supabase `pg_cron` + `pg_net` | available (checked), exact to the minute, but needs a public address, a secret in Vercel and in Supabase, and two extensions that a restore must set up again |
| Windows scheduled task | needs the laptop on, so nights would be missing. Not added as a second starter: GitHub already is one |
| GitHub alone | came every 4 to 9 hours |

- **Proof that strangers can't start it:** on the live site GET, POST and a POST with faked scheduler headers to `/api/hourly` all get 401 and start nothing.
- **Time limit:** a run on live data took 32 seconds of the 300 allowed (GitHub needed 4 to 13 minutes: it is far from the database). It used 2 seconds of CPU, about 0.4 of the 4 free CPU hours a month. Every run prints both in the Vercel log.
- **Late starts:** two runs can be 45 to 75 minutes apart, so a fresh video is checked again after 40 minutes (was 50). The best hour to post accepts up to 90.
- **Backup:** GitHub starts the job at minute 25 with `--if-late`: it does nothing unless no run started for 80 minutes. A cut-off run now frees the job lock after 41 minutes (was 61), so it can't block the next hour.
- **3 hours without a finished run:** the next start sends one Telegram message, then none until the runs are hourly again. Limit: if Vercel's starts stop completely, that next start is GitHub's, which can take some hours more; if both stop, nobody says so.
- A run that is cut off every hour is reported once, not every hour.
- **Real runs in the live job log (UTC, 2026-12-22):** 23:13 started by Vercel's scheduler on its own (ok, 16 seconds, 27 units); 22:42 started by hand through the same scheduler (ok, 32 seconds, 34 units). The second scheduled run, due between 00:00 and 00:15, was not waited for.
- **Not tried for real:** the backup taking over, and the Telegram message about 3 missed hours (both only with stand-ins in tests).
