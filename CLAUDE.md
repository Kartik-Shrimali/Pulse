# Instructions for AI coding agents working on Pulse

Pulse is an uptime monitor built with the MERN stack. It watches URLs, records every check, opens and closes incidents automatically, and shows uptime and response time on a dashboard.

These instructions apply to every session in this repository.

## 1. Read before writing code

The `docs/` folder is the source of truth. At the start of every session, read `docs/PROGRESS.md` first to see what is already done, any decisions made during the build and the next task. After finishing a task, update `docs/PROGRESS.md` using the format inside it.

Before starting any task, also read:

- `docs/PRD.md` for what Pulse does and why
- `docs/ARCHITECTURE.md` for structure, layers and key decisions
- `docs/DATA_MODEL.md` for every collection, field, index and rule
- `docs/API.md` for every endpoint, request, response and error code
- `docs/TASKS.md` for the build order and the current task

If the code and the docs disagree, the docs win. If you think a doc is wrong or missing something, stop and say so instead of guessing. Do not invent endpoints, fields, error codes or behaviour that the docs do not describe.

## 2. How to work

- Work on **exactly one task from `docs/TASKS.md` at a time**, the first unchecked one, unless Kartik names a different one.
- Build only what that task describes. Do not start work from later tasks, even if it seems convenient.
- Before writing code, give a short plan: which files you will create or change and why.
- After finishing, run the task's "done when" checks and the test suite, and report the results honestly, including anything that failed.
- Do not tick the task box or commit. Kartik reviews, commits and ticks it himself.

## 3. Explain every change

Kartik must be able to explain every part of this project in an interview. After each task, write a short explanation in plain English (no heavy jargon) covering:

1. **What was built**, file by file, in one or two sentences each.
2. **How it works**, walking through the main flow step by step.
3. **Why it was done this way**, and one alternative that was not chosen.
4. **Likely interview questions** about this part (two or three), with short answers.
5. **Anything fragile or limited** that Kartik should know about.

Keep it short and clear. This explanation matters as much as the code.

## 4. Tech stack rules

- **Server:** Node.js 18+, Express, Mongoose, Zod, jsonwebtoken, bcryptjs, node-cron, built-in `fetch` with `AbortController`.
- **Client:** React with Vite, React Router, Axios, Recharts, Tailwind CSS.
- **Tests:** Jest, Supertest, mongodb-memory-server.
- Do **not** add any other dependency without asking Kartik first and explaining why it is needed.
- Use one module system (CommonJS or ES modules) consistently across the server, as chosen in task 1.1.

## 5. Code conventions

- Follow the folder structure in `ARCHITECTURE.md` section 3 exactly.
- Backend layers: routes map URLs, controllers stay thin, services hold business logic, models hold schemas. Do not put database queries in routes or controllers.
- Wrap async controllers with `asyncHandler`. Throw `ApiError` for expected errors. Never send error responses directly from services.
- All errors must use the format in `API.md` section 1.5 and the codes in section 1.6.
- Every protected query must filter by the logged-in user's id. Return `404 NOT_FOUND` for other users' resources, never 403.
- Validate all input with Zod and reject unknown fields.
- camelCase for variables, fields and most file names. PascalCase for React components, Mongoose models and their files (for example `MonitorCard.jsx`, `User.js`).
- Small functions with clear names. Comments explain **why**, not what.
- No `console.log` left in finished code except intentional server logs (startup, checker ticks, errors).

## 6. Security rules

- Never commit secrets. All config comes from environment variables, and `.env.example` is updated whenever a new variable is added.
- Never return `passwordHash` in any response.
- Every URL the checker calls must pass `utils/urlSafety.js`. It can be skipped only in tests that explicitly turn it off, or locally when `ALLOW_PRIVATE_URLS` is `true`, never in production.
- Never follow redirects in the checker.
- Never log tokens or passwords.

## 7. Testing rules

- Every feature task includes or is followed by tests, as described in `TASKS.md`.
- Tests must use mongodb-memory-server, never a real database.
- Tests must never depend on the public internet. Use the local test server for checker tests.
- `CHECKER_ENABLED` is `false` during tests.
- Do not change or delete a failing test to make it pass. Fix the code, or explain why the test is wrong and ask.

## 8. Things to never do

- Do not rewrite or reformat files unrelated to the current task.
- Do not change the docs without saying so clearly and explaining why.
- Do not claim something works without running it.
- Do not run destructive git commands (`reset --hard`, `push --force`, deleting branches) or push to GitHub.
