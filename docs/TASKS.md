# Pulse Build Plan

This is the step-by-step plan for building Pulse. Tasks are done **one at a time, in order**. Each task has a clear "done when" check, and the next task only starts once Kartik has run and verified the current one.

## How to use this file

1. Pick the first unchecked task.
2. Read the docs it references before writing any code.
3. Build only what the task describes. Nothing from later tasks.
4. Run the "done when" checks.
5. Kartik reviews the change, makes sure he understands it, and commits with the suggested message.
6. Tick the box (`[x]`) and move to the next task.

Tasks marked **Code0** are good moments to use a Code0 feature and record it in `docs/CODE0_LOG.md`. Only log sessions that actually happened, with what was really asked and verified.

## Rough timeline

| When | Phases |
|---|---|
| Saturday | Phase 0 to Phase 4 (setup, backend, auth, monitors, checker) |
| Sunday | Phase 5 to Phase 9 (stats endpoints, frontend, deployment) |
| Monday until the deadline | Phase 10 to Phase 12 (testing, bonus features if time allows, documentation) |

If time runs short, skip Phase 11 (bonus) entirely. Never skip testing or documentation.

---

## Phase 0. Project setup

- [X] **0.1 Create the repository**
  - Create a public GitHub repo named `pulse`. Clone it locally.
  - Add a root `.gitignore` covering `node_modules`, `.env`, `dist`, `coverage` and `INTERVIEW_NOTES.md`.
  - Add the `docs/` folder with all planning files, `CLAUDE.md` at the root, and a placeholder `README.md`.
  - **Done when:** the repo exists on GitHub with the docs pushed.
  - **Commit:** `chore: initial project docs and structure`

- [X] **0.2 Install and set up Code0**
  - Install the Code0 extension, sign in, and add the `pulse` repo so it gets indexed.
  - **Done when:** Code0 shows the repo as indexed.
  - **Code0:** ask Code0 chat to summarise the project from the docs alone, before any code exists, and check whether its summary matches the PRD.

## Phase 1. Backend foundation

Reference: `ARCHITECTURE.md` sections 3, 4.1, 4.2 and 7.

- [X] **1.1 Initialise the server**
  - Create `server/` with `package.json`, ES modules or CommonJS (pick one and use it everywhere), and install Express, Mongoose, dotenv, cors, zod, jsonwebtoken, bcryptjs, node-cron. Dev dependencies: nodemon, jest, supertest, mongodb-memory-server.
  - Add scripts: `dev`, `start`, `test`.
  - Add `server/.env.example` with every variable from `ARCHITECTURE.md` section 7.
  - **Done when:** `npm install` succeeds and `.env.example` lists all variables.
  - **Commit:** `chore(server): initialise express project`

- [X] **1.2 Config and database connection**
  - `src/config/env.js` reads and checks environment variables. The server refuses to start if a required one is missing, with a clear message naming it. It also refuses to start if `ALLOW_PRIVATE_URLS` is `true` while `NODE_ENV` is `production`.
  - `src/config/db.js` connects to MongoDB.
  - **Done when:** the server connects to a local MongoDB or Atlas and logs it. Removing `MONGODB_URI` gives a clear error.
  - **Commit:** `feat(server): config loading and database connection`

- [X] **1.3 App skeleton, health route and error handling**
  - `src/app.js` builds the Express app with JSON parsing and CORS (allowing `CLIENT_URL`).
  - `src/server.js` connects to the database, starts listening, and starts the checker only if `CHECKER_ENABLED` is `true` (the checker itself comes later).
  - Add `GET /api/health`.
  - Add `utils/ApiError.js`, `utils/asyncHandler.js`, `middleware/notFound.js` and `middleware/errorHandler.js` producing the error format in `API.md` section 1.5.
  - **Done when:** `/api/health` returns `{ "status": "ok" }`, an unknown route returns `404 ROUTE_NOT_FOUND` in the correct format, and a test error thrown in a route returns `500 INTERNAL_ERROR` without leaking the stack trace.
  - **Commit:** `feat(server): app skeleton, health route and central error handling`

