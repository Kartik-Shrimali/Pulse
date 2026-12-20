# Pulse Progress Log

This file keeps track of where the project stands, so any new session can continue from the right place.

**AI agents:** read this file first in every session, right after `CLAUDE.md`. After finishing a task, add a new entry at the top of the log below and update the "Current state" section. Keep entries short.

## Current state

- **Last completed task:** 5.3 Backend review, fixes from the PR Reviewer pass (awaiting Kartik's review; `CODE0_LOG.md` entry for the pass still to write)
- **Next task:** 6.1 Initialise the client, once Kartik ticks 5.3
- **Tests:** 12 suites, 335 tests, all passing (`npm --prefix server test`). The first run on a new machine downloads MongoDB 8.0.9 (several hundred MB, needs internet once, then cached in `~/.cache/mongodb-binaries`).
- **Deployed:** no

## Project-wide decisions made during the build

Small decisions that are not in the docs but that every later task must follow (for example the module system chosen in task 1.1). Add one line each.

- Server uses **CommonJS** (`require` / `module.exports`), chosen in task 1.1 because Jest's ES module support is still experimental.
- Installed major versions are Express 5, Mongoose 9, Zod 4 and Jest 30. Write code for these APIs, not older tutorials (for example Zod 4's `z.strictObject` / `.strict()` and Express 5's route path syntax).
- Server modules use **named exports** (`module.exports = { app }`, `{ ApiError }`, `{ router }` and so on), matching `config/env.js` and `config/db.js`. Import with destructuring: `const { app } = require('./src/app')`.
- A malformed JSON request body returns `400 VALIDATION_ERROR` ("Request body is not valid JSON"), decided in task 1.3. Zod, Mongoose and duplicate key errors get mapped in `errorHandler` in the tasks that first produce them (2.2, 2.3, 3.3).
- Config (task 1.2): `MONGODB_URI`, `JWT_SECRET` and `CLIENT_URL` are required. The others default to `PORT=5000`, `JWT_EXPIRES_IN=7d`, `NODE_ENV=development`, `CHECKER_ENABLED=false`, `ALLOW_PRIVATE_URLS=false`. Booleans accept only the exact strings `true` / `false`. Read config via `const { env } = require('./config/env')`, never `process.env` directly.
- Tests (task 1.4): the test database is pinned to MongoDB **8.0.9** (`config.mongodbMemoryServer.version` in `server/package.json`) instead of mongodb-memory-server's default 8.3.16 rapid release, so tests run on a long-term release. Test env vars are set in `tests/setup/env.js` before the app loads, so `server/.env` is never used by tests.
- Under Jest, every Mongoose connection must pass `{ runtimeAdapters: { os: require('os') } }`. The MongoDB driver loads `os` with `import()`, which Jest's CommonJS sandbox blocks; the driver then sends empty client metadata and MongoDB rejects it with "Missing required sub-document 'driver'". `tests/setup/db.js` already does this; any test that opens its own connection must do the same.
- User model (task 2.1): the model's "valid email format" rule is a loose backstop regex (`/^[^\s@]+@[^\s@]+\.[^\s@]+$/`, no spaces, one `@`, a dot after it). The real email validation is the Zod schema in task 2.2. Models are named exports too: `const { User } = require('../models/User')`.
- Validation (task 2.2): `validate(schema, 'body' | 'query')` passes a `ZodError` to `errorHandler`, which sends `400 VALIDATION_ERROR` "Some fields are invalid" with one `{ field, message }` per issue. `field` is the dotted path; each unknown field gets its own detail with message "Unknown field"; an issue about the whole input (for example a JSON array body) has `field: null`. A missing body is validated as `{}`. On success the parsed data replaces `req.body` / `req.query` (query via `Object.defineProperty`, because Express 5's `req.query` is a getter). Schemas use `z.strictObject` and give their own plain-English messages.

- Auth (task 2.3): JWT payload is `{ sub: userId }`, signed and verified with HS256 only. `auth` middleware sets `req.user = { id }` without a database lookup; services filter by `req.user.id`. A valid token whose user was deleted gets `401 UNAUTHORIZED` on `/auth/me`. Duplicate email is caught by the unique index (code 11000 on the `email` key) and mapped to `409 EMAIL_TAKEN` "An account with this email already exists" in `errorHandler`; other duplicate keys stay 500.

- Security fixes after 2.4: when `NODE_ENV=production`, `JWT_SECRET` must be at least 32 characters after trimming, or the server refuses to start. A JSON body over `express.json()`'s default 100 kb limit returns `400 VALIDATION_ERROR` "Request body is too large" (mapped from `entity.too.large` in `errorHandler`).

- Models (task 3.1): `Monitor`, `Check` and `Incident` are named exports like `User`. `Check.js` also exports `CHECK_ERRORS` (the 7 error codes), and `Incident.cause` uses the same list. `Monitor.url` has a backstop check in the model (http or https, at most 2048 characters); the real safety check is `assertSafeUrl` in the service. `toJSON` returns `monitorId` as a string on checks and incidents, and drops `userId` on monitors.
- URL safety (task 3.2): `await assertSafeUrl(url, { lookup, allowPrivate })` resolves if the URL is safe and throws `ApiError(400, 'UNSAFE_URL', ...)` if not. It checks every address the hostname resolves to (`all: true`). DNS errors such as `ENOTFOUND` are rethrown unchanged, not turned into `UNSAFE_URL`. `allowPrivate` defaults to `env.ALLOW_PRIVATE_URLS` and skips only the address check; the protocol check always runs. `lookup` is for tests only. Blocked ranges are built with Node's `net.BlockList`, which checks IPv4-mapped IPv6 (`::ffff:a.b.c.d`) against the IPv4 rules by itself, so never add a `::ffff:0:0/96` rule (it blocks every IPv4 address).
- Unresolvable hostnames (decided by Kartik after 3.2): `POST /monitors` and `PATCH /monitors/:id` accept a URL whose hostname does not resolve, and its first check records `DNS_FAILURE`. Written into `API.md` 3.3 under both endpoints. In 3.3 the service should treat only DNS lookup errors from `assertSafeUrl` as "accept" (errors with `syscall: 'getaddrinfo'`, such as `ENOTFOUND` or `EAI_AGAIN`). `UNSAFE_URL` still returns 400, and any other error still goes to `errorHandler` as a 500. Safe because the checker re-runs `assertSafeUrl` before every check.
- Monitor PATCH (task 3.3, decided by Kartik): a field only counts as "new" if its value really differs, so resending the current `url` or `intervalMinutes` has no side effects. When `url` and `intervalMinutes` both change, the `url` rule wins and `nextCheckAt` becomes now.
- Monitors (task 3.3): routes use `router.use(auth)` then `validate(...)`, so a request without a token is 401 before its body is looked at. `incidentService.resolveOpenIncident(monitorId, resolution, at)` is the one place that closes incidents (whole-second `durationSeconds`); 3.4 pause and 4.2 recovery should reuse it. `errorHandler` maps a Mongoose `ValidationError` to `400 VALIDATION_ERROR` with `{ field: path, message }` details (backstop only). Monitor not found messages are "Monitor not found"; the limit message is "You can have at most 10 monitors".
- Pause and resume (task 3.4): neither endpoint has a body schema, and any body sent is ignored, because API.md 3.3 lists only `401` and `404` for them (rejecting a body would add an error the docs don't describe). Pause only sets `isPaused` and resolves an open incident with `paused`; it leaves `status`, `consecutiveFailures` and `nextCheckAt` alone. A repeat call returns early without saving, so it really changes nothing (`updatedAt` included).
- Incident logic (task 4.1): `decideIncident(state, check)` in `checker/incidentLogic.js` takes `{ status, consecutiveFailures, hasOpenIncident, firstFailureAt }` and `{ result, error, checkedAt }` and returns `{ status, consecutiveFailures, incident }`, where `incident` is `null`, `{ action: 'open', startedAt, cause }` or `{ action: 'resolve', resolution: 'recovered', resolvedAt }`. A failed check while an incident is open sets `status: 'down'` (an open incident means down). Opening without a known first failure falls back to the current check's time.
- Check runner (task 4.2): `runCheck(monitor, { skipUrlSafety })` returns `{ check, monitor, incident }`, or `null` when the result is thrown away. It re-reads the monitor after the request and discards the result if it was deleted, paused **or its `url` changed** meanwhile (decided by Kartik), then updates it with `findOneAndUpdate({ _id, isPaused: false, url })` so a pause or URL change after the re-read is not overwritten either. `checkedAt` is the time the check started. `lastResponseTimeMs` is only updated on an up check. The first failure of a run is found from the newest `consecutiveFailures` checks (oldest contiguous `down`). `incidentService.openIncident` treats a duplicate open incident (11000) as already open and returns null. Error mapping is in `classifyError` (fetch puts the real code in `err.cause`).
- Scheduler (task 4.3): `checker/scheduler.js` exports `startScheduler()` (node-cron `*/30 * * * * *`, returns the cron task), `runTick()` and `runWithLimit(items, limit, task)`. Overlap protection is our own `isTickRunning` flag, not node-cron 4's `noOverlap` option. The 10 check limit is a pool of 10 workers (not batches of 10), each result captured with `Promise.allSettled`. `runTick` never throws, logs one line per tick (`[checker] tick: N due, X saved, Y discarded, Z failed`) and returns those counts, or `null` if skipped or the monitor query failed. The scheduler calls `runCheck(monitor)` with URL safety on.
- Stats (task 5.1): `computeStats({ total, up, avgResponseTimeMs })` is the pure formula; `getStats(monitorId, since)` runs the DATA_MODEL.md 5 pipeline (`monitorId` must be an ObjectId, `aggregate` doesn't cast). A window where every check failed gives `uptimePercent: 0, avgResponseTimeMs: null`. The list runs one aggregation per monitor in parallel; the detail runs 24 h, 7 d and `findOpenIncident` in parallel from one `now`. `getMonitor` was replaced by `getMonitorDetail`.
- Checks and incidents (task 5.2): `since` must be a full ISO date-time with `Z` or an offset (Zod `z.iso.datetime({ offset: true })`); a plain date is a 400. Limit messages are "Limit must be a whole number from 1 to N". Ownership for these routes is checked in `monitorService` (`listMonitorChecks`, `listMonitorIncidents`), which then calls `checkService.listChecks` / `incidentService.listIncidents`, because `incidentService` requiring `monitorService` would be a circular import. Query validation runs before the ownership check, as with PATCH bodies.
- Backend review fixes (task 5.3, decided by Kartik): signup passwords are at least 8 characters and at most 72 **bytes** (`Buffer.byteLength`), messages "Password must be at least 8 characters" / "Password must be at most 72 bytes (accented letters and emoji count as more than one)". A URL with a username or password is `400 UNSAFE_URL` "URLs with a username or password are not allowed", checked in `urlSafety.js` next to the protocol check, so it runs on create, update and every check, even with `ALLOW_PRIVATE_URLS=true`. The checker's `AbortController` timeout starts before `assertSafeUrl`, which is raced against it (`untilAborted`), so a slow DNS lookup becomes `TIMEOUT`; `responseTimeMs` still covers only the request. `JWT_EXPIRES_IN` is checked at startup by signing a throwaway token with jsonwebtoken: only digits is refused (jsonwebtoken reads it as ms), and the lifetime must be at least 1 s.
- Checker tests (task 4.4): `tests/setup/testServer.js` gives `startTestServer()` (127.0.0.1, random port, routes `/ok`, `/error`, `/slow?ms=`, `/redirect`, `/flaky` with `setFlaky(status)`, a `requests` list of paths received) and `getClosedPort()`. Tests that need runner behaviour use it with `{ skipUrlSafety: true }`; scheduler tests replace `runCheck` with `jest.mock` instead.

## Known issues

Bugs or problems that are not fixed yet. Remove a line once it is fixed.

- Monitor limit race (left on purpose, task 3.3): the limit is a count followed by an insert, so two `POST /monitors` at the same moment for a user with 9 monitors could both succeed (11 monitors). A transaction or a per-user counter would fix it; not worth it at this scale.
- Checker race window (task 4.2): a pause can still land in the few ms between the runner's monitor update and its incident write, so an incident could be opened on a just-paused monitor. Very unlikely; a transaction would close it.
- Checker URL-change and delete race (from the 5.3 PR Reviewer pass): the same window, between the checker's monitor update and its incident write. If a URL change lands there, an incident for the old URL stays open on the new URL, and the new URL's first good check closes it as `recovered` instead of `url_changed`. If a delete lands there, the incident is created after the cascade delete and stays forever as an orphan, because incidents have no TTL. Fix: re-check the monitor (exists, not paused, same url) after opening the incident, and resolve or delete it if not.
- Known limitation, left on purpose (from the 5.3 PR Reviewer pass): DNS rebinding is not handled. `assertSafeUrl` and `fetch` each do their own DNS lookup, so a domain whose answer changes between the two can send the checker to a private address. Fix: make the request with `http.request` / `https.request` and a `lookup` option that connects only to the address that was checked. Also in `ARCHITECTURE.md` 4.4 and 11.

- Known limitation, left on purpose (from the 2.4 Security Reviewer pass): no rate limiting on `POST /auth/login` or `/auth/signup`, so passwords can be guessed without limit. Adding it needs a new error code (429) in `API.md` and either a hand-written limiter or a new dependency. Also listed in `ARCHITECTURE.md` section 11.

## Log

Newest entry first. Use this format:

```
### Task X.Y Task name (YYYY-MM-DD)
- Done: what was built, in one or two lines
- Files: main files created or changed
- Tests: passing / failing (and which)
- Deviations from docs: none, or what changed and why
- Notes for next session: anything the next task needs to know
```
### Tasks 5.1 Stats service and 5.2 Checks and incidents endpoints (2026-12-20)
- Done: 5.1 `statsService.js` (pure `computeStats` plus the DATA_MODEL.md 5 aggregation). `GET /monitors` now returns real `stats24h`, and `GET /monitors/:id` returns `stats.last24h`, `stats.last7d` and the real `openIncident` (fixes the known issue). 5.2 `GET /monitors/:id/checks` (`limit` 1 to 1440, default 50, optional `since`) and `GET /monitors/:id/incidents` (`limit` 1 to 100, default 20), newest first, ownership checked, strict query validation.
- Files: `server/src/services/statsService.js` (new), `server/src/services/checkService.js` (new), `server/src/services/incidentService.js`, `server/src/services/monitorService.js`, `server/src/controllers/monitorController.js`, `server/src/routes/monitorRoutes.js`, `server/src/validators/monitorSchemas.js`, `server/tests/stats.test.js` (new), `server/tests/checksAndIncidents.test.js` (new), `server/tests/monitors.test.js`
- Tests: 12 suites, 313 tests passing (`npm --prefix server test`), 53 new: 13 in `stats.test.js`, 36 in `checksAndIncidents.test.js`, 4 in `monitors.test.js`. Two `monitors.test.js` tests that expected the `null` placeholders were updated to the real empty stats (API.md 3.3); that `null` was always meant to be replaced in 5.1. Everything passed on the first run.
- Deviations from docs: none. Choices the docs don't cover are under project-wide decisions. The plan put ownership in `checkService` / `incidentService`; it moved to `monitorService` to avoid a circular import.
- Notes for next session: the manual "done when" checks (stats against a count in Atlas, the endpoints in Postman) are not done yet. `since` without `limit` still returns at most 50, so the 7.5 chart must send a higher `limit`. 5.3 should still fix the `nextCheckAt` wording (see Known issues).

### Task 4.5 End-to-end manual test of the checker (2026-12-20)
- Done: ran the real server against Atlas with `CHECKER_ENABLED=true` and `ALLOW_PRIVATE_URLS=true` (set back to false afterwards), with a 1 minute monitor on a small local site. Also covers the manual "done when" of 4.2 (`check-once.js`: example.com up, 200, 112 ms; a `.invalid` URL `DNS_FAILURE`, 1 failure) and 4.3 (a tick every 30 s, the monitor checked once a minute).
- Files: `docs/screenshots/incident-open.png`, `docs/screenshots/incident-resolved.png`
- Tests: manual, passed. Stopped the site at about 07:36 UTC. The 07:37 check failed, and the 07:38 check opened an incident with `startedAt` 07:37:00 and cause `CONNECTION_REFUSED` (the monitor turned `down`). Restarted the site. The 07:42 check resolved it as `recovered`, `durationSeconds` 300, and the monitor was back to `up` with 0 failures.
- Deviations from docs: none in behaviour. See Known issues for the `nextCheckAt` wording.
- Notes for next session: on Windows, selecting text in the cmd window pauses the server's output and with it the checker, so a few ticks were missed at first. Not a bug in Pulse. `GET /monitors/:id` showed `openIncident: null` during the outage, as expected until 5.1.

### Tasks 4.3 Scheduler and 4.4 Checker tests (2026-12-20)
- Done: 4.3 `scheduler.js`: a node-cron tick every 30 s finds monitors with `isPaused: false` and `nextCheckAt <= now`, runs `runCheck` on them with at most 10 at once (worker pool, `Promise.allSettled`), skips a tick while the previous one runs, logs each tick, and never throws. `server.js` starts it when `CHECKER_ENABLED` is true. 4.4: a local test server and the runner tests, plus scheduler tests.
- Files: `server/src/checker/scheduler.js`, `server/src/server.js`, `server/tests/setup/testServer.js`, `server/tests/runCheck.test.js`, `server/tests/scheduler.test.js`
- Tests: 10 suites, 260 tests passing (`npm --prefix server test`, run twice, same result), 26 new. `runCheck.test.js` (15): up, 500, timeout, single failure opens nothing, two failures open an incident at the first failure, a third keeps the same one, recovery with the right `resolvedAt` and duration, plus redirect not followed, `expectedStatusCode`, `CONNECTION_REFUSED`, `UNSAFE_URL` with safety on, and the result thrown away when the monitor is paused, deleted or its URL changed mid-check. `scheduler.test.js` (11): due and unpaused only, failure isolation and counts, tick log, overlap skip, a failed monitor query, and `runWithLimit` (never more than 10, a slow item holds only its slot, result order, empty list). All passed on the first run, so the Bug Hunter agent was not needed.
- Deviations from docs: none. 4.3's "done when" (a running server) has not been run; only `npm --prefix server test` was used.
- Notes for next session: 4.5 needs `ALLOW_PRIVATE_URLS=true` and `CHECKER_ENABLED=true` in `server/.env` with a local server to stop and start; with a 1 minute monitor the incident opens about 2 minutes after stopping it (two failed checks), and closes on the first check after starting it again. The tick log prints every 30 s even with nothing due.

### Tasks 4.1 Incident logic and 4.2 Single check runner (2026-12-20)
- Done: 4.1 `decideIncident`, a pure function for the ARCHITECTURE.md 5.3 rules. 4.2 `runCheck`: URL safety (skippable for tests), timed `fetch` with `AbortController` and `redirect: "manual"`, up/down and error codes, re-check of the monitor (paused, deleted or URL changed means the result is discarded), save the Check, conditional monitor update with the 5.1 `nextCheckAt` rule, then open or resolve the incident. Added `openIncident` to `incidentService`.
- Files: `server/src/checker/incidentLogic.js`, `server/src/checker/runCheck.js`, `server/src/services/incidentService.js`, `server/tests/incidentLogic.test.js`
- Tests: 8 suites, 234 tests passing (`npm --prefix server test`), 13 new in `incidentLogic.test.js` (every 5.3 rule, including 3+ failures with no open incident, the fallback start time and purity). All passed on the first run. `runCheck` is not loaded by any test yet (runner tests are 4.4, agreed with Kartik), so it has not been executed.
- Deviations from docs: none.
- Notes for next session: 4.2's manual "done when" is still to do (script in INTERVIEW_NOTES 4.2). 4.3 should query `{ isPaused: false, nextCheckAt: { $lte: now } }`, call `runCheck(monitor)` for each and use `Promise.allSettled`; `runCheck` already logs its own database errors before rethrowing, so the scheduler need not log them again. 4.4 tests pass `{ skipUrlSafety: true }` for the localhost test server.

### Tasks 3.4 Pause and resume and 3.5 Monitor tests (2026-12-20)
- Done: `POST /monitors/:id/pause` (sets `isPaused`, then resolves an open incident with `resolution: "paused"` via `resolveOpenIncident`) and `POST /monitors/:id/resume` (`isPaused` false, `pending`, 0 failures, due now), both returning `200 { monitor }` and both doing nothing on a repeat call. 3.5 added the pause and resume tests; the rest of its list was already covered by the 3.3 tests.
- Files: `server/src/services/monitorService.js`, `server/src/controllers/monitorController.js`, `server/src/routes/monitorRoutes.js`, `server/src/services/incidentService.js` (comment only), `server/tests/monitors.test.js`
- Tests: 7 suites, 221 tests passing (`npm --prefix server test`), 19 new: 401 without a token on both routes, pause (state kept, incident resolved as paused with about 600 s duration, old resolved incidents untouched, no incident, twice is safe, body ignored, user B's monitor 404 and unchanged, invalid ids 404), resume (reset and due now, not paused changes nothing, twice is safe, body ignored, user B 404 and still paused, invalid ids 404) and a pause then resume round trip. All passed on the first run. Not checked in Postman (test suite only).
- Deviations from docs: none. Ignoring the request body is recorded under project-wide decisions.
- Notes for next session: the checker (4.2) must only pick up `isPaused: false` monitors, and should re-read `isPaused` (or update with `isPaused: false` in the filter) before saving its result, because a check already running when the user pauses could otherwise reopen an incident on a paused monitor. Two pause calls at the same moment can both pass the "already paused" check; the worst case is the incident's `resolvedAt` written twice a few ms apart.

### Task 3.3 Monitor CRUD endpoints (2026-12-19)
- Done: `GET /monitors`, `POST /monitors`, `GET /monitors/:id`, `PATCH /monitors/:id`, `DELETE /monitors/:id` as in API.md 3.3, with stats left `null` (`stats24h` per list item, `stats` and `openIncident` on the detail). Ownership (404 for other users' monitors and invalid ids), the 10 monitor limit (409), URL safety (400 `UNSAFE_URL`, unresolvable hostnames accepted), PATCH side effects including resolving an open incident with `url_changed`, and cascade delete of checks and incidents.
- Files: `server/src/validators/monitorSchemas.js`, `server/src/services/monitorService.js`, `server/src/services/incidentService.js`, `server/src/controllers/monitorController.js`, `server/src/routes/monitorRoutes.js`, `server/src/routes/index.js`, `server/src/middleware/errorHandler.js`, `server/tests/monitors.test.js`
- Tests: 7 suites, 202 tests passing (`npm --prefix server test`), 58 new in `monitors.test.js`. Not checked in Postman (verified through the test suite only). First run failed 2 tests: the fake DNS in the test had no `localhost` entry (test fix), and a PATCH body of only unknown fields also got an "At least one field is required" detail (fixed in the schema with Zod's `when` option, so that rule only runs when nothing else failed).
- Deviations from docs: none. The two PATCH gaps were decided by Kartik (see project-wide decisions). Messages the docs don't give were chosen (see project-wide decisions and the schema file).
- Notes for next session: `dns.promises.lookup` is replaced with a fake in `monitors.test.js` (`jest.spyOn`), because the service calls the real `assertSafeUrl`; 3.5 must keep that so tests never use the internet. Users are recreated in `beforeEach`, so every test gets fresh tokens `tokenA` and `tokenB`. 3.4 pause should call `resolveOpenIncident(monitor._id, 'paused', now)` after saving the monitor. `dns.lookup` has no timeout of its own, so a very slow resolver makes `POST`/`PATCH` with a new URL slow too.

### Task 3.2 URL safety utility (2026-12-19)
- Done: `assertSafeUrl` allows only `http`/`https`, resolves the hostname with `dns.lookup` (all addresses) and rejects loopback, private, link-local, carrier-grade NAT, documentation, multicast and other IANA reserved IPv4 and IPv6 ranges with `400 UNSAFE_URL`. `isBlockedAddress(ip)` is the pure part.
- Files: `server/src/utils/urlSafety.js`, `server/tests/urlSafety.test.js`
- Tests: 6 suites, 144 tests passing (`npm --prefix server test`). Covers the TASKS.md cases (localhost, 127.0.0.1, 192.168.1.1, 169.254.169.254, ftp, a public URL) plus IPv6, IPv4-mapped IPv6, decimal and hex IP tricks, mixed DNS answers, DNS errors and the `allowPrivate` switch. No test uses the internet: public hostnames use a fake `lookup`.
- Deviations from docs: none. The function's shape and DNS error handling are recorded under project-wide decisions.
- Notes for next session: first run failed 8 tests because a `::ffff:0:0/96` rule made `net.BlockList` block every IPv4 address (it maps IPv4 and IPv4-mapped IPv6 both ways). Removed the rule; mapped addresses are still caught by the IPv4 rules, and tests prove it. 3.3 should call `assertSafeUrl` after Zod and before saving. The DNS gap was decided afterwards (see project-wide decisions: accept, first check records `DNS_FAILURE`). `assertSafeUrl` checks at one moment only; the checker in 4.2 must call it again before every check (DNS can change), and `fetch` does its own lookup, so a very fast DNS change between the two is still possible (DNS rebinding).

### Task 3.1 Monitor, Check and Incident models (2026-12-19)
- Done: three Mongoose models matching DATA_MODEL.md 3.2 to 3.4 field by field, with all six indexes: Monitor `{ userId: 1, createdAt: -1 }` and `{ isPaused: 1, nextCheckAt: 1 }`, Check `{ monitorId: 1, checkedAt: -1 }` and TTL `{ checkedAt: 1 }` (604800 s), Incident `{ monitorId: 1, startedAt: -1 }` and partial unique `{ monitorId: 1 }` where `status: "open"`.
- Files: `server/src/models/Monitor.js`, `server/src/models/Check.js`, `server/src/models/Incident.js`, `server/tests/models.test.js`
- Tests: 6 suites, 144 tests passing. `models.test.js` checks defaults, required fields, every rule, `toJSON` output against API.md 2.2, 2.4 and 2.5, reads the indexes back from MongoDB (including TTL seconds and the partial filter), and proves a second open incident for one monitor fails with code 11000 while resolved ones are unlimited.
- Deviations from docs: none. `Incident.cause` is limited to the check error codes (DATA_MODEL says it is the error of the opening check). `durationSeconds` and `consecutiveFailures` have `min: 0`.
- Notes for next session: nothing in the app loads these models yet, so a real `npm start` will not build their indexes until 3.3's monitor service requires them (agreed with Kartik; `server.js` unchanged). Indexes were verified through the test suite only. Cascade delete in 3.3 must delete from `Check` and `Incident` by `monitorId`. A duplicate open incident is an 11000 error on the incident index, which `errorHandler` currently turns into a 500 (only the email index maps to 409); the checker in 4.2 should treat it as "already open".

### Fixes from the 2.4 security review (2026-12-19)
- Done: in production, `env.js` refuses a `JWT_SECRET` shorter than 32 characters. A request body over the 100 kb limit now returns `400 VALIDATION_ERROR` "Request body is too large" instead of `500 INTERNAL_ERROR`. Rate limiting stays a known limitation.
- Files: `server/src/config/env.js`, `server/src/middleware/errorHandler.js`, `server/tests/env.test.js` (new), `server/tests/auth.test.js`, `server/.env.example` (comment only), `docs/ARCHITECTURE.md` (section 7 `JWT_SECRET` row, section 11 rate limiting)
- Tests: 4 suites, 49 tests passing (`npm --prefix server test`): 5 new config tests and 1 new body size test.
- Deviations from docs: none. The docs were updated to describe the new startup rule and the rate limiting limitation.
- Notes for next session: the secret is checked after trimming, so trailing spaces don't count. The `.env.example` placeholder is 33 characters, so it would still pass the length check; it is only a placeholder. The rule only applies in production, so the 20-character test secret is fine. Next task is still 3.1.

### Task 2.4 Auth tests (2026-12-19)
- Done: 16 new endpoint tests in `tests/auth.test.js` on top of the 10 from 2.3: invalid sign up and login input through the real routes (missing fields, bad email, unknown `passwordHash` field, invalid JSON, MongoDB operators like `{ "$ne": null }`), a duplicate sign up not changing the existing account, login returning the same User object and a working token, the token's contents (only `sub`/`iat`/`exp`, HS256, 7 days), a `none`-algorithm token rejected, and a sweep of 9 auth responses (every success and error status) that searches the raw text and the decoded token for `passwordHash`, any bcrypt hash and the plain password. Security Reviewer agent ran on the auth code.
- Files: `server/tests/auth.test.js`
- Tests: 3 suites, 43 tests passing (`npm --prefix server test`).
- Deviations from docs: none. No source code changed.
- Notes for next session: Security Reviewer found no high issues. Two mediums (weak `JWT_SECRET` accepted, no login rate limit) and the possible 100 kb body 500 are under Known issues for Kartik to decide. Its low items: signup's 409 reveals registered emails (required by API.md), the 72 char vs 72 byte bcrypt limit (already noted in 2.2), `JWT_EXPIRES_IN` not checked at startup (already noted in 2.3; a bad value also leaves the new user saved before the 500), and `X-Powered-By` header is still sent. Kartik still needs to write the `CODE0_LOG.md` entry for this pass.

### Task 2.3 Sign up, login and auth middleware (2026-12-19)
- Done: `POST /auth/signup` (bcrypt cost 10, 201 `{ token, user }`), `POST /auth/login` (same 401 `INVALID_CREDENTIALS` for unknown email and wrong password, with a dummy bcrypt compare so timing matches), `GET /auth/me`, the `auth` middleware, and the duplicate email → `409 EMAIL_TAKEN` branch in `errorHandler`.
- Files: `server/src/services/authService.js`, `server/src/middleware/auth.js`, `server/src/controllers/authController.js`, `server/src/routes/authRoutes.js`, `server/src/routes/index.js`, `server/src/middleware/errorHandler.js`, `server/tests/auth.test.js`
- Tests: 3 suites, 27 tests passing (`npm --prefix server test`), 10 of them new in `tests/auth.test.js`. Not yet checked in Postman / Thunder Client (Kartik's manual check).
- Deviations from docs: none in behaviour. Responses include `updatedAt` on `user` (see Known issues). Messages the docs don't give were chosen: `EMAIL_TAKEN` "An account with this email already exists", `UNAUTHORIZED` "You need to log in" (no or malformed header) and "Your session is invalid or has expired" (bad, expired or orphaned token).
- Notes for next session: 2.4 extends `tests/auth.test.js` (it already clears users in `beforeEach` and awaits `User.init()` so the unique index exists). Still to add in 2.4: the "passwordHash never appears in any response" sweep and the Security Reviewer pass. Protected routes in 3.3 use `router.use(auth)` and read `req.user.id`. `JWT_EXPIRES_IN` isn't format-checked at startup, so a bad value only fails (500) when the first token is signed.

### Task 2.2 Validation middleware (2026-12-19)
- Done: `validate` middleware for `req.body` or `req.query`, a `ZodError` branch in `errorHandler` producing API.md 1.5 details, and `signupSchema` / `loginSchema` with the API.md 3.2 rules (strict, trimmed, email lowercased, signup password 8 to 72, login password non-empty).
- Files: `server/src/middleware/validate.js`, `server/src/validators/authSchemas.js`, `server/src/middleware/errorHandler.js`, `server/tests/validate.test.js`
- Tests: 2 suites, 17 tests passing (`npm --prefix server test`). The new file uses its own small Express app with test-only routes, so nothing was added to the real app.
- Deviations from docs: none. The docs don't say what `field` is for an error about the whole body; `null` was chosen (recorded under project-wide decisions).
- Notes for next session: 2.3 routes use `validate(signupSchema)` / `validate(loginSchema)` before the controller; the controller can trust `req.body` is clean (email already lowercased). The 72 limit counts characters, but bcrypt cuts at 72 bytes, so a long password with multi-byte characters can still be truncated by bcrypt. Query schemas (5.2) need `z.coerce` because query values are strings.

### Task 2.1 User model (2026-12-19)
- Done: `User` Mongoose model matching DATA_MODEL.md 3.1. Name is trimmed, 1 to 50 chars. Email is trimmed, lowercased and format-checked. `passwordHash` has `select: false`. Has `timestamps`, a unique `{ email: 1 }` index, and a `toJSON` transform that sets `id` and drops `_id`, `__v` and `passwordHash`.
- Files: `server/src/models/User.js`
- Tests: no new tests (auth tests are 2.4). `npm --prefix server test`: 1 suite, 1 test passing. The `node -e` model check printed the expected `toJSON` output, index, `select: false` and validation errors.
- Deviations from docs: none. The email regex is recorded under project-wide decisions.
- Notes for next session: login (2.3) must load the hash with `User.findOne({ email }).select('+passwordHash')`. The unique index only exists once Mongoose has built it (autoIndex runs on connect). Duplicate emails come back as a MongoDB error with code 11000, which `errorHandler` must map to `409 EMAIL_TAKEN` in 2.3. In Mongoose 9, `validateSync()` is deprecated, so use `await doc.validate()` in tests.

### Task 1.4 Test setup (2026-12-19)
- Done: Jest runs tests in `server/tests/` against a fresh in-memory MongoDB per test file (started in `beforeAll`, stopped in `afterAll`). Test env vars are forced before the app loads. First test: `GET /api/health` returns 200 `{ "status": "ok" }`.
- Files: `server/jest.config.js`, `server/tests/setup/env.js`, `server/tests/setup/db.js`, `server/tests/health.test.js`, `server/package.json` (MongoDB version pin)
- Tests: 1 suite, 1 test passing (`npm --prefix server test`, about 7 s once MongoDB is cached).
- Deviations from docs: none. Two things the docs don't cover, recorded under project-wide decisions: the MongoDB 8.0.9 pin and the `runtimeAdapters` connection option.
- Notes for next session: the first run on a fresh clone downloads MongoDB 8.0.9 (several hundred MB, about 3 to 4 minutes here), so the setup hook allows 15 minutes. Data is not cleared between tests inside one file; add that when a test task needs it. With the 8.3.16 default, the first run also failed on the 60 s timeout because its download is 881 MB.

### Task 1.3 App skeleton, health route and error handling (2026-12-19)
- Done: `app.js` builds the Express app (CORS for `CLIENT_URL`, JSON parsing, routes under `/api`, then `notFound` and `errorHandler`). `server.js` connects to MongoDB, then listens, and exits with code 1 if startup fails. `GET /api/health` returns `{ "status": "ok" }`. `ApiError`, `asyncHandler`, `notFound` and `errorHandler` produce the API.md 1.5 format, and unknown errors become a generic `500 INTERNAL_ERROR` that is logged on the server only.
- Files: `server/src/app.js`, `server/src/server.js`, `server/src/routes/index.js`, `server/src/controllers/healthController.js`, `server/src/utils/ApiError.js`, `server/src/utils/asyncHandler.js`, `server/src/middleware/notFound.js`, `server/src/middleware/errorHandler.js`
- Tests: no Jest yet (1.4). Manual scripts: `/api/health` gives 200 `{"status":"ok"}`, an unknown route gives 404 `ROUTE_NOT_FOUND`, a malformed JSON body gives 400 `VALIDATION_ERROR`, and a route that throws gives 500 `INTERNAL_ERROR` "Something went wrong" with no stack trace or original message in the body. `node src/server.js` connected to Atlas and listened on port 5000.
- Deviations from docs: none. The malformed JSON handling and named exports are recorded under project-wide decisions.
- Notes for next session: tests import with `const { app } = require('../src/app')`. Importing `app.js` loads `env.js`, so the Jest setup must set the env vars first (see the 1.2 notes). When `CHECKER_ENABLED` is true, `server.js` only logs a message; task 4.3 replaces that line with the scheduler start. The local `server/.env` currently has `CHECKER_ENABLED=true`.

### Task 1.2 Config and database connection (2026-12-19)
- Done: `env.js` loads `server/.env`, checks every variable, lists all problems at once and exits with code 1. It also refuses `ALLOW_PRIVATE_URLS=true` when `NODE_ENV=production`. `db.js` connects with Mongoose and logs the database name, never the URI.
- Files: `server/src/config/env.js`, `server/src/config/db.js`
- Tests: no Jest tests yet (set up in 1.4). Manual checks with `node -e`: connected to Atlas (`MongoDB connected (database: pulse)`). Empty `MONGODB_URI` gives `MONGODB_URI is required but not set` and exit 1. The production + private URLs combination is refused. Several bad values are all reported together.
- Deviations from docs: the docs don't say which variables are required or what their defaults are. The choice is recorded under project-wide decisions above.
- Notes for next session: `server.js` (1.3) should call `connectDB(env.MONGODB_URI)` and handle a rejected promise (log, exit 1). `connectDB` takes the URI as an argument so tests can pass the mongodb-memory-server URI. Requiring `env.js` calls `process.exit(1)` on bad config, so the Jest setup in 1.4 must set `MONGODB_URI`, `JWT_SECRET`, `CLIENT_URL` and `CHECKER_ENABLED=false` in `process.env` before anything requires it. dotenv does not override variables that are already set. Pure checks can use `loadEnv(fakeEnv)` instead.

### Task 1.1 Initialise the server (2026-12-19)
- Done: created `server/` as a CommonJS Node project with `dev`, `start` and `test` scripts, installed the 8 runtime and 4 dev dependencies, and added `.env.example` with all 8 server variables.
- Files: `server/package.json`, `server/package-lock.json`, `server/.env.example`
- Tests: none yet (Jest is configured in 1.4). `npm install` succeeds and `npm ls --depth=0` lists all 12 packages.
- Deviations from docs: none. Added `engines.node >=18` to `package.json` to match the Node 18 requirement in ARCHITECTURE.md section 2.
- Notes for next session: `npm run dev` and `npm start` fail until `src/server.js` exists (task 1.3). npm reports 19 moderate vulnerabilities, all from installing the dev dependencies (the runtime install reported 0). Not investigated yet.

### Task 0.2 Install and set up Code0 (2026-12-19)
- Done: Kartik installed Code0 and indexed the `pulse` repo.
- Files: none
- Tests: n/a
- Deviations from docs: none
- Notes for next session: none

### Task 0.1 Create the repository (2026-12-19)
- Done: Kartik created the GitHub repo with `.gitignore`, `docs/`, `CLAUDE.md` and a placeholder `README.md`.
- Files: `.gitignore`, `CLAUDE.md`, `README.md`, `docs/`
- Tests: n/a
- Deviations from docs: none
- Notes for next session: none
