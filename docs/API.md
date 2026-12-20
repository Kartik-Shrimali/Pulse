# Pulse API Reference

This is the contract between the React client and the Express server. Both sides must follow it exactly. If an endpoint needs to change, this file is updated first, then the code.

Field names and rules here match `DATA_MODEL.md`.

## 1. General rules

### 1.1 Base URL
- Local: `http://localhost:5000/api`
- Production: `https://<render-service>.onrender.com/api`

All paths below are relative to `/api`.

### 1.2 Format
- Requests and responses use JSON. Requests with a body must send `Content-Type: application/json`.
- Successful responses return the resource under a named key, for example `{ "monitor": { ... } }` or `{ "monitors": [ ... ] }`.
- `DELETE` returns `204 No Content` with an empty body.
- Times are ISO 8601 strings in UTC, for example `"2026-12-19T10:15:00.000Z"`.
- Ids are MongoDB ObjectId strings, returned as `id` (not `_id`).

### 1.3 Authentication
- Endpoints marked **Auth: required** need the header `Authorization: Bearer <token>`.
- The token comes from sign up or login and is valid for 7 days by default (set by `JWT_EXPIRES_IN`).
- A missing, invalid or expired token returns `401 UNAUTHORIZED`.

### 1.4 Ownership
- Users can only access their own monitors and the checks and incidents that belong to them.
- If a user asks for a monitor that does not exist **or belongs to someone else**, the API returns `404 NOT_FOUND` in both cases. Returning 404 instead of 403 means the API never reveals whether another user's monitor exists.
- An id that is not a valid ObjectId also returns `404 NOT_FOUND`.

