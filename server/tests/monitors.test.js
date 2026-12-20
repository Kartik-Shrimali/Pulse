const dns = require('dns');
const net = require('net');
const request = require('supertest');
const { app } = require('../src/app');
const { User } = require('../src/models/User');
const { Monitor } = require('../src/models/Monitor');
const { Check } = require('../src/models/Check');
const { Incident } = require('../src/models/Incident');

// The monitor endpoints behave as API.md 3.3 describes: CRUD (task 3.3) and
// pause and resume (task 3.4), tested together in task 3.5, plus the stats and
// open incident on the list and detail responses (task 5.1).
//
// Tests must never use the internet, so dns.promises.lookup (used by
// utils/urlSafety.js) is replaced with this fake for the whole file.
const FAKE_DNS = {
  'api.example.com': ['93.184.215.14'],
  'status.example.com': ['93.184.215.15'],
  'internal.example.com': ['10.0.0.5'],
  localhost: ['127.0.0.1'],
};

function dnsError(code, hostname) {
  return Object.assign(new Error(`getaddrinfo ${code} ${hostname}`), {
    code,
    syscall: 'getaddrinfo',
    hostname,
  });
}

async function fakeLookup(hostname) {
  if (net.isIP(hostname)) return [{ address: hostname, family: net.isIP(hostname) }];
  if (hostname === 'not-registered-yet.example.com') throw dnsError('ENOTFOUND', hostname);
  if (hostname === 'dns-timeout.example.com') throw dnsError('EAI_AGAIN', hostname);
  // Not a DNS error: proves only lookup failures are let through.
  if (hostname === 'broken.example.com') throw new Error('resolver crashed');
  const addresses = FAKE_DNS[hostname];
  if (!addresses) throw new Error(`Test tried to resolve an unexpected host: ${hostname}`);
  return addresses.map((address) => ({ address, family: 4 }));
}

const validMonitor = { name: 'Portfolio API', url: 'https://api.example.com/health' };
const MINUTE_MS = 60 * 1000;

let tokenA;
let tokenB;

async function signupToken(email) {
  const res = await request(app)
    .post('/api/auth/signup')
    .send({ name: 'Test', email, password: 'secret123' });
  return res.body.token;
}

function api(method, path, token = tokenA) {
  return request(app)[method](`/api/monitors${path}`).set('Authorization', `Bearer ${token}`);
}

async function createMonitor(body = validMonitor, token = tokenA) {
  const res = await api('post', '', token).send(body);
  expect(res.status).toBe(201);
  return res.body.monitor;
}

function expectValidationError(res, fields) {
  expect(res.status).toBe(400);
  expect(res.body.error.code).toBe('VALIDATION_ERROR');
  expect(res.body.error.details.map((detail) => detail.field).sort()).toEqual([...fields].sort());
}

function expectNotFound(res) {
  expect(res.status).toBe(404);
  expect(res.body).toEqual({ error: { code: 'NOT_FOUND', message: 'Monitor not found' } });
}

const EMPTY_STATS = { uptimePercent: null, avgResponseTimeMs: null, totalChecks: 0 };

function upCheck(monitorId, minutesAgo, responseTimeMs) {
  return {
    monitorId,
    result: 'up',
    statusCode: 200,
    responseTimeMs,
    error: null,
    checkedAt: new Date(Date.now() - minutesAgo * MINUTE_MS),
  };
}

function downCheck(monitorId, minutesAgo) {
  return {
    monitorId,
    result: 'down',
    statusCode: null,
    responseTimeMs: null,
    error: 'TIMEOUT',
    checkedAt: new Date(Date.now() - minutesAgo * MINUTE_MS),
  };
}

function expectCloseTo(date, expectedMs, toleranceMs = 5000) {
  expect(Math.abs(new Date(date).getTime() - expectedMs)).toBeLessThan(toleranceMs);
}

beforeAll(async () => {
  jest.spyOn(dns.promises, 'lookup').mockImplementation(fakeLookup);
  await Promise.all([User.init(), Monitor.init(), Check.init(), Incident.init()]);
});

afterAll(() => {
  jest.restoreAllMocks();
});

beforeEach(async () => {
  await Promise.all([
    User.deleteMany({}),
    Monitor.deleteMany({}),
    Check.deleteMany({}),
    Incident.deleteMany({}),
  ]);
  tokenA = await signupToken('a@example.com');
  tokenB = await signupToken('b@example.com');
});

