# 12: Setup wizard + switch-over

**What to build:** A step-by-step wizard (`wizard` skill) for the parts only the owner can do: Supabase and Vercel accounts and settings, Google callback addresses, secrets. Then the switch-over: copy the laptop data into Supabase, run online for one full clean day, copy again, and turn off the laptop jobs. Ends with a by-hand checklist on the phone.

**Blocked by:** 08 (Live deploys), 09 (Jobs on GitHub Actions), 10 (Nightly backup), 11 (Connect my channel online).

**Status:** ready-for-human

- [ ] Wizard: two Supabase projects in Singapore (production, preview) and their pooler addresses; Vercel project linked to the GitHub repo, region Singapore, wait-for-checks on, deployment protection on for previews; Vercel and GitHub secrets (`DATABASE_URL` per environment, `TOKEN_KEY`, `BACKUP_KEY`, `PUBLIC_URL`, Google client, `OWNER_EMAIL`, `ALLOWED_EMAILS`, YouTube and Telegram settings, `GROQ_API_KEY`); Google Web client callbacks for the Vercel address. No secret is ever pasted in a chat or written to the repo.
- [ ] Once both `DATABASE_URL_*` GitHub secrets exist: make the check workflow fail when the branch's secret is missing (remove the `shortcut:` skip in `.github/workflows/check.yml`, added by ticket 08).
- [ ] If the GitHub plan allows it: put `DATABASE_URL_PRODUCTION` in a `production` environment that only `main` can use, so a branch workflow can't read it (ticket 08 review).
- [ ] `npm run migrate` on production, then the copy command from the laptop into production; row counts match.
- [ ] Online for one full day: every hourly and the daily run ok in the job log; one backup artifact exists.
- [ ] Copy again (only new rows), then `npm run tasks:remove` on the laptop.
- [ ] Phone checklist: open the address, sign in, see competitors and outliers, run a keyword search, connect the channel, see Top Search Terms, sign out; a member account sees pages but not owner buttons.
- [ ] DECISIONS and the memory note record the switch-over date and the live address.

## Progress (2026-12-18)

- The laptop's data is in PGlite (`data/pglite`), not the old SQLite file, so `npm run copy-to-supabase` (`server/copy-store.ts`) was added: copies every table except the Google connection, sessions and job locks; a rerun adds only new rows.
- Part 1 wizard: `bash scripts/online-setup-wizard.sh` (12 stages: tools, push, two Supabase projects (preview = the Seoul test project, as the free plan allows 2), TOKEN_KEY + BACKUP_KEY, Groq key, Vercel project + live address, Google callbacks + scope, Vercel settings, GitHub secrets, migrate + copy, go live). Answers in `server.env` (gitignored).
- Part 2 (after a full day online): check the job log and a backup artifact, copy again, `npm run tasks:remove`, phone checklist, then the check.yml shortcut, the production environment, DECISIONS and memory.
- 2026-12-18 setup run (done with Claude, step by step): both Supabase projects are in Seoul (the new live one was made there; the free plan's other slot is the old Seoul test project, now preview), so Vercel runs in Seoul too (`icn1`, next to the databases). Both databases migrated. The live project has Supabase's Data API turned off. Groq not needed (DECISIONS #27).
