# 10: Nightly encrypted backup + restore guide

**What to build:** Every night a GitHub Actions job dumps the production database, encrypts it with `BACKUP_KEY` (kept only in GitHub secrets), and keeps it as a workflow artifact for 14 days. A failure sends a Telegram message. A short guide says how to restore a copy. The Cloud Storage backup code is removed.

**Blocked by:** 06 (Connect to Supabase).

**Status:** built on branch vs-10-nightly-backup; the restore try waits for the preview project's secrets (ticket 12)

- [x] Nightly workflow: dump, encrypt, upload as an artifact with 14-day retention; manual run button. (`.github/workflows/backup.yml`, 18:30 UTC before the daily job; pg_dump 17 on the session pooler, port 5432.)
- [x] The artifact can't be read without `BACKUP_KEY` (checked by trying to read it without the key). AES-256-GCM (`server/backup-crypt.ts`, tests in `test/backup-crypt.test.ts`); each run also checks that the file is no plain dump, that a random key fails, and that the real key gives a readable dump.
- [x] Failure at any step sends one Telegram message naming the step.
- [ ] Restore guide: download, decrypt, restore into a database; tried once on the preview project (recorded in the ticket). Guide written (`docs/restore.md`); the try needs `DATABASE_URL_PREVIEW`, `DATABASE_URL_PRODUCTION` and `BACKUP_KEY` in GitHub, so it is done in ticket 12's switch-over.
- [x] The Cloud Storage backup module, its job and its tests are removed; the job list no longer offers `backup`.
