# 08: Live deploys from main + retire the Google Cloud plan

**What to build:** Every push to `main` goes live, but only after a GitHub check passes: typecheck, tests, build, then the migrations against the right database (production for `main`, preview for other branches). Vercel waits for that check before it promotes a deploy. The Google Cloud VM setup is removed so the project has one hosting setup.

**Blocked by:** 07 (Vercel entry and preview deploys).

**Status:** ready-for-human (built; box 2 is finished in ticket 12: Vercel's wait-for-the-check setting, and a missing database secret failing the check)

- [x] GitHub workflow on push: typecheck, tests, build; then `npm run migrate` with the production or preview database secret by branch.
- [ ] A failing step blocks the Vercel deploy (Vercel set to wait for the check); written in the setup guide.
- [x] Removed: the VM deploy workflow, Caddy, systemd units, VM setup/activate scripts, the cloud setup wizard and their docs; nothing still refers to them.
- [x] Cloud-move tickets 08 and 09 set to `wontfix` with a pointer to DECISIONS #21; DECISIONS #17-#20 marked replaced by #21.
- [x] Rolling back is one click in Vercel (written in the README).

## Comments

**Notes (2026-12-14):**
- `.github/workflows/check.yml` (job `check`) runs on every push: `npm ci`, typecheck, tests, build, then `npm run migrate` on `DATABASE_URL_PRODUCTION` for `main`, `DATABASE_URL_PREVIEW` for other branches. Migrations on one database run one at a time.
- The database secret is picked in the shell, not with `a && b || c` in the workflow expression: that form would migrate the preview database from `main` whenever the production secret is empty.
- Until ticket 12 adds the two secrets, the migrate step passes with a notice (`shortcut:` comment). Ticket 12 has a box to make a missing secret fail.
- Vercel's Deployment Checks only hold back production; previews deploy without waiting. Where to switch it on and how to roll back: README "Online (Vercel)" (from vercel.com/docs/deployment-checks and /docs/instant-rollback). The free plan rolls back to the previous version only, and a rollback doesn't undo a migration.
- Removed: `.github/workflows/deploy.yml`, `deploy/` (Caddy, systemd units, setup/install/activate scripts, the Cloud Storage restore guide and lifecycle rule), `scripts/cloud-setup-wizard.sh`. Comments that pointed at them now point at the laptop or Vercel; the test address is `youtubeiq.vercel.app` instead of DuckDNS. `YOUTUBEIQ_HOME` stays: tests use it to give a job its own `.env`.
- Kept for later tickets: `server/backup.ts` (Cloud Storage backup) goes in ticket 10. `scripts/tunnel-test-wizard.sh` is a laptop sign-in test through a Cloudflare tunnel, not the VM.
- No new automated test: this ticket is workflow, deletions and docs (the spec doesn't test GitHub or Vercel automatically). Checked: typecheck, 145/145 tests, the workflow parses as YAML, and no file outside tickets and DECISIONS still names the removed files.

**Review (2026-12-14):**
- Box 2 stays open until ticket 12: Vercel's Deployment Checks are switched on there, and until the `DATABASE_URL_*` secrets exist the migrate step passes without migrating (`shortcut:` in `check.yml`).
- Accepted risk: the production database secret is a repository secret, so a workflow edited on any branch could read it. Only the owner pushes to this repo. Ticket 12 adds a protected `production` GitHub environment limited to `main` if the plan allows it.
- `.gitignore` keeps `server.env`, `server-setup.tgz` and `deploy_key*`: `server.env` (old server settings, secrets) is still in the owner's folder.

