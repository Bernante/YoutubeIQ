#!/usr/bin/env bash
# Sets up a fresh Ubuntu server (Google Cloud e2-micro) to run youtubeIQ. See deploy/README.md.
#
#   sudo bash deploy/setup.sh
#
# Safe to run again: every step checks first and changes only what is not already right.
# Run it once on the bare server, and again after the first deploy has put the code and .env in /opt/youtubeiq:
# the web server, the jobs and Caddy are switched on only once those are there.
set -euo pipefail

APP_USER=youtubeiq
APP_DIR=/opt/youtubeiq
NODE_MAJOR=24
TIME_ZONE=Asia/Manila
SWAP_FILE=/swapfile
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

step() { printf '\n== %s\n' "$*"; }
ok() { printf '   %s\n' "$*"; }
die() { printf '\nSTOPPED: %s\n' "$*" >&2; exit 1; }

[[ $EUID -eq 0 ]] || die "run it as root: sudo bash $0"
# shellcheck source=/dev/null
. /etc/os-release
[[ ${ID:-} == ubuntu ]] || die "this script is for Ubuntu (found ${ID:-unknown})."

# ── Packages ───────────────────────────────────────────────────────────────
step "Packages: Node $NODE_MAJOR, Caddy, git, sqlite3, firewall"
export DEBIAN_FRONTEND=noninteractive

# Adds an apt source (signing key + one-line list) unless it is already there.
add_apt_source() {
  local name=$1 key_url=$2 keyring=$3 line=$4
  local list=/etc/apt/sources.list.d/$name.list
  if [[ ! -s $keyring ]]; then
    curl -fsSL "$key_url" | gpg --batch --yes --dearmor -o "$keyring"
    chmod 644 "$keyring"
  fi
  if [[ "$(cat "$list" 2>/dev/null)" != "$line" ]]; then
    printf '%s\n' "$line" > "$list"
    NEED_APT_UPDATE=1
  fi
}

apt-get update -qq
# --no-upgrade: a re-run installs what is missing but never moves Node or Caddy to a new version under the running app.
apt-get install -y -qq --no-upgrade ca-certificates curl gnupg git sqlite3 ufw >/dev/null
NEED_APT_UPDATE=0
install -d -m 755 /etc/apt/keyrings
add_apt_source nodesource https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key /etc/apt/keyrings/nodesource.gpg \
  "deb [signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_$NODE_MAJOR.x nodistro main"
add_apt_source caddy-stable https://dl.cloudsmith.io/public/caddy/stable/gpg.key /etc/apt/keyrings/caddy-stable.gpg \
  "deb [signed-by=/etc/apt/keyrings/caddy-stable.gpg] https://dl.cloudsmith.io/public/caddy/stable/deb/debian any-version main"
[[ $NEED_APT_UPDATE -eq 0 ]] || apt-get update -qq
apt-get install -y -qq --no-upgrade nodejs caddy >/dev/null
[[ "$(node --version)" == v$NODE_MAJOR.* ]] || die "expected Node $NODE_MAJOR, got $(node --version)."
ok "node $(node --version), $(caddy version | cut -d' ' -f1) caddy, git, sqlite3"

# ── Time zone ──────────────────────────────────────────────────────────────
step "Time zone: $TIME_ZONE"
if [[ "$(timedatectl show -p Timezone --value)" != "$TIME_ZONE" ]]; then
  timedatectl set-timezone "$TIME_ZONE"
fi
ok "$(date '+%Y-%m-%d %H:%M %Z')"

# ── Swap ───────────────────────────────────────────────────────────────────
# The e2-micro has 1 GB of memory; 1 GB of swap keeps `npm ci` and the page build from running out.
step "Swap: 1 GB at $SWAP_FILE"
if [[ ! -f $SWAP_FILE ]]; then
  fallocate -l 1G "$SWAP_FILE"
  chmod 600 "$SWAP_FILE"
  mkswap "$SWAP_FILE" >/dev/null
