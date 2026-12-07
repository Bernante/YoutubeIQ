# 05: Server setup files

**What to build:** Everything the cloud server needs, kept in the repo with no secrets in it: a one-time setup script for a fresh Ubuntu e2-micro (Node 24, Caddy, time zone Asia/Manila, app user, folders), the Caddy config for the DuckDNS name with automatic HTTPS, a systemd service for the server, and systemd timers for the hourly job and the 03:00 daily job.

**Blocked by:** 02 (Server can run on a network address).

**Status:** implemented

- [x] Setup script is safe to run again (re-running changes nothing that is already right).
- [x] Caddy serves HTTPS for the address in `.env` and forwards to the Node server on loopback only.
- [x] The server service restarts on failure and starts at boot.
- [x] Hourly and daily timers are persistent (a missed run starts after a reboot) and never start a second copy of a running job.
- [x] Server time zone is Asia/Manila; quota days stay on Pacific time in code.
- [x] Firewall leaves only SSH, 80 and 443 open.
- [x] A short README in the setup folder says what each file does.
