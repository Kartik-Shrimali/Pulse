# Pulse Product Requirements Document

Version 1.0, December 2026
Author: Kartik Shrimali

## 1. Overview

Pulse is a web application that watches websites and APIs and tells you whether they are working. A user adds the URLs they care about, Pulse checks each one on a regular schedule, and the dashboard shows which services are up, which are down, how fast they respond and when problems happened.

It is built with the MERN stack (MongoDB, Express.js, React.js, Node.js) as part of the Frigga Cloud Software Developer Intern assessment.

## 2. Problem

When a website or API goes down, the people who run it often find out late, usually when a user complains. Developers and small teams who deploy their own projects (on AWS, Render, Vercel and similar platforms) need a simple way to know:

- whether their services are reachable right now
- how quickly they respond
- when and for how long they were down in the past

Large monitoring products exist, but they are often more than a student, a freelancer or a small team needs. Pulse focuses on the core job of checking, recording and showing service health in a clear way.

## 3. Target users

- Developers who deploy personal or portfolio projects and want to know if they stay online
- Small teams running a few APIs or web apps
- Anyone who wants to share a simple public status page with their users

## 4. Goals

1. Let a user start monitoring a URL in under a minute after signing up.
2. Check every active monitor automatically on its chosen interval without any manual action.
3. Record every check so that uptime and response time can be calculated and shown.
4. Detect downtime automatically and record it as an incident with a start time, end time and duration.
5. Present all of this in a dashboard that is easy to read at a glance.

## 5. Non-goals

These are deliberately left out of this version to keep the scope realistic for the assessment timeline. They are listed in the README under future work.

- Email or SMS alerts
- Teams, organisations and user roles
- Checking from multiple geographic regions
- Running the checker across multiple servers
- Paid plans or billing
- Monitoring anything other than HTTP and HTTPS endpoints (no ping, TCP or DNS checks)

## 6. Key terms

- **Monitor**: a URL that a user wants Pulse to watch, along with its settings.
- **Check**: one attempt by Pulse to reach a monitor's URL, and its result.
- **Up**: the URL responded within the timeout with the expected status code.
- **Down**: the URL did not respond in time, could not be reached, or returned an unexpected status code.
- **Incident**: a period during which a monitor was confirmed down.
- **Uptime percentage**: successful checks divided by total checks over a time window, multiplied by 100.

## 7. User flows

### 7.1 Sign up and log in
1. A new user opens Pulse and creates an account with a name, email and password.
2. They are logged in and taken to an empty dashboard that explains how to add a first monitor.
3. A returning user logs in with email and password and lands on their dashboard.
4. A user can log out at any time.

### 7.2 Add a monitor
1. From the dashboard, the user clicks "Add monitor".
2. They enter a name and URL, and optionally change the check interval, timeout and expected status code.
3. Pulse validates the input and shows clear errors if something is wrong.
4. On success, the monitor appears on the dashboard and its first check runs shortly after.

### 7.3 Watch the dashboard
1. The dashboard lists all of the user's monitors.
2. Each monitor shows its current status (up, down, paused or pending), uptime for the last 24 hours, average response time and the time of the last check.
3. The status updates without the user needing to reload the page manually.

### 7.4 Investigate a monitor
1. The user clicks a monitor to open its detail page.
2. They see a response time chart, a list of recent checks and the incident history.
3. They can edit the monitor's settings, pause or resume it, or delete it.

### 7.5 Handle downtime
1. A monitored service stops responding.
2. After two failed checks in a row, Pulse opens an incident and the monitor shows as down.
3. When a check succeeds again, Pulse closes the incident and records how long the downtime lasted.

## 8. Functional requirements (must-have)

### FR1. Accounts and authentication
- Users can sign up with name, email and password.
- Email must be valid and unique. Password must be at least 8 characters.
- Passwords are stored only as bcrypt hashes, never in plain text.
- Login returns a JWT that the frontend sends with every protected request.
- Users can only see and change their own monitors, checks and incidents.
- Logging out clears the token on the client.

### FR2. Monitor management
- Users can create, view, edit, pause, resume and delete monitors.
- Fields:
  - Name (required, 1 to 50 characters)
  - URL (required, must be a valid http or https URL)
  - Check interval (1, 5 or 10 minutes, default 5)
  - Timeout (1 to 30 seconds, default 10)
  - Expected status code (default: any code from 200 to 399 counts as up)
- URLs pointing to localhost or private network addresses are rejected, so Pulse cannot be used to probe internal networks.
- Each user can have at most 10 monitors, to keep usage within free hosting limits.
- Deleting a monitor also deletes its checks and incidents.

