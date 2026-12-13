# Node.js app starter

The first milestone is a working HTTP server that can be verified on a hosting account. The temporary page at `/` checks `GET /health` and reports the result. This check only measures the Node process and HTTP route. It does not test a database, login, or any product workflow.

## Local development

Use Node.js 24 LTS or 22 LTS. There are no package dependencies or build steps.

1. Run `npm test` from the directory containing `package.json`.
2. Run `npm start` and open <http://localhost:3000/>. To use a different port on macOS or Linux, run `PORT=3100 npm start`.
3. Use `npm run dev` to restart on server changes. Restart manually after editing HTML, CSS, or client scripts because the server loads those assets at startup.

## First deployment on cPanel

Check that your host offers **Setup Node.js App** (CloudLinux) or **Application Manager** with Passenger and a supported Node.js version. The names and options vary by host. A dedicated staging subdomain with HTTPS makes it easy to test at the URL root. Subdirectory mounts may require additional routing configuration.

1. Create a new application directory under your account, for example `apps/staging`, outside the public document root. Extract the ZIP there. Confirm `app.js` and `package.json` are directly inside that directory. Keep the ZIP outside the web root.
2. Register that directory as the application root, choose the staging domain at `/`, select Node.js 24 or 22 if offered, and use production mode. Select `app.js` as the startup file where prompted. It is also Passenger's usual default. Leave port management to the host.
3. If the panel generated a sample app, make sure the starter files are in place before restarting. Use **Run NPM Install** if prompted. Set `NODE_ENV` to `production` if the host does not set it. Keep future secrets in the panel's environment settings.
4. Start or restart the app. Visit the staging URL and select **Check again**. Verify that `/health` returns HTTP 200 with `{"status":"ok"}`. An HTML page alone does not verify that requests reach Node.
5. If the server returns 503, check the application log, Node version, root and startup file. If the health URL returns 404, check the domain and mount path. Never expose the project directory as a static site.

No hosting account, DNS, credentials, or GitHub remote is bundled. GitHub is optional. To preserve history when a private repository is available, connect the existing local Git checkout to the empty repository and push the main branch. A downloaded ZIP contains source only.

## First product workflow

Use the plan to pick one user goal with a visible result. Record its starting screen, inputs, expected outcome, error cases and corresponding mockups. Agree on the request and response examples once, then split the work.

| Owner | Scope | Verification |
| --- | --- | --- |
| Interface agent | Build the agreed screens in `public/` using sample responses. | Check layout against mockups, mobile widths, keyboard use and empty states. |
| Backend agent | Implement the agreed routes and validation in server modules. Select storage after confirming the data model and hosting support. | Test successful requests, invalid inputs and applicable access rules. |
| QA agent | Write independent end-to-end checks for the user goal. | Reproduce the happy path, a failure and recovery using the integrated app. |
| Lead | Resolve shared decisions, integrate changes, run the suite and review the working flow. | Compare against the plan and mockups before a staging release. |

Replace the temporary page when the first screen is ready. Keep the health route for deployment checks.
