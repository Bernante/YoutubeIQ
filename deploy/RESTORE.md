# Bring back a backup

Every night at 02:30 (Manila time) the server puts a zipped copy of the database in the Cloud Storage bucket named by `BACKUP_BUCKET` in `.env`, named like `youtubeiq-2026-12-18T18-30-00Z.db.gz`. The time in the name is UTC, so 18:30Z is 02:30 in Manila. The bucket deletes copies older than 14 days by itself.

Run these on the server: open the VM's **SSH** button in Google Cloud. `gcloud` comes with Google's Ubuntu images; if it is missing, run `sudo snap install google-cloud-cli --classic`.

**1. See which copies there are** (replace `BUCKET` with the value of `BACKUP_BUCKET`):

```bash
gcloud storage ls -l gs://BUCKET/
```

**2. Download the one you want and unzip it:**

```bash
gcloud storage cp gs://BUCKET/youtubeiq-2026-12-18T18-30-00Z.db.gz /tmp/
gunzip /tmp/youtubeiq-2026-12-18T18-30-00Z.db.gz
```

**3. Check it is a whole, readable database.** It must print `ok`:

```bash
sqlite3 /tmp/youtubeiq-2026-12-18T18-30-00Z.db 'PRAGMA integrity_check'
```

**4. Stop the app and its jobs:**

```bash
sudo systemctl stop youtubeiq youtubeiq-hourly.timer youtubeiq-daily.timer youtubeiq-backup.timer
```

**5. Move the current database aside** (keep it until you are sure; the `-wal` and `-shm` files belong to it):

```bash
sudo sh -c 'cd /opt/youtubeiq/data && mkdir -p before-restore && mv youtubeiq.db* before-restore/'
```

**6. Put the backup in its place:**

```bash
sudo install -o youtubeiq -g youtubeiq -m 640 /tmp/youtubeiq-2026-12-18T18-30-00Z.db /opt/youtubeiq/data/youtubeiq.db
```

**7. Start everything again:**

```bash
sudo systemctl start youtubeiq youtubeiq-hourly.timer youtubeiq-daily.timer youtubeiq-backup.timer
```

**8. Check:** open the dashboard; the competitors and videos from the night of the backup are there. Later, delete the old copy with `sudo rm -r /opt/youtubeiq/data/before-restore`.

If something went wrong, stop the app again (step 4), put the old files back with `sudo sh -c 'mv /opt/youtubeiq/data/before-restore/youtubeiq.db* /opt/youtubeiq/data/'` (after removing the restored `youtubeiq.db`), and start it (step 7).

## Make a backup now

```bash
sudo systemctl start youtubeiq-job@backup
journalctl -u youtubeiq-job@backup -n 5
```