### FR3. Background checker
- A background job runs inside the Node server and checks each active monitor when its interval is due.
- Each check sends an HTTP GET request to the monitor's URL and records:
  - whether it was up or down
  - the HTTP status code (if any)
  - the response time in milliseconds
  - an error message if the request failed (for example timeout or DNS failure)
  - the time of the check
- Checks for different monitors run in parallel, so one slow URL does not delay the others.
- Paused monitors are not checked.
- A request that takes longer than the monitor's timeout is cancelled and counted as down.

### FR4. Incidents
- An incident opens when a monitor fails two checks in a row. Requiring two failures avoids false alarms from a single network blip.
- An open incident closes on the next successful check.
- Each incident stores its start time, end time, duration and the error that caused it.
- A monitor can have at most one open incident at a time.

### FR5. Dashboard
- Shows all of the user's monitors with:
  - current status shown with a clear colour and label (up, down, paused, pending)
  - uptime percentage for the last 24 hours
  - average response time for the last 24 hours
  - time since the last check
- Refreshes data automatically every 30 seconds.
- Shows a helpful empty state when the user has no monitors yet.

### FR6. Monitor detail page
- Response time chart for the last 24 hours.
- Uptime percentage for the last 24 hours and the last 7 days.
- Table of the most recent checks.
- List of incidents with start time, end time and duration (open incidents marked as ongoing).
- Controls to edit, pause or resume, and delete the monitor (delete asks for confirmation).

### FR7. Validation and error handling
- All API input is validated on the server, and important fields are also validated in the React forms.
- The API returns consistent JSON errors with a meaningful HTTP status code (400, 401, 403, 404, 409, 500).
- A central Express error handler catches unexpected errors and logs them, without leaking internal details to the client.
- The frontend shows friendly messages for errors, loading states while waiting and handles an expired login by sending the user back to the login page.

### FR8. Testing
- Automated API tests (Jest and Supertest) cover:
  - sign up and login, including invalid input
  - access control (one user cannot read or change another user's monitors)
  - monitor create, read, update and delete, including validation errors
  - the uptime percentage calculation
  - incident opening and closing logic
- Major user workflows are tested manually and the results noted in the README.

## 9. Bonus requirements (only after must-haves are complete and deployed)

Built in this order if time allows:

1. **Public status page**: a shareable page for each user showing the current status and recent uptime of the monitors they choose to make public, with no login needed to view it.
2. **Discord alerts**: the user can paste a Discord webhook URL, and Pulse sends a message when an incident opens and when it closes.
3. **Keyword check**: the user can enter a word or phrase, and the monitor counts as down if the response body does not contain it.
4. **SSL certificate expiry**: for https monitors, Pulse shows how many days remain before the certificate expires and highlights it when fewer than 14 days are left.

## 10. Non-functional requirements

- **Security**: hashed passwords, JWT authentication, input validation, private address blocking, secrets kept in environment variables and never committed.
- **Reliability**: the checker must keep running even if one check throws an error.
- **Performance**: dashboard requests should respond quickly for a user with 10 monitors. Database indexes support the main queries.
- **Data retention**: check records older than 7 days are deleted automatically, so the database does not grow forever.
- **Usability**: clean, simple interface that works on desktop and mobile screens.
- **Maintainability**: clear folder structure, consistent naming, small focused modules and a README that lets anyone run the project locally.

## 11. Constraints and assumptions

- The project must be completed within 72 hours of receiving the assessment email.
- The Code0 VS Code extension must be used during development, and 3 to 5 activities must be documented.
- The application will be deployed on free hosting tiers with MongoDB Atlas as the database.
- The checker runs inside the same Node process as the API, which is fine for this scale (one server, few users).
- Some free hosting services put the server to sleep when it receives no traffic, which would pause the checker. The hosting choice must keep the server process running, or this must be listed as a known limitation.

## 12. Success criteria

The project is successful if:

- A new user can sign up, add a monitor and see real check results without any manual steps.
- Stopping a monitored test server causes an incident to open, and starting it again closes the incident with the correct duration.
- All automated tests pass.
- The application is deployed and reachable through a public link.
- The README explains the project, setup, architecture, known limitations and Code0 usage clearly.

## 13. Open questions

- Which hosting option keeps the background checker running on a free tier?
- Should the dashboard use simple polling (every 30 seconds) or live updates with WebSockets? This version uses polling for simplicity, and WebSockets are noted as a possible improvement.
