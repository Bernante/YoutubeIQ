# 08: Live deploys from main + retire the Google Cloud plan

**What to build:** Every push to `main` goes live, but only after a GitHub check passes: typecheck, tests, build, then the migrations against the right database (production for `main`, preview for other branches). Vercel waits for that check before it promotes a deploy. The Google Cloud VM setup is removed so the project has one hosting setup.

**Blocked by:** 07 (Vercel entry and preview deploys).

**Status:** ready-for-agent

- [ ] GitHub workflow on push: typecheck, tests, build; then `npm run migrate` with the production or preview database secret by branch.
- [ ] A failing step blocks the Vercel deploy (Vercel set to wait for the check); written in the setup guide.
- [ ] Removed: the VM deploy workflow, Caddy, systemd units, VM setup/activate scripts, the cloud setup wizard and their docs; nothing still refers to them.
- [ ] Cloud-move tickets 08 and 09 set to `wontfix` with a pointer to DECISIONS #21; DECISIONS #17-#20 marked replaced by #21.
- [ ] Rolling back is one click in Vercel (written in the README).
