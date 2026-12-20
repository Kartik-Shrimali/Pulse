const dns = require('dns');
const mongoose = require('mongoose');
const { Monitor } = require('../src/models/Monitor');
const { Check } = require('../src/models/Check');
const { Incident } = require('../src/models/Incident');
const { runCheck } = require('../src/checker/runCheck');
const { startTestServer, getClosedPort } = require('./setup/testServer');

// The single check runner (task 4.2), tested in task 4.4 against a local test
// server instead of the internet. The test server runs on 127.0.0.1, so every
// call passes { skipUrlSafety: true }, except the test that proves the safety
// check blocks it.

const MINUTE_MS = 60 * 1000;
const SKIP = { skipUrlSafety: true };
const userId = new mongoose.Types.ObjectId();

let site;

function createMonitor(path, fields = {}) {
  return Monitor.create({ userId, name: 'Test site', url: site.url(path), ...fields });
}

async function waitForRequest(path) {
  while (!site.requests.includes(path)) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

beforeAll(async () => {
  site = await startTestServer();
});

afterAll(async () => {
  await site.close();
});

beforeEach(async () => {
  await Promise.all([Monitor.deleteMany({}), Check.deleteMany({}), Incident.deleteMany({})]);
  site.requests.length = 0;
  site.setFlaky(500);
});

describe('an up check', () => {
  test('saves an up Check and updates the monitor', async () => {
    const monitor = await createMonitor('/ok');
    const previousNextCheckAt = monitor.nextCheckAt;

    const result = await runCheck(monitor, SKIP);

    expect(result.incident).toBeNull();
    expect(result.check.result).toBe('up');
    expect(result.check.statusCode).toBe(200);
    expect(result.check.error).toBeNull();
    expect(typeof result.check.responseTimeMs).toBe('number');
    expect(result.check.responseTimeMs).toBeGreaterThanOrEqual(0);

    const checks = await Check.find({ monitorId: monitor._id });
    expect(checks).toHaveLength(1);

    const saved = await Monitor.findById(monitor._id);
    expect(saved.status).toBe('up');
    expect(saved.consecutiveFailures).toBe(0);
    expect(saved.lastCheckedAt.getTime()).toBe(result.check.checkedAt.getTime());
    expect(saved.lastResponseTimeMs).toBe(result.check.responseTimeMs);
    // Previous nextCheckAt plus the 5 minute default interval (ARCHITECTURE.md 5.1).
    expect(saved.nextCheckAt.getTime()).toBe(previousNextCheckAt.getTime() + 5 * MINUTE_MS);
  });

  test('a redirect counts as up and is not followed', async () => {
    const monitor = await createMonitor('/redirect');

    const result = await runCheck(monitor, SKIP);

    expect(result.check.result).toBe('up');
    expect(result.check.statusCode).toBe(302);
    expect(site.requests).toEqual(['/redirect']);
  });

  test('an expectedStatusCode must match exactly', async () => {
    const wrong = await createMonitor('/ok', { expectedStatusCode: 201 });
    const right = await createMonitor('/error', { expectedStatusCode: 500 });

    const wrongResult = await runCheck(wrong, SKIP);
    const rightResult = await runCheck(right, SKIP);

    expect(wrongResult.check.result).toBe('down');
    expect(wrongResult.check.error).toBe('UNEXPECTED_STATUS');
    expect(wrongResult.check.statusCode).toBe(200);
    expect(rightResult.check.result).toBe('up');
    expect(rightResult.check.statusCode).toBe(500);
  });
});

describe('a failed check', () => {
  test('a 500 is down with UNEXPECTED_STATUS', async () => {
    const monitor = await createMonitor('/error');

    const result = await runCheck(monitor, SKIP);

    expect(result.check.result).toBe('down');
    expect(result.check.statusCode).toBe(500);
    expect(result.check.error).toBe('UNEXPECTED_STATUS');
    expect(typeof result.check.responseTimeMs).toBe('number');
  });

  test('one failed check does not open an incident or change the status', async () => {
    const monitor = await createMonitor('/error');

    const result = await runCheck(monitor, SKIP);

    expect(result.incident).toBeNull();
    expect(await Incident.countDocuments()).toBe(0);
    const saved = await Monitor.findById(monitor._id);
    expect(saved.status).toBe('pending');
    expect(saved.consecutiveFailures).toBe(1);
    // Only an up check sets the last response time.
    expect(saved.lastResponseTimeMs).toBeNull();
    expect(saved.lastCheckedAt).not.toBeNull();
  });

  test('a slow answer times out after timeoutSeconds', async () => {
    const monitor = await createMonitor('/slow?ms=3000', { timeoutSeconds: 1 });

    const started = Date.now();
    const result = await runCheck(monitor, SKIP);
    const tookMs = Date.now() - started;

    expect(result.check.result).toBe('down');
    expect(result.check.error).toBe('TIMEOUT');
    expect(result.check.statusCode).toBeNull();
    expect(result.check.responseTimeMs).toBeNull();
    // Gave up at about 1 s instead of waiting the full 3 s.
    expect(tookMs).toBeLessThan(2500);
  });

  test('with URL safety on, a DNS lookup that never answers times out after timeoutSeconds', async () => {
    // A fake lookup that never resolves, so no real DNS is used.
    const lookup = jest.spyOn(dns.promises, 'lookup').mockImplementation(() => new Promise(() => {}));
    try {
      const monitor = await Monitor.create({
        userId,
        name: 'Slow DNS',
        url: 'https://slow-dns.example.com/',
        timeoutSeconds: 1,
      });

      const started = Date.now();
      const result = await runCheck(monitor);
      const tookMs = Date.now() - started;

      expect(lookup).toHaveBeenCalled();
      expect(result.check.result).toBe('down');
      expect(result.check.error).toBe('TIMEOUT');
      expect(result.check.responseTimeMs).toBeNull();
      expect(tookMs).toBeLessThan(2500);
    } finally {
      lookup.mockRestore();
    }
  });

  test('nothing listening is CONNECTION_REFUSED', async () => {
    const port = await getClosedPort();
    const monitor = await Monitor.create({
      userId,
      name: 'Closed port',
      url: `http://127.0.0.1:${port}/`,
    });

    const result = await runCheck(monitor, SKIP);

    expect(result.check.result).toBe('down');
    expect(result.check.error).toBe('CONNECTION_REFUSED');
    expect(result.check.statusCode).toBeNull();
  });

  test('with URL safety on, a private address is UNSAFE_URL and never requested', async () => {
    const monitor = await createMonitor('/ok');

    const result = await runCheck(monitor);

    expect(result.check.result).toBe('down');
    expect(result.check.error).toBe('UNSAFE_URL');
    expect(site.requests).toEqual([]);
  });
});

describe('incidents', () => {
  test('two failures in a row open an incident that starts at the first failure', async () => {
    const monitor = await createMonitor('/flaky');

    const first = await runCheck(monitor, SKIP);
    const second = await runCheck(monitor, SKIP);

    expect(first.incident).toBeNull();
    expect(second.incident).not.toBeNull();
    expect(second.monitor.status).toBe('down');
    expect(second.monitor.consecutiveFailures).toBe(2);

    const incidents = await Incident.find({ monitorId: monitor._id });
    expect(incidents).toHaveLength(1);
    expect(incidents[0].status).toBe('open');
    expect(incidents[0].cause).toBe('UNEXPECTED_STATUS');
    expect(incidents[0].startedAt.getTime()).toBe(first.check.checkedAt.getTime());
  });

  test('a third failure keeps the same incident open', async () => {
    const monitor = await createMonitor('/flaky');

    await runCheck(monitor, SKIP);
    await runCheck(monitor, SKIP);
    const third = await runCheck(monitor, SKIP);

    expect(third.incident).toBeNull();
    expect(third.monitor.consecutiveFailures).toBe(3);
    expect(await Incident.countDocuments({ monitorId: monitor._id })).toBe(1);
  });

  test('recovery closes the incident with the correct duration', async () => {
    const monitor = await createMonitor('/flaky');
    await runCheck(monitor, SKIP);
    await runCheck(monitor, SKIP);
    // Move the start 2 minutes back so the duration is meaningful without the
    // test having to wait.
    const open = await Incident.findOne({ monitorId: monitor._id, status: 'open' });
    open.startedAt = new Date(open.startedAt.getTime() - 2 * MINUTE_MS);
    await open.save();

    site.setFlaky(200);
    const recovery = await runCheck(monitor, SKIP);

    expect(recovery.check.result).toBe('up');
    expect(recovery.monitor.status).toBe('up');
    expect(recovery.monitor.consecutiveFailures).toBe(0);

    const incident = await Incident.findById(open._id);
    expect(incident.status).toBe('resolved');
    expect(incident.resolution).toBe('recovered');
    expect(incident.resolvedAt.getTime()).toBe(recovery.check.checkedAt.getTime());
    const expectedSeconds = Math.round(
      (incident.resolvedAt.getTime() - incident.startedAt.getTime()) / 1000
    );
    expect(incident.durationSeconds).toBe(expectedSeconds);
    // 2 minutes plus the few ms the two checks took.
    expect(incident.durationSeconds).toBeGreaterThanOrEqual(120);
    expect(incident.durationSeconds).toBeLessThan(130);
  });

  test('an up check with no open incident resolves nothing', async () => {
    const monitor = await createMonitor('/ok');

    const result = await runCheck(monitor, SKIP);

    expect(result.incident).toBeNull();
    expect(await Incident.countDocuments()).toBe(0);
  });
});

describe('a monitor changed while its check is running', () => {
  // The request takes 300 ms; the test changes the monitor once the test
  // server has received it, then lets the check finish.
  async function changeDuringCheck(change) {
    const monitor = await createMonitor('/slow?ms=300', { timeoutSeconds: 5 });
    const running = runCheck(monitor, SKIP);
    await waitForRequest('/slow');
    await change(monitor);
    return { monitor, result: await running };
  }

  test('paused: the result is thrown away', async () => {
    const { monitor, result } = await changeDuringCheck((m) =>
      Monitor.updateOne({ _id: m._id }, { isPaused: true })
    );

    expect(result).toBeNull();
    expect(await Check.countDocuments()).toBe(0);
    const saved = await Monitor.findById(monitor._id);
    expect(saved.status).toBe('pending');
    expect(saved.lastCheckedAt).toBeNull();
    expect(saved.nextCheckAt.getTime()).toBe(monitor.nextCheckAt.getTime());
  });

  test('deleted: the result is thrown away', async () => {
    const { result } = await changeDuringCheck((m) => Monitor.deleteOne({ _id: m._id }));

    expect(result).toBeNull();
    expect(await Check.countDocuments()).toBe(0);
  });

  test('URL changed: the result is thrown away', async () => {
    const { monitor, result } = await changeDuringCheck((m) =>
      Monitor.updateOne({ _id: m._id }, { url: site.url('/ok') })
    );

    expect(result).toBeNull();
    expect(await Check.countDocuments()).toBe(0);
    const saved = await Monitor.findById(monitor._id);
    expect(saved.lastCheckedAt).toBeNull();
  });
});
