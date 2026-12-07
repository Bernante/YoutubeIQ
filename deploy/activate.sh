#!/usr/bin/env bash
# Makes an unpacked release the live one (run by youtubeiq-receive as the youtubeiq user):
#   bash /opt/youtubeiq/releases/<commit>/deploy/activate.sh <commit>
# A release that fails its checks is never switched to, so the running version stays. A release that does not answer
# within 20 seconds of the restart is switched back to the previous one.
set -euo pipefail

APP_DIR=/opt/youtubeiq
KEEP=5 # release folders kept, newest first (the live and previous ones are always kept)
sha=$1
new=$APP_DIR/releases/$sha
say() { printf '%s\n' "$*"; }
fail() { printf 'DEPLOY FAILED: %s\n' "$*" >&2; exit 1; }
LOGS="See why on the server: sudo journalctl -u youtubeiq -n 50"

say "Checking ${sha:0:7}"
for need in server/main.ts server/job.ts dist/index.html package.json; do
  [[ -f $new/$need ]] || fail "the release has no $need. The running version is untouched."
done
# Loads every server module without starting anything: a syntax error or a missing file stops here.
node --disable-warning=ExperimentalWarning --input-type=module \
  -e "await import('$new/server/boot.ts'); await import('$new/server/jobs.ts');" \
  || fail "the new code does not load. The running version is untouched."

# The live release folder; empty on the first deploy (-e: only if 'current' exists and points somewhere real).
previous=$(readlink -e "$APP_DIR/current" || true)
was=${previous##*/}; was=${was:0:7} # its short name, for messages
# Points 'current' at a release in one step (a rename), so the app never sees a half-switched folder.
switch_to() { ln -sfn "$1" "$APP_DIR/current.next" && mv -Tf "$APP_DIR/current.next" "$APP_DIR/current"; }
port=$({ grep -E '^PORT=' "$APP_DIR/.env" || true; } | tail -1 | cut -d= -f2- | tr -d '\r"'\'' ')
port=${port:-4545}
answers() {
  for _ in $(seq 20); do
    curl -fsS -o /dev/null --max-time 2 "http://127.0.0.1:$port/" 2>/dev/null && return 0
    sleep 1
  done
  return 1
}
# A release that crashes at start makes systemd retry it until it hits the unit's start limit (5 in 5 minutes) and
# then refuse restarts; reset-failed clears that, so going back to the previous release can always start.
restart() { sudo -n /usr/bin/systemctl reset-failed youtubeiq.service && sudo -n /usr/bin/systemctl restart youtubeiq.service; }
NO_RESTART="could not restart the web server (is /etc/sudoers.d/youtubeiq-deploy in place? run setup.sh)."

switch_to "$new"
if ! restart; then
  [[ -z $previous ]] || switch_to "$previous"
  fail "$NO_RESTART The running version is untouched."
fi
if ! answers; then
  if [[ -n $previous && $previous != "$new" ]]; then
    switch_to "$previous"
    restart || fail "${sha:0:7} did not answer, and going back to $was: $NO_RESTART $LOGS"
    answers && fail "${sha:0:7} did not answer after the restart, so the server went back to $was. $LOGS"
    fail "${sha:0:7} did not answer, and $was did not either after going back. $LOGS"
  fi
  fail "${sha:0:7} did not answer after the restart (there is no earlier version to go back to). $LOGS"
fi
say "Live: ${sha:0:7}"

# Old releases: keep the newest $KEEP, plus the live and previous ones.
find "$APP_DIR/releases" -mindepth 1 -maxdepth 1 -type d ! -name '.*' -printf '%T@ %p\n' | sort -rn | tail -n +$((KEEP + 1)) \
  | while read -r _ old; do
      [[ $old == "$new" || $old == "$previous" ]] || rm -rf -- "$old"
    done
