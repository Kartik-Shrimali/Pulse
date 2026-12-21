# Pulse

Pulse is an uptime monitor built with the MERN stack (MongoDB, Express, React, Node.js). You add the websites and APIs you care about, Pulse checks each one on a schedule, records every check, opens an incident when a service goes down and closes it when the service comes back. The dashboard shows which services are up, how fast they respond and when they were down.

It was built for the Frigga Cloud Software Developer Intern assessment.

**Live app:** https://pulse-monitor-nu.vercel.app

**API health check:** https://pulse-api-ddh5.onrender.com/api/health

The full planning documents are in the [`docs/`](docs) folder.

## Features

- Sign up, log in and log out. Passwords are stored only as bcrypt hashes and the API uses JWT tokens.
- Each user sees only their own monitors, checks and incidents.
- Up to 10 monitors per user. Each has a name, a URL, a check interval of 1, 5 or 10 minutes, a timeout of 1 to 30 seconds and an optional expected status code (by default any code from 200 to 399 counts as up).
- URLs that point to localhost, private networks or other reserved addresses are rejected, so Pulse cannot be used to probe internal networks. Redirects are never followed.
- A background checker runs every 30 seconds inside the server and checks every monitor that is due, up to 10 at a time.
- An incident opens after two failed checks in a row and closes on the next successful check, with its start time, end time, duration and cause.
- A dashboard with status counts and every monitor's status, 24 hour uptime, average response time and last check time. It refreshes every 30 seconds.
- A detail page for each monitor with a 24 hour response time chart that marks downtime in red, uptime for 24 hours and 7 days, recent checks and the incident history.
- Monitors can be edited, paused, resumed and deleted. Deleting asks for confirmation and also removes the monitor's checks and incidents.
- Check records are deleted automatically after 7 days.
- Works on desktop and phone screens.

## Technologies used

| Part | Technology |
|---|---|
| Client | React 19 with Vite, React Router, Axios, Recharts, Tailwind CSS 4 |
| Server | Node.js 18 or later, Express 5, Mongoose 9, Zod 4 for validation |
| Auth | jsonwebtoken and bcryptjs |
| Checker | node-cron for the schedule and Node's built in `fetch` with `AbortController` for timeouts |
| Database | MongoDB Atlas |
| Tests | Jest 30, Supertest and mongodb-memory-server |
| Hosting | Vercel for the client, Render for the API and checker |

## Architecture overview

```
 Browser
    |
    v
 React client (Vercel)
    |  REST calls with a JWT
    v
 Express API (Render) ---------> MongoDB Atlas
    |                                 ^
    |  same Node process              |
    v                                 |
 Checker (node-cron, every 30 s) -----+
    |
    v  HTTP GET
 Monitored websites and APIs
```

The repository has two folders. `client/` is the React app and `server/` holds the Express API and the checker.

Every API request goes through the same layers. A route matches the URL, the `auth` middleware checks the token, a Zod schema validates the input, a thin controller calls a service, and the service holds the business logic and database access. Any error goes to one error handler that returns the same JSON error format everywhere.

The checker runs in the same Node process as the API. Every 30 seconds it asks MongoDB for monitors that are not paused and whose `nextCheckAt` time has passed. Before each request it checks again that the URL still resolves to a safe public address. It sends a GET request with the monitor's timeout, saves a check record, updates the monitor and then decides whether to open or close an incident. That decision is a pure function, so it is easy to test on its own. Because the schedule is stored in the database, it survives a server restart.

A few main decisions:

- **The checker runs inside the API process.** It is one service to deploy and works on free hosting. The cost is that running more than one server would cause duplicate checks.
- **The client polls every 30 seconds.** Checks run at most once a minute, so this delay is fine and much simpler than WebSockets.
- **The token is kept in `localStorage`.** It is simple when the client and API are on different domains. The trade-off is listed under known limitations.

More detail is in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md), the data model in [`docs/DATA_MODEL.md`](docs/DATA_MODEL.md) and every endpoint in [`docs/API.md`](docs/API.md).

## Setup and installation

You need Node.js 18 or later and a MongoDB database (a free MongoDB Atlas cluster or a local MongoDB).

```bash
git clone https://github.com/Kartik-Shrimali/Pulse.git
cd Pulse

cd server
npm install
cd ../client
npm install
cd ..
```

