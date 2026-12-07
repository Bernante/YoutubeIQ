# 07: Deploy on push to main

**What to build:** Every push to `main` on GitHub runs the tests and, if they pass, updates the server and restarts the app. A failed step leaves the running version alone. The GitHub Actions page shows whether the last deploy worked.

**Blocked by:** 05 (Server setup files).

**Status:** implemented

- [x] A GitHub Actions workflow on push to `main`: tests and typecheck, then deploy.
- [x] Deploy connects over SSH with a deploy key and host fingerprint stored as GitHub secrets.
- [x] On the server: check out the pushed commit, `npm ci`, build, restart the service. (Changed, see below.)
- [x] If any step fails, the service is not restarted and the old version keeps running.
- [x] If the build runs out of memory on the 1 GB server, the build runs in Actions and the built page is copied instead. (Always, see below.)

## Comments

**Engineering call (2026-12-07):** the build always runs in GitHub Actions, never on the server. Actions packs the pushed commit's `server/`, `dist/`, `deploy/` and `package.json` and sends them over SSH; the server unpacks them into `/opt/youtubeiq/releases/<commit>` and `deploy/activate.sh` switches `current` to it. Reasons: the server code uses no npm packages at run time, so the server needs no `npm ci`; the 1 GB server never runs out of memory building; a failed build never reaches the server; and the server needs no read access to the private GitHub repo. `.env` and `data/` stay in `/opt/youtubeiq` (`YOUTUBEIQ_HOME`), shared by all releases. A release that does not load is never switched to; one that does not answer within 20 s of the restart is switched back to the previous release.