describe('auth on every monitor route', () => {
  test.each([
    ['get', ''],
    ['post', ''],
    ['get', '/6762a1f0c3b9a1e4d5f60001'],
    ['patch', '/6762a1f0c3b9a1e4d5f60001'],
    ['delete', '/6762a1f0c3b9a1e4d5f60001'],
    ['post', '/6762a1f0c3b9a1e4d5f60001/pause'],
    ['post', '/6762a1f0c3b9a1e4d5f60001/resume'],
  ])('%s /monitors%s without a token is 401', async (method, path) => {
    const res = await request(app)[method](`/api/monitors${path}`).send(validMonitor);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  test('auth runs before validation, so a bad body without a token is still 401', async () => {
    const res = await request(app).post('/api/monitors').send({});
    expect(res.status).toBe(401);
  });
});

describe('POST /monitors', () => {
  test('creates a monitor with the defaults, pending and due now', async () => {
    const res = await api('post', '').send(validMonitor);

    expect(res.status).toBe(201);
    const { monitor } = res.body;
    expect(monitor).toMatchObject({
      name: 'Portfolio API',
      url: 'https://api.example.com/health',
      intervalMinutes: 5,
      timeoutSeconds: 10,
      expectedStatusCode: null,
      isPaused: false,
      status: 'pending',
      consecutiveFailures: 0,
      lastCheckedAt: null,
      lastResponseTimeMs: null,
    });
    expect(monitor.id).toMatch(/^[0-9a-f]{24}$/);
    expectCloseTo(monitor.nextCheckAt, Date.now());
    expect(monitor).not.toHaveProperty('userId');
    expect(monitor).not.toHaveProperty('_id');

    const stored = await Monitor.findById(monitor.id);
    const user = await User.findOne({ email: 'a@example.com' });
    expect(stored.userId.toString()).toBe(user.id);
  });

  test('accepts every optional field and trims name and url', async () => {
    const monitor = await createMonitor({
      name: '  Status page  ',
      url: '  https://status.example.com/  ',
      intervalMinutes: 1,
      timeoutSeconds: 30,
      expectedStatusCode: 204,
    });
    expect(monitor).toMatchObject({
      name: 'Status page',
      url: 'https://status.example.com/',
      intervalMinutes: 1,
      timeoutSeconds: 30,
      expectedStatusCode: 204,
    });
  });

  test('rejects missing name and url', async () => {
    const res = await api('post', '').send({});
    expectValidationError(res, ['name', 'url']);
    expect(res.body.error.details).toEqual(
      expect.arrayContaining([
        { field: 'name', message: 'Name is required' },
        { field: 'url', message: 'URL is required' },
      ])
    );
  });

  test.each([
    [{ url: 'not a url' }, 'url', 'Must be a valid http or https URL'],
    [{ url: 'ftp://example.com/file' }, 'url', 'Must be a valid http or https URL'],
    [{ url: `https://api.example.com/${'a'.repeat(2048)}` }, 'url', 'URL must be 2048 characters or fewer'],
    [{ name: '   ' }, 'name', 'Name is required'],
    [{ name: 'a'.repeat(51) }, 'name', 'Name must be 50 characters or fewer'],
    [{ intervalMinutes: 2 }, 'intervalMinutes', 'Interval must be 1, 5 or 10 minutes'],
    [{ intervalMinutes: '5' }, 'intervalMinutes', 'Interval must be 1, 5 or 10 minutes'],
    [{ timeoutSeconds: 0 }, 'timeoutSeconds', 'Timeout must be a whole number from 1 to 30'],
    [{ timeoutSeconds: 2.5 }, 'timeoutSeconds', 'Timeout must be a whole number from 1 to 30'],
    [{ timeoutSeconds: 31 }, 'timeoutSeconds', 'Timeout must be a whole number from 1 to 30'],
    [{ expectedStatusCode: 99 }, 'expectedStatusCode', 'Expected status code must be a whole number from 100 to 599'],
    [{ expectedStatusCode: 600 }, 'expectedStatusCode', 'Expected status code must be a whole number from 100 to 599'],
  ])('rejects %j', async (override, field, message) => {
    const res = await api('post', '').send({ ...validMonitor, ...override });
    expectValidationError(res, [field]);
    expect(res.body.error.details[0].message).toBe(message);
    expect(await Monitor.countDocuments()).toBe(0);
  });

  test('rejects server-controlled and unknown fields', async () => {
    const res = await api('post', '').send({
      ...validMonitor,
      status: 'up',
      isPaused: true,
      nextCheckAt: '2030-01-01T00:00:00.000Z',
      userId: '6762a1a2c3b9a1e4d5f50001',
    });
    expectValidationError(res, ['status', 'isPaused', 'nextCheckAt', 'userId']);
    expect(await Monitor.countDocuments()).toBe(0);
  });

  test.each([
    'http://127.0.0.1:27017',
    'http://localhost:5000/api/health',
    'http://169.254.169.254/latest/meta-data/',
    'https://internal.example.com',
  ])('rejects the unsafe URL %s with 400 UNSAFE_URL', async (url) => {
    const res = await api('post', '').send({ ...validMonitor, url });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      error: {
        code: 'UNSAFE_URL',
        message: 'URL points to localhost, a private network or a reserved address',
      },
    });
    expect(await Monitor.countDocuments()).toBe(0);
  });

  test('rejects a URL with a username and password with 400 UNSAFE_URL', async () => {
    const res = await api('post', '').send({
      ...validMonitor,
      url: 'https://admin:secret@api.example.com/health',
    });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      error: { code: 'UNSAFE_URL', message: 'URLs with a username or password are not allowed' },
    });
    expect(await Monitor.countDocuments()).toBe(0);
  });

  test.each(['not-registered-yet.example.com', 'dns-timeout.example.com'])(
    'accepts %s, a hostname that does not resolve (first check records DNS_FAILURE)',
    async (hostname) => {
      const monitor = await createMonitor({ ...validMonitor, url: `https://${hostname}/` });
      expect(monitor.status).toBe('pending');
    }
  );

  test('a resolver error that is not a DNS failure is a 500, not a silent accept', async () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const res = await api('post', '').send({ ...validMonitor, url: 'https://broken.example.com' });
    spy.mockRestore();

    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe('INTERNAL_ERROR');
    expect(await Monitor.countDocuments()).toBe(0);
  });

  test('allows 10 monitors per user, refuses the 11th, and does not limit other users', async () => {
    for (let i = 1; i <= 10; i += 1) {
      await createMonitor({ ...validMonitor, name: `Monitor ${i}` });
    }

    const res = await api('post', '').send(validMonitor);
    expect(res.status).toBe(409);
    expect(res.body).toEqual({
      error: { code: 'MONITOR_LIMIT_REACHED', message: 'You can have at most 10 monitors' },
    });
    expect(await Monitor.countDocuments()).toBe(10);

    await createMonitor(validMonitor, tokenB);
  });

  test('the limit is checked before the URL, so a full account gets 409 even for an unsafe URL', async () => {
    for (let i = 1; i <= 10; i += 1) await createMonitor(validMonitor);
    const res = await api('post', '').send({ ...validMonitor, url: 'http://127.0.0.1' });
    expect(res.status).toBe(409);
  });
});

