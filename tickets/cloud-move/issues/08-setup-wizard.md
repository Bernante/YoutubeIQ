# 08: Cloud setup wizard

**What to build:** A step-by-step wizard (mattpocock `wizard` skill) that walks the owner through the parts only they can do: create the e2-micro VM in `us-central1`, get the DuckDNS name, check that Google sign-in accepts the DuckDNS address, create the Google sign-in client and add test users, make the Telegram team group and get its chat ID, fill the server's `.env`, create the backup bucket, add the GitHub deploy secrets, and run the setup script.

**Blocked by:** 03 (Sign in with Google), 05 (Server setup files), 06 (Nightly backup), 07 (Deploy on push to main).

**Status:** ready-for-human

- [ ] Each step says exactly where to click and what to copy, and checks the result before moving on.
- [ ] The DuckDNS check with Google sign-in comes before any other Google sign-in step; if it fails, the wizard switches to the "buy a domain" route.
- [ ] No secret is printed, logged or committed.
- [ ] Backup bucket (ticket 06): create it in `us-central1`; apply `deploy/backup-lifecycle.json`; give the VM's service account **Storage Object Creator** on it; create the VM with the **Storage: Read Write** access scope (or change it while the VM is stopped); put the bucket name in `.env` as `BACKUP_BUCKET`. Then follow `deploy/RESTORE.md` once on the real server to confirm the download step.
- [ ] At the end: the dashboard opens at the HTTPS address, sign-in works for the owner and one member, a test Telegram message reaches the group, and a manual backup lands in the bucket.
