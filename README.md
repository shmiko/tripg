# CALMAPIT · Planner preview 0.3

Open Singapore Adventure on Day 4 for the Marina Bay example. The illustration, identity and thumbnails come from the supplied design boards on pages 14–16. Some thumbnails are low resolution. The sample times, places and coordinates are illustrative.

## Try it

- Select a day, then a map pin. Its itinerary row is highlighted. Open the preview card to see notes and a directions link. Solid lines show estimated local walks. Dashed lines show direct distances and may cross water or buildings.
- Use **Add stop** or the map pin tool. Choose a Singapore place for sample details, drop a pin, or enter coordinates manually. A text address alone does not generate coordinates. Use the ellipsis on a stop to edit or remove it.
- Change a stop's date via its editor, or drag a card onto another day or a trip date in Calendar. Overlaps are flagged. The mobile layout opens the daily list first.
- Use the trip title to change trips, create another or edit the current trip. Search covers the current trip. **Memories** collects notes from planned activities.

## New in 0.3

- Open **Explore**, search for a city or attraction, then bookmark it or tap **+** to schedule a visit. **Saved** keeps up to 300 places per trip. The built-in guide has 100 curated places plus the Singapore demo stops and a searchable city index. Coordinates are approximate. There is no live availability check.
- Open **Journey** or select the map distance to review time between stops. Selected Singapore neighbourhoods have walking estimates on the first 30 legs of a day. See [MAP-DATA.md](MAP-DATA.md) for limitations. Google Maps links send stop coordinates or names and locations for the selected mode when opened.
- **Share itinerary** downloads the entire itinerary or one stop as an ICS file, including notes and coordinates when available. Choose a destination time zone or keep local wall-clock times. Use individual exports for multi-zone trips. **Open Google Calendar** sends a single event title, location and times for review. These actions do not enable background sync.
- The dedicated cPanel ZIP includes preflight checks, a private staging password option and SQLite backups. See [CPANEL.md](CPANEL.md).

## Managing trips and accounts

- Open **Home** or tap the trip title to see **My trips**. Choose a trip name to bring up its checklist. **Open** returns to its planner. Dates and countdowns use the device's local day.
- **Duplicate** creates an independent itinerary from a new start date. It shifts all stops together and resets completed tasks. Archive and restore trips from the trip list.
- **Trip details → Save a copy** exports one trip as JSON, including tasks and saved places. Use **Home → Import trip** to load it into this or another installation. Imported records receive new IDs, leaving earlier versions untouched. Accounts, cookies and passwords never travel with the file.
- **Account** is in the planner sidebar or mobile menu. Creating a username and password moves that browser's saved guest trips into the new account. Signing in to an existing account keeps the guest collection separate. Sign out to return to guest mode. Sessions on other devices are revoked when you change a password.
- Accounts belong to this installation only. A self-hosted copy uses a separate database. When upgrading the same installation, retain the private SQLite database, its key, and the original HTTPS origin. Back up first. On launch the server creates new tables without rewriting historical trips. Reload any open tabs after updating.

## Run

Use Node.js 24 LTS, tested with 24.22.3. Node 22.13+ with built-in node:sqlite is also targeted. The ZIP includes a built dist directory, so the Node server needs no package installation for a first run.

1. From the extracted directory run `npm start` and visit <http://localhost:3000/>. Use HTTPS outside localhost. Set PORT to select an alternate TCP port.
2. For source development, or after a Git checkout without dist, run `npm ci`, `npm run build` and `npm start`. Restart the server after each production build. For hot reload run `npm run dev` in a second terminal while the backend runs on port 3000.
3. Run `npm test` for backend, import, duplication and calendar tests using isolated temporary data. With Python Playwright and Chromium available, run `python qa/planner.py http://127.0.0.1:3000`, `python qa/explore.py http://127.0.0.1:3000` and `python qa/accounts.py http://127.0.0.1:3000` against a **disposable local test instance**. The accounts test registers a temporary account in that database. The scripts create sample records in fresh browser sessions. The planner test saves screenshots under qa/qa-results. Adjust the Chromium path in the planner script if necessary.

## Release

Run `npm test`, `npm run build`, `npm run preflight` and `python3 scripts/package.py` from the project root. The release directory receives two ZIPs. Use the smaller cPanel archive to stage the app using [the installation guide](CPANEL.md). Use the full archive to continue development. The workspace download buttons only appear in the private preview.

## Architecture and limitations

React, TypeScript and Vite build the UI. The CommonJS Node server stores independent trip collections in SQLite. A single activity record supplies each linked view. GET /api/trips returns the browser's current collection, its revision, a session-specific write scope and the optional username. PUT requires matching revision and scope so stale tabs cannot write to another user's data. The first visit shows the built-in demo until a save. Local storage remembers the most recent trip and day separately for guests and signed-in sessions, plus a random tab refresh signal.

Use test data and a unique test password. A guest has a signed HttpOnly cookie valid for up to a year. Losing it removes access to unclaimed guest trips. Account sessions use a separate revocable cookie lasting up to 30 days, and salted scrypt password hashes stay on the server. Logging into the same installation from a second browser loads the saved account trips. Reload to pick up edits made on other devices. There is no email verification, forgotten-password recovery, real-time collaboration, automated retention or self-service account deletion yet.

Limitations include a 2 MiB collection, 100 trips per collection, 90 days per trip, 100 tasks and 1,000 activities per trip. Account requests are throttled at eight attempts per username and 60 per socket address in ten minutes, with separate registration and verification buckets per username. A reverse proxy can cause clients to share an address limit. Check this and resource limits on the host. Restrict access during testing. The ZIP includes no database, sample accounts, credentials or workspace download endpoint. This preview does not include payments, AI, live tracking, photo uploads or Google API sync.

Before public testing, review account recovery, access control, retention and quotas. The blueprint proposes Supabase Auth and PostgreSQL with PostGIS. Evaluate them alongside the host's capabilities and migrate the storage adapter before adding multi-user editing. For Google integrations, use restricted credentials, per-user OAuth consent, time zones, stable event IDs, duplicate handling, sync conflict tests and billing limits.

## Maps and credits

The Singapore maps are custom local renders from [OpenFreeMap](https://openfreemap.org/) and [OpenMapTiles](https://openmaptiles.org/) using [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright) under the ODbL. Other destinations use a local [Natural Earth](https://www.naturalearthdata.com/) overview and approximate city centres from its populated places data. Same-name cities may resolve to a different location. Use coordinates for precision.

Optional street tiles request the visible area from [CARTO](https://carto.com/attributions) and require network access. Test the provider and confirm licence and usage conditions before commercial use. See THIRD-PARTY.txt for bundled libraries and fonts.
