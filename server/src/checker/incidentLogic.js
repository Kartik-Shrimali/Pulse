// The rules for opening and closing incidents (ARCHITECTURE.md 5.3), kept free
// of database and network code so every case can be unit tested on its own.
// The check runner gathers the state, calls this, and carries out the answer.

// Two failures in a row, so a single network blip never raises an alarm.
const FAILURES_TO_OPEN = 2;

// state: { status, consecutiveFailures, hasOpenIncident, firstFailureAt }
//   firstFailureAt is the checkedAt of the first failed check in the current
//   run of failures, or null if the runner could not find it.
// check: { result: 'up' | 'down', error, checkedAt }
//
// Returns { status, consecutiveFailures, incident } where incident is null,
// { action: 'open', startedAt, cause } or
// { action: 'resolve', resolution: 'recovered', resolvedAt }.
function decideIncident(state, check) {
  if (check.result === 'up') {
    return {
      status: 'up',
      consecutiveFailures: 0,
      incident: state.hasOpenIncident
        ? { action: 'resolve', resolution: 'recovered', resolvedAt: check.checkedAt }
        : null,
    };
  }

  if (check.result !== 'down') {
    throw new Error(`Unknown check result: ${check.result}`);
  }

  const consecutiveFailures = state.consecutiveFailures + 1;

  // An open incident already means "down" (DATA_MODEL.md 3.2), so it simply
  // stays open: the partial unique index would refuse a second one anyway.
  if (state.hasOpenIncident) {
    return { status: 'down', consecutiveFailures, incident: null };
  }

  if (consecutiveFailures >= FAILURES_TO_OPEN) {
    return {
      status: 'down',
      consecutiveFailures,
      incident: {
        action: 'open',
        // The service went down at the first failure, not at this one, so the
        // duration is more accurate. Falls back to now if history is missing.
        startedAt: state.firstFailureAt || check.checkedAt,
        cause: check.error,
      },
    };
  }

  // A single failure is not enough to call the service down.
  return { status: state.status, consecutiveFailures, incident: null };
}

module.exports = { decideIncident, FAILURES_TO_OPEN };
