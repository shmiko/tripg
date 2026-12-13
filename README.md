# CALMAPIT · Planner preview 0.2

Open Singapore Adventure on Day 4 for the Marina Bay example. The illustration, identity and thumbnails come from the supplied design boards on pages 14–16. Some thumbnails are low resolution. The sample times, places and coordinates are illustrative.

## Try it

- Select a day, then a map pin. Its itinerary row is highlighted. Open the preview card to see notes and a directions link. Dashed lines indicate visit order only. They can cross water or buildings.
- Use **Add stop** or the map pin tool. Choose a Singapore place for sample details, drop a pin, or enter coordinates manually. A text address alone does not generate coordinates. Use the ellipsis on a stop to edit or remove it.
- Change a stop's date via its editor, or drag a card onto another day or a trip date in Calendar. Overlaps are flagged. The mobile layout opens the daily list first.
- Use the trip title to change trips, create another or edit the current trip. Search covers the current trip. Explore contains a Singapore catalogue. Journey links to directions. Together exports a calendar. Memories collects notes from planned activities.
- **Share itinerary** downloads an ICS file with all stops, notes and coordinates. Events use local wall-clock times without a time zone. Importing this file into a calendar does not start automatic synchronisation. **Trip details** downloads a JSON copy. Both files can contain private information.

## New in 0.2

- Open **Home** or tap the trip title to see **My trips**. Choose a trip name to bring up its checklist. **Open** returns to its planner. Dates and countdowns use the device's local day.
- **Duplicate** creates an independent itinerary from a new start date. It shifts all stops together and resets completed tasks. Archive and restore trips from the trip list.
- **Trip details → Save a copy** exports one trip as JSON, including tasks. Use **Home → Import trip** to load it into this or another installation. Imported records receive new IDs, leaving earlier versions untouched. Accounts, cookies and passwords never travel with the file.
- **Account** is in the planner sidebar or mobile menu. Creating a username and password moves that browser's saved guest trips into the new account. Signing in to an existing account keeps the guest collection separate. Sign out to return to guest mode. Sessions on other devices are revoked when you change a password.
- Accounts belong to this installation only. A self-hosted copy uses a separate database. When upgrading the same installation, retain the private SQLite database, its key, and the original HTTPS origin. Back up first. On launch the server creates new tables without rewriting historical trips. Reload any open tabs after updating.

## Run

Use Node.js 24 LTS, tested with 24.22.3. Node 22.13+ with built-in node:sqlite is also targeted. The ZIP includes a built dist directory, so the Node server needs no package installation for a first run.

1. From the extracted directory run `npm start` and visit <http://localhost:3000/>. Use HTTPS outside localhost. Set PORT to select an alternate TCP port.
2. For source development, or after a Git checkout without dist, run `npm ci`, `npm run build` and `npm start`. Restart the server after each production build. For hot reload run `npm run dev` in a second terminal while the backend runs on port 3000.
3. Run `npm test` for backend, import, duplication and calendar tests using isolated temporary data. With Python Playwright and Chromium available, run `python qa/planner.py http://127.0.0.1:3000` and `python qa/accounts.py http://127.0.0.1:3000` against a **disposable local test instance**. The second test registers a temporary account in that database. Both scripts create sample records in fresh browser sessions. The planner test saves screenshots under qa/qa-results. Adjust the Chromium path in the planner script if necessary.

## cPanel staging

1. Confirm the host offers a Node.js Application Manager or Setup Node.js App with Passenger, Node 24, writable private local disk and HTTPS. In the host's Node environment run `node -e "require('node:sqlite')"`. Some hosts disable this module. Do not use the SQLite WAL store on a network filesystem.
2. Use a dedicated access-restricted staging subdomain mounted at its URL root. Extract the package in a private application directory outside public_html. Configure the directory containing app.js as the application root. Keep source, backups, SQLite and the ZIP outside web-accessible directories. The Node process serves assets only from dist.
3. Select app.js as startup file. Set NODE_ENV to production. Set CALMAPIT_DB to an absolute filename in a persistent private data directory outside the release, such as /home/ACCOUNT/private/calmapit/trips.sqlite. The default development path is data/trips.sqlite. Let Passenger manage the port. The bundled frontend is prebuilt, so no Vite build is needed on cPanel.
4. Restart and check /health, then add a stop, reload and verify the edit. Test a second browser. Back up the database with SQLite-aware tools and test recovery before using meaningful data. Port, build and file settings have only been verified locally. No GitHub, cPanel or third-party account was configured.

## Architecture and limitations

React, TypeScript and Vite build the UI. The CommonJS Node server stores independent trip collections in SQLite. A single activity record supplies each linked view. GET /api/trips returns the browser's current collection, its revision, a session-specific write scope and the optional username. PUT requires matching revision and scope so stale tabs cannot write to another user's data. The first visit shows the built-in demo until a save. Local storage remembers the most recent trip and day separately for guests and signed-in sessions, plus a random tab refresh signal.

Use test data and a unique test password. A guest has a signed HttpOnly cookie valid for up to a year. Losing it removes access to unclaimed guest trips. Account sessions use a separate revocable cookie lasting up to 30 days, and salted scrypt password hashes stay on the server. Logging into the same installation from a second browser loads the saved account trips. Reload to pick up edits made on other devices. There is no email verification, forgotten-password recovery, real-time collaboration, automated retention or self-service account deletion yet.

Limitations include a 2 MiB collection, 100 trips per collection, 90 days per trip, 100 tasks and 1,000 activities per trip. Account requests are throttled at eight attempts per username and 60 per socket address in ten minutes, with separate registration and verification buckets per username. A reverse proxy can cause clients to share an address limit. Check this and resource limits on the host. Restrict access during testing. The ZIP includes no database, sample accounts, credentials or workspace download endpoint. This preview does not include payments, AI, live tracking, photo uploads or Google service integrations.

Before public testing, review account recovery, access control, retention and quotas. The blueprint proposes Supabase Auth and PostgreSQL with PostGIS. Evaluate them alongside the host's capabilities and migrate the storage adapter before adding multi-user editing. For Google integrations, use restricted credentials, per-user OAuth consent, time zones, stable event IDs, duplicate handling, sync conflict tests and billing limits.

## Maps and credits

The Singapore maps are custom local renders from [OpenFreeMap](https://openfreemap.org/) and [OpenMapTiles](https://openmaptiles.org/) using [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright) under the ODbL. Other destinations use a local [Natural Earth](https://www.naturalearthdata.com/) overview and approximate city centres from its populated places data. Same-name cities may resolve to a different location. Use coordinates for precision.

Optional street tiles request the visible area from [CARTO](https://carto.com/attributions) and require network access. Test the provider and confirm licence and usage conditions before commercial use. Directions opens Google Maps with the destination only when selected. See THIRD-PARTY.txt for bundled libraries and fonts.
