# CALMAPIT 0.4 · MySQL and MariaDB on cPanel

Use **calmapit-0.4.0-cpanel.zip** for a fresh staging installation. This archive includes the compiled frontend, Node server and a dependency lockfile. Run **NPM Install** once for the MySQL driver. No frontend build is needed on the host. Keep the project ZIP for development.

### Automatic updates for tripg.calmapit.com

For an existing working MySQL/MariaDB installation, follow [the one-time cPanel setup](DEPLOY.md). Leave the original app in place for recovery. Use only one update method at a time.

### Manual updates for a GitHub installation

The repository includes the built `dist/` folder. If the Node app is already configured and `/health` returns `{"status":"ok"}`, pull and deploy the updated branch into the active application root. Keep existing database and environment settings. If Git reports that untracked files would be overwritten, back up the manually uploaded `dist/` folder outside the checkout first. Ensure `dist/index.html` is present next to the `assets/` and `images/` directories inside `dist/`. Restart the Node app so it indexes the new files, then reload the subdomain root.

## 1. Prepare a private app folder

1. Choose a dedicated HTTPS subdomain and enable **Force HTTPS Redirect**. Keep its public document root empty except for cPanel-managed files. Disable directory indexing and restrict access for testing.
2. Use a fresh application folder outside all public document roots, for example `apps/tripg-v04` inside the cPanel home directory. Keep the previous installation and backups separate. Never put the source, ZIP or database backups in public_html. Confirm the folder's exact spelling in File Manager.
3. Extract the cPanel archive there. Check that `app.js`, `mysql.js`, `package.json`, `package-lock.json`, `scripts/preflight.js` and `dist/index.html` are present at the expected paths. Do not upload node_modules. cPanel may create its own symlink.

## 2. Create a database and user

In **Database Wizard**, **MySQL Database Wizard** or **Manage My Databases**, create an empty database and a dedicated user. Generate a random password and save it in your password manager. Add the user to this one database. Give it SELECT, INSERT, UPDATE, DELETE, CREATE and REFERENCES on this database. The app creates eight tables with the prefix `calmapit_`. The database needs InnoDB and utf8mb4. MySQL 8.4 and MariaDB 11.8 were tested locally.

Copy the **full** database and username values shown in cPanel, including any account prefix. Database credentials are separate from your cPanel login, staging password and planner accounts. Enter credentials in the Node app's environment settings only. Keep them out of code, screenshots, GitHub and chat.

## 3. Set up the Node application

In **Setup Node.js App → Create Application**, choose the following settings.

| Field | Value |
| --- | --- |
| Node.js version | 24.x recommended, supported until April 2028. 22.13+ in 22.x also works |
| Application mode | Production (sets NODE_ENV to production) |
| Application root | The folder relative to your cPanel home, e.g. apps/tripg-v04 |
| Application URL | Your HTTPS subdomain with the path blank |
| Application startup file | app.js |