fi
swapon --show=NAME --noheadings | grep -qx "$SWAP_FILE" || swapon "$SWAP_FILE"
grep -q "^$SWAP_FILE " /etc/fstab || echo "$SWAP_FILE none swap sw 0 0" >> /etc/fstab
ok "$(free -h | awk '/^Swap:/ {print $2}') swap"

# ── App user and folders ───────────────────────────────────────────────────
step "App user '$APP_USER' and $APP_DIR"
if ! id -u "$APP_USER" >/dev/null 2>&1; then
  # A system user with no password; deploys reach it with an SSH key (ticket 07).
  useradd --system --user-group --home-dir "$APP_DIR" --shell /bin/bash "$APP_USER"
fi
install -d -m 750 -o "$APP_USER" -g "$APP_USER" "$APP_DIR" "$APP_DIR/data" "$APP_DIR/releases"
# GitHub's deploy key goes in authorized_keys (the wizard adds it, limited to youtubeiq-receive).
install -d -m 700 -o "$APP_USER" -g "$APP_USER" "$APP_DIR/.ssh"
[[ -f $APP_DIR/.ssh/authorized_keys ]] || install -m 600 -o "$APP_USER" -g "$APP_USER" /dev/null "$APP_DIR/.ssh/authorized_keys"
if [[ -f $APP_DIR/.env ]]; then
  chown "$APP_USER:$APP_USER" "$APP_DIR/.env"
  chmod 600 "$APP_DIR/.env" # it holds the API keys and the Google client secret
fi
ok "$(stat -c '%U %a' "$APP_DIR") $APP_DIR: data/ for the database, releases/ for the code, current -> the live release"

# ── Firewall ───────────────────────────────────────────────────────────────
# Only SSH, web (80) and HTTPS (443; UDP for HTTP/3) come in. The Node server's own port stays closed.
step "Firewall: only SSH, 80 and 443 open"
ufw default deny incoming >/dev/null
ufw default allow outgoing >/dev/null
ufw allow 22/tcp >/dev/null   # SSH first, so turning the firewall on never locks us out
ufw allow 80/tcp >/dev/null
ufw allow 443/tcp >/dev/null
ufw allow 443/udp >/dev/null
ufw status | grep -q '^Status: active' || ufw --force enable >/dev/null
ok "$(ufw status | head -1)"

# ── Deploys ────────────────────────────────────────────────────────────────
# Each push to main arrives over SSH as a release (ticket 07). The deploy key may only run youtubeiq-receive, and the
# app user may only restart the web server as root.
step "Deploys: receive command and restart permission"
if ! cmp -s "$HERE/youtubeiq-receive" /usr/local/bin/youtubeiq-receive; then
  install -m 755 "$HERE/youtubeiq-receive" /usr/local/bin/youtubeiq-receive
  ok "installed /usr/local/bin/youtubeiq-receive"
fi
sudoers=$(mktemp)
# reset-failed lets a rollback start the web server even after a broken release used up systemd's start limit.
printf '%s ALL=(root) NOPASSWD: /usr/bin/systemctl reset-failed youtubeiq.service, /usr/bin/systemctl restart youtubeiq.service\n' \
  "$APP_USER" > "$sudoers"
if ! cmp -s "$sudoers" /etc/sudoers.d/youtubeiq-deploy; then
  visudo -cqf "$sudoers" || die "the sudo rule for deploys is not valid."
  install -m 440 "$sudoers" /etc/sudoers.d/youtubeiq-deploy
  ok "installed /etc/sudoers.d/youtubeiq-deploy"
fi
rm -f "$sudoers"
ok "$(grep -c . "$APP_DIR/.ssh/authorized_keys") deploy key(s) in $APP_DIR/.ssh/authorized_keys"

