# Pulse Architecture

This document explains how Pulse is put together, how the parts talk to each other and why each major decision was made. Read it together with `PRD.md` (what we are building), `DATA_MODEL.md` (how data is stored) and `API.md` (the exact endpoints).

## 1. High-level overview

Pulse has three running parts and one database.

```mermaid
flowchart LR
    U[User's browser] -->|HTTPS + JWT| C[React client<br/>Vercel]
    C -->|REST API calls| S[Express API<br/>Render]
    S --> DB[(MongoDB Atlas)]
    W[Checker worker<br/>inside the Node process] --> DB
    W -->|HTTP GET| T[Monitored websites and APIs]
```

1. **React client.** The user interface. It shows the dashboard, forms and charts, and talks to the API over HTTPS.
2. **Express API.** Handles sign up, login, monitors, checks, incidents and stats. Every protected route requires a valid JWT.
3. **Checker worker.** A scheduled job that runs inside the same Node process as the API. It checks monitors that are due, saves results and opens or closes incidents.
4. **MongoDB Atlas.** Stores users, monitors, checks and incidents.

The API and the checker share the same code for models and database connection but have separate responsibilities. The API never sends requests to monitored URLs, and the checker never handles user requests.

## 2. Tech stack

| Layer | Choice | Why |
|---|---|---|
| Frontend | React with Vite | Required stack. Vite starts fast and needs little configuration. |
| Routing | React Router | Standard choice for page navigation in React. |
| HTTP client | Axios | Interceptors make it easy to attach the token to every request and handle expired logins in one place. |
| Charts | Recharts | Simple React components for the response time chart. |
| Styling | Tailwind CSS | Quick to build a clean interface without writing much custom CSS. |
| Backend | Node.js with Express | Required stack. |
| Database | MongoDB with Mongoose | Required stack. Mongoose gives schemas, validation and indexes. |
| Validation | Zod | One schema validates request bodies and gives clear error messages. |
| Auth | jsonwebtoken and bcryptjs | Standard JWT signing and password hashing. |
| Config | dotenv | Loads variables from the local `.env` file during development. |
| CORS | cors | Allows the client's origin (`CLIENT_URL`) to call the API from another domain. |
| Dev tooling | nodemon (dev only) | Restarts the server automatically when files change. |
| Scheduling | node-cron | Runs the checker tick on a fixed schedule. |
| HTTP checks | Node's built-in fetch with AbortController | No extra library needed. AbortController cancels requests that pass the timeout. |
| Testing | Jest, Supertest, mongodb-memory-server | Tests the real API against an in-memory database, so tests never touch the real one. |

Node 18 or later is required because the checker relies on the built-in `fetch`.

## 3. Repository structure

The project is a single repository with the client and server in separate folders.

```
pulse/
├── client/                   React app
│   ├── src/
│   │   ├── api/              Axios instance and API functions
│   │   ├── components/       Reusable UI pieces (Logo, Header, StatusBadge, StatTile, Alert, IncidentBanner, ResponseTimeChart)
│   │   ├── context/          AuthContext (current user and token)
│   │   ├── pages/            Login, Signup, Dashboard, MonitorDetail, MonitorForm
│   │   ├── hooks/            Custom hooks such as usePolling
│   │   ├── utils/            Formatting helpers (durations, percentages, dates)
│   │   ├── App.jsx           Routes
│   │   └── main.jsx          Entry point
│   └── package.json
├── server/                   Express API and checker
│   ├── src/
│   │   ├── config/           Environment variables and database connection
│   │   ├── models/           Mongoose models (User, Monitor, Check, Incident)
│   │   ├── routes/           URL to controller mapping
│   │   ├── controllers/      Read the request, call a service, send the response
│   │   ├── services/         Business logic (auth, monitors, stats, incidents)
│   │   ├── checker/          Scheduler, single check runner, incident logic
│   │   ├── middleware/       auth, validate, errorHandler, notFound
│   │   ├── validators/       Zod schemas for request bodies
│   │   ├── utils/            ApiError, asyncHandler, urlSafety
│   │   ├── app.js            Builds the Express app (no listening here)
│   │   └── server.js         Connects to the database, starts the app and the checker
│   ├── tests/                Jest and Supertest tests
│   └── package.json
├── docs/                     PRD, architecture, data model, API, UI spec, tasks, progress log, Code0 log, design screenshots
└── README.md
```

