# 10: Nightly encrypted backup + restore guide

**What to build:** Every night a GitHub Actions job dumps the production database, encrypts it with `BACKUP_KEY` (kept only in GitHub secrets), and keeps it as a workflow artifact for 14 days. A failure sends a Telegram message. A short guide says how to restore a copy. The Cloud Storage backup code is removed.

**Blocked by:** 06 (Connect to Supabase).

**Status:** ready-for-agent

- [ ] Nightly workflow: dump, encrypt, upload as an artifact with 14-day retention; manual run button.
- [ ] The artifact can't be read without `BACKUP_KEY` (checked by trying to read it without the key).
- [ ] Failure at any step sends one Telegram message naming the step.
- [ ] Restore guide: download, decrypt, restore into a database; tried once on the preview project (recorded in the ticket).
- [ ] The Cloud Storage backup module, its job and its tests are removed; the job list no longer offers `backup`.
