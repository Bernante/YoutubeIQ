# Restore a backup

Every night (02:30 Manila) GitHub makes an encrypted copy of the live database and keeps it for 14 days
(`.github/workflows/backup.yml`). This guide puts one copy back into a database.

**Test on the preview database first.** Restoring replaces every table in the database you point it at.

## Before you start

- **`BACKUP_KEY`**: the key the copies are encrypted with. It is in GitHub secrets, and GitHub never shows a secret
  again, so keep your own copy in your password manager when you make it. Without it no backup can be opened.
  To make one: `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"` (43 characters).
- **PostgreSQL 17 tools** (`pg_restore`) on the laptop. In PowerShell:
  `winget install -e --id PostgreSQL.PostgreSQL.17`. They land in `C:\Program Files\PostgreSQL\17\bin\`.
- **The target database's address in session mode.** In Supabase: open the project, click **Connect**, pick
  **Session pooler**, and copy the URI (it ends in `:5432/postgres`). Put in the database password where it says
  `[YOUR-PASSWORD]`; if the password has `@`, `#`, `%`, `/`, `:` or `?` in it, write those as `%40`, `%23`, `%25`,
  `%2F`, `%3A` and `%3F`. Session mode, not the transaction-mode address (`:6543`) the app uses: `pg_restore` needs it.

## Steps

1. **Download a copy.** On GitHub, open the youtubeIQ repository, click **Actions**, then **Backup** on the left.
   Click the run you want (each date is one night), scroll to **Artifacts** and click `youtubeiq-backup-...`.
   A zip downloads.
   *Want a fresh one?* Click **Run workflow** on the Backup page first and wait about 2 minutes.
2. **Unzip it.** Right-click the zip in Downloads, **Extract All**. Inside is `youtubeiq.dump.enc`.
3. **Decrypt it.** In PowerShell, in the youtubeIQ folder:

   ```powershell
   cd C:\Users\HUAWEI\Downloads\youtubeiq
   $env:BACKUP_KEY = Read-Host 'BACKUP_KEY'
   node server/backup-crypt.ts decrypt "$HOME\Downloads\youtubeiq-backup-XXXX\youtubeiq.dump.enc" "$HOME\Downloads\youtubeiq.dump"
   Remove-Item Env:BACKUP_KEY
   ```

   Replace `youtubeiq-backup-XXXX` with the folder you extracted. "Could not decrypt: wrong BACKUP_KEY or a damaged
   file" means the key is not the one the copy was made with.
4. **Restore it.** Still in PowerShell (paste the session-mode address from *Before you start* when asked):

   ```powershell
   $db = Read-Host 'Database address (session pooler, :5432)'
   & 'C:\Program Files\PostgreSQL\17\bin\pg_restore.exe' --clean --if-exists --no-owner --no-privileges --dbname="$db" "$HOME\Downloads\youtubeiq.dump"
   ```

   It prints nothing when all went well. Warnings about `schema "public" already exists` are harmless.
5. **Check it.** Open youtubeIQ against that database (the preview address for the preview project). The channels,
   keywords and job log of the night of the copy are there.
6. **Delete the plain copy.** `Remove-Item "$HOME\Downloads\youtubeiq.dump"`. It holds the whole database
   unencrypted (YouTube data and the encrypted Google sign-in, but still).

## What a copy holds

youtubeIQ's own tables (the `public` schema; Supabase's own schemas such as `auth` are left out): tracked channels, saved keywords, settings, the job log, and YouTube numbers of the last 30 days.
The saved Google sign-in for Top Search Terms is in it encrypted with `TOKEN_KEY` (a separate secret), so a leaked
copy can't use it.
