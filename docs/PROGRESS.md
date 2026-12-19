# Pulse Progress Log

This file keeps track of where the project stands, so any new session can continue from the right place.

**AI agents:** read this file first in every session, right after `CLAUDE.md`. After finishing a task, add a new entry at the top of the log below and update the "Current state" section. Keep entries short.

## Current state

- **Last completed task:** 1.1 Initialise the server
- **Next task:** 1.2 Config and database connection
- **Tests:** not set up yet (Jest installed, configured in 1.4)
- **Deployed:** no

## Project-wide decisions made during the build

Small decisions that are not in the docs but that every later task must follow (for example the module system chosen in task 1.1). Add one line each.

- Server uses **CommonJS** (`require` / `module.exports`), chosen in task 1.1 because Jest's ES module support is still experimental.
- Installed major versions are Express 5, Mongoose 9, Zod 4 and Jest 30. Write code for these APIs, not older tutorials (for example Zod 4's `z.strictObject` / `.strict()` and Express 5's route path syntax).

## Known issues

Bugs or problems that are not fixed yet. Remove a line once it is fixed.

- (none yet)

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
