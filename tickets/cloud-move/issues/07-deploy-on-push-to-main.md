# 07: Deploy on push to main

**What to build:** Every push to `main` on GitHub runs the tests and, if they pass, updates the server and restarts the app. A failed step leaves the running version alone. The GitHub Actions page shows whether the last deploy worked.

**Blocked by:** 05 (Server setup files).

**Status:** ready-for-agent

- [ ] A GitHub Actions workflow on push to `main`: tests and typecheck, then deploy.
- [ ] Deploy connects over SSH with a deploy key and host fingerprint stored as GitHub secrets.
- [ ] On the server: check out the pushed commit, `npm ci`, build, restart the service.
- [ ] If any step fails, the service is not restarted and the old version keeps running.
- [ ] If the build runs out of memory on the 1 GB server, the build runs in Actions and the built page is copied instead.
