# Pulse Data Model

This document describes how Pulse stores its data in MongoDB. It lists every collection, every field, the indexes and the rules that keep the data consistent. Mongoose models in `server/src/models/` must match this document exactly.

## 1. Overview

Pulse has four collections.

| Collection | What it holds | Grows how fast |
|---|---|---|
| `users` | Accounts | Slowly, one per sign up |
| `monitors` | URLs being watched and their current state | Slowly, at most 10 per user |
| `checks` | The result of every single check | Quickly, one per monitor per interval |
| `incidents` | Periods when a monitor was confirmed down | Slowly, only when something breaks |

```mermaid
erDiagram
    USER ||--o{ MONITOR : owns
    MONITOR ||--o{ CHECK : has
    MONITOR ||--o{ INCIDENT : has

    USER {
        ObjectId _id
        string name
        string email
        string passwordHash
    }
    MONITOR {
        ObjectId _id
        ObjectId userId
        string name
        string url
        number intervalMinutes
        string status
        date nextCheckAt
    }
    CHECK {
        ObjectId _id
        ObjectId monitorId
        string result
        number responseTimeMs
        date checkedAt
    }
    INCIDENT {
        ObjectId _id
        ObjectId monitorId
        string status
        date startedAt
        date resolvedAt
    }
```

Relationships are stored as references (an id pointing to another document), not as embedded arrays. Checks are kept in their own collection because there are far too many of them to embed inside a monitor document. MongoDB documents have a 16 MB size limit, and an ever-growing array would also make every monitor read slower.

## 2. Common conventions

- Every collection except `checks` has Mongoose `timestamps: true`, which adds `createdAt` and `updatedAt` automatically (see section 3.3 for why checks do not).
- When documents are sent to the client, `toJSON` is configured to rename `_id` to `id`, remove `__v` and remove any sensitive fields. For monitors it also removes `userId`, because the owner is always the logged-in user.
- All times are stored as `Date` values in UTC. The frontend converts them to the user's local time for display.
- Field names use camelCase.

## 3. Collections

### 3.1 User

| Field | Type | Required | Rules |
|---|---|---|---|
| `name` | String | Yes | Trimmed, 1 to 50 characters |
| `email` | String | Yes | Trimmed, stored lowercase, valid email format, unique |
| `passwordHash` | String | Yes | bcrypt hash. `select: false` so it is never returned by normal queries |
| `createdAt` | Date | Auto | |
| `updatedAt` | Date | Auto | |

**Indexes**
- `{ email: 1 }` unique. Makes login lookups fast and stops two accounts using the same email. A duplicate key error is turned into a `409 EMAIL_TAKEN` response.

**Notes**
- The plain text password never reaches the database. It is hashed in the auth service before saving.
- `toJSON` removes `passwordHash` as a second layer of protection.

### 3.2 Monitor

| Field | Type | Required | Default | Rules |
|---|---|---|---|---|
| `userId` | ObjectId (ref User) | Yes | | Owner of the monitor |
| `name` | String | Yes | | Trimmed, 1 to 50 characters |
| `url` | String | Yes | | Valid http or https URL, max 2048 characters, no username or password, must pass URL safety checks |
| `intervalMinutes` | Number | Yes | 5 | One of 1, 5, 10 |
| `timeoutSeconds` | Number | Yes | 10 | Whole number from 1 to 30 |
| `expectedStatusCode` | Number or null | No | null | null means any status from 200 to 399 counts as up. Otherwise a whole number from 100 to 599 that must match exactly |
| `isPaused` | Boolean | Yes | false | Paused monitors are not checked |
| `status` | String | Yes | `pending` | One of `pending`, `up`, `down` |
| `consecutiveFailures` | Number | Yes | 0 | Failed checks in a row. Reset to 0 on any successful check |
| `lastCheckedAt` | Date or null | No | null | Time of the most recent check |
| `lastResponseTimeMs` | Number or null | No | null | Response time of the most recent successful check |
| `nextCheckAt` | Date | Yes | now | When the checker should check this monitor next. After a check it becomes the previous `nextCheckAt` plus the interval, or now plus the interval if that is already in the past (see `ARCHITECTURE.md` 5.1) |
| `createdAt` | Date | Auto | | |
| `updatedAt` | Date | Auto | | |

**Meaning of `status`**
- `pending`: the monitor is new or was just resumed and has not had a confirmed result yet.
- `up`: the last check succeeded.
- `down`: an incident is open (two or more failures in a row).

