const { decideIncident } = require('../src/checker/incidentLogic');

// Unit tests for checker/incidentLogic.js (task 4.1), one per rule in
// ARCHITECTURE.md 5.3. Pure function, so no database or network is used.

const T0 = new Date('2026-12-20T10:00:00.000Z');
const T1 = new Date('2026-12-20T10:01:00.000Z');
const T2 = new Date('2026-12-20T10:02:00.000Z');

function state(overrides = {}) {
  return {
    status: 'up',
    consecutiveFailures: 0,
    hasOpenIncident: false,
    firstFailureAt: null,
    ...overrides,
  };
}

const up = (checkedAt = T2) => ({ result: 'up', error: null, checkedAt });
const down = (error = 'TIMEOUT', checkedAt = T2) => ({ result: 'down', error, checkedAt });

describe('decideIncident: successful check', () => {
  test('up with no incident: status up, failures reset, nothing to do', () => {
    expect(decideIncident(state({ status: 'pending' }), up())).toEqual({
      status: 'up',
      consecutiveFailures: 0,
      incident: null,
    });
  });

  test('up after one failure resets the count without touching incidents', () => {
    expect(decideIncident(state({ consecutiveFailures: 1 }), up())).toEqual({
      status: 'up',
      consecutiveFailures: 0,
      incident: null,
    });
  });

  test('up with an open incident resolves it as recovered at the check time', () => {
    const result = decideIncident(
      state({ status: 'down', consecutiveFailures: 4, hasOpenIncident: true, firstFailureAt: T0 }),
      up(T2)
    );
    expect(result).toEqual({
      status: 'up',
      consecutiveFailures: 0,
      incident: { action: 'resolve', resolution: 'recovered', resolvedAt: T2 },
    });
  });
});

describe('decideIncident: failed check', () => {
  test.each(['up', 'pending'])('first failure keeps status %s and opens nothing', (status) => {
    expect(decideIncident(state({ status }), down())).toEqual({
      status,
      consecutiveFailures: 1,
      incident: null,
    });
  });

  test('second failure in a row opens an incident from the first failure', () => {
    const result = decideIncident(
      state({ consecutiveFailures: 1, firstFailureAt: T1 }),
      down('CONNECTION_REFUSED', T2)
    );
    expect(result).toEqual({
      status: 'down',
      consecutiveFailures: 2,
      incident: { action: 'open', startedAt: T1, cause: 'CONNECTION_REFUSED' },
    });
  });

  test('2 or more failures in a row and no open incident opens one', () => {
    const result = decideIncident(
      state({ status: 'down', consecutiveFailures: 3, firstFailureAt: T0 }),
      down('UNEXPECTED_STATUS')
    );
    expect(result).toEqual({
      status: 'down',
      consecutiveFailures: 4,
      incident: { action: 'open', startedAt: T0, cause: 'UNEXPECTED_STATUS' },
    });
  });

  test('cause is the error of the check that opens the incident', () => {
    const result = decideIncident(
      state({ consecutiveFailures: 1, firstFailureAt: T1 }),
      down('DNS_FAILURE')
    );
    expect(result.incident.cause).toBe('DNS_FAILURE');
  });

  test('opening without a known first failure falls back to this check time', () => {
    const result = decideIncident(state({ consecutiveFailures: 1 }), down('TIMEOUT', T2));
    expect(result.incident).toEqual({ action: 'open', startedAt: T2, cause: 'TIMEOUT' });
  });

  test('failure with an incident already open keeps it open and stays down', () => {
    expect(
      decideIncident(
        state({ status: 'down', consecutiveFailures: 5, hasOpenIncident: true }),
        down()
      )
    ).toEqual({ status: 'down', consecutiveFailures: 6, incident: null });
  });
});

describe('decideIncident: purity', () => {
  test('does not change its inputs', () => {
    const s = state({ consecutiveFailures: 1, firstFailureAt: T1 });
    const c = down();
    const sCopy = { ...s };
    const cCopy = { ...c };
    decideIncident(s, c);
    expect(s).toEqual(sCopy);
    expect(c).toEqual(cCopy);
  });

  test('same input gives the same answer', () => {
    const s = state({ consecutiveFailures: 1, firstFailureAt: T1 });
    expect(decideIncident(s, down())).toEqual(decideIncident(s, down()));
  });

  test('an unknown result is a programming error, not a silent "down"', () => {
    expect(() => decideIncident(state(), { result: 'maybe', checkedAt: T2 })).toThrow(
      'Unknown check result'
    );
  });
});