### 1.5 Error format
Every error uses the same shape:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Some fields are invalid",
    "details": [
      { "field": "url", "message": "Must be a valid http or https URL" }
    ]
  }
}
```

`details` appears only for validation errors.

### 1.6 Error codes

| HTTP | Code                    | When                                                                                      |
| ---- | ----------------------- | ----------------------------------------------------------------------------------------- |
| 400  | `VALIDATION_ERROR`      | Body or query parameters fail validation                                                  |
| 400  | `UNSAFE_URL`            | URL points to localhost, a private network or a reserved address, or contains a username or password |
| 401  | `UNAUTHORIZED`          | Token missing, invalid or expired                                                         |
| 401  | `INVALID_CREDENTIALS`   | Wrong email or password at login                                                          |
| 404  | `NOT_FOUND`             | Resource does not exist or belongs to another user                                        |
| 404  | `ROUTE_NOT_FOUND`       | No such endpoint                                                                          |
| 409  | `EMAIL_TAKEN`           | Sign up with an email that already has an account                                         |
| 409  | `MONITOR_LIMIT_REACHED` | User already has 10 monitors                                                              |
| 500  | `INTERNAL_ERROR`        | Unexpected server error. The message is generic and details are only logged on the server |

## 2. Shared objects

### 2.1 User
```json
{
  "id": "6762a1a2c3b9a1e4d5f50001",
  "name": "Kartik",
  "email": "kartik@example.com",
  "createdAt": "2026-12-19T09:00:00.000Z",
  "updatedAt": "2026-12-19T09:00:00.000Z"
}
```
`passwordHash` is never returned.

### 2.2 Monitor
```json
{
  "id": "6762a1f0c3b9a1e4d5f60001",
  "name": "Portfolio API",
  "url": "https://api.example.com/health",
  "intervalMinutes": 5,
  "timeoutSeconds": 10,
  "expectedStatusCode": null,
  "isPaused": false,
  "status": "up",
  "consecutiveFailures": 0,
  "lastCheckedAt": "2026-12-19T10:15:00.000Z",
  "lastResponseTimeMs": 182,
  "nextCheckAt": "2026-12-19T10:20:00.000Z",
  "createdAt": "2026-12-19T09:00:00.000Z",
  "updatedAt": "2026-12-19T10:15:00.000Z"
}
```

### 2.3 Stats
```json
{
  "uptimePercent": 99.31,
  "avgResponseTimeMs": 176,
  "totalChecks": 288
}
```
- `uptimePercent` is rounded to 2 decimal places.
- `avgResponseTimeMs` is rounded to a whole number and uses successful checks only.
- Both are `null` when there are no checks in the window. `totalChecks` is then `0`.

### 2.4 Check
```json
{
  "id": "6762a3b1c3b9a1e4d5f70042",
  "monitorId": "6762a1f0c3b9a1e4d5f60001",
  "result": "down",
  "statusCode": null,
  "responseTimeMs": null,
  "error": "TIMEOUT",
  "checkedAt": "2026-12-19T10:20:00.000Z"
}
```

### 2.5 Incident
```json
{
  "id": "6762a4c8c3b9a1e4d5f80003",
  "monitorId": "6762a1f0c3b9a1e4d5f60001",
  "status": "resolved",
  "startedAt": "2026-12-19T10:20:00.000Z",
  "resolvedAt": "2026-12-19T10:32:00.000Z",
  "durationSeconds": 720,
  "cause": "TIMEOUT",
  "resolution": "recovered",
  "createdAt": "2026-12-19T10:21:00.000Z",
  "updatedAt": "2026-12-19T10:32:00.000Z"
}
```
An open incident has `status: "open"` and `resolvedAt`, `durationSeconds` and `resolution` set to `null`. A resolved incident's `resolution` is `recovered`, `paused` or `url_changed`.

## 3. Endpoints

### 3.1 Health

#### `GET /health`
**Auth:** none

Used by the hosting platform and the keep-awake ping. Does not touch the database.

**200**
```json
{ "status": "ok" }
```

### 3.2 Auth

#### `POST /auth/signup`
**Auth:** none

**Body**
| Field      | Rules                                         |
| ---------- | --------------------------------------------- |
| `name`     | Required, string, trimmed, 1 to 50 characters |
| `email`    | Required, valid email, stored lowercase       |
| `password` | Required, string, at least 8 characters and at most 72 bytes |

The 72 byte limit exists because bcrypt only uses the first 72 bytes of a password. It counts bytes, not characters: a plain letter is 1 byte, but accented letters and emoji take 2 to 4, so a password with them can hold fewer than 72 characters.

```json
{ "name": "Kartik", "email": "kartik@example.com", "password": "secret123" }
```

**201**
```json
{
  "token": "eyJhbGciOi...",
  "user": { "id": "...", "name": "Kartik", "email": "kartik@example.com", "createdAt": "..." }
}
```

**Errors:** `400 VALIDATION_ERROR`, `409 EMAIL_TAKEN`

#### `POST /auth/login`
**Auth:** none

**Body**
| Field      | Rules                 |
| ---------- | --------------------- |
| `email`    | Required, valid email |
| `password` | Required, string      |

**200** Same shape as sign up.

**Errors:** `400 VALIDATION_ERROR`, `401 INVALID_CREDENTIALS`

The same error and message ("Email or password is incorrect") is returned whether the email does not exist or the password is wrong, so the API does not reveal which emails have accounts.

#### `GET /auth/me`
**Auth:** required

Returns the logged-in user. The client calls this on page load to check that a saved token is still valid.

**200**
```json
{ "user": { "id": "...", "name": "Kartik", "email": "kartik@example.com", "createdAt": "..." } }
```

**Errors:** `401 UNAUTHORIZED`

### 3.3 Monitors

#### `GET /monitors`
**Auth:** required

Lists the user's monitors, newest first, each with its 24 hour stats. Used by the dashboard.

**200**
```json
{
  "monitors": [
    {
      "id": "...",
      "name": "Portfolio API",
      "status": "up",
      "...": "all other Monitor fields",
      "stats24h": { "uptimePercent": 99.31, "avgResponseTimeMs": 176, "totalChecks": 288 }
    }
  ]
}
```

Returns `{ "monitors": [] }` when the user has none.

#### `POST /monitors`
**Auth:** required

**Body**
| Field                | Rules                                                                               | Default |
| -------------------- | ----------------------------------------------------------------------------------- | ------- |
| `name`               | Required, string, trimmed, 1 to 50 characters                                       |         |
| `url`                | Required, valid http or https URL, max 2048 characters, no username or password (like `https://user:pass@site.com`), must pass URL safety checks |         |
| `intervalMinutes`    | Optional, one of 1, 5, 10                                                           | 5       |
| `timeoutSeconds`     | Optional, whole number from 1 to 30                                                 | 10      |
| `expectedStatusCode` | Optional, null or whole number from 100 to 599                                      | null    |