After a single failure, `status` does not change yet. Only `consecutiveFailures` goes up. This matches the rule that one failure is not enough to call a service down.

"Paused" is shown in the interface when `isPaused` is true, whatever `status` says. It is kept as a separate boolean so the checker query stays simple (`isPaused: false`).

Pausing leaves `status` as it was. So a monitor paused while `down` keeps `status: "down"` with no open incident, because pausing resolves the incident. This is the one case where `down` does not mean an incident is open. Resuming resets `status` to `pending`.

**Indexes**
- `{ userId: 1, createdAt: -1 }` for listing a user's monitors on the dashboard, newest first.
- `{ isPaused: 1, nextCheckAt: 1 }` for the checker's main query, which runs every 30 seconds and finds monitors that are due.

**Rules**
- A user can have at most 10 monitors. This is checked in the monitor service before creating one, and returns `409 MONITOR_LIMIT_REACHED`.
- Changing `intervalMinutes` sets `nextCheckAt` to now plus the new interval.
- Changing `url` resets `status` to `pending`, `consecutiveFailures` to 0 and `nextCheckAt` to now, because old results no longer describe the new URL. It also resolves any open incident (see section 3.4).
- Resuming a paused monitor resets `status` to `pending`, `consecutiveFailures` to 0 and `nextCheckAt` to now, so it gets checked straight away.
- Pausing a monitor resolves any open incident (see section 3.4).
- Deleting a monitor also deletes all of its checks and incidents.

### 3.3 Check

| Field | Type | Required | Rules |
|---|---|---|---|
| `monitorId` | ObjectId (ref Monitor) | Yes | |
| `result` | String | Yes | `up` or `down` |
| `statusCode` | Number or null | No | HTTP status code, or null if no response arrived |
| `responseTimeMs` | Number or null | No | Time in milliseconds until the response arrived, or null if no response arrived |
| `error` | String or null | No | Short reason for a failure, null for a successful check. One of `TIMEOUT`, `DNS_FAILURE`, `CONNECTION_REFUSED`, `TLS_ERROR` (certificate or TLS handshake failure), `UNEXPECTED_STATUS`, `UNSAFE_URL`, `UNKNOWN_ERROR` (anything else) |
| `checkedAt` | Date | Yes | When the check ran |

Checks use `timestamps: false`, because `checkedAt` already records the time and checks are never updated after they are created.

**Indexes**
- `{ monitorId: 1, checkedAt: -1 }` for the detail page (recent checks, chart) and for stats over a time window.
- `{ checkedAt: 1 }` with `expireAfterSeconds: 604800` (7 days). This is a **TTL index**. MongoDB deletes check documents automatically once they are older than 7 days. MongoDB's background cleanup runs about once a minute, so documents can live slightly longer than 7 days. That is fine here.

TTL indexes must be on a single date field, which is why the TTL index is separate from the compound index.

**Why 7 days.** The detail page shows uptime for the last 7 days, so that is the oldest data the app needs. Keeping more would use free tier storage without being shown anywhere.

### 3.4 Incident