- [X] **1.4 Test setup**
  - Configure Jest with mongodb-memory-server so each test file gets a clean database.
  - Write the first test: `GET /api/health` returns 200.
  - **Done when:** `npm test` passes.
  - **Commit:** `test(server): jest and in-memory mongodb setup`

## Phase 2. Authentication

Reference: `DATA_MODEL.md` 3.1, `API.md` 3.2, `ARCHITECTURE.md` 4.3.

- [ ] **2.1 User model**
  - Create `models/User.js` exactly as in `DATA_MODEL.md` 3.1, including the unique email index, `select: false` on `passwordHash` and the `toJSON` transform.
  - **Done when:** the model matches the doc field by field.
  - **Commit:** `feat(server): user model`

- [ ] **2.2 Validation middleware**
  - `middleware/validate.js` takes a Zod schema and validates `req.body` or `req.query`, rejecting unknown fields, and returns `400 VALIDATION_ERROR` with `details`.
  - Add Zod schemas for sign up and login in `validators/authSchemas.js`.
  - **Done when:** sending bad data to a test route returns the right error shape with field details.
  - **Commit:** `feat(server): zod validation middleware`

- [ ] **2.3 Sign up, login and auth middleware**
  - `services/authService.js` handles hashing, comparing and signing tokens.
  - Controllers and routes for `POST /auth/signup`, `POST /auth/login`, `GET /auth/me`.
  - `middleware/auth.js` verifies the token and sets `req.user`.
  - Duplicate email returns `409 EMAIL_TAKEN`. Wrong email or password returns the same `401 INVALID_CREDENTIALS`.
  - **Done when:** all three endpoints work in Postman or Thunder Client and match `API.md`.
  - **Commit:** `feat(server): signup, login and jwt auth`

- [ ] **2.4 Auth tests**
  - Tests for successful sign up and login, duplicate email, invalid input, wrong password, unknown email, `/auth/me` with and without a token, and that `passwordHash` never appears in any response.
  - **Done when:** all tests pass.
  - **Code0:** use the Security Reviewer agent on the auth code. Note what it flagged, what you checked yourself and what you changed or decided not to change.
  - **Commit:** `test(server): auth endpoint tests`

## Phase 3. Monitors

Reference: `DATA_MODEL.md` 3.2, `API.md` 3.3, `ARCHITECTURE.md` 4.4.

- [ ] **3.1 Monitor, Check and Incident models**
  - Create all three models exactly as in `DATA_MODEL.md`, including every index (the TTL index on checks and the partial unique index on incidents).
  - **Done when:** models match the doc field by field, and the indexes appear in MongoDB after the app starts.
  - **Commit:** `feat(server): monitor, check and incident models`

- [ ] **3.2 URL safety utility**
  - `utils/urlSafety.js` checks protocol, resolves the hostname with `dns.lookup` and rejects private, loopback, link-local and reserved addresses.
  - Unit tests for allowed and blocked cases (for example `http://localhost`, `http://127.0.0.1`, `http://192.168.1.1`, `http://169.254.169.254`, `ftp://example.com`, and a normal public URL).
  - **Done when:** all unit tests pass.
  - **Commit:** `feat(server): url safety checks against private addresses`