Unknown fields are rejected with `VALIDATION_ERROR`. Fields the server controls (`status`, `isPaused`, `nextCheckAt` and so on) cannot be set through this endpoint.

```json
{
  "name": "Portfolio API",
  "url": "https://api.example.com/health",
  "intervalMinutes": 1,
  "timeoutSeconds": 10
}
```

**201**
```json
{ "monitor": { "...": "Monitor object with status \"pending\" and nextCheckAt set to now" } }
```

**Errors:** `400 VALIDATION_ERROR`, `400 UNSAFE_URL`, `401 UNAUTHORIZED`, `409 MONITOR_LIMIT_REACHED`

A URL with a username or password returns `400 UNSAFE_URL`, even when `ALLOW_PRIVATE_URLS` is `true`.

If the URL's hostname cannot be resolved (for example the domain does not exist yet), the monitor is still created. It is not an error here: its first check records `DNS_FAILURE`. This is safe because the checker runs the URL safety check again before every check, so a hostname that later resolves to a private address …is recorded as `UNSAFE_URL` and not called. The one exception is DNS rebinding, a DNS answer that changes in the moment between the safety check and the request (see `ARCHITECTURE.md` 4.4).

#### `GET /monitors/:id`
**Auth:** required

Everything the detail page needs apart from the check list, chart data and incident list.

**200**
```json
{
  "monitor": { "...": "Monitor object" },
  "stats": {
    "last24h": { "uptimePercent": 99.31, "avgResponseTimeMs": 176, "totalChecks": 288 },
    "last7d": { "uptimePercent": 99.82, "avgResponseTimeMs": 181, "totalChecks": 2016 }
  },
  "openIncident": null
}
```
`openIncident` is an Incident object when one is open, otherwise `null`.

**Errors:** `401 UNAUTHORIZED`, `404 NOT_FOUND`

#### `PATCH /monitors/:id`
**Auth:** required

Updates one or more settings. Only the fields sent are changed.

**Body** Any of `name`, `url`, `intervalMinutes`, `timeoutSeconds`, `expectedStatusCode`, with the same rules as create. At least one field is required. Unknown fields are rejected.

**Side effects** (from `DATA_MODEL.md`)
- New `url`: `status` becomes `pending`, `consecutiveFailures` becomes 0, `nextCheckAt` becomes now, and any open incident is resolved with `resolution: "url_changed"`.
- New `intervalMinutes`: `nextCheckAt` becomes now plus the new interval.
- New `url` and new `intervalMinutes` together: the `url` rule wins, so `nextCheckAt` becomes now.

**200**
```json
{ "monitor": { "...": "updated Monitor object" } }
```

**Errors:** `400 VALIDATION_ERROR`, `400 UNSAFE_URL`, `401 UNAUTHORIZED`, `404 NOT_FOUND`

A new `url` whose hostname cannot be resolved is accepted, the same as in `POST /monitors`.

#### `POST /monitors/:id/pause`
**Auth:** required

Stops checking the monitor and resolves any open incident with `resolution: "paused"`. Calling it on a monitor that is already paused changes nothing and still returns 200.

**200**
```json
{ "monitor": { "...": "Monitor object with isPaused true" } }
```

**Errors:** `401 UNAUTHORIZED`, `404 NOT_FOUND`

