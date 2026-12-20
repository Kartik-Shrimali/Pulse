const { performance } = require('perf_hooks');
const { Monitor } = require('../models/Monitor');
const { Check } = require('../models/Check');
const { Incident } = require('../models/Incident');
const { ApiError } = require('../utils/ApiError');
const { assertSafeUrl } = require('../utils/urlSafety');
const { openIncident, resolveOpenIncident } = require('../services/incidentService');
const { decideIncident } = require('./incidentLogic');

// Runs one check for one monitor, exactly as ARCHITECTURE.md 5.2: probe the
// URL, then save the Check, update the Monitor and apply the incident
// decision. The scheduler (task 4.3) calls this for every due monitor.

const MINUTE_MS = 60 * 1000;

const DNS_CODES = ['ENOTFOUND', 'EAI_AGAIN', 'EAI_FAIL', 'EAI_NODATA', 'EAI_NONAME'];
const TIMEOUT_CODES = ['ETIMEDOUT', 'UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_HEADERS_TIMEOUT'];
// Node's certificate and TLS handshake errors have many codes; these patterns
// cover the families (CERT_HAS_EXPIRED, DEPTH_ZERO_SELF_SIGNED_CERT,
// ERR_TLS_CERT_ALTNAME_INVALID, ERR_SSL_WRONG_VERSION_NUMBER, ...).
const TLS_CODE_PATTERN = /CERT|^ERR_TLS_|^ERR_SSL_|^EPROTO$|^UNABLE_TO_VERIFY_LEAF_SIGNATURE$/;

// fetch wraps the real reason in `cause` ("TypeError: fetch failed"). When
// several addresses were tried, the cause is an AggregateError whose own
// errors carry the code.
function errorCode(err) {
  const cause = err.cause || err;
  if (cause.code) return cause.code;
  if (Array.isArray(cause.errors) && cause.errors[0]) return cause.errors[0].code;
  return err.code;
}

// Turns anything the probe can throw into one of the DATA_MODEL.md 3.3 codes.
function classifyError(err) {
  // Something odd like `throw null` must still become a recorded failure.
  if (!err || typeof err !== 'object') return 'UNKNOWN_ERROR';
  if (err instanceof ApiError && err.code === 'UNSAFE_URL') return 'UNSAFE_URL';
  if (err.name === 'AbortError' || err.name === 'TimeoutError') return 'TIMEOUT';

  const code = errorCode(err);
  if (DNS_CODES.includes(code) || (err.cause || err).syscall === 'getaddrinfo') return 'DNS_FAILURE';
  if (code === 'ECONNREFUSED') return 'CONNECTION_REFUSED';
  if (TIMEOUT_CODES.includes(code)) return 'TIMEOUT';
  if (typeof code === 'string' && TLS_CODE_PATTERN.test(code)) return 'TLS_ERROR';
  return 'UNKNOWN_ERROR';
}

// null means "any status from 200 to 399 counts as up" (DATA_MODEL.md 3.2).
function isExpectedStatus(statusCode, expectedStatusCode) {
  if (expectedStatusCode === null || expectedStatusCode === undefined) {
    return statusCode >= 200 && statusCode <= 399;
  }
  return statusCode === expectedStatusCode;
}

// Based on the scheduled time, not the finish time, so a 1 minute monitor
// stays on a 1 minute rhythm; after downtime it restarts from now instead of
// trying to catch up (ARCHITECTURE.md 5.1).
function nextCheckTime(previousNextCheckAt, intervalMinutes, now = new Date()) {
  const intervalMs = intervalMinutes * MINUTE_MS;
  const scheduled = new Date(previousNextCheckAt.getTime() + intervalMs);
  return scheduled > now ? scheduled : new Date(now.getTime() + intervalMs);
}

// dns.lookup has no timeout and cannot be cancelled, so this gives up on the
// promise as soon as the signal aborts. The lookup keeps running in the
// background and its result is ignored. signal.reason is an AbortError, which
// classifyError records as TIMEOUT.
function untilAborted(promise, signal) {
  if (signal.aborted) return Promise.reject(signal.reason);
  return new Promise((resolve, reject) => {
    const onAbort = () => reject(signal.reason);
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort));
  });
}

// The response time covers only the HTTP request, not the safety lookup
// before it, so it means the same thing with URL safety on or off.
async function timedFetch(url, signal) {
  const started = performance.now();
  // redirect "manual": a 3xx counts as the answer, and a safe URL can never
  // send the checker on to an internal address (ARCHITECTURE.md 4.4).
  const response = await fetch(url, { method: 'GET', redirect: 'manual', signal });
  const responseTimeMs = Math.round(performance.now() - started);
  // Only the status matters; cancelling the body frees the connection
  // instead of downloading a page nobody reads.
  if (response.body) response.body.cancel().catch(() => {});
  return { statusCode: response.status, responseTimeMs };
}

function describe(err) {
  if (!err || typeof err !== 'object') return String(err);
  return `${err.name}: ${err.message} (${errorCode(err) || 'no code'})`;
}

