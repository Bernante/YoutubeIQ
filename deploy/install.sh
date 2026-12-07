#!/usr/bin/env bash
# First install on the server, run by the cloud setup wizard (scripts/cloud-setup-wizard.sh, stage "Set up the server")
# from an unpacked server-setup.tgz:
#
#   sudo bash yiq-setup/deploy/install.sh
#
# Next to deploy/ it expects server.env (the server's .env, made by the wizard) and deploy_key.pub (the public half of
# GitHub's deploy key). Safe to run again. It ends by printing the server's SSH host key for the wizard.
set -euo pipefail

APP_DIR=/opt/youtubeiq
APP_USER=youtubeiq
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
die() { printf '\nSTOPPED: %s\n' "$*" >&2; exit 1; }

[[ $EUID -eq 0 ]] || die "run it with sudo."
[[ -f $HERE/server.env ]] || die "no server.env next to deploy/."
[[ -f $HERE/deploy_key.pub ]] || die "no deploy_key.pub next to deploy/."
pubkey=$(tr -d '\r' < "$HERE/deploy_key.pub")
[[ $pubkey =~ ^ssh-ed25519\ [A-Za-z0-9+/]+=*(\ .*)?$ ]] || die "deploy_key.pub is not an ed25519 public key."

# 1. The machine: packages, user, folders, firewall, services (setup.sh is safe to run again).
bash "$HERE/deploy/setup.sh"

# 2. The server's settings and keys, readable only by the app. The uploaded copy is deleted.
install -o "$APP_USER" -g "$APP_USER" -m 600 "$HERE/server.env" "$APP_DIR/.env"
rm -f "$HERE/server.env"
printf '\n   installed %s/.env\n' "$APP_DIR"

# 3. GitHub's deploy key: it may run youtubeiq-receive and nothing else.
line="restrict,command=\"/usr/local/bin/youtubeiq-receive\" $pubkey"
if ! grep -qxF "$line" "$APP_DIR/.ssh/authorized_keys"; then
  printf '%s\n' "$line" >> "$APP_DIR/.ssh/authorized_keys"
  printf '   added the deploy key to %s/.ssh/authorized_keys\n' "$APP_DIR"
fi

# 4. Again, now that .env is there: Caddy gets the HTTPS certificate for PUBLIC_URL.
bash "$HERE/deploy/setup.sh"

printf '\nHOST KEY: %s\n' "$(cut -d' ' -f1,2 /etc/ssh/ssh_host_ed25519_key.pub)"