Then create the two `.env` files from the examples and fill in your values (see [Environment variables](#environment-variables)).

```bash
# macOS, Linux or Git Bash
cp server/.env.example server/.env
cp client/.env.example client/.env

# Windows Command Prompt
copy server\.env.example server\.env
copy client\.env.example client\.env
```

At minimum, set `MONGODB_URI` and `JWT_SECRET` in `server/.env`.

## How to run

Start the API and checker in one terminal.

```bash
npm --prefix server run dev
```

Start the client in a second terminal.

```bash
npm --prefix client run dev
```

The client opens on http://localhost:5173 and the API runs on http://localhost:5000/api. You can check that the API is up with http://localhost:5000/api/health.

`npm --prefix server start` runs the server without auto restart. `npm --prefix client run build` builds the client for production.

To watch the checker against a site on your own machine, set `ALLOW_PRIVATE_URLS=true` in `server/.env`. Leave it `false` otherwise. The server refuses to start with it set to `true` in production.

## How to run tests

```bash
npm --prefix server test
```

The tests use mongodb-memory-server, so they never touch a real database, and you do not need a `.env` file for them. The first run on a new machine downloads MongoDB 8.0.9 (several hundred MB), which needs internet once and is then cached. After that the tests do not use the internet at all. Checker tests use a small local test server instead of real websites.

The client has no automated tests. `npm --prefix client run build` should pass.

## Environment variables

### Server (`server/.env`)

| Variable | Required | Default | Purpose |
|---|---|---|---|
| `MONGODB_URI` | yes | | MongoDB connection string |
| `JWT_SECRET` | yes | | Secret used to sign tokens. In production it must be at least 32 characters or the server will not start |
| `CLIENT_URL` | yes | | The client's URL, allowed by CORS |
| `PORT` | no | `5000` | Port the API listens on |
| `JWT_EXPIRES_IN` | no | `7d` | Token lifetime as a number with a unit, for example `7d` or `12h` |
| `NODE_ENV` | no | `development` | `production` on Render |
| `CHECKER_ENABLED` | no | `false` | `true` to run the checker. The example file sets it to `true` for local use |
| `ALLOW_PRIVATE_URLS` | no | `false` | `true` skips the private address check, for local testing only. Refused in production |

The server checks all of these at startup and lists every problem at once. `true` and `false` must be written exactly like that.

### Client (`client/.env`)

| Variable | Required | Purpose |
|---|---|---|
| `VITE_API_URL` | yes | Base URL of the API, including `/api`, for example `http://localhost:5000/api` |

## Screenshots

**Dashboard.** Status counts and every monitor with its uptime and response time.

![Dashboard](docs/screenshots/dashboard.png)

**Monitor detail.** Stats, the 24 hour response time chart, recent checks and incidents.

![Monitor detail](docs/screenshots/monitor-detail.png)

**Incident.** A monitor that is down, with the incident banner and the downtime band on the chart.

![Incident](docs/screenshots/incident.png)

**Add monitor.**

![Add monitor](docs/screenshots/add-monitor.png)

**Login.**

![Login](docs/screenshots/login.png)

**Phone layout.** The dashboard at phone width.

![Mobile](docs/screenshots/mobile.png)

## Testing results

### Automated tests

`npm --prefix server test` gives 12 suites and 335 tests, all passing. They cover:

- sign up, login and the auth middleware, including invalid input and checks that `passwordHash` never appears in any response
- input validation and the error format
- startup config checks
- the models and their indexes
- URL safety (private ranges, IPv6, tricks like decimal IP addresses, credentials in URLs)
- monitor create, read, update, delete, pause and resume, including access control (one user cannot see or change another user's monitors) and the 10 monitor limit
- the uptime and response time stats
- the checks and incidents endpoints
- the incident logic as a pure function
- the single check runner against a local test server (up, error status, timeout, connection refused, redirects not followed, incidents opening and closing)
- the scheduler (only due and unpaused monitors, at most 10 at once, one failure does not stop the others)

### Outage test (task 4.5)

The real server ran against Atlas with the checker on and a 1 minute monitor pointed at a small local site. The site was stopped. The next check failed, and the check after that, the second failure in a row, opened an incident. Its `startedAt` was set to the time of the first failed check (07:37:00 UTC) with the cause `CONNECTION_REFUSED`, and the monitor turned down. The site was started again, and the next check closed the incident as `recovered` with a duration of 300 seconds. The monitor went back to up with 0 failures.

### Checked in the browser

These flows were checked by hand, both in a full local run and on the live site:

- sign up, log in and log out
- creating monitors
- the detail page with real checks
- pause and resume
- delete
- a down monitor with an incident and the red downtime band on the chart
- the dashboard tiles
- the layout on a 390px wide phone screen

The 10 monitor limit was not tested in the browser. It is covered by the automated tests.

One bug was found after deploying. For a monitor where every check had failed, the chart drew no y axis labels and no downtime band. It was fixed, and at the same time the Down tile on the dashboard was changed to show red only when at least one monitor is down.

## Deployment

| Part | Host |
|---|---|
| Client | Vercel, built from `client/`, with a rewrite so refreshing any page works |
| API and checker | Render free tier (Singapore), running `server/` with `NODE_ENV=production` and `CHECKER_ENABLED=true` |
| Database | MongoDB Atlas M0 free cluster (Mumbai) |

The checker is switched on only on Render.

Atlas network access is open to `0.0.0.0/0` because Render's free tier has no fixed outgoing IP address to allow instead. Access still needs the database username and password.

Render's free instance goes to sleep after about 15 minutes without requests, which would also stop the checker. To keep it awake, a free cron-job.org job calls `/api/health` every 10 minutes.

## Known limitations

- Running more than one server instance would cause duplicate checks. A job queue or a database lock would fix this.
- All checks come from one place, so a network problem near the server can look like downtime everywhere.
- The checker relies on the cron-job.org ping to keep the free Render instance awake. A paid instance would not need it.
- The token is stored in `localStorage`, so a cross-site scripting bug could expose it. An httpOnly cookie would be safer but needs more setup across domains.
- There are no email, SMS or Discord alerts.
- The dashboard can be up to 30 seconds behind.
- DNS rebinding is not handled. The URL safety check and the request each do their own DNS lookup, so a domain whose DNS answer changes very quickly between the two could send the checker to a private address.
- There is no rate limiting on login or sign up, so passwords can be guessed without limit (bcrypt only slows each guess down).
- The 10 monitor limit is a count followed by an insert, so two create requests at exactly the same moment could let a user go over it.
- There is a very small window in the checker where a pause, URL change or delete that lands between saving the monitor and writing the incident can leave an incident that should not be open.
- The client has no automated tests.

## Documentation

- [`docs/PRD.md`](docs/PRD.md) what Pulse does and why
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) structure, layers and key decisions
- [`docs/DATA_MODEL.md`](docs/DATA_MODEL.md) collections, fields and indexes
- [`docs/API.md`](docs/API.md) every endpoint, request, response and error code
- [`docs/UI.md`](docs/UI.md) the interface spec
- [`docs/TASKS.md`](docs/TASKS.md) the build order
- [`docs/PROGRESS.md`](docs/PROGRESS.md) the progress log and decisions made during the build
- [`docs/CODE0_LOG.md`](docs/CODE0_LOG.md) the Code0 activity log

## AI development experience

I used AI heavily on this project, and I want to be clear about how.

**How I worked.** Before any code existed I planned the project with AI help and turned it into planning docs (PRD, architecture, data model, API contract, UI spec and a task list), making the decisions myself, so the AI had a fixed target and couldn't invent behaviour. Then I built Pulse one small task at a time. For each task the AI proposed a plan, I approved or changed it, it wrote the code and tests, and I reviewed the result, ran the manual checks and committed. Most of the code was written by AI. My part was planning the system, making the decisions, reviewing every task and testing it myself. The decisions marked "decided by Kartik" in [PROGRESS.md](docs/PROGRESS.md) are the places where I chose between options.

**Tools.** I used Claude Code through the Code0 extension for the backend. When I hit Code0's daily limit on Sunday evening, I continued with Claude Code directly in the terminal for the frontend pages and one fix after deployment. The README itself was written with Code0.

**Five Code0 activities** (details and screenshots in [docs/CODE0_LOG.md](docs/CODE0_LOG.md)):

1. **Docs review with Chat and Planned mode.** Before writing code, I had Code0 review my planning docs. It found real gaps, for example what should happen to an open incident when a monitor's URL changes, and I decided how to fix each one.
2. **Debugging the test setup.** Jest could not connect to the in-memory MongoDB ("Missing required sub-document 'driver'"). We ruled out the MongoDB version, showed the connection worked outside Jest, and traced it to Jest blocking a dynamic import inside the MongoDB driver.
3. **Security Reviewer and Test Writer on auth.** The review found that a weak JWT secret was accepted and that a large request body caused a 500. I fixed both, and kept rate limiting as a documented limitation.
4. **Functions view.** I used it to trace how the monitor routes connect to the controllers and services, and checked that the structure matched the architecture doc.
5. **PR Reviewer on the whole backend.** It found a DNS rebinding risk, a bcrypt byte limit issue, a timeout gap and several places where the docs and code disagreed. I fixed four in code, documented DNS rebinding as a known limitation with the fix, and corrected the docs.

**What I verified myself.** I ran an outage test by stopping a local site and watching an incident open after two failed checks and close with a 300 second duration that matched the clock. I checked every page in the browser, including at phone width, and on the live site. That caught a bug the build didn't: the chart was empty for a monitor where every check had failed. It was then fixed and proven by rendering the chart in a headless browser.

**What I learned.** The planning docs mattered more than the prompts. With a clear contract to follow, the AI's output stayed consistent, and when something was unclear it asked instead of guessing. I also learned that "the build passes" is not proof that something works.