`app.js` and `server.js` are separate on purpose. Tests import `app.js` directly without starting a real server or the checker.

## 4. Backend design

### 4.1 Request flow

Every API request passes through the same layers.

```
Request
  → route            (which URL and method)
  → auth middleware  (checks the JWT, attaches req.user)
  → validate         (checks the body with a Zod schema)
  → controller       (reads the request, calls a service)
  → service          (business logic and database access)
  → response         (JSON)
Any error → errorHandler → consistent JSON error
```

Controllers stay thin. Services hold the logic, so the same logic can be tested and reused (for example, the checker and the stats endpoint both use the uptime calculation).

### 4.2 Error handling

- `ApiError` is a small class with an HTTP status code, an error code and a message. Services throw it when something expected goes wrong, for example "monitor not found".
- `asyncHandler` wraps async controllers so that any thrown error reaches the error handler instead of crashing the request.
- `errorHandler` is the last middleware. It turns `ApiError`, Zod validation errors, Mongoose errors and duplicate key errors into one JSON shape:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Some fields are invalid",
    "details": [{ "field": "url", "message": "Must be a valid http or https URL" }]
  }
}
```

- Unknown errors return status 500 with a generic message. The full error is logged on the server only, so internal details never reach the client.

### 4.3 Authentication

1. On sign up, the password is hashed with bcrypt (cost factor 10) and only the hash is saved.
2. On login, the password is compared with the hash. If it matches, the server signs a JWT containing the user id, valid for 7 days.
3. The client stores the token and sends it as `Authorization: Bearer <token>` on every request.
4. The `auth` middleware verifies the token and attaches the user id to `req.user`. Every query for monitors, checks and incidents includes this user id, so users can never see each other's data.
5. If the token is missing, invalid or expired, the API returns 401 and the client sends the user to the login page.

**Token storage decision.** The token is kept in `localStorage`. This is simple and works even though the client and API are on different domains. The trade-off is that a cross-site scripting bug could let an attacker read it. An httpOnly cookie would be safer but needs extra cross-domain cookie and CSRF setup. For this project, simplicity was chosen and the trade-off is listed in the README.

### 4.4 URL safety

Because the checker sends requests to URLs that users type in, a user could try to make the server call internal addresses (this attack is called SSRF). `utils/urlSafety.js` protects against this.

- Only `http` and `https` URLs are accepted.
- URLs with a username or password (`https://user:pass@site.com`) are rejected. `fetch` refuses them anyway, and a password stored in a monitor URL would be kept in the database and shown on the dashboard.
- The hostname is resolved to an IP address with Node's `dns.lookup`.
- The request is rejected if the IP is localhost, a private network range (10.x, 172.16 to 172.31, 192.168.x), link-local (169.254.x, which includes cloud metadata addresses) or any other reserved range.
- The check runs when a monitor is created or updated, and again before every check, so a domain whose IP address later changes to a private one is caught on its next check.
- **Known limitation: DNS rebinding is not handled.** The safety check and `fetch` each do their own DNS lookup. A domain whose DNS answers change very quickly can return a public address to the safety check and a private one to `fetch` a moment later, and the request then goes to the private address. The fix is to make the request with `http.request` / `https.request` and pass a `lookup` option that returns the address the safety check already approved, so the checker connects only to that address.
- Redirects are not followed (`redirect: "manual"`). A 3xx response counts as up under the default expected status range of 200 to 399. Not following redirects also stops a safe URL from redirecting the checker to an internal address.
- For local manual testing against a server on your own machine, the `ALLOW_PRIVATE_URLS` environment variable can be set to `true` to skip these checks. It is `false` by default, and the server refuses to start if it is `true` while `NODE_ENV` is `production`, so it can never be switched on in the deployed app.

## 5. The checker

The checker is the most important part of Pulse, so it is described in detail.

### 5.1 How scheduling works

Each monitor has a `nextCheckAt` time stored in the database.