describe('GET /monitors', () => {
  test('returns an empty list for a new user', async () => {
    const res = await api('get', '');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ monitors: [] });
  });

  test("lists only the user's own monitors, newest first, with empty stats24h", async () => {
    const first = await createMonitor({ ...validMonitor, name: 'First' });
    const second = await createMonitor({ ...validMonitor, name: 'Second' });
    await createMonitor({ ...validMonitor, name: 'Belongs to B' }, tokenB);
    // Make the order certain even if both were created in the same millisecond.
    await Monitor.updateOne({ _id: first.id }, { createdAt: new Date(Date.now() - MINUTE_MS) });

    const res = await api('get', '');
    expect(res.status).toBe(200);
    expect(res.body.monitors.map((monitor) => monitor.name)).toEqual(['Second', 'First']);
    expect(res.body.monitors[0]).toMatchObject({ id: second.id, stats24h: EMPTY_STATS });
    expect(res.body.monitors[0]).not.toHaveProperty('userId');
  });

  test('stats24h is calculated from each monitor\'s own checks in the last 24 hours', async () => {
    const withChecks = await createMonitor({ ...validMonitor, name: 'With checks' });
    const without = await createMonitor({ ...validMonitor, name: 'Without checks' });
    await Check.insertMany([
      upCheck(withChecks.id, 10, 100),
      upCheck(withChecks.id, 20, 200),
      downCheck(withChecks.id, 30),
      upCheck(withChecks.id, 25 * 60, 999), // older than 24 hours
    ]);

    const res = await api('get', '');
    const byName = Object.fromEntries(res.body.monitors.map((m) => [m.name, m]));
    expect(byName['With checks'].stats24h).toEqual({
      uptimePercent: 66.67,
      avgResponseTimeMs: 150,
      totalChecks: 3,
    });
    expect(byName['Without checks'].stats24h).toEqual(EMPTY_STATS);
    expect(byName['Without checks'].id).toBe(without.id);
  });
});