#### `POST /monitors/:id/resume`
**Auth:** required

Starts checking again straight away. Sets `isPaused` to false, `status` to `pending`, `consecutiveFailures` to 0 and `nextCheckAt` to now. Calling it on a monitor that is not paused changes nothing and still returns 200.

**200**
```json
{ "monitor": { "...": "Monitor object with isPaused false" } }
```

**Errors:** `401 UNAUTHORIZED`, `404 NOT_FOUND`

#### `DELETE /monitors/:id`
**Auth:** required

Deletes the monitor and all of its checks and incidents.

**204** Empty body.

**Errors:** `401 UNAUTHORIZED`, `404 NOT_FOUND`

### 3.4 Checks

#### `GET /monitors/:id/checks`
**Auth:** required

Returns checks for one monitor, newest first. The detail page uses it twice: once with the default limit for the recent checks table, and once with `since` set to 24 hours ago and a higher limit for the chart.

**Query parameters**
| Name    | Rules                                                             | Default |
| ------- | ----------------------------------------------------------------- | ------- |
| `limit` | Whole number from 1 to 1440                                       | 50      |
| `since` | Optional full ISO date-time with `Z` or an offset, for example `2026-12-19T10:00:00Z` or `2026-12-19T15:30:00+05:30`. A plain date such as `2026-12-19` is rejected. Only checks at or after this time are returned | none    |

1440 is the number of checks in 24 hours at a 1 minute interval, which is the most the chart can need.

Unknown query parameters are rejected with `VALIDATION_ERROR`.

**200**
```json
{ "checks": [ { "...": "Check object" } ] }
```

**Errors:** `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `404 NOT_FOUND`

### 3.5 Incidents

#### `GET /monitors/:id/incidents`
**Auth:** required

Returns incidents for one monitor, newest first.

**Query parameters**
| Name    | Rules                      | Default |
| ------- | -------------------------- | ------- |
| `limit` | Whole number from 1 to 100 | 20      |

Unknown query parameters are rejected with `VALIDATION_ERROR`.

**200**
```json
{ "incidents": [ { "...": "Incident object" } ] }
```

**Errors:** `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `404 NOT_FOUND`

## 4. Endpoint summary

| Method | Path                      | Auth | Purpose                                         |
| ------ | ------------------------- | ---- | ----------------------------------------------- |
| GET    | `/health`                 | No   | Health check                                    |
| POST   | `/auth/signup`            | No   | Create account                                  |
| POST   | `/auth/login`             | No   | Log in                                          |
| GET    | `/auth/me`                | Yes  | Current user                                    |
| GET    | `/monitors`               | Yes  | List monitors with 24h stats                    |
| POST   | `/monitors`               | Yes  | Create monitor                                  |
| GET    | `/monitors/:id`           | Yes  | Monitor with 24h and 7d stats and open incident |
| PATCH  | `/monitors/:id`           | Yes  | Update monitor settings                         |
| POST   | `/monitors/:id/pause`     | Yes  | Pause monitor                                   |
| POST   | `/monitors/:id/resume`    | Yes  | Resume monitor                                  |
| DELETE | `/monitors/:id`           | Yes  | Delete monitor and its data                     |
| GET    | `/monitors/:id/checks`    | Yes  | Recent checks or chart data                     |
| GET    | `/monitors/:id/incidents` | Yes  | Incident history                                |

## 5. Bonus endpoints

These are only built after the core is complete and deployed (see `PRD.md` section 9). Their exact shape will be added here before they are built.

| Feature            | Likely endpoints                                                               |
| ------------------ | ------------------------------------------------------------------------------ |
| Public status page | `PATCH /monitors/:id` gains an `isPublic` field, `GET /status/:slug` (no auth) |
| Discord alerts     | `PATCH /auth/me` to save a `discordWebhookUrl`                                 |
| Keyword check      | `keyword` field on create and update                                           |
| SSL expiry         | `sslExpiresAt` field returned on the Monitor object                            |