1. `node-cron` runs a **tick** every 30 seconds.
2. Each tick asks MongoDB for active monitors where `nextCheckAt` is now or in the past.
3. Each due monitor is checked. Checks run in parallel with `Promise.allSettled`, with at most 10 at a time, so one slow URL does not hold up the rest and one failure does not stop the others.
4. After each check, `nextCheckAt` is set to the previous `nextCheckAt` plus the monitor's interval. If that time is not in the future (for example after the server was down for a while), it is set to now plus the interval instead. Basing it on the scheduled time rather than the time the check finished keeps a 1 minute monitor on a 1 minute rhythm. Otherwise the small delay of each check would push the next due time just past a tick, and the monitor would only be checked about every 90 seconds.
5. A flag prevents a new tick from starting while the previous one is still running.

Storing `nextCheckAt` in the database, instead of one in-memory timer per monitor, means the schedule survives a server restart and every monitor can have its own interval with a single simple loop.

### 5.2 A single check

```
1. Start the timeout (AbortController, cancels after the monitor's timeoutSeconds)
2. Check that the URL still resolves to a safe address (gives up if the timeout fires)
3. Start a timer
4. Send GET with fetch, using the same AbortController
5. Stop the timer (the response time covers only the request, not step 2)
6. Decide up or down:
     up   = a response arrived in time and its status is in the expected range
     down = timeout, DNS failure, connection refused, TLS error, or unexpected status
7. Save a Check document (result, statusCode, responseTimeMs, error, checkedAt)
8. Update the monitor (status, lastCheckedAt, lastResponseTimeMs, consecutiveFailures, nextCheckAt)
9. Run the incident logic
```

Each check is wrapped in try/catch, so an unexpected error is logged and recorded as a failed check with the error `UNKNOWN_ERROR` instead of crashing the checker.

### 5.3 Incident logic

The logic that decides when to open and close incidents is written as a **pure function** in `checker/incidentLogic.js`. It takes the monitor's current state and the new check result and returns what should happen (open an incident, close an incident or do nothing). It does no database or network work, which makes it easy to unit test.

It follows two rules:

- **Successful check:** `consecutiveFailures` is reset to 0 and `status` becomes `up`. If an incident is open, it is closed with `resolution: "recovered"`, and its end time and duration are recorded.
- **Failed check:** `consecutiveFailures` goes up by 1. If no incident is open and `consecutiveFailures` is now 2 or more, an incident is opened (`startedAt` is the time of the first failure in the run) and `status` becomes `down`. If an incident is already open, it stays open. After a single failure, `status` does not change.

Requiring two failures in a row avoids false alarms caused by a single network blip.

### 5.4 Why the checker runs inside the API process

| Option | Pros | Cons |
|---|---|---|
| **Same process as the API (chosen)** | One service to deploy, simple, free hosting friendly | If the API crashes, checks stop too. Does not scale to many servers. |
| Separate worker process | Can fail and scale independently | Two services to deploy and pay for |
| Job queue (for example BullMQ with Redis) | Retries, distributed workers, more reliable | Adds Redis and much more complexity than this scale needs |

For 10 monitors per user and a small number of users, one process is enough. Running more than one API instance would cause duplicate checks, and this is documented as a limitation. The fix in a larger version would be a separate worker with a job queue or a database lock.

## 6. Frontend design

### 6.1 Pages

| Route | Page | Access |
|---|---|---|
| `/login` | Login | Public |
| `/signup` | Sign up | Public |
| `/` | Dashboard with all monitors | Logged in |
| `/monitors/new` | Add monitor form | Logged in |
| `/monitors/:id` | Monitor detail (chart, checks, incidents) | Logged in |
| `/monitors/:id/edit` | Edit monitor form | Logged in |

A `ProtectedRoute` component sends logged-out users to `/login`.

### 6.2 State and data fetching

- `AuthContext` holds the current user and token and provides `login`, `signup` and `logout`.
- All API calls go through one Axios instance in `api/client.js`. A request interceptor adds the token. A response interceptor logs the user out and redirects to `/login` on a 401.
- Pages fetch their own data with simple hooks. A `usePolling` hook refetches dashboard data every 30 seconds while the page is open.
- Every page that loads data handles three states: loading, error and success (including an empty state).

### 6.3 Polling instead of WebSockets

| Option | Pros | Cons |
|---|---|---|
| **Polling every 30 seconds (chosen)** | Very simple, works with any host, easy to debug | Data can be up to 30 seconds old, makes repeated requests |
| WebSockets (Socket.io) | Instant updates | More moving parts, connection handling, harder to host for free |

