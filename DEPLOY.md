# Automatic updates for tripg.calmapit.com

After setup, cPanel checks the public `shmiko/tripg` repository every five minutes. A change on **main** is a deployment instruction. Protect that branch, restrict who can push, and review and test PRs before merging. The updater does not wait for GitHub checks. It runs its own checks on the host. No GitHub token, SSH key, staging password or database credentials belong in cron.

## One-time setup

Start after the deployment PR is merged. Back up the existing private app folder and MariaDB database. Confirm the working site and [health check](https://tripg.calmapit.com/health) with your staging login. Disable other automatic pulls into the same folder.

1. In **Setup Node.js App**, open **tripg.calmapit.com**. Note the exact **Application root**. These examples use `tripg`. Replace that folder name everywhere below if yours differs. The private application root must be outside every public document root.
2. In **File Manager**, open that folder and confirm it contains the working `app.js`. Upload just [deploy.sh](https://github.com/shmiko/tripg/raw/refs/heads/main/deploy.sh) and [passenger.js](https://github.com/shmiko/tripg/raw/refs/heads/main/passenger.js) from the reviewed main branch alongside it. Save the raw files with those exact names and Unix line endings. Keep all existing files, the node_modules symlink and environment settings. These two files stay in place across releases. Update them manually if a future PR changes the launcher or updater.
3. In **Terminal**, run the check below. Without Terminal, use **Cron Jobs** with the temporary check command below, inspect the log in File Manager after the first run, then remove that job. Wait for **Check passed. No activation.** before continuing.
4. In **Setup Node.js App** change only **Application startup file** from `app.js` to `passenger.js`. Save and restart. The launcher starts your existing copy until the first activation. Confirm the planner and signed-in health check still work.
5. In **Cron Jobs**, enter the permanent command below. Use **Once Per Five Minutes** or a slower interval allowed by your host. Leave just one permanent job.
6. After the first run, open `tripg-deploy.log` in your cPanel home directory. Look for **Healthy** and the main commit ID. Reload the planner, sign in and verify an existing trip and `/health`. If the log shows **Restored**, see recovery below.

### Terminal check

These examples set both certificate variables explicitly for the tripg host. The updated root script also detects this CA bundle when present. Cron starts a fresh shell and does not inherit exports from Terminal. On other hosts, use the verified local CA bundle path or omit the variables if the system trust store already works. Keep TLS verification enabled.

```bash
GIT_SSL_CAINFO=/etc/pki/tls/certs/ca-bundle.crt CURL_CA_BUNDLE=/etc/pki/tls/certs/ca-bundle.crt /bin/bash "$HOME/tripg/deploy.sh" check
```

### Temporary check without Terminal

```bash
GIT_SSL_CAINFO=/etc/pki/tls/certs/ca-bundle.crt CURL_CA_BUNDLE=/etc/pki/tls/certs/ca-bundle.crt /bin/bash "$HOME/tripg/deploy.sh" check >> "$HOME/tripg-deploy.log" 2>&1
```

### Permanent cron job

Use minute `*/5` and `*` in the other four fields. Enter only this line in **Command**.

```bash
GIT_SSL_CAINFO=/etc/pki/tls/certs/ca-bundle.crt CURL_CA_BUNDLE=/etc/pki/tls/certs/ca-bundle.crt /bin/bash "$HOME/tripg/deploy.sh" update >> "$HOME/tripg-deploy.log" 2>&1
```

The script finds the CloudLinux Node environment under `$HOME/nodevenv/<application-root>/<version>/bin`. If there are several, it uses the one matching the running app, which `passenger.js` records at each start. To choose one yourself, prepend the matching bin directory to PATH in both commands. For example, for Node 24 use `PATH="$HOME/nodevenv/tripg/24/bin:$PATH" /bin/bash "$HOME/tripg/deploy.sh" check`. Prefer Node 24, or 22.13+ in 22.x.

The host needs Git, Bash, npm, Node, flock, timeout, OpenSSL, curl, local loopback access, outbound HTTPS to GitHub, the npm registry and the subdomain, and Passenger support for `tmp/restart.txt`. If your host disables cron or Passenger file restarts, keep using the [manual procedure](CPANEL.md) until the host enables them. Allow disk space for the original, current, previous and incoming versions. Review and rotate the private log periodically.

## How a release works

- For frontend changes, run `npm run build` and commit the resulting `dist/` with the source. Test with Node 24 using `npm test` and `bash qa/deploy.sh`. The rehearsal uses a temporary Git repository, a local worker and a simulated database by default.
- Cron locks out overlapping runs. For a new main commit it downloads a separate copy into `.calmapit-deploy/`, installs locked runtime dependencies with lifecycle scripts disabled, checks the homepage and entry assets, and rechecks main. It never runs npm in the original application directory.
- The launcher reads an atomically replaced pointer. Cron requests a Passenger restart and calls the HTTPS health URL. The selected worker must handle this specific request and confirm the database is healthy via a private file. Basic authentication remains active. A stale response or login prompt alone cannot succeed.
- A preparation error leaves the current release selected and retries on the next check. A failed activation restores the old pointer, requests another restart and blocks that failed commit until a new commit or a manual retry. An interruption mid-switch restores the saved pointer on the next run. Verify recovery on the site because Passenger restart behavior depends on the host.

## Classic planner

The previous planner stays at `/classic.html`, behind the same staging login. Both designs read and save the same trips and accounts, so you can switch between them at any time. `/concept.html`, the address of the earlier preview, redirects to the homepage.

## Upgrading Node

Node 20 stopped getting security updates in April 2026. Node 24 is supported until April 2028. Changing the version in cPanel leaves the old environment on disk, so first install the updater and launcher that can tell them apart. These examples use `tripg` as the application root.

1. Back up the database in cPanel. Wait until `deploy.sh status` shows the release containing this section as **Selected**, with **Failed none**.
2. In **Terminal**, install both files from that release. The updater is checked before anything is replaced, and the old files are kept with a `.node20` ending.

```bash
cd "$HOME/tripg" &&
  release=".calmapit-deploy/releases/$(cut -d' ' -f1 .calmapit-deploy/current)" &&
  grep -q 'read_state node' "$release/deploy.sh" &&
  cp -p deploy.sh deploy.sh.node20 && cp -p passenger.js passenger.js.node20 &&
  cp "$release/deploy.sh" deploy.sh.new && cp "$release/passenger.js" passenger.js.new &&
  /bin/bash deploy.sh.new check &&
  mv -f passenger.js.new passenger.js && mv -f deploy.sh.new deploy.sh &&
  touch tmp/restart.txt && echo Installed
```

3. Open the site, then run `/bin/bash "$HOME/tripg/deploy.sh" status`. Continue once it ends with **App runs Node 20**. If it says **unknown**, restart the app in cPanel and open the site again.
4. In **Setup Node.js App**, copy the names and values of the environment variables somewhere private. Change **Node.js version** to 24.x and save. Confirm that the variables are still listed and **Application startup file** is still `passenger.js`. Click **Run NPM Install**, which only the original fallback copy needs, then **Restart**.
5. Open the site and sign in. `status` should now end with **App runs Node 24**, and `deploy.sh check` should print **Node v24** and **Check passed**.

To go back, select 20.x again and restart. Trips and accounts are unaffected either way. The updater follows the version that is running. Leave the old environment in place until a later release has deployed on Node 24.

## Updating an older cPanel deployment script

If the log shows Git clone usage or an unknown option such as `--no-tags`, cron may have an older Git than Terminal. The updater lives outside the releases and cannot replace itself.

1. After merging, download the repository root [deploy.sh](https://github.com/shmiko/tripg/blob/main/deploy.sh) with **Download raw file**. The file under `qa/` is for tests.
2. In File Manager, upload as `deploy.sh.new` next to the working `app.js`. The first comment should start with “Install next to passenger.js”.
3. In Terminal, run the following from your cPanel home. The check uses a temporary checkout and leaves the active release selected. The last command replaces the updater only after the check succeeds.

```bash
cd "$HOME/tripg" &&
  /bin/bash -n deploy.sh.new &&
  /bin/bash deploy.sh.new check &&
  cp -p deploy.sh deploy.sh.backup &&
  mv -f deploy.sh.new deploy.sh
```

Leave `passenger.js`, `app.js`, the database and the existing cron schedule in place. Watch for a fresh **Preparing** line followed by **Healthy** on the next scheduled run.

## When a merge is missing from the planner

Allow a full cron interval plus installation time. Check these in Terminal before restarting or retrying.

```bash
/bin/bash "$HOME/tripg/deploy.sh" status
tail -n 15 "$HOME/tripg-deploy.log"
```

- Compare **Selected** to the latest commit on [main](https://github.com/shmiko/tripg/commits/main/). If it is older, check for **Paused**, **Failed**, certificate errors or a missing cron job. Check the Git and curl CA settings even if manual deployment succeeded. An unchanged revision normally produces no log output.
- Open [the frontend build check](https://tripg.calmapit.com/health?build=1) with your staging login. Compare **build** with the ID at the bottom of **Account** in the planner. This is the hash from the JavaScript filename in `dist/index.html`, separate from the Git commit. An older server returns only the status. A null build means the entry script could not be identified.
- If the IDs differ, save any edits and hard-refresh the planner. If the selected commit is correct but the worker still serves the previous build, restart the Node app in cPanel and check again. An open tab keeps running its loaded JavaScript until refreshed.

## Recovery

From Terminal, use these commands individually as needed. With Cron Jobs alone, edit the permanent job to replace `update` with the desired action for a single run. **Remove the job before repeating a rollback.** A rollback swaps the two releases.

| Action | Command |
| --- | --- |
| See selected and previous revisions | `/bin/bash "$HOME/tripg/deploy.sh" status` |
| Pause automatic updates | `/bin/bash "$HOME/tripg/deploy.sh" pause` |
| Select the previous version and pause | `/bin/bash "$HOME/tripg/deploy.sh" rollback` |
| Clear the failed revision and allow updates | `/bin/bash "$HOME/tripg/deploy.sh" resume` |

After a rollback, correct or revert the change on GitHub before resuming. Restore the permanent cron command after a one-off action. If the launcher fails, remove the cron job, set **Application startup file** back to **app.js** and restart in cPanel. This returns to the original upload. Check the Passenger log and database settings before re-enabling updates.

Rollback changes code only. It cannot undo database changes. Pause updates before schema changes that need a migration, make a database backup and plan recovery separately.