| Field | Type | Required | Rules |
|---|---|---|---|
| `monitorId` | ObjectId (ref Monitor) | Yes | |
| `status` | String | Yes | `open` or `resolved` |
| `startedAt` | Date | Yes | Time of the first failed check in the run of failures |
| `resolvedAt` | Date or null | No | Time the incident was resolved |
| `durationSeconds` | Number or null | No | `resolvedAt` minus `startedAt`, in seconds. Set when resolved |
| `cause` | String | Yes | The error from the check that opened the incident, for example `TIMEOUT` |
| `resolution` | String or null | No | `recovered` (a check succeeded), `paused` (the user paused the monitor) or `url_changed` (the user changed the monitor's URL) |
| `createdAt` | Date | Auto | |
| `updatedAt` | Date | Auto | |

**Why `startedAt` uses the first failure.** The incident opens on the second failure, but the service actually went down at the first one. Using the first failure's time makes the duration more accurate. The checker knows this time because it is the `checkedAt` of the earlier failed check.

**Indexes**
- `{ monitorId: 1, startedAt: -1 }` for listing a monitor's incidents, newest first.
- `{ monitorId: 1 }` unique, with `partialFilterExpression: { status: "open" }`. This is a **partial unique index**. It means a monitor can have any number of resolved incidents but at most one open incident. Even if a bug tried to open a second one, MongoDB would refuse it.

**Rules**
- Incidents are not deleted by a TTL index. They are small and rare, and the history is useful. They are deleted only when their monitor is deleted.
- When a monitor is paused while an incident is open, the incident is resolved with `resolution: "paused"` and `resolvedAt` set to the pause time. This stops the duration from including time when the monitor was not being checked.
- When a monitor's `url` is changed while an incident is open, the incident is resolved with `resolution: "url_changed"` and `resolvedAt` set to the time of the change. The old incident described the old URL, so it should not stay open for the new one.

## 4. Example documents

**Monitor** (as stored in the database; API responses leave out `userId`)
```json
{
  "_id": "6762a1f0c3b9a1e4d5f60001",
  "userId": "6762a1a2c3b9a1e4d5f50001",
  "name": "Portfolio API",
  "url": "https://api.example.com/health",
  "intervalMinutes": 1,
  "timeoutSeconds": 10,
  "expectedStatusCode": null,
  "isPaused": false,
  "status": "up",
  "consecutiveFailures": 0,
  "lastCheckedAt": "2026-12-19T10:15:00.000Z",
  "lastResponseTimeMs": 182,
  "nextCheckAt": "2026-12-19T10:16:00.000Z",
  "createdAt": "2026-12-19T09:00:00.000Z",
  "updatedAt": "2026-12-19T10:15:00.000Z"
}
```

**Check (failed)**
```json
{
  "_id": "6762a3b1c3b9a1e4d5f70042",
  "monitorId": "6762a1f0c3b9a1e4d5f60001",
  "result": "down",
  "statusCode": null,
  "responseTimeMs": null,
  "error": "TIMEOUT",
  "checkedAt": "2026-12-19T10:20:00.000Z"
}
```

**Incident (resolved)**
```json
{
  "_id": "6762a4c8c3b9a1e4d5f80003",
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

## 5. How stats are calculated

Stats are calculated when they are requested, from the `checks` collection. They are not stored, so they can never get out of sync with the real check data.

**Uptime percentage** for a monitor over a time window (24 hours or 7 days):

```
uptime % = (number of checks with result "up") / (total checks in the window) × 100
```

**Average response time** over the window uses only successful checks, because failed checks often have no response time at all.

Both are calculated in one MongoDB aggregation pipeline. An aggregation pipeline is a list of steps MongoDB runs on the data, similar to `WHERE` and `GROUP BY` in SQL:

```js
[
  { $match: { monitorId, checkedAt: { $gte: since } } },   // only this monitor, only this window
  { $group: {
      _id: null,
      total: { $sum: 1 },
      up: { $sum: { $cond: [{ $eq: ["$result", "up"] }, 1, 0] } },
      avgResponseTimeMs: { $avg: { $cond: [{ $eq: ["$result", "up"] }, "$responseTimeMs", null] } }
  } }
]
```

`$avg` ignores null values, which is how failed checks are left out of the average.

If a window has no checks (for example a brand new monitor), uptime and average response time are returned as `null`, and the interface shows "No data yet" instead of 0%.

The formula itself lives in a small pure function in `services/statsService.js` that takes the counts and returns the percentage, so it can be unit tested on its own.

## 6. Storage estimate

The worst case is one user with 10 monitors, all checking every minute.

- Checks per day: 10 × 1,440 = 14,400
- Checks kept (7 days): about 100,800
- At roughly 200 bytes per check including index overhead, that is about 20 MB per user

The MongoDB Atlas free cluster allows 512 MB, so Pulse can hold around 25 users at the maximum settings, and many more at the default 5 minute interval. This is enough for the assessment and is the reason for the 10 monitor limit and the 7 day TTL. These are rough estimates, not measured values.

## 7. Operations that touch more than one collection

| Operation | What happens |
|---|---|
| Run a check | Insert a check, update the monitor, and possibly create or resolve an incident |
| Pause a monitor | Update the monitor, resolve any open incident |
| Change a monitor's URL | Update the monitor, resolve any open incident |
| Delete a monitor | Delete the monitor, all its checks and all its incidents |

These are done as a sequence of normal writes, not in a MongoDB transaction. If the server crashed in the middle, the worst result would be a few leftover check documents (which the TTL index removes) or a monitor whose state is corrected by its next check. Transactions would add complexity for little benefit at this scale, and this trade-off is noted in the README.