Checks happen at most once a minute, so 30 seconds of delay is acceptable. WebSockets are listed as a possible improvement.

## 7. Configuration

All settings come from environment variables. Real values live in `.env` files, which are never committed. A `.env.example` file in each folder shows the required names.

**Server**

| Variable | Purpose |
|---|---|
| `PORT` | Port the API listens on |
| `MONGODB_URI` | MongoDB Atlas connection string |
| `JWT_SECRET` | Secret used to sign tokens. The server refuses to start if it is shorter than 32 characters while `NODE_ENV` is `production` |
| `JWT_EXPIRES_IN` | Token lifetime, default `7d`. Must be a number with a unit (for example `7d`, `12h`) of at least 1 second; the server refuses to start otherwise. A bare number is refused because jsonwebtoken would read it as milliseconds |
| `CLIENT_URL` | Allowed origin for CORS |
| `CHECKER_ENABLED` | `true` to run the checker, `false` in tests |
| `NODE_ENV` | `production` on Render, `development` locally |
| `ALLOW_PRIVATE_URLS` | Default `false`. `true` skips URL safety checks, for local manual testing only. The server refuses to start if this is `true` while `NODE_ENV` is `production` |

**Client**

| Variable | Purpose |
|---|---|
| `VITE_API_URL` | Base URL of the API |

## 8. Testing strategy

- **API tests** with Jest and Supertest import `app.js` and call real endpoints. `mongodb-memory-server` gives each test run a fresh in-memory database.
- **Unit tests** cover the pure parts: incident logic, uptime calculation and URL safety checks.
- **Checker tests** use a tiny local test server that can be told to respond normally, respond slowly or return errors, so up, down and timeout cases can be tested without depending on the internet. URL safety is switched off for these tests only, because the test server runs on localhost.
- **Manual tests** cover the main user flows in the browser, and results are written in the README.

## 9. Deployment

| Part | Host | Notes |
|---|---|---|
| Client | Vercel | Builds the Vite app from the `client` folder |
| API and checker | Render (web service) | Runs `server.js` from the `server` folder |
| Database | MongoDB Atlas free cluster | Network access set so Render can connect |

**Keeping the checker awake.** Render's free tier can put a service to sleep when it gets no traffic for a while, which would stop the checker. This will be confirmed during deployment. If it applies, a free external cron service will call a lightweight `GET /api/health` endpoint every few minutes to keep the server awake, and this is mentioned as a known limitation. A paid instance or a host that does not sleep would remove the need for this.

## 10. Key decisions summary

| Decision | Choice | Main reason |
|---|---|---|
| Where the checker runs | Inside the API process | Simplest option that works at this scale |
| How scheduling works | Single 30 second tick plus `nextCheckAt` per monitor | Survives restarts and supports different intervals |
| When an incident opens | After 2 failures in a row | Avoids false alarms |
| Live updates | Polling every 30 seconds | Simple and reliable |
| Token storage | localStorage | Simple across domains, trade-off documented |
| Validation | Zod on the server, basic checks in forms | One clear source of truth with friendly errors |
| SSRF protection | DNS lookup and private IP blocking, no redirects | Users control the URLs the server calls |
| Old data | Check records deleted after 7 days with a TTL index | Keeps the database small on the free tier |

## 11. Known limitations and future improvements

- Running more than one server instance would cause duplicate checks. A job queue or database locking would fix this.
- All checks come from one location, so a problem near the server can look like downtime everywhere.
- Free hosting may need a keep-awake ping for the checker to run continuously.
- Tokens in localStorage are exposed if the site has a cross-site scripting bug.
- No email or SMS alerts in the core version.
- Dashboard updates are up to 30 seconds behind.
- DNS rebinding is not handled: the URL safety check and the request each do their own DNS lookup, so a fast DNS change between them can send the checker to a private address (see 4.4). Connecting with `http.request` / `https.request` and a `lookup` option that returns the checked address would fix it.
- No rate limiting on login or sign up, so passwords can be guessed without limit (bcrypt only slows each guess down). A per-IP and per-email limit returning `429` would fix this, but it needs a new error code in `API.md` and either a small hand-written limiter or a new dependency.
