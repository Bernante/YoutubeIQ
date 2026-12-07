# 06: Nightly backup to Cloud Storage

**What to build:** Every night the server makes a safe copy of the database while the app runs and uploads it to a Cloud Storage bucket in `us-central1`. Copies older than 14 days are deleted automatically. A failed backup sends one Telegram message. Written restore steps bring a copy back.

**Blocked by:** 05 (Server setup files).

**Status:** ready-for-agent

- [ ] Backup uses SQLite's online backup (or `VACUUM INTO`), never a raw file copy.
- [ ] Upload uses the VM's service account; no key file on disk.
- [ ] Bucket lifecycle rule deletes objects older than 14 days.
- [ ] A nightly systemd timer runs it; failure sends one Telegram message.
- [ ] Restore steps are written and were followed once on a test copy.
- [ ] Test: the backup function produces a complete, readable copy of a database that is being written to.
