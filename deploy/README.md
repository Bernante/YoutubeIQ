# deploy/: the cloud server's setup

Everything the Google Cloud server needs to run youtubeIQ. None of these files holds a secret: the keys live only in `/opt/youtubeiq/.env` on the server.

The setup wizard (ticket 08) runs `setup.sh` for you. Run it by hand only to repair a server.

## On the server

| Where | What |
|---|---|
| `/opt/youtubeiq` | The code (put there by each deploy), `.env` (keys and settings, readable only by the app) and `data/` (the database). Owned by the `youtubeiq` user. |
| `https://<PUBLIC_URL>` | Caddy, the HTTPS front door. It forwards to the Node server on `127.0.0.1:4545`, which nothing else can reach. |
| Time zone | Asia/Manila. The daily job runs at 03:00 Manila time. YouTube's quota day still resets at midnight Pacific (the app counts that itself). |

## Files

| File | What it does |
|---|---|
| `setup.sh` | Sets up a fresh Ubuntu server: Node 24, Caddy, git, sqlite3, the Manila time zone, 1 GB of swap (the server has only 1 GB of memory), the `youtubeiq` user and folders, the firewall (only SSH, 80 and 443 open), the services below, and Caddy for the address in `.env`. It is safe to run again: each step checks first and changes only what is not already right. Run it once on the bare server and once more after the first deploy has put the code and `.env` in place. Until then it installs the services but does not start them. |
| `Caddyfile` | Template for Caddy. `setup.sh` fills in the address from `PUBLIC_URL` and the port from `PORT`, checks it with `caddy validate`, and installs it as `/etc/caddy/Caddyfile`. Caddy gets and renews the HTTPS certificate by itself. |
| `youtubeiq.service` | The web server (`node server/main.ts`). Starts at boot and restarts if it crashes; gives up after 5 failed starts in 5 minutes (usually a broken `.env`). It may write only `data/`. |
| `youtubeiq-job@.service` | One run of a job (`node server/job.ts hourly` or `daily`). Stopped after 1 hour. systemd never starts a second copy while one is running, and the app's job lock refuses one too. |
| `youtubeiq-hourly.timer` | Starts the hourly job at the top of every hour. |
| `youtubeiq-daily.timer` | Starts the daily job at 03:00 Manila time. |
| `youtubeiq-backup.timer` | Starts the backup at 02:30 Manila time: a safe copy of the database (SQLite's `VACUUM INTO`, taken while the app runs), zipped and uploaded to the `BACKUP_BUCKET` bucket. A failed backup sends one Telegram message. |
| `backup-lifecycle.json` | The bucket's rule: delete copies older than 14 days. The wizard applies it with `gcloud storage buckets update gs://BUCKET --lifecycle-file=deploy/backup-lifecycle.json`. |
| `RESTORE.md` | Step by step: bring a backup back. |

Both timers are persistent: a run missed while the server was off starts right after it boots.

## Handy commands (on the server)

```bash
sudo systemctl status youtubeiq                 # is the web server running?
sudo journalctl -u youtubeiq -n 50              # its last 50 log lines
systemctl list-timers 'youtubeiq-*'             # when the jobs run next, and last ran
sudo journalctl -u 'youtubeiq-job@*' -n 50      # the jobs' last log lines
sudo systemctl start youtubeiq-job@hourly       # run the hourly job now
sudo ufw status                                 # firewall: only 22, 80 and 443
sudo apt-get install --only-upgrade nodejs caddy && sudo systemctl restart youtubeiq caddy   # update Node and Caddy (setup.sh never does)
```

The backup signs in to Cloud Storage as the VM itself (its service account), so no key file is kept on the server. For that the VM needs the **Storage: Read Write** access scope, and its service account needs the **Storage Object Creator** role on the bucket. The bucket lives in `us-central1`, like the VM.

Google Cloud also has its own firewall in front of the server. The wizard allows HTTP and HTTPS there (the VM's "Allow HTTP/HTTPS traffic" boxes).