Node 20 stopped getting security updates in April 2026. To move an existing installation, see [Upgrading Node](DEPLOY.md#upgrading-node). Node 19 is unsupported. Passenger manages the port. If cPanel requires an empty folder, create an app in a fresh private directory first, replace the generated sample app with this archive and keep the host's configuration files.

Add the following environment variables. On hosts that only show the variables after creation, keep access restricted until they are set.

| Name | Value |
| --- | --- |
| CALMAPIT_DB_DRIVER | mysql (also works for MariaDB) |
| CALMAPIT_DB_HOST | 127.0.0.1 for a local server, or the hostname supplied by your host |
| CALMAPIT_DB_PORT | 3306 unless your host specifies another port |
| CALMAPIT_DB_NAME | Full database name from cPanel |
| CALMAPIT_DB_USER | Full database username from cPanel |
| CALMAPIT_DB_PASSWORD | Database user's password |
| CALMAPIT_STAGE_PASSWORD | A different random password of at least 16 characters for private testing |

Remove any obsolete CALMAPIT_DB file path from this installation. If required by the host, set CALMAPIT_DB_SOCKET to the absolute local Unix socket path. For a remote database use CALMAPIT_DB_TLS=1 and a hostname matching a trusted server certificate. The application does not load .env files.

### Password reset emails (optional)

Without these settings the planner works as before and hides password reset. Create a mailbox for the planner in cPanel's **Email Accounts**, for example no-reply@ your domain, then copy the outgoing server and port from **Connect Devices**. Add these variables beside the others and restart the app.

| Name | Value |
| --- | --- |
| CALMAPIT_URL | Full address of the planner, such as https://tripg.calmapit.com |
| CALMAPIT_SMTP_HOST | Outgoing server from Connect Devices. It must match the server's certificate |
| CALMAPIT_SMTP_PORT | 465 by default. Other ports must support STARTTLS |
| CALMAPIT_SMTP_USER | The mailbox's full email address |
| CALMAPIT_SMTP_PASSWORD | The mailbox's password |
| CALMAPIT_MAIL_FROM | Only if the sender differs from the mailbox |

The preflight signs in to the mail server without sending anything. To test the whole path, add your own email under **Your account**, open the confirmation link, sign out and choose **Forgot your password?** If nothing arrives, look for "An email could not be sent" or "Password reset is off" in the application log, then check **Email Deliverability** in cPanel for missing SPF or DKIM records.

## 4. Install, check and restart

1. Click **Create** or **Save**, then **Run NPM Install**. This installs mysql2 and its dependencies. A fresh installation can return 503 until this step completes.
2. Use **Run JS Script → preflight** if available. Otherwise activate the Node environment using the command cPanel displays, change to the app directory and run `npm run preflight` in Terminal. The terminal must use the same database variables as the app. Some hosts only provide them in Passenger, so prefer the panel's script runner on those hosts. Do not paste credentials into shell history.
3. The check verifies static files, creates any missing CALMAPIT tables and the signing key, then tests a temporary trip write and rollback. It leaves existing trips untouched. Click **Restart**. Do not start an additional process with npm start under Passenger.
4. Open `https://YOUR-SUBDOMAIN/health` in a fresh private window. Expect a browser prompt. Sign in with username **calmapit** and the staging password. A working database returns `{"status":"ok"}`. If the endpoint opens without a password, check the staging variable and host protection before adding any data. Leaving that variable empty disables the prompt.
5. Open the subdomain root. Save a place, add it as a stop and reload. Restart the Node app and confirm your edit persists in the same browser. Test a disposable planner account in another browser. Use test data until recovery and access controls are ready.

## Troubleshooting

- **503** — Review the application error log. Check NPM Install, exact database prefix, host, password and database user privileges. A missing database or failed connection returns a generic storage error. Check which variables are visible to Passenger.
- **Health works but home is missing** — Check that the deployed folder containing `app.js` also contains `dist/index.html`. Include the full `dist/` directory in your deployment and restart Passenger.
- **Directory listing** — Check the subdomain mapping, root and Passenger configuration. The URL path should be blank. Keep all private app files outside the public document root.
- **Repeated staging prompt** — Confirm the web server forwards the Authorization header to Passenger. Use an equivalent host protection if necessary.
- **Login or saving fails** — Check HTTPS, cookies, database permissions and resource limits. A shared proxy address may trigger the login rate limit. The app uses up to three MySQL connections per process. Allow more than 2 MiB per database packet.
- **Missing node:sqlite on Node 20** — Confirm that this is the v0.4 package, with CALMAPIT_DB_DRIVER=mysql. The SQLite importer is a separate offline tool for Node 24.

## Backups, upgrades and migration

For MySQL/MariaDB, take a full database backup through cPanel or phpMyAdmin Export, including all eight tables. Protect the backup like a password. Test restoring to a new empty database before upgrades. Keep the previous application directory. Roll back by stopping the app and pointing the matching release at a separate restored database. Restoring a snapshot omits later changes. The npm backup script is only for SQLite.

A new database starts with the demo trip. To transfer just one plan from another installation, use **Trip details → Save a copy** there and **Home → Import trip** here. Planner accounts and cookies stay on the original installation.

For an existing v0.3 SQLite installation with accounts, use the optional offline importer. **Skip this for a new installation.** Stop every old and new worker, take a fresh consistent SQLite backup from the old installation, and use an empty dedicated destination. On a trusted machine with Node 24, the installed driver and the destination environment variables above, run the following command with the backup's absolute path.

```sh
node scripts/import-sqlite.js --app-stopped /absolute/path/to/trips.sqlite
```

The importer validates the source, creates missing tables, refuses a destination with existing app data and copies all records in one transaction. It preserves the signing key and existing sessions. Use only a trusted, current snapshot. Guest cookies require the same HTTPS hostname. Existing browser cookies do not move across domains. Keep the original database until verification is complete. Do not run two installations against different copies while migrating.

See MAP-DATA.md for map coverage and limitations. Accounts without a confirmed email have no forgotten-password recovery.