- [ ] **3.3 Monitor CRUD endpoints**
  - Zod schemas in `validators/monitorSchemas.js` with the rules from `API.md`.
  - `services/monitorService.js` and routes for `GET /monitors`, `POST /monitors`, `GET /monitors/:id`, `PATCH /monitors/:id`, `DELETE /monitors/:id`. Leave stats as `null` for now, they come in Phase 5.
  - Enforce the 10 monitor limit, ownership (404 for other users' monitors and invalid ids), the PATCH side effects, and cascade delete.
  - **Done when:** all endpoints work in Postman and match `API.md` (apart from stats).
  - **Commit:** `feat(server): monitor crud endpoints`

- [ ] **3.4 Pause and resume**
  - `POST /monitors/:id/pause` and `POST /monitors/:id/resume` with the behaviour in `API.md`, including resolving an open incident on pause.
  - **Done when:** both endpoints work and calling either twice is safe.
  - **Commit:** `feat(server): pause and resume monitors`

- [ ] **3.5 Monitor tests**
  - Tests for create, list, read, update, delete, validation errors, unsafe URLs, the 10 monitor limit, pause and resume, cascade delete, and that user B cannot read, update, pause or delete user A's monitor.
  - **Done when:** all tests pass.
  - **Code0:** use Code0 Functions to trace a `POST /monitors` request from route to database. Check that the trace matches the request flow in `ARCHITECTURE.md` 4.1.
  - **Commit:** `test(server): monitor endpoint tests`

## Phase 4. The checker

Reference: `ARCHITECTURE.md` section 5, `DATA_MODEL.md` 3.3 and 3.4.

- [ ] **4.1 Incident logic as a pure function**
  - `checker/incidentLogic.js` takes the monitor's current state and a new check result and returns what should happen, following the rules in `ARCHITECTURE.md` 5.3. No database or network code.
  - Unit tests covering every case of those rules, including a failed check with 2 or more failures in a row and no open incident.
  - **Done when:** all unit tests pass.
  - **Code0:** plan this task in Code0's Planned mode first. Compare the plan with the rules in the architecture doc before approving it.
  - **Commit:** `feat(checker): pure incident decision logic`

- [ ] **4.2 Single check runner**
  - `checker/runCheck.js` performs one check exactly as in `ARCHITECTURE.md` 5.2: URL safety, timing, fetch with AbortController timeout, `redirect: "manual"`, up or down decision, error codes from `DATA_MODEL.md` 3.3.
  - It saves the Check, updates the Monitor, and applies the incident decision (creating or resolving incidents with the correct `startedAt`).
  - The URL safety check can be switched off with an option, for tests only. It is also skipped when `ALLOW_PRIVATE_URLS` is `true` (local manual testing only).
  - **Done when:** running it against a real public URL saves a correct check, and against an unreachable URL records a down check with the right error.
  - **Commit:** `feat(checker): single check runner`

- [ ] **4.3 Scheduler**
  - `checker/scheduler.js` uses node-cron to tick every 30 seconds, finds due monitors, runs checks with at most 10 in parallel using `Promise.allSettled`, and skips a tick if the previous one is still running.
  - Started from `server.js` only when `CHECKER_ENABLED` is `true`.
  - **Done when:** with the server running, a 1 minute monitor gets a new check every minute and the logs show each tick.
  - **Commit:** `feat(checker): scheduler with overlap protection`

- [ ] **4.4 Checker tests**
  - A small local test server that can respond normally, respond slowly or return 500.
  - Tests for an up check, a 500 response, a timeout, incident opening after two failures, incident closing on recovery with the correct duration, and one failed check not opening an incident.
  - **Done when:** all tests pass.
  - **Code0:** if any test fails along the way, use the Bug Hunter agent on it. Record the bug, its explanation, what you confirmed yourself and the fix.
  - **Commit:** `test(checker): check runner and incident tests`

- [ ] **4.5 End-to-end manual test of the checker**
  - Run a tiny local server (or a free public test endpoint), add it as a 1 minute monitor with `ALLOW_PRIVATE_URLS=true` locally, stop the server, wait for the incident to open, start it again and confirm the incident closes.
  - **Done when:** the incident has the correct start time, end time and duration in the database. Note the result for the README.

## Phase 5. Stats, checks and incidents endpoints

Reference: `DATA_MODEL.md` section 5, `API.md` 3.3 to 3.5.

- [ ] **5.1 Stats service**
  - `services/statsService.js` with a pure function for the uptime formula and the aggregation pipeline from `DATA_MODEL.md` 5.
  - Add `stats24h` to `GET /monitors` and `stats.last24h`, `stats.last7d` and `openIncident` to `GET /monitors/:id`.
  - Unit tests for the pure function, including zero checks returning `null`.
  - **Done when:** stats appear in the responses and match a manual count from the database.
  - **Commit:** `feat(server): uptime and response time stats`

- [ ] **5.2 Checks and incidents endpoints**
  - `GET /monitors/:id/checks` with `limit` and `since`, and `GET /monitors/:id/incidents` with `limit`, both newest first and ownership checked.
  - Tests for both, including validation of query parameters.
  - **Done when:** both endpoints match `API.md` and tests pass.
  - **Commit:** `feat(server): checks and incidents endpoints`

- [ ] **5.3 Backend review**
  - Run the full test suite. Read through every route against `API.md` and fix any mismatch.
  - **Code0:** run the PR Reviewer agent over the whole server. Record its findings and what you acted on.
  - **Done when:** all tests pass and every endpoint matches the doc.
  - **Commit:** `refactor(server): fixes from backend review`

## Phase 6. Frontend setup

Reference: `ARCHITECTURE.md` section 6.

- [ ] **6.1 Initialise the client**
  - Create `client/` with Vite and React. Install React Router, Axios, Recharts and Tailwind CSS.
  - Add `client/.env.example` with `VITE_API_URL`.
  - **Done when:** the app runs locally and shows a placeholder page styled with Tailwind.
  - **Commit:** `chore(client): initialise react app`

- [ ] **6.2 API client and auth context**
  - `api/client.js` with the Axios instance and both interceptors (attach token, handle 401).
  - API functions in `api/` matching every endpoint in `API.md`.
  - `context/AuthContext.jsx` with `login`, `signup`, `logout`, and a check against `/auth/me` on page load.
  - `ProtectedRoute` component.
  - **Done when:** a logged-out visit to `/` redirects to `/login`.
  - **Commit:** `feat(client): api client, auth context and protected routes`

## Phase 7. Frontend pages

- [ ] **7.1 Login and sign up pages**
  - Forms with basic validation, clear error messages from the API, a loading state on submit and links between the two pages.
  - **Done when:** a user can sign up, log out and log back in, and errors like a taken email show properly.
  - **Commit:** `feat(client): login and signup pages`

- [ ] **7.2 Shared UI components**
  - `StatusBadge` (up, down, pending, paused), `StatTile`, `Logo`, `Header` (with logout button) as part of a page layout, `Alert`, and simple loading and error components.
  - Formatting helpers in `utils/` for percentages, durations ("12 min"), and relative times ("2 min ago").
  - **Done when:** components render correctly with sample data.
  - **Commit:** `feat(client): shared components and formatting helpers`

- [ ] **7.3 Dashboard**
  - Lists monitors with status, 24 hour uptime, average response time and time since last check. Empty state for new users. `usePolling` refreshes every 30 seconds.
  - **Done when:** the dashboard shows real monitors and updates by itself when a status changes.
  - **Commit:** `feat(client): dashboard with polling`

- [ ] **7.4 Add and edit monitor form**
  - One form component used for both `/monitors/new` and `/monitors/:id/edit`, with the same rules as `API.md` and field level error messages from the API.
  - **Done when:** creating and editing work, and validation errors, unsafe URLs and the monitor limit show clear messages.
  - **Commit:** `feat(client): add and edit monitor form`

- [ ] **7.5 Monitor detail page**
  - Header with name, URL, status and controls (edit, pause or resume, delete with confirmation).
  - Uptime for 24 hours and 7 days, the Recharts response time chart for the last 24 hours, the recent checks table and the incident list with ongoing incidents marked.
  - **Done when:** every part shows real data, and pause, resume and delete work.
  - **Code0:** ask Code0 to explain how data flows from the detail page through the API client to the stats service. Check its explanation against the code.
  - **Commit:** `feat(client): monitor detail page with chart`

- [ ] **7.6 Responsive and polish pass**
  - Check every page on a phone sized screen. Fix layout issues, add page titles and make sure loading, error and empty states exist everywhere.
  - **Done when:** every page is usable on mobile and desktop.
  - **Commit:** `style(client): responsive layout and polish`

## Phase 8. Integration check

- [ ] **8.1 Full local run**
  - Run server and client together. Walk through every user flow in `PRD.md` section 7, including the downtime test from 4.5 seen through the dashboard.
  - Fix any bugs found and note each flow's result for the README.
  - **Done when:** every flow works end to end.
  - **Commit:** `fix: issues found during integration testing`

## Phase 9. Deployment

Reference: `ARCHITECTURE.md` section 9.

- [ ] **9.1 Database**
  - Create a MongoDB Atlas free cluster, a database user and network access for the hosting provider.
  - **Done when:** the local server can connect to Atlas.

- [ ] **9.2 Deploy the API**
  - Deploy `server/` to Render with all environment variables set, `CHECKER_ENABLED=true` and `NODE_ENV=production`.
  - Confirm whether the free tier sleeps without traffic. If it does, set up a free cron service to call `/api/health` every few minutes and note this in the README.
  - **Done when:** the live `/api/health` responds and checks keep appearing in Atlas over time.

- [ ] **9.3 Deploy the client**
  - Deploy `client/` to Vercel with `VITE_API_URL` pointing at the live API. Set `CLIENT_URL` on Render to the Vercel URL.
  - **Done when:** a user can sign up and use the whole app on the live link.

- [ ] **9.4 Live smoke test**
  - Repeat the main flows on the live site with a real public URL being monitored.
  - **Done when:** everything works on the live link.
  - **Commit:** `docs: deployment notes`

## Phase 10. Testing and quality

- [ ] **10.1 Coverage and gaps**
  - Run tests with coverage. Add tests for any important path that is missing.
  - **Code0:** use the Test Writer agent to suggest missing test cases. Record which suggestions you used, which you rejected and why.
  - **Done when:** all major workflows have tests and everything passes.
  - **Commit:** `test: fill coverage gaps`

- [ ] **10.2 Code cleanup**
  - Remove leftover logs and unused code, make naming consistent, and check that no secrets are committed.
  - **Done when:** the codebase reads cleanly and `git log` contains no `.env` file.
  - **Commit:** `refactor: cleanup before submission`

## Phase 11. Bonus features (only if time allows)

Before starting any bonus feature, add its exact endpoints to `API.md` and fields to `DATA_MODEL.md`.

- [ ] **11.1 Public status page**
- [ ] **11.2 Discord alerts**
- [ ] **11.3 Keyword check**
- [ ] **11.4 SSL certificate expiry**

Each one gets its own tests, commit and a short section in the README.

## Phase 12. Documentation and submission

- [ ] **12.1 README**
  - Project name and description, features, technologies, architecture (link to docs and include the diagram), setup and installation, how to run, how to run tests, environment variables, screenshots or a short demo video, testing results from 4.5 and 8.1, known limitations (from `ARCHITECTURE.md` 11), and the AI development section.
  - **Done when:** someone new could clone the repo and run Pulse using only the README.

- [ ] **12.2 AI development section**
  - Write the README section from `docs/CODE0_LOG.md`, describing 3 to 5 real Code0 activities, how each helped, what was verified independently and the outcome. Mention honestly how Claude Code was used through Code0.
  - **Done when:** every activity described matches a real log entry.

- [ ] **12.3 Final check and submission**
  - Fresh clone, follow the README, confirm it works. Check the live link. Check the repo is public.
  - Reply to the assessment email with the GitHub link and the live demo link before the deadline.
  - **Done when:** the email is sent.