# ── systemd: web server and job timers ─────────────────────────────────────
step "Services: web server, hourly job, daily job (03:00), backup (02:30)"
UNITS=(youtubeiq.service youtubeiq-job@.service youtubeiq-hourly.timer youtubeiq-daily.timer youtubeiq-backup.timer)
TIMERS=(youtubeiq-hourly.timer youtubeiq-daily.timer youtubeiq-backup.timer)
UNITS_CHANGED=0
SERVER_UNIT_CHANGED=0 # only a change to the web server's own unit needs it restarted
for unit in "${UNITS[@]}"; do
  if ! cmp -s "$HERE/$unit" "/etc/systemd/system/$unit"; then
    install -m 644 "$HERE/$unit" "/etc/systemd/system/$unit"
    UNITS_CHANGED=1
    [[ $unit != youtubeiq.service ]] || SERVER_UNIT_CHANGED=1
    ok "installed $unit"
  fi
done
[[ $UNITS_CHANGED -eq 0 ]] || systemctl daemon-reload
systemctl enable youtubeiq.service "${TIMERS[@]}" >/dev/null 2>&1

APP_READY=1
for need in current/server/main.ts current/dist/index.html .env; do
  [[ -e $APP_DIR/$need ]] || { APP_READY=0; ok "not started yet: $APP_DIR/$need is missing (the first deploy adds the code; the wizard adds .env)"; }
done
if [[ $APP_READY -eq 1 ]]; then
  if [[ $SERVER_UNIT_CHANGED -eq 1 ]] && systemctl is-active -q youtubeiq.service; then
    systemctl restart youtubeiq.service
  else
    systemctl start youtubeiq.service
  fi
  systemctl start "${TIMERS[@]}"
  ok "web server $(systemctl is-active youtubeiq.service); next hourly run: $(systemctl show -p NextElapseUSecRealtime --value youtubeiq-hourly.timer)"
fi

# ── Caddy (HTTPS) ──────────────────────────────────────────────────────────
step "HTTPS: Caddy for the address in .env"
# Reads one KEY=value line from .env without running it as a script (the file holds secrets).
# A missing key gives an empty value (grep finding nothing must not stop the script).
env_value() { { grep -E "^$1=" "$APP_DIR/.env" || true; } | tail -1 | cut -d= -f2- | tr -d '\r' | sed -E 's/^["'\'']|["'\'']$//g'; }

if [[ ! -f $APP_DIR/.env ]]; then
  ok "skipped: no $APP_DIR/.env yet. Run this script again once it is there."
else
  public_url=$(env_value PUBLIC_URL)
  [[ $public_url =~ ^https://([a-z0-9.-]+)/?$ ]] || die "PUBLIC_URL in .env must be https://<your address>, like https://youtubeiq.duckdns.org (found '${public_url:-nothing}')."
  host=${BASH_REMATCH[1]}
  port=$(env_value PORT); port=${port:-4545}
  [[ $port =~ ^[0-9]+$ ]] || die "PORT in .env must be a number (found '$port')."
  listen=$(env_value HOST)
  [[ -z $listen || $listen == 127.0.0.1 || $listen == localhost ]] \
    || die "HOST in .env is '$listen'. Leave it out (or 127.0.0.1): only Caddy may reach the Node server."

  rendered=$(mktemp)
  trap 'rm -f "$rendered"' EXIT
  sed -e "s/__HOST__/$host/" -e "s/__PORT__/$port/" "$HERE/Caddyfile" > "$rendered"
  caddy validate --adapter caddyfile --config "$rendered" >/dev/null 2>&1 || die "the Caddy config for $host is not valid: caddy validate --adapter caddyfile --config $rendered"
  systemctl enable --now caddy >/dev/null 2>&1
  if ! cmp -s "$rendered" /etc/caddy/Caddyfile; then
    install -m 644 "$rendered" /etc/caddy/Caddyfile
    systemctl reload caddy
    ok "Caddy now serves https://$host"
  else
    ok "Caddy already serves https://$host"
  fi
fi

step "Done"
