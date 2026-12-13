# CALMAPIT 0.3 · Private cPanel staging

Use the ZIP ending in **-cpanel.zip**. It contains the built app and needs no package installation, build step, GitHub account, Python or Google API key. Keep the separate project ZIP for development. No user accounts or trips are bundled.

## 1. Check your hosting plan

Ask your host whether **Setup Node.js App** or **Application Manager** supports a Passenger Node app on a dedicated HTTPS subdomain, Node.js 24 with built-in `node:sqlite`, and writable, persistent **local** storage with SQLite WAL file locking. Node 22.13 or later in the 22.x series is an alternative. This version targets one host. Avoid network drives and multiple servers.

Use a private staging site with sample data. Restrict access before starting the app. This version has no forgotten-password recovery or email verification. Do not send hosting passwords, API keys or environment values to anyone assisting with setup.

## 2. Prepare the files

1. Create an HTTPS subdomain such as `trips.example.com` with its own document root. Enable SSL and redirect HTTP to HTTPS at the host. Use the root of the subdomain. A URL under a path such as `/planner` is unsupported.
2. In File Manager make two private directories outside all web document roots. For example, use `apps/calmapit-v03` for the app and `private/calmapit` for data under your account home. Give the Node process read access to the first and read/write access to the second. Use owner-only permissions for private data.
3. Upload and extract the cPanel ZIP in the app directory. Confirm that `app.js`, `package.json`, `scripts` and `dist` are directly inside it. Keep the ZIP, JS source files and database outside public_html. If cPanel creates a placeholder app first, use a fresh directory and keep its Passenger configuration.

## 3. Configure Node

Open **Setup Node.js App → Create Application** or your host’s equivalent. Field names vary. Replace ACCOUNT with your cPanel username and adjust paths to match your home directory.

| Setting | Value |
| --- | --- |
| Node.js version | 24.x |
| Application mode | Production |
| Application root | apps/calmapit-v03 |
| Application URL | trips.example.com at / |
| Startup file | app.js |
| NODE_ENV | production |
| CALMAPIT_DB | /home/ACCOUNT/private/calmapit/trips.sqlite |
| CALMAPIT_STAGE_PASSWORD | Generate a unique random password of at least 16 characters in your password manager |

Enter the final three rows as environment variables if the panel does not set them automatically. Passenger manages the port. The built-in staging prompt uses the username **calmapit** and the password you set above. It guards the entire app, including health checks. An empty or missing stage password disables this prompt. Use a host-level restriction if your host strips the Authorization header or does not support environment variables. Always use HTTPS. The prompt is separate from personal planner accounts.

## 4. Check and start

In cPanel Terminal, activate the app’s Node environment using the command shown in the panel, then change to the application root. Check that the terminal uses the same settings as the app. Some hosts only inject environment variables into Passenger. If necessary, set the same absolute CALMAPIT_DB in the terminal. Keep secrets out of shell history.

```sh
node --version
npm run preflight
```

The check validates Node, the uploaded frontend files and a disposable database next to your chosen database. It leaves your saved trips untouched. With no terminal, use the panel’s **Run JS Script** option for **preflight** if available, or ask the host to run it. Save and restart the application.

1. In a fresh private browser window open `https://trips.example.com/health`. Confirm that an access prompt appears before any data. After signing in expect `{"status":"ok"}`. If the site opens publicly, restrict it immediately and verify the environment settings.
2. Open the subdomain root. In **Explore**, save a place, add it to the itinerary and reload. Restart the app in cPanel and confirm the change persists.
3. Create a temporary planner account, sign out and sign in from another browser. Check that the trip follows the account. Use a unique test password.
4. To bring across a preview trip, use **Trip details → Save a copy** in the preview, then **Home → Import trip** on your subdomain. Each import creates a new trip. Protect exported files as private data.

## Backups and updates

With CALMAPIT_DB set to the existing absolute path, run `npm run backup` in the application root. It makes a timestamped, integrity-checked snapshot next to the live database, including committed WAL writes and the signing key. Protect snapshots like passwords, store a copy off the server and monitor disk usage. Verify recovery with a separate private instance. Copying a running SQLite file by itself can lose recent changes.

Before upgrading, take a snapshot and keep the old app directory. Extract each release into a new directory, keep the same private database path and hostname, run preflight, switch the application root and restart. Refresh existing tabs. For rollback, stop the app, preserve the current data, copy the backup to a fresh private directory, repoint CALMAPIT_DB to that copy and switch to the matching app version. Restart and retest. Restoring an earlier snapshot omits later changes.

## Troubleshooting

- **503 or startup failure** — Check the Passenger error log, Node version, startup file, environment variables and preflight output. Ask the host to enable built-in SQLite if unavailable.
- **Sign-in prompt repeats** — Ask whether Passenger forwards Authorization to the app. Use one access restriction that the host supports and verify it in a fresh browser.
- **Changes disappear** — Check HTTPS, cookies, the persistent database path, permissions and available disk. Guest access depends on the browser cookie.
- **Blank screen or missing maps** — Re-extract the full ZIP in a fresh directory, run preflight, restart and reload. Preserve all file names. See MAP-DATA.md for local map coverage.

Walking estimates are for planning. Google Maps and Google Calendar links open on request and require review. There is no background Google sync. Review access controls, account recovery, retention, quotas and map usage terms before considering public launch.