// Never throws: every problem becomes a "down" result with an error code, so
// one broken URL can never crash the checker.
async function probe(monitor, { skipUrlSafety }) {
  const checkedAt = new Date();
  // One timeout for the whole check, started before the safety lookup, so a
  // slow DNS answer cannot make a check run past timeoutSeconds.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), monitor.timeoutSeconds * 1000);
  try {
    // DNS can change after the monitor was saved, so the safety check runs
    // again before every check. assertSafeUrl itself skips the address check
    // when ALLOW_PRIVATE_URLS is true.
    if (!skipUrlSafety) await untilAborted(assertSafeUrl(monitor.url), controller.signal);

    const { statusCode, responseTimeMs } = await timedFetch(monitor.url, controller.signal);
    const isUp = isExpectedStatus(statusCode, monitor.expectedStatusCode);
    return {
      checkedAt,
      result: isUp ? 'up' : 'down',
      statusCode,
      responseTimeMs,
      error: isUp ? null : 'UNEXPECTED_STATUS',
    };
  } catch (err) {
    const error = classifyError(err);
    if (error === 'UNKNOWN_ERROR') {
      // Message and code only: the error object can hold request details.
      console.error(
        `[checker] unexpected error checking monitor ${monitor._id}: ${describe(err)}`
      );
    }
    return { checkedAt, result: 'down', statusCode: null, responseTimeMs: null, error };
  } finally {
    clearTimeout(timer);
  }
}

// The first failed check in the current run of failures, so an incident's
// startedAt is when the service really went down (DATA_MODEL.md 3.4). The run
// is the newest `count` checks, stopping at the first one that was not down.
async function findFirstFailureAt(monitorId, count) {
  const recent = await Check.find({ monitorId })
    .sort({ checkedAt: -1 })
    .limit(count)
    .select('result checkedAt')
    .lean();
  let firstFailureAt = null;
  for (const check of recent) {
    if (check.result !== 'down') break;
    firstFailureAt = check.checkedAt;
  }
  return firstFailureAt;
}

async function applyIncident(monitorId, incident) {
  if (!incident) return null;
  if (incident.action === 'open') {
    return openIncident(monitorId, incident.startedAt, incident.cause);
  }
  return resolveOpenIncident(monitorId, incident.resolution, incident.resolvedAt);
}

async function saveOutcome(monitor, outcome) {
  const checkedUrl = monitor.url;

  // The user may have paused, deleted or edited the monitor while the request
  // was running (PROGRESS.md 3.4 note). The result then describes a monitor
  // nobody is checking any more, or an old URL, so it is thrown away.
  const fresh = await Monitor.findById(monitor._id);
  if (!fresh || fresh.isPaused || fresh.url !== checkedUrl) return null;

  const hasOpenIncident = Boolean(await Incident.exists({ monitorId: fresh._id, status: 'open' }));
  // Looked up before the new check is saved, so it only sees earlier checks.
  const firstFailureAt =
    outcome.result === 'down' && !hasOpenIncident && fresh.consecutiveFailures > 0
      ? await findFirstFailureAt(fresh._id, fresh.consecutiveFailures)
      : null;

  const decision = decideIncident(
    {
      status: fresh.status,
      consecutiveFailures: fresh.consecutiveFailures,
      hasOpenIncident,
      firstFailureAt,
    },
    outcome
  );

  const check = await Check.create({
    monitorId: fresh._id,
    result: outcome.result,
    statusCode: outcome.statusCode,
    responseTimeMs: outcome.responseTimeMs,
    error: outcome.error,
    checkedAt: outcome.checkedAt,
  });

  const changes = {
    status: decision.status,
    consecutiveFailures: decision.consecutiveFailures,
    lastCheckedAt: outcome.checkedAt,
    nextCheckAt: nextCheckTime(fresh.nextCheckAt, fresh.intervalMinutes),
  };
  // "Response time of the most recent successful check" (DATA_MODEL.md 3.2),
  // so a failed check leaves the last good value in place.
  if (outcome.result === 'up') changes.lastResponseTimeMs = outcome.responseTimeMs;

  // isPaused and url in the filter make the re-check atomic: if a pause or a
  // URL change landed after the read above, nothing is overwritten. The check
  // row saved above stays, because that check really ran before the change.
  const updated = await Monitor.findOneAndUpdate(
    { _id: fresh._id, isPaused: false, url: checkedUrl },
    { $set: changes },
    { returnDocument: 'after', runValidators: true }
  );
  if (!updated) return null;

  const incident = await applyIncident(fresh._id, decision.incident);
  return { check, monitor: updated, incident };
}

// options.skipUrlSafety is for tests only (the local test server runs on
// localhost). Returns { check, monitor, incident }, or null if the result was
// thrown away because the monitor was paused, deleted or edited meanwhile.
// Database errors are logged and rethrown so the scheduler's allSettled sees
// them.
async function runCheck(monitor, { skipUrlSafety = false } = {}) {
  const outcome = await probe(monitor, { skipUrlSafety });
  try {
    return await saveOutcome(monitor, outcome);
  } catch (err) {
    console.error(`[checker] could not save the check for monitor ${monitor._id}: ${err.message}`);
    throw err;
  }
}

module.exports = { runCheck, classifyError, nextCheckTime, isExpectedStatus };
