# deploy/: the cloud server's setup

Everything the Google Cloud server needs to run youtubeIQ. None of these files holds a secret: the keys live only in `/opt/youtubeiq/.env` on the server.

The setup wizard (ticket 08) runs `setup.sh` for you. Run it by hand only to repair a server.

## On the server

| Where | What |
|---|---|
| `/opt/youtubeiq` | `.env` (keys and settings, readable only by the app), `data/` (the database), `releases/` (one folder of code per deploy, the newest 5 kept) and `current` (points at the live release). Owned by the `youtubeiq` user. The app finds `.env` and `data/` through `YOUTUBEIQ_HOME=/opt/youtubeiq`, so every release shares them. |
| `https://<PUBLIC_URL>` | Caddy, the HTTPS front door. It forwards to the Node server on `127.0.0.1:4545`, which nothing else can reach. |
| Time zone | Asia/Manila. The daily job runs at 03:00 Manila time. YouTube's quota day still resets at midnight Pacific (the app counts that itself). |

## Files

| File | What it does |
|---|---|
| `setup.sh` | Sets up a fresh Ubuntu server: Node 24, Caddy, git, sqlite3, the Manila time zone, 1 GB of swap (the server has only 1 GB of memory), the `youtubeiq` user and folders, the firewall (only SSH, 80 and 443 open), the services below, and Caddy for the address in `.env`. It is safe to run again: each step checks first and changes only what is not already right. Run it once on the bare server and once more after the first deploy has put the code and `.env` in place. Until then it installs the services but does not start them. |
| `Caddyfile` | Template for Caddy. `setup.sh` fills in the address from `PUBLIC_URL` and the port from `PORT`, checks it with `caddy validate`, and installs it as `/etc/caddy/Caddyfile`. Caddy gets and renews the HTTPS certificate by itself. |
| `youtubeiq.service` | The web server (`node server/main.ts` in `current`). Starts at boot and restarts if it crashes; gives up after 5 failed starts in 5 minutes (usually a broken `.env`). It may write only `data/`. |
| `youtubeiq-job@.service` | One run of a job (`node server/job.ts hourly` or `daily`). Stopped after 1 hour. systemd never starts a second copy while one is running, and the app's job lock refuses one too. |
| `youtubeiq-hourly.timer` | Starts the hourly job at the top of every hour. |
| `youtubeiq-daily.timer` | Starts the daily job at 03:00 Manila time. |
| `youtubeiq-backup.timer` | Starts the backup at 02:30 Manila time: a safe copy of the database (SQLite's `VACUUM INTO`, taken while the app runs), zipped and uploaded to the `BACKUP_BUCKET` bucket. A failed backup sends one Telegram message. |
| `backup-lifecycle.json` | The bucket's rule: delete copies older than 14 days. The wizard applies it with `gcloud storage buckets update gs://BUCKET --lifecycle-file=deploy/backup-lifecycle.json`. |
| `RESTORE.md` | Step by step: bring a backup back. |
| `youtubeiq-receive` | Installed as `/usr/local/bin/youtubeiq-receive`: the only command GitHub's deploy key may run. It unpacks the release GitHub Actions sends into `releases/<commit>` and runs that release's `activate.sh`. |
| `activate.sh` | Makes a release live: checks its files and that the code loads, points `current` at it, restarts the web server and waits up to 20 seconds for it to answer. A release that fails a check is never switched to; one that does not answer is switched back to the previous release. Then it deletes old releases. |

All timers are persistent: a run missed while the server was off starts right after it boots.

## Deploys

Every push to `main` runs `.github/workflows/deploy.yml` on GitHub: typecheck, tests and the page build happen there, so a broken build never reaches the server and the 1 GB server never builds anything. The workflow then sends the release over SSH as the `youtubeiq` user. It needs three GitHub secrets, which the wizard adds:

| Secret | What |
|---|---|
| `DEPLOY_HOST` | The server's address (its external IP or the DuckDNS name). |
| `DEPLOY_SSH_KEY` | The private half of a key made only for deploys. Its public half is in `/opt/youtubeiq/.ssh/authorized_keys` as `restrict,command="/usr/local/bin/youtubeiq-receive" ssh-ed25519 AAAA… github-deploy`, so it can deploy and nothing else. |
| `DEPLOY_KNOWN_HOSTS` | `<address> ssh-ed25519 AAAA…`: the server's own SSH host key, which `install.sh` prints on the server itself. GitHub connects only if the server proves it is the same machine. |

Until the secrets exist, a push still runs the tests and says "Not deployed". To go back to an earlier release by hand: `sudo -u youtubeiq bash /opt/youtubeiq/releases/<commit>/deploy/activate.sh <commit>`.

## Handy commands (on the server)

Open a terminal on the server with the **SSH** button on its row in Google Cloud (Compute Engine → VM instances).

```bash
sudo nano /opt/youtubeiq/.env && sudo systemctl restart youtubeiq   # change a setting (ALLOWED_EMAILS, TELEGRAM_CHAT_ID, …); Ctrl+O saves, Ctrl+X leaves
sudo systemctl status youtubeiq                 # is the web server running?
sudo journalctl -u youtubeiq -n 50              # its last 50 log lines
systemctl list-timers 'youtubeiq-*'             # when the jobs run next, and last ran
sudo journalctl -u 'youtubeiq-job@*' -n 50      # the jobs' last log lines
sudo systemctl start youtubeiq-job@hourly       # run the hourly job now
sudo ufw status                                 # firewall: only 22, 80 and 443
sudo apt-get install --only-upgrade nodejs caddy && sudo systemctl restart youtubeiq caddy   # update Node and Caddy (setup.sh never does)
```

The backup signs in to Cloud Storage as the VM itself (its service account), so no key file is kept on the server. For that the VM needs the **Storage: Read Write** access scope, and its service account needs two roles on the bucket: **Storage Object Creator** (add copies) and **Storage Object Viewer** (list and download them for a restore). Neither lets it delete or overwrite a copy. The bucket lives in `us-central1`, like the VM.

Google Cloud also has its own firewall in front of the server. The wizard allows HTTP and HTTPS there (the VM's "Allow HTTP/HTTPS traffic" boxes).