describe('GET /monitors/:id', () => {
  test('a new monitor has empty stats and no open incident', async () => {
    const created = await createMonitor();
    const res = await api('get', `/${created.id}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      monitor: created,
      stats: { last24h: EMPTY_STATS, last7d: EMPTY_STATS },
      openIncident: null,
    });
  });

  test('stats.last24h and stats.last7d use their own windows', async () => {
    const { id } = await createMonitor();
    await Check.insertMany([
      upCheck(id, 10, 100),
      downCheck(id, 3 * 24 * 60), // 3 days ago: only in the 7 day window
      upCheck(id, 8 * 24 * 60, 100), // 8 days ago: in neither
    ]);

    const res = await api('get', `/${id}`);
    expect(res.body.stats).toEqual({
      last24h: { uptimePercent: 100, avgResponseTimeMs: 100, totalChecks: 1 },
      last7d: { uptimePercent: 50, avgResponseTimeMs: 100, totalChecks: 2 },
    });
  });

  test('openIncident is the open Incident object, and null once it is resolved', async () => {
    const { id } = await createMonitor();
    const startedAt = new Date(Date.now() - 10 * MINUTE_MS);
    await Incident.create({
      monitorId: id,
      status: 'resolved',
      startedAt: new Date(Date.now() - 60 * MINUTE_MS),
      resolvedAt: new Date(Date.now() - 50 * MINUTE_MS),
      durationSeconds: 600,
      cause: 'TIMEOUT',
      resolution: 'recovered',
    });
    const open = await Incident.create({ monitorId: id, status: 'open', startedAt, cause: 'DNS_FAILURE' });

    const res = await api('get', `/${id}`);
    expect(res.body.openIncident).toEqual({
      id: open.id,
      monitorId: id,
      status: 'open',
      startedAt: startedAt.toISOString(),
      resolvedAt: null,
      durationSeconds: null,
      cause: 'DNS_FAILURE',
      resolution: null,
      createdAt: open.createdAt.toISOString(),
      updatedAt: open.updatedAt.toISOString(),
    });

    await api('post', `/${id}/pause`);
    expect((await api('get', `/${id}`)).body.openIncident).toBeNull();
  });

  test("another user's open incident is never shown on this monitor", async () => {
    const mine = await createMonitor();
    const monitorOfB = await createMonitor(validMonitor, tokenB);
    await Incident.create({ monitorId: monitorOfB.id, status: 'open', startedAt: new Date(), cause: 'TIMEOUT' });

    expect((await api('get', `/${mine.id}`)).body.openIncident).toBeNull();
  });

  test("another user's monitor is 404, not 403", async () => {
    const monitorOfB = await createMonitor(validMonitor, tokenB);
    expectNotFound(await api('get', `/${monitorOfB.id}`));
  });

  test.each(['6762a1f0c3b9a1e4d5f60001', 'not-an-id', '123'])('%s is 404', async (id) => {
    expectNotFound(await api('get', `/${id}`));
  });
});

describe('PATCH /monitors/:id', () => {
  // A monitor that has been running for a while: up, one failure, due later.
  async function runningMonitor(fields = {}) {
    const monitor = await createMonitor({ ...validMonitor, ...fields });
    const nextCheckAt = new Date(Date.now() + 3 * MINUTE_MS);
    await Monitor.updateOne(
      { _id: monitor.id },
      { status: 'down', consecutiveFailures: 3, nextCheckAt, lastResponseTimeMs: 120 }
    );
    return { id: monitor.id, nextCheckAt };
  }

  async function openIncident(monitorId, minutesAgo = 10) {
    return Incident.create({
      monitorId,
      status: 'open',
      startedAt: new Date(Date.now() - minutesAgo * MINUTE_MS),
      cause: 'TIMEOUT',
    });
  }

  test('changes only the fields sent, with no side effects for name or timeout', async () => {
    const { id, nextCheckAt } = await runningMonitor();
    await openIncident(id);

    const res = await api('patch', `/${id}`).send({
      name: 'Renamed',
      timeoutSeconds: 20,
      expectedStatusCode: 200,
    });

    expect(res.status).toBe(200);
    expect(res.body.monitor).toMatchObject({
      name: 'Renamed',
      timeoutSeconds: 20,
      expectedStatusCode: 200,
      url: validMonitor.url,
      intervalMinutes: 5,
      status: 'down',
      consecutiveFailures: 3,
      nextCheckAt: nextCheckAt.toISOString(),
    });
    expect(await Incident.countDocuments({ monitorId: id, status: 'open' })).toBe(1);
  });

  test('expectedStatusCode can be set back to null', async () => {
    const { id } = await runningMonitor({ expectedStatusCode: 200 });
    const res = await api('patch', `/${id}`).send({ expectedStatusCode: null });
    expect(res.status).toBe(200);
    expect(res.body.monitor.expectedStatusCode).toBeNull();
  });

  test('a new url resets the state, makes it due now and resolves the open incident', async () => {
    const { id } = await runningMonitor();
    await openIncident(id, 10);

    const res = await api('patch', `/${id}`).send({ url: 'https://status.example.com/' });

    expect(res.status).toBe(200);
    expect(res.body.monitor).toMatchObject({
      url: 'https://status.example.com/',
      status: 'pending',
      consecutiveFailures: 0,
    });
    expectCloseTo(res.body.monitor.nextCheckAt, Date.now());

    const incident = await Incident.findOne({ monitorId: id });
    expect(incident).toMatchObject({ status: 'resolved', resolution: 'url_changed' });
    expectCloseTo(incident.resolvedAt, Date.now());
    // Opened 10 minutes ago, so about 600 seconds, as a whole number.
    expect(Number.isInteger(incident.durationSeconds)).toBe(true);
    expect(Math.abs(incident.durationSeconds - 600)).toBeLessThan(5);
  });

  test('a new url with no open incident still works', async () => {
    const { id } = await runningMonitor();
    const res = await api('patch', `/${id}`).send({ url: 'https://status.example.com/' });
    expect(res.status).toBe(200);
    expect(await Incident.countDocuments()).toBe(0);
  });

  test('resending the current url is not a change, so nothing is reset', async () => {
    const { id, nextCheckAt } = await runningMonitor();
    await openIncident(id);

    const res = await api('patch', `/${id}`).send({ url: validMonitor.url });

    expect(res.status).toBe(200);
    expect(res.body.monitor).toMatchObject({
      status: 'down',
      consecutiveFailures: 3,
      nextCheckAt: nextCheckAt.toISOString(),
    });
    expect(await Incident.countDocuments({ monitorId: id, status: 'open' })).toBe(1);
  });

  test('a new interval sets nextCheckAt to now plus the new interval', async () => {
    const { id } = await runningMonitor();
    const res = await api('patch', `/${id}`).send({ intervalMinutes: 10 });

    expect(res.status).toBe(200);
    expect(res.body.monitor).toMatchObject({ intervalMinutes: 10, status: 'down' });
    expectCloseTo(res.body.monitor.nextCheckAt, Date.now() + 10 * MINUTE_MS);
  });

  test('resending the current interval does not move nextCheckAt', async () => {
    const { id, nextCheckAt } = await runningMonitor();
    const res = await api('patch', `/${id}`).send({ intervalMinutes: 5 });
    expect(res.body.monitor.nextCheckAt).toBe(nextCheckAt.toISOString());
  });

  test('when url and interval both change, the url rule wins and it is due now', async () => {
    const { id } = await runningMonitor();
    const res = await api('patch', `/${id}`).send({
      url: 'https://status.example.com/',
      intervalMinutes: 10,
    });

    expect(res.status).toBe(200);
    expect(res.body.monitor).toMatchObject({ intervalMinutes: 10, status: 'pending' });
    expectCloseTo(res.body.monitor.nextCheckAt, Date.now());
  });

  test('a new unsafe url is 400 UNSAFE_URL and changes nothing', async () => {
    const { id } = await runningMonitor();
    await openIncident(id);

    const res = await api('patch', `/${id}`).send({ name: 'New name', url: 'http://192.168.1.1' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('UNSAFE_URL');
    const stored = await Monitor.findById(id);
    expect(stored).toMatchObject({ name: 'Portfolio API', url: validMonitor.url, status: 'down' });
    expect(await Incident.countDocuments({ monitorId: id, status: 'open' })).toBe(1);
  });

  test('a new url with a username or password is 400 UNSAFE_URL and changes nothing', async () => {
    const { id } = await runningMonitor();

    const res = await api('patch', `/${id}`).send({ url: 'https://admin:secret@status.example.com/' });

    expect(res.status).toBe(400);
    expect(res.body.error).toEqual({
      code: 'UNSAFE_URL',
      message: 'URLs with a username or password are not allowed',
    });
    expect((await Monitor.findById(id)).url).toBe(validMonitor.url);
  });

  test('a new url that does not resolve is accepted', async () => {
    const { id } = await runningMonitor();
    const res = await api('patch', `/${id}`).send({ url: 'https://not-registered-yet.example.com/' });
    expect(res.status).toBe(200);
    expect(res.body.monitor.status).toBe('pending');
  });

  test('an empty body is rejected', async () => {
    const { id } = await runningMonitor();
    const res = await api('patch', `/${id}`).send({});
    expect(res.status).toBe(400);
    expect(res.body.error.details).toEqual([{ field: null, message: 'At least one field is required' }]);
  });

  test('server-controlled fields are rejected', async () => {
    const { id } = await runningMonitor();
    const res = await api('patch', `/${id}`).send({ status: 'up', consecutiveFailures: 0 });
    expectValidationError(res, ['status', 'consecutiveFailures']);
    expect((await Monitor.findById(id)).status).toBe('down');
  });

  test('invalid values are rejected with the create rules', async () => {
    const { id } = await runningMonitor();
    const res = await api('patch', `/${id}`).send({ name: '', intervalMinutes: 3, url: 'ftp://x.com' });
    expectValidationError(res, ['name', 'intervalMinutes', 'url']);
  });

  test("another user's monitor is 404 and is not changed", async () => {
    const monitorOfB = await createMonitor(validMonitor, tokenB);
    expectNotFound(await api('patch', `/${monitorOfB.id}`).send({ name: 'Taken over' }));
    expect((await Monitor.findById(monitorOfB.id)).name).toBe('Portfolio API');
  });

  test('an invalid id is 404', async () => {
    expectNotFound(await api('patch', '/not-an-id').send({ name: 'x' }));
  });
});

// A monitor that has been failing: down, 3 failures, due in 3 minutes.
async function failingMonitor(token = tokenA) {
  const monitor = await createMonitor(validMonitor, token);
  const nextCheckAt = new Date(Date.now() + 3 * MINUTE_MS);
  await Monitor.updateOne({ _id: monitor.id }, { status: 'down', consecutiveFailures: 3, nextCheckAt });
  return { id: monitor.id, nextCheckAt };
}

function openIncidentFor(monitorId, minutesAgo = 10) {
  return Incident.create({
    monitorId,
    status: 'open',
    startedAt: new Date(Date.now() - minutesAgo * MINUTE_MS),
    cause: 'TIMEOUT',
  });
}

describe('POST /monitors/:id/pause', () => {
  test('pauses the monitor and leaves status, failures and nextCheckAt alone', async () => {
    const { id, nextCheckAt } = await failingMonitor();
    const res = await api('post', `/${id}/pause`);

    expect(res.status).toBe(200);
    expect(res.body.monitor).toMatchObject({
      id,
      isPaused: true,
      status: 'down',
      consecutiveFailures: 3,
      nextCheckAt: nextCheckAt.toISOString(),
    });
    expect(res.body.monitor).not.toHaveProperty('userId');
    expect((await Monitor.findById(id)).isPaused).toBe(true);
  });

  test('resolves the open incident as paused, at the pause time', async () => {
    const { id } = await failingMonitor();
    await openIncidentFor(id, 10);

    expect((await api('post', `/${id}/pause`)).status).toBe(200);

    const incident = await Incident.findOne({ monitorId: id });
    expect(incident).toMatchObject({ status: 'resolved', resolution: 'paused' });
    expectCloseTo(incident.resolvedAt, Date.now());
    // Opened 10 minutes ago, so about 600 whole seconds.
    expect(Number.isInteger(incident.durationSeconds)).toBe(true);
    expect(Math.abs(incident.durationSeconds - 600)).toBeLessThan(5);
  });

  test('leaves already resolved incidents untouched', async () => {
    const { id } = await failingMonitor();
    const resolvedAt = new Date(Date.now() - 30 * MINUTE_MS);
    const old = await Incident.create({
      monitorId: id,
      status: 'resolved',
      startedAt: new Date(Date.now() - 60 * MINUTE_MS),
      resolvedAt,
      durationSeconds: 1800,
      cause: 'TIMEOUT',
      resolution: 'recovered',
    });

    expect((await api('post', `/${id}/pause`)).status).toBe(200);

    const stored = await Incident.findById(old._id);
    expect(stored).toMatchObject({ resolution: 'recovered', durationSeconds: 1800 });
    expect(stored.resolvedAt.toISOString()).toBe(resolvedAt.toISOString());
  });

  test('works when there is no open incident', async () => {
    const { id } = await failingMonitor();
    expect((await api('post', `/${id}/pause`)).status).toBe(200);
    expect(await Incident.countDocuments()).toBe(0);
  });

  test('pausing twice is safe: 200 both times and the second call changes nothing', async () => {
    const { id } = await failingMonitor();
    await openIncidentFor(id);

    const first = await api('post', `/${id}/pause`);
    const incidentAfterFirst = (await Incident.findOne({ monitorId: id })).toJSON();
    const second = await api('post', `/${id}/pause`);

    expect(second.status).toBe(200);
    expect(second.body).toEqual(first.body);
    expect((await Incident.findOne({ monitorId: id })).toJSON()).toEqual(incidentAfterFirst);
  });

  test('a body is ignored', async () => {
    const { id } = await failingMonitor();
    const res = await api('post', `/${id}/pause`).send({ isPaused: false, status: 'up' });
    expect(res.status).toBe(200);
    expect(res.body.monitor).toMatchObject({ isPaused: true, status: 'down' });
  });

  test("another user's monitor is 404, stays running and keeps its open incident", async () => {
    const { id } = await failingMonitor(tokenB);
    await openIncidentFor(id);

    expectNotFound(await api('post', `/${id}/pause`));
    expect((await Monitor.findById(id)).isPaused).toBe(false);
    expect(await Incident.countDocuments({ monitorId: id, status: 'open' })).toBe(1);
  });

  test.each(['6762a1f0c3b9a1e4d5f60001', 'not-an-id'])('%s is 404', async (id) => {
    expectNotFound(await api('post', `/${id}/pause`));
  });
});

describe('POST /monitors/:id/resume', () => {
  async function pausedMonitor(token = tokenA) {
    const monitor = await failingMonitor(token);
    await Monitor.updateOne({ _id: monitor.id }, { isPaused: true });
    return monitor;
  }

  test('resumes the monitor as pending, with 0 failures, due now', async () => {
    const { id } = await pausedMonitor();
    const res = await api('post', `/${id}/resume`);

    expect(res.status).toBe(200);
    expect(res.body.monitor).toMatchObject({
      id,
      isPaused: false,
      status: 'pending',
      consecutiveFailures: 0,
    });
    expectCloseTo(res.body.monitor.nextCheckAt, Date.now());
    expect(res.body.monitor).not.toHaveProperty('userId');
  });

  test('resuming a monitor that is not paused is 200 and changes nothing', async () => {
    const { id, nextCheckAt } = await failingMonitor();
    const before = (await api('get', `/${id}`)).body.monitor;

    const res = await api('post', `/${id}/resume`);

    expect(res.status).toBe(200);
    expect(res.body.monitor).toEqual(before);
    expect(res.body.monitor).toMatchObject({
      status: 'down',
      consecutiveFailures: 3,
      nextCheckAt: nextCheckAt.toISOString(),
    });
  });

  test('resuming twice is safe: the second call changes nothing', async () => {
    const { id } = await pausedMonitor();
    const first = await api('post', `/${id}/resume`);
    const second = await api('post', `/${id}/resume`);

    expect(second.status).toBe(200);
    expect(second.body).toEqual(first.body);
  });

  test('a body is ignored', async () => {
    const { id } = await pausedMonitor();
    const res = await api('post', `/${id}/resume`).send({ status: 'up', consecutiveFailures: 7 });
    expect(res.status).toBe(200);
    expect(res.body.monitor).toMatchObject({ isPaused: false, status: 'pending', consecutiveFailures: 0 });
  });

  test("another user's monitor is 404 and stays paused", async () => {
    const { id } = await pausedMonitor(tokenB);
    expectNotFound(await api('post', `/${id}/resume`));
    expect(await Monitor.findById(id)).toMatchObject({ isPaused: true, status: 'down' });
  });

  test.each(['6762a1f0c3b9a1e4d5f60001', 'not-an-id'])('%s is 404', async (id) => {
    expectNotFound(await api('post', `/${id}/resume`));
  });
});

describe('pause then resume', () => {
  test('closes the incident on pause, then restarts cleanly on resume', async () => {
    const { id } = await failingMonitor();
    await openIncidentFor(id);

    const paused = await api('post', `/${id}/pause`);
    expect(paused.body.monitor.isPaused).toBe(true);

    const resumed = await api('post', `/${id}/resume`);
    expect(resumed.body.monitor).toMatchObject({ isPaused: false, status: 'pending', consecutiveFailures: 0 });
    expectCloseTo(resumed.body.monitor.nextCheckAt, Date.now());

    // Resume does not reopen anything; the paused incident stays closed.
    expect(await Incident.countDocuments({ monitorId: id, status: 'open' })).toBe(0);
    expect(await Incident.countDocuments({ monitorId: id, resolution: 'paused' })).toBe(1);

    const detail = await api('get', `/${id}`);
    expect(detail.body.monitor).toEqual(resumed.body.monitor);
  });
});

describe('DELETE /monitors/:id', () => {
  async function addHistory(monitorId) {
    await Check.create([
      { monitorId, result: 'up', statusCode: 200, responseTimeMs: 100, checkedAt: new Date() },
      { monitorId, result: 'down', error: 'TIMEOUT', checkedAt: new Date() },
    ]);
    await Incident.create({ monitorId, status: 'open', startedAt: new Date(), cause: 'TIMEOUT' });
  }

  test('deletes the monitor and all its checks and incidents, and nothing else', async () => {
    const doomed = await createMonitor();
    const kept = await createMonitor({ ...validMonitor, name: 'Kept' });
    await addHistory(doomed.id);
    await addHistory(kept.id);

    const res = await api('delete', `/${doomed.id}`);

    expect(res.status).toBe(204);
    expect(res.text).toBe('');
    expect(await Monitor.findById(doomed.id)).toBeNull();
    expect(await Check.countDocuments({ monitorId: doomed.id })).toBe(0);
    expect(await Incident.countDocuments({ monitorId: doomed.id })).toBe(0);

    expect(await Monitor.findById(kept.id)).not.toBeNull();
    expect(await Check.countDocuments({ monitorId: kept.id })).toBe(2);
    expect(await Incident.countDocuments({ monitorId: kept.id })).toBe(1);
  });

  test('deleting twice gives 404 the second time', async () => {
    const monitor = await createMonitor();
    expect((await api('delete', `/${monitor.id}`)).status).toBe(204);
    expectNotFound(await api('delete', `/${monitor.id}`));
  });

  test("another user's monitor is 404 and keeps its data", async () => {
    const monitorOfB = await createMonitor(validMonitor, tokenB);
    await addHistory(monitorOfB.id);

    expectNotFound(await api('delete', `/${monitorOfB.id}`));
    expect(await Monitor.findById(monitorOfB.id)).not.toBeNull();
    expect(await Check.countDocuments({ monitorId: monitorOfB.id })).toBe(2);
  });

  test('an invalid id is 404', async () => {
    expectNotFound(await api('delete', '/not-an-id'));
  });
});

describe('errorHandler backstop for Monitor model rules', () => {
  // Zod catches every rule first, so this branch cannot be reached through the
  // real routes. A tiny app saves an invalid monitor directly to prove that a
  // Mongoose ValidationError still becomes a 400 with details, not a 500.
  const express = require('express');
  const mongoose = require('mongoose');
  const { errorHandler } = require('../src/middleware/errorHandler');

  const backstopApp = express();
  backstopApp.post('/save-invalid', async (req, res, next) => {
    try {
      await Monitor.create({
        userId: new mongoose.Types.ObjectId(),
        name: 'x',
        url: 'ftp://example.com',
        intervalMinutes: 2,
      });
      res.json({ saved: true });
    } catch (err) {
      next(err);
    }
  });
  backstopApp.use(errorHandler);

  test('a model ValidationError is 400 VALIDATION_ERROR with one detail per field', async () => {
    const res = await request(backstopApp).post('/save-invalid');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.message).toBe('Some fields are invalid');
    expect(res.body.error.details.map((detail) => detail.field).sort()).toEqual([
      'intervalMinutes',
      'url',
    ]);
  });
});
