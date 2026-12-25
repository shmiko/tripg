#!/bin/bash
# Offline deployment rehearsal. Requires a populated npm cache or npm access.
set -euo pipefail
cd "$(dirname "$0")/.."
sandbox=$(mktemp -d)
trap 'rm -rf -- "$sandbox"' EXIT
export HOME="$sandbox" GIT_CONFIG_GLOBAL="$sandbox/gitconfig"
export PATH="$sandbox/bin:$PATH"
app="$sandbox/app"
repo="$sandbox/main"
state="$app/.calmapit-deploy"
mkdir "$app" "$repo" "$sandbox/bin"
cp passenger.js deploy.sh app.js "$app/"
echo 'preserve me' > "$app/.htaccess"
cp -r dist scripts *.js package*.json "$repo/"
git init -q -b main "$repo"
git config --global "url.file://$repo.insteadOf" https://github.com/shmiko/tripg.git
commit() {
  git -C "$repo" add .
  git -C "$repo" -c user.name=Test -c user.email=test@example.invalid commit -qm "$1"
  git -C "$repo" rev-parse HEAD
}
# Model the older Git that cron can select on shared hosting. Keep modern
# Git for creating the fixture and exercise the real clone below.
mkdir "$sandbox/cron"
export REAL_GIT=$(command -v git)
cat > "$sandbox/cron/git" <<'SH'
#!/bin/bash
for arg in "$@"; do
  case "$arg" in
    -C|--no-tags) echo "Unsupported Git option $arg" >&2; exit 129 ;;
  esac
done
exec "$REAL_GIT" "$@"
SH
chmod +x "$sandbox/cron/git"
deploy() { PATH="$sandbox/cron:$PATH" bash "$app/deploy.sh" "$@"; }
selected() { cut -d' ' -f1 "$state/current"; }

# Route only the HTTPS wake-up to a new local worker. The request still
# passes through the real staging gate and the release's normal entry point.
cat > "$sandbox/bin/curl" <<'SH'
#!/bin/bash
set -eu
[[ "${!#}" == https://tripg.calmapit.com/health\?deploy=* ]] || exit 1
node - "${!#}" <<'JS'
const { readFileSync } = require('node:fs');
const { createServer } = require('node:http');
const port = createServer();
port.listen(0, '127.0.0.1', () => {
  process.env.PORT = String(port.address().port);
  port.close(async () => {
    process.env.CALMAPIT_STAGE_PASSWORD = 'disposable staging test';
    require('./passenger');
    const url = new URL(process.argv[2]);
    const response = await fetch('http://127.0.0.1:' + process.env.PORT + url.pathname + url.search);
    if (response.status !== 401) process.exit(1);
    const sha = readFileSync('.calmapit-deploy/current', 'utf8').split(' ')[0];
    await require('./.calmapit-deploy/releases/' + sha + '/server').ready();
    setImmediate(() => { console.log(response.status); process.exit(0); });
  });
});
JS
SH
chmod +x "$sandbox/bin/curl"
if [[ "${1:-}" != --disposable-mysql ]]; then
  # Never connect to an inherited database by default.
  export CALMAPIT_DB_DRIVER=mysql CALMAPIT_DB_NAME=test CALMAPIT_DB_USER=test CALMAPIT_DB_PASSWORD=test
  echo 'exports.connect = async () => ({ health: async () => {} });' > "$repo/mysql.js"
fi
first=$(commit first)
deploy check
[[ ! -e "$state/current" ]]
deploy update
[[ "$(selected)" == "$first" ]]
before=$(cat "$state/current")
deploy update
[[ "$(cat "$state/current")" == "$before" ]]

# A broken frontend must fail before changing the pointer.
mv "$repo/dist/index.html" "$sandbox/index.html"
commit broken >/dev/null
if deploy update; then exit 1; fi
[[ "$(selected)" == "$first" ]]
mv "$sandbox/index.html" "$repo/dist/index.html"
echo '// second' >> "$repo/server.js"
second=$(commit second)
deploy update
[[ "$(selected)" == "$second" ]]
healthy=$(cat "$state/current")

# A 401 without a readiness marker could come from a stale worker.
echo '// third' >> "$repo/server.js"
third=$(commit third)
printf '#!/bin/bash\necho 401\n' > "$sandbox/bin/curl"
printf '#!/bin/bash\nexit 0\n' > "$sandbox/bin/sleep"
chmod +x "$sandbox/bin/sleep"
if deploy update; then exit 1; fi
[[ "$(cat "$state/current")" == "$healthy" && "$(cat "$state/failed")" == "$third" ]]
deploy update
deploy rollback
deploy update
[[ "$(selected)" == "$first" && -f "$state/paused" ]]
deploy resume
[[ ! -f "$state/paused" && ! -f "$state/failed" ]]
restored=$(cat "$state/current")
echo "$first $third ${restored#* } $second" > "$state/pending"
echo "$third invalid" > "$state/current"
if deploy update; then exit 1; fi
[[ "$(cat "$state/current")" == "$restored" && ! -f "$state/pending" ]]
# After a Node upgrade cPanel leaves the old environment beside the new one.
major=$(node -p 'process.versions.node.split(".")[0]')
real=$(command -v node)
for v in 1 "$major"; do mkdir -p "$sandbox/nodevenv/app/$v/bin"; done
printf '#!/bin/bash\n[[ "$1" == -v ]] && echo v1.2.3 && exit\necho "Wrong Node" >&2\nexit 1\n' > "$sandbox/nodevenv/app/1/bin/node"
printf '#!/bin/bash\nexec "%s" "$@"\n' "$real" > "$sandbox/nodevenv/app/$major/bin/node"
chmod +x "$sandbox"/nodevenv/app/*/bin/node
[[ "$(cat "$state/node")" == "$(node -p process.versions.node)" ]]
deploy check
# Without a note from the app, stop instead of guessing.
mv "$state/node" "$sandbox/node-note"
if deploy check; then exit 1; fi
PATH="$sandbox/nodevenv/app/$major/bin:$sandbox/cron:$PATH" bash "$app/deploy.sh" check
mv "$sandbox/node-note" "$state/node"
# The other direction, as if the upgrade had been undone.
echo 1.2.3 > "$state/node"
if deploy check; then exit 1; fi
grep -qx 'preserve me' "$app/.htaccess"
deploy status
echo 'Deployment rehearsal passed.'
