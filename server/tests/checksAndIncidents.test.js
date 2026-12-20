const request = require('supertest');
const { app } = require('../src/app');
const { User } = require('../src/models/User');
const { Monitor } = require('../src/models/Monitor');
const { Check } = require('../src/models/Check');
const { Incident } = require('../src/models/Incident');

// GET /monitors/:id/checks and GET /monitors/:id/incidents (task 5.2,
// API.md 3.4 and 3.5). Monitors are inserted straight into the database, so no
// URL safety check (and no DNS) is involved.

const MINUTE_MS = 60 * 1000;
const T = Date.now();

let tokenA;
let tokenB;
let monitorA;
let otherMonitorA;
let monitorB;

async function signup(email) {
  const res = await request(app)
    .post('/api/auth/signup')
    .send({ name: 'Test', email, password: 'secret123' });
  return res.body;
}

function get(path, token = tokenA) {
  return request(app).get(`/api/monitors${path}`).set('Authorization', `Bearer ${token}`);
}

function monitorFor(userId, name) {
  return Monitor.create({ userId, name, url: 'https://api.example.com/health' });
}

function check(monitorId, minutesAgo, result = 'up') {
  return {
    monitorId,
    result,
    statusCode: result === 'up' ? 200 : 500,
    responseTimeMs: 100,
    error: result === 'up' ? null : 'UNEXPECTED_STATUS',
    checkedAt: new Date(T - minutesAgo * MINUTE_MS),
  };
}

function incident(monitorId, minutesAgo) {
  return {
    monitorId,
    status: 'resolved',
    startedAt: new Date(T - minutesAgo * MINUTE_MS),
    resolvedAt: new Date(T - (minutesAgo - 1) * MINUTE_MS),
    durationSeconds: 60,
    cause: 'TIMEOUT',
    resolution: 'recovered',
  };
}

function expectNotFound(res) {
  expect(res.status).toBe(404);
  expect(res.body).toEqual({ error: { code: 'NOT_FOUND', message: 'Monitor not found' } });
}

function expectValidationError(res, field) {
  expect(res.status).toBe(400);
  expect(res.body.error.code).toBe('VALIDATION_ERROR');
  expect(res.body.error.details.map((detail) => detail.field)).toEqual([field]);
}

function minutesAgoOf(items, key) {
  return items.map((item) => Math.round((T - new Date(item[key]).getTime()) / MINUTE_MS));
}

beforeAll(async () => {
  await Promise.all([User.init(), Monitor.init(), Check.init(), Incident.init()]);
});

beforeEach(async () => {
  await Promise.all([
    User.deleteMany({}),
    Monitor.deleteMany({}),
    Check.deleteMany({}),
    Incident.deleteMany({}),
  ]);
  const a = await signup('a@example.com');
  const b = await signup('b@example.com');
  tokenA = a.token;
  tokenB = b.token;
  monitorA = await monitorFor(a.user.id, 'A');
  otherMonitorA = await monitorFor(a.user.id, 'A2');
  monitorB = await monitorFor(b.user.id, 'B');
});

describe('auth', () => {
  test.each(['checks', 'incidents'])('GET /monitors/:id/%s without a token is 401', async (kind) => {
    const res = await request(app).get(`/api/monitors/${monitorA.id}/${kind}?limit=0`);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });
});

