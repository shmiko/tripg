#!/bin/bash
# Install next to passenger.js, outside the public document root.
set -euo pipefail
umask 077
root=$(cd "$(dirname "$0")" && pwd -P)
cd "$root"
state="$root/.calmapit-deploy"
releases="$state/releases"
repo=https://github.com/shmiko/tripg.git
health=https://tripg.calmapit.com/health
export GIT_TERMINAL_PROMPT=0
export PATH="$PATH:/usr/local/cpanel/3rdparty/bin"
# Cron may run a different Git and curl from the interactive Terminal.
ca_bundle=/etc/pki/tls/certs/ca-bundle.crt
if [[ -r "$ca_bundle" ]]; then
  export GIT_SSL_CAINFO="${GIT_SSL_CAINFO:-$ca_bundle}"
  export CURL_CA_BUNDLE="${CURL_CA_BUNDLE:-$ca_bundle}"
fi
log() { echo "$(date -u +%FT%TZ) $*"; }
fail() { log "$*" >&2; exit 1; }
save() { printf '%s\n' "$2" > "$state/$1.new"; mv -f "$state/$1.new" "$state/$1"; }
read_state() { if [[ -f "$state/$1" ]]; then cat "$state/$1"; else echo "$2"; fi; }
restart() { touch "$root/tmp/restart.txt"; }
rollback() {
  local old bad old_token prior
  read -r old bad old_token prior < "$state/pending"
  if [[ "$old" == original ]]; then save current original
  else save current "$old $old_token"; fi
  save previous "$prior"
  restart
  save failed "$bad"
  rm -f "$state/pending"
  log "Restored $old after an unsuccessful activation of $bad. Check Passenger and /health."
}

[[ -f app.js && -f passenger.js ]] || fail 'Install deploy.sh and passenger.js beside app.js.'
mkdir -p "$releases" "$root/tmp"
exec 9>"$state/lock"
command -v flock >/dev/null || fail 'flock is required.'
flock -n 9 || { log 'Another deployment is running.'; exit 0; }
if [[ -f "$state/pending" ]]; then
  rollback
  exit 1
fi
read -r active token <<< "$(read_state current original)"
previous=$(read_state previous none)
case "${1:-update}" in
  status)
    log "Selected $active | Previous $previous | Failed $(read_state failed none) | Paused $(read_state paused no) | App runs Node $(read_state node unknown)"
    exit 0 ;;
  pause) save paused yes; log 'Paused.'; exit 0 ;;
  rollback)
    [[ "$previous" == original || ( "$previous" =~ ^[0-9a-f]{40}$ && -f "$releases/$previous/app.js" ) ]] || fail 'No previous release.'
    save paused yes
    if [[ "$previous" == original ]]; then save current original
    else save current "$previous $(openssl rand -hex 16)"; fi
    restart
    save previous "$active"
    log "Selected $previous and paused updates. Check /health."
    exit 0 ;;
  resume) rm -f "$state/paused" "$state/failed"; log 'Resumed. Next scheduled check will retry.'; exit 0 ;;
  update) [[ ! -f "$state/paused" ]] || exit 0 ;;
  check) ;;
  *) fail 'Use check, update, status, pause, rollback or resume.' ;;
esac

# Cron has a minimal PATH. Use the app's CloudLinux environment, never its
# node_modules symlink. cPanel keeps the old environment after a version change,
# so match the version that passenger.js recorded. A PATH set by hand wins.
bins=("$HOME/nodevenv/${root#"$HOME"/}"/*/bin/node)
if [[ ${#bins[@]} == 1 && -x "${bins[0]}" ]]; then
  export PATH="$(dirname "${bins[0]}"):$PATH"
elif [[ ${#bins[@]} -gt 1 && "$PATH" != "$HOME/nodevenv/"* ]]; then
  running=$(read_state node unknown)
  for bin in "${bins[@]}"; do
    version=$("$bin" -v 2>/dev/null || true)
    if [[ "${version%%.*}" == "v${running%%.*}" ]]; then
      export PATH="$(dirname "$bin"):$PATH"
      running=found
      break
    fi
  done
  [[ "$running" == found ]] || fail "Several Node versions and none matches the app ($running). Install the current passenger.js, restart the app and open the site once."
fi
for tool in node npm git curl openssl timeout; do command -v "$tool" >/dev/null || fail "Missing $tool"; done
remote() {
  local ref
  ref=$(timeout 45 git ls-remote --exit-code "$repo" refs/heads/main)
  [[ "$ref" =~ ^[0-9a-f]{40}[[:space:]]refs/heads/main$ ]] || fail 'Invalid main revision.'
  echo "${ref:0:40}"
}
target=$(remote)
if [[ "${1:-update}" == check ]]; then
  log "GitHub main $target | Node $(node -v) | npm $(npm -v)"
else
  [[ "$active" != "$target" && "$(read_state failed none)" != "$target" ]] || exit 0
fi

# Only clean our own staging directory and obsolete releases.
stage="$state/incoming"
rm -rf -- "$stage"
for dir in "$releases"/*; do
  name=${dir##*/}
  if [[ "$name" =~ ^[0-9a-f]{40}$ && "$name" != "$active" && "$name" != "$previous" ]]; then
    rm -rf -- "$dir"
  fi
done
trap 'rm -rf -- "$stage"' EXIT
log "Preparing $target with $(git --version) at $(command -v git)"
# Older cPanel Git lacks clone --no-tags and the global -C option. Only
# main's verified HEAD is used, and the entire Git metadata directory is removed.
timeout 120 git clone --quiet --single-branch --depth 1 --branch main "$repo" "$stage"
checked_out=$(cd "$stage" && git rev-parse HEAD)
[[ "$checked_out" == "$target" ]] || fail 'main changed during clone. Will retry.'
rm -rf -- "$stage/.git"
(
  cd "$stage"
  timeout 180 npm ci --prefix "$stage" --omit=dev --ignore-scripts --no-audit --no-fund --loglevel=error
  timeout 30 node scripts/preflight.js --release
)
if [[ "${1:-update}" == check ]]; then log 'Check passed. No activation.'; exit 0; fi
latest=$(remote)
[[ "$latest" == "$target" ]] || fail 'main advanced. Will retry.'
if [[ ! -d "$releases/$target" ]]; then mv "$stage" "$releases/$target"; fi
attempt=$(openssl rand -hex 16)
# Keep recovery data until the new worker has confirmed its database connection.
save pending "$active $target ${token:-original} $previous"
trap 'rollback; exit 1' HUP INT TERM
save current "$target $attempt"
restart
marker="$state/ready-$attempt"
for i in {1..15}; do
  code=$(curl -q -s --max-time 5 -o /dev/null -w '%{http_code}' "$health?deploy=$attempt" || true)
  if [[ ( "$code" == 200 || "$code" == 401 ) && -f "$marker" && "$(cat "$marker")" == "$target" ]]; then
    save previous "$active"
    trap - HUP INT TERM
    rm -f "$state/pending"
    rm -f "$state/failed"
    for file in "$state"/ready-*; do
      if [[ "$file" != "$marker" ]]; then rm -f -- "$file"; fi
    done
    log "Healthy $target | Previous $active"
    exit 0
  fi
  sleep 2
done
rollback
exit 1
