# Code0 Usage Log

A record of real Code0 sessions during the development of Pulse. The "AI development experience" section of the README is written from these entries.

**Rules:** only log sessions that actually happened. Write what was really asked, what Code0 actually said, and what was checked independently. Add a screenshot whenever possible (saved in `docs/code0-screenshots/`).

## Summary

| # | Date | Task | Code0 feature used | Outcome in one line |
|---|---|---|---|---|
| 1 | 2026-12-19 | 0.2 | Chat, Planned mode, Tasks | Found 4 logic gaps and ~10 mismatches in the docs, fixed on a branch and merged |
| 2 | 2026-12-19 | 1.4 | Planned mode, Tasks | Traced a Jest and MongoDB driver connection bug to its root cause, fixed with one line in the test setup |
| 3 | 2026-12-19 | 2.4 | Security Reviewer, Test Writer | Review found 2 medium issues, I fixed one plus a 500 bug, 16 tests added (43 total) |
| 4 | 2026-12-20 | 3.5 | Functions | Confirmed the monitor routes follow the planned route → auth → validate → controller layering |

## Entries

Newest entry first. Use this format:

```
### N. Short title (Task X.Y, YYYY-MM-DD)

**Code0 feature:** for example Chat, Planned mode, Functions, Code Graph, Security Reviewer, Bug Hunter, Test Writer, PR Reviewer

**Situation:** what I was working on and why I used Code0 here

**What I asked:** the prompt or action, in short

**What Code0 did or said:** a short summary of its answer or output

**What I verified myself:** how I checked it (ran tests, read the code, compared with the docs, tested in Postman)

**Outcome:** what I kept, what I changed, what I rejected and why

**Screenshot:** docs/code0-screenshots/N-short-name.png
```

### 1. Reviewing the planning docs before writing code (Task 0.2, 2026-12-19)

**Code0 feature:** Chat, then Planned mode with Tasks

**Situation:** Before writing any code I wanted to check that the planning docs (PRD, architecture, data model, API, tasks, UI spec) agreed with each other, since the coding agent would follow them exactly.

**What I asked:** Summarise the project from the docs folder only and point out any inconsistencies first.

**What Code0 did or said:** It found four real logic gaps: changing a monitor's URL would leave an open incident attached to the new URL, 1 minute checks would drift to about every 90 seconds because the next check time was based on when the check finished, the incident rules had an unhandled case, and there was no safe way to allow localhost URLs for manual testing. It also found about ten smaller mismatches (field names, component names, missing dependencies, error codes).

**What I verified myself:** I checked each finding against the docs and confirmed all four gaps were real. I answered its follow-up questions (hide userId from responses, add the missing dependencies to the stack table, add separate TLS_ERROR and UNKNOWN_ERROR codes, use NODE_ENV to block private URLs in production) and asked it to also update the matching rule in CLAUDE.md.

**Outcome:** Code0 wrote a plan that I approved in the panel. It applied the changes on a separate branch, docs/consistency-fixes, with one commit per task. I reviewed the commits and merged them into main. The scheduling drift fix was the most valuable, because it would have been easy to miss until testing.

**Screenshots:**

![Code0 docs review, part 1](code0-screenshots/1-docs-review-a.png)
![Code0 docs review, part 2](code0-screenshots/1-docs-review-b.png)
![Approved plan with all tasks done](code0-screenshots/1-docs-review-plan.png)


### 2. Debugging the test database connection (Task 1.4, 2026-12-19)

**Code0 feature:** Planned mode with Tasks, revised plans during debugging

**Situation:** Setting up Jest with an in-memory MongoDB. The first test kept failing to connect with "Missing required sub-document 'driver' in the client metadata document".

**What I asked:** First to pin the test database to the long-term MongoDB 8.0 release, which I expected to be the cause, and if that failed, to run one diagnostic script to find the real cause.

**What Code0 did or said:** Pinning 8.0.9 did not fix it. Its diagnostic script connected fine outside Jest, which proved the database and driver were OK. It then traced the driver's code: the driver loads Node's os module with a dynamic import(), Jest's sandbox blocks that, the driver silently sends empty client information, and MongoDB rejects the connection. It offered two fixes: pass the os module to the driver directly in the test setup, or run Jest with an experimental Node flag.