describe('GET /monitors/:id/checks', () => {
  test('returns the Check objects, newest first', async () => {
    // Inserted out of order on purpose.
    await Check.insertMany([check(monitorA._id, 5), check(monitorA._id, 1, 'down'), check(monitorA._id, 3)]);

    const res = await get(`/${monitorA.id}/checks`);
    expect(res.status).toBe(200);
    expect(minutesAgoOf(res.body.checks, 'checkedAt')).toEqual([1, 3, 5]);
    expect(Object.keys(res.body.checks[0]).sort()).toEqual(
      ['checkedAt', 'error', 'id', 'monitorId', 'responseTimeMs', 'result', 'statusCode'].sort()
    );
    expect(res.body.checks[0]).toMatchObject({
      monitorId: monitorA.id,
      result: 'down',
      statusCode: 500,
      error: 'UNEXPECTED_STATUS',
    });
  });

  test('an empty list when the monitor has no checks', async () => {
    const res = await get(`/${monitorA.id}/checks`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ checks: [] });
  });

  test('only the requested monitor\'s checks', async () => {
    await Check.insertMany([check(monitorA._id, 1), check(otherMonitorA._id, 2), check(monitorB._id, 3)]);
    const res = await get(`/${monitorA.id}/checks`);
    expect(res.body.checks).toHaveLength(1);
    expect(res.body.checks[0].monitorId).toBe(monitorA.id);
  });

  test('the default limit is 50, the newest ones', async () => {
    await Check.insertMany(Array.from({ length: 60 }, (_, i) => check(monitorA._id, i + 1)));
    const res = await get(`/${monitorA.id}/checks`);
    expect(res.body.checks).toHaveLength(50);
    expect(minutesAgoOf(res.body.checks, 'checkedAt')[49]).toBe(50);
  });

  test('limit is respected, including the maximum of 1440', async () => {
    await Check.insertMany(Array.from({ length: 10 }, (_, i) => check(monitorA._id, i + 1)));
    expect((await get(`/${monitorA.id}/checks?limit=3`)).body.checks).toHaveLength(3);
    expect((await get(`/${monitorA.id}/checks?limit=1`)).body.checks).toHaveLength(1);
    expect((await get(`/${monitorA.id}/checks?limit=1440`)).body.checks).toHaveLength(10);
  });

  test('since keeps only checks at or after that time', async () => {
    await Check.insertMany([check(monitorA._id, 1), check(monitorA._id, 10), check(monitorA._id, 20)]);
    const since = new Date(T - 10 * MINUTE_MS).toISOString();

    const res = await get(`/${monitorA.id}/checks?since=${since}`);
    expect(res.status).toBe(200);
    expect(minutesAgoOf(res.body.checks, 'checkedAt')).toEqual([1, 10]);
  });

  test('since accepts an offset instead of Z, and works with limit', async () => {
    await Check.insertMany([check(monitorA._id, 1), check(monitorA._id, 2), check(monitorA._id, 30)]);
    // The same moment as 15 minutes ago, written in +05:30.
    const local = new Date(T - 15 * MINUTE_MS + 330 * MINUTE_MS).toISOString().replace('Z', '+05:30');

    const res = await get(`/${monitorA.id}/checks?since=${encodeURIComponent(local)}&limit=1`);
    expect(res.status).toBe(200);
    expect(minutesAgoOf(res.body.checks, 'checkedAt')).toEqual([1]);
  });

  test("another user's monitor is 404, even with checks", async () => {
    await Check.insertMany([check(monitorB._id, 1)]);
    expectNotFound(await get(`/${monitorB.id}/checks`));
  });

  test.each(['6762a1f0c3b9a1e4d5f60001', 'not-an-id'])('%s is 404', async (id) => {
    expectNotFound(await get(`/${id}/checks`));
  });

  test.each(['0', '1441', '-5', 'abc', '1.5', ''])('limit=%s is a validation error', async (limit) => {
    const res = await get(`/${monitorA.id}/checks?limit=${limit}`);
    expectValidationError(res, 'limit');
    expect(res.body.error.details[0].message).toBe('Limit must be a whole number from 1 to 1440');
  });

  test('limit sent twice is a validation error', async () => {
    expectValidationError(await get(`/${monitorA.id}/checks?limit=5&limit=6`), 'limit');
  });

  test.each(['yesterday', '2026-12-19', '2026-13-40T10:00:00Z', '2026-12-19T10:00:00'])(
    'since=%s is a validation error',
    async (since) => {
      expectValidationError(await get(`/${monitorA.id}/checks?since=${since}`), 'since');
    }
  );

  test('an unknown query parameter is rejected', async () => {
    const res = await get(`/${monitorA.id}/checks?sort=asc`);
    expectValidationError(res, 'sort');
    expect(res.body.error.details[0].message).toBe('Unknown field');
  });
});

describe('GET /monitors/:id/incidents', () => {
  test('returns the Incident objects, newest first by startedAt', async () => {
    await Incident.insertMany([incident(monitorA._id, 300), incident(monitorA._id, 100), incident(monitorA._id, 200)]);
    await Incident.create({ monitorId: monitorA._id, status: 'open', startedAt: new Date(T - 5 * MINUTE_MS), cause: 'TIMEOUT' });

    const res = await get(`/${monitorA.id}/incidents`);
    expect(res.status).toBe(200);
    expect(minutesAgoOf(res.body.incidents, 'startedAt')).toEqual([5, 100, 200, 300]);
    expect(res.body.incidents[0]).toMatchObject({
      monitorId: monitorA.id,
      status: 'open',
      resolvedAt: null,
      durationSeconds: null,
      resolution: null,
    });
    expect(res.body.incidents[1]).toMatchObject({ status: 'resolved', resolution: 'recovered' });
  });

  test('an empty list when the monitor has no incidents', async () => {
    const res = await get(`/${monitorA.id}/incidents`);
    expect(res.body).toEqual({ incidents: [] });
  });

  test('only the requested monitor\'s incidents', async () => {
    await Incident.insertMany([incident(monitorA._id, 10), incident(otherMonitorA._id, 20), incident(monitorB._id, 30)]);
    const res = await get(`/${monitorA.id}/incidents`);
    expect(res.body.incidents).toHaveLength(1);
    expect(res.body.incidents[0].monitorId).toBe(monitorA.id);
  });

  test('the default limit is 20, and limit is respected up to 100', async () => {
    await Incident.insertMany(Array.from({ length: 25 }, (_, i) => incident(monitorA._id, (i + 1) * 10)));
    expect((await get(`/${monitorA.id}/incidents`)).body.incidents).toHaveLength(20);
    expect((await get(`/${monitorA.id}/incidents?limit=2`)).body.incidents).toHaveLength(2);
    expect((await get(`/${monitorA.id}/incidents?limit=100`)).body.incidents).toHaveLength(25);
  });

  test("another user's monitor is 404", async () => {
    await Incident.insertMany([incident(monitorB._id, 10)]);
    expectNotFound(await get(`/${monitorB.id}/incidents`));
  });

  test.each(['6762a1f0c3b9a1e4d5f60001', 'not-an-id'])('%s is 404', async (id) => {
    expectNotFound(await get(`/${id}/incidents`));
  });

  test.each(['0', '101', 'abc', '2.5'])('limit=%s is a validation error', async (limit) => {
    const res = await get(`/${monitorA.id}/incidents?limit=${limit}`);
    expectValidationError(res, 'limit');
    expect(res.body.error.details[0].message).toBe('Limit must be a whole number from 1 to 100');
  });

  test('since is not accepted on incidents', async () => {
    const res = await get(`/${monitorA.id}/incidents?since=2026-12-19T10:00:00Z`);
    expectValidationError(res, 'since');
    expect(res.body.error.details[0].message).toBe('Unknown field');
  });
});