**What I verified myself:** I checked that the fix only touches the test setup and not the real server connection, and ran npm test myself to confirm it passes.

**Outcome:** I chose to pass the os module in the test setup, because the alternative depends on an experimental flag and prints a warning on every run. I kept the 8.0.9 pin since long-term releases are a sensible default for tests. Tests now pass in about 6 seconds. The rule is recorded in PROGRESS.md so later tests use the same option.

### 3. Security review and test writing for authentication (Task 2.4, 2026-12-19)

**Code0 feature:** Security Reviewer and Test Writer specialist agents, called by the main Code0 agent

**Situation:** Authentication was built in task 2.3. Before moving on I wanted the auth code reviewed for security problems and the test coverage filled in.

**What I asked:** To do task 2.4 (auth tests). Code0 brought in the Security Reviewer to review the auth code and the Test Writer to draft extra tests.

**What Code0 did or said:** The Security Reviewer found no high-severity issues and two medium ones: any non-empty JWT_SECRET was accepted even in production, and login had no rate limit. It also suspected that a request body over 100 kb returned a 500 instead of a 400. The Test Writer drafted tests, and the main agent checked them, finished the part that was cut off, and added 16 tests, including NoSQL injection, a "none" algorithm token, and a sweep checking that no response leaks the password hash.

**What I verified myself:** I ran the test suite (43 passing) and confirmed the JWT secret finding in env.js. I decided which findings to act on.

**Outcome:** I fixed the weak secret check and the large-body error, because both were small and real. I left rate limiting as a documented limitation, because it needs a new dependency and new error code, and time was limited.

### 4. Tracing the monitor request flow with Functions (Task 3.5, 2026-12-20)

**Code0 feature:** Functions (feature map of how files connect)

**Situation:** After building the monitor endpoints, I wanted to confirm the real code follows the request flow I planned in ARCHITECTURE.md 4.1 (route → auth → validate → controller → service → model), not just assume it.

**What I asked:** I opened Functions, picked the API Route Definitions feature, and highlighted monitorRoutes.js.

**What Code0 did or said:** It drew the import connections read from the source. monitorRoutes.js leads to auth.js (token check), validate.js with monitorSchemas.js (body check) and monitorController.js. Code0 grouped the services and models into a separate "Monitoring Business Logic" feature.

**What I verified myself:** I compared the map with ARCHITECTURE.md 4.1 and checked monitorRoutes.js myself: router.use(auth) runs first, validate(...) runs on POST and PATCH, then the controller, which calls monitorService.

**Outcome:** The code matches the planned layering, with no shortcuts like a route calling the database directly. Nothing needed changing.

**Screenshot:** 
![Function tracing](code0-screenshots/4-functions-trace.png)


## 5. PR Reviewer on the whole backend (task 5.3)

**Feature used:** PR Reviewer agent, then Planned mode for the fixes
**Screenshot:** code0-screenshots/5-pr-review.png

**What I asked:** review everything in server/src against API.md, ARCHITECTURE.md and DATA_MODEL.md, and only report findings with a severity, without changing files.

**What it found:** no blockers, one major issue (DNS rebinding: the safety check and fetch each do their own DNS lookup, so a domain can pass the check and then point the request at an internal address), four minor bugs and five places where the docs and code disagreed. It also checked PROGRESS.md so it didn't repeat known issues, and it showed that one issue I had logged (the nextCheckAt wording) wasn't actually a bug.

**What I decided:** I fixed four things in code: passwords limited to 72 bytes instead of 72 characters, URLs with a username or password rejected, the check timeout started before the DNS lookup, and JWT_EXPIRES_IN checked at startup. I documented DNS rebinding as a known limitation with the fix (connect only to the checked IP using http.request's lookup option), because the fix meant rewriting the core of the checker close to the deadline. The URL-change and delete race went into known issues, and the docs were updated for the rest.

**Result:** 22 new tests, 335 passing. When CodeZero described the race differently from the reviewer, I corrected it before approving the plan.