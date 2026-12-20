const mongoose = require('mongoose');
const { Check } = require('../src/models/Check');
const {
  computeStats,
  getStats,
  getStats24h,
  getStats7d,
} = require('../src/services/statsService');

// services/statsService.js (task 5.1): the pure uptime formula, and the
// DATA_MODEL.md 5 aggregation run against real (in-memory) checks.

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

describe('computeStats (pure formula)', () => {
  test('zero checks gives null uptime and average, and 0 checks', () => {
    expect(computeStats({ total: 0, up: 0, avgResponseTimeMs: null })).toEqual({
      uptimePercent: null,
      avgResponseTimeMs: null,
      totalChecks: 0,
    });
  });

  test('no input at all (no aggregation result) is the same as zero checks', () => {
    expect(computeStats(undefined)).toEqual({
      uptimePercent: null,
      avgResponseTimeMs: null,
      totalChecks: 0,
    });
  });

  test('every check up is 100%', () => {
    expect(computeStats({ total: 4, up: 4, avgResponseTimeMs: 150 })).toEqual({
      uptimePercent: 100,
      avgResponseTimeMs: 150,
      totalChecks: 4,
    });
  });

  test('every check down is 0% with no average response time', () => {
    expect(computeStats({ total: 3, up: 0, avgResponseTimeMs: null })).toEqual({
      uptimePercent: 0,
      avgResponseTimeMs: null,
      totalChecks: 3,
    });
  });

  test('uptime is rounded to 2 decimals', () => {
    expect(computeStats({ total: 3, up: 2, avgResponseTimeMs: 100 }).uptimePercent).toBe(66.67);
    expect(computeStats({ total: 288, up: 286, avgResponseTimeMs: 100 }).uptimePercent).toBe(99.31);
  });

  test('average response time is rounded to a whole number', () => {
    expect(computeStats({ total: 2, up: 2, avgResponseTimeMs: 175.5 }).avgResponseTimeMs).toBe(176);
    expect(computeStats({ total: 2, up: 2, avgResponseTimeMs: 175.4 }).avgResponseTimeMs).toBe(175);
  });
});

describe('getStats (aggregation)', () => {
  const monitorId = new mongoose.Types.ObjectId();
  const otherMonitorId = new mongoose.Types.ObjectId();

  function check(fields) {
    return { monitorId, statusCode: 200, error: null, ...fields };
  }

  function up(msAgo, responseTimeMs) {
    return check({ result: 'up', responseTimeMs, checkedAt: new Date(Date.now() - msAgo) });
  }

  function down(msAgo) {
    return check({
      result: 'down',
      statusCode: null,
      responseTimeMs: null,
      error: 'TIMEOUT',
      checkedAt: new Date(Date.now() - msAgo),
    });
  }

  beforeEach(async () => {
    await Check.deleteMany({});
  });

  test('a monitor with no checks gives the empty stats', async () => {
    expect(await getStats24h(monitorId)).toEqual({
      uptimePercent: null,
      avgResponseTimeMs: null,
      totalChecks: 0,
    });
  });

  test('counts only this monitor and only checks inside the window', async () => {
    await Check.insertMany([
      up(10 * MINUTE_MS, 100),
      up(2 * HOUR_MS, 200),
      down(5 * HOUR_MS),
      // Outside the 24 h window by an hour.
      up(25 * HOUR_MS, 900),
      // Another monitor's checks must never count.
      { ...up(MINUTE_MS, 5000), monitorId: otherMonitorId },
      { ...down(MINUTE_MS), monitorId: otherMonitorId },
    ]);

    expect(await getStats24h(monitorId)).toEqual({
      uptimePercent: 66.67,
      avgResponseTimeMs: 150,
      totalChecks: 3,
    });
  });

  test('failed checks are left out of the average', async () => {
    // A down check with a response time (for example an unexpected 500) still
    // must not count towards the average.
    await Check.insertMany([
      up(MINUTE_MS, 100),
      check({ result: 'down', statusCode: 500, responseTimeMs: 4000, error: 'UNEXPECTED_STATUS', checkedAt: new Date(Date.now() - 2 * MINUTE_MS) }),
    ]);

    const stats = await getStats24h(monitorId);
    expect(stats.avgResponseTimeMs).toBe(100);
    expect(stats.uptimePercent).toBe(50);
  });

  test('only failed checks gives 0% and a null average', async () => {
    await Check.insertMany([down(MINUTE_MS), down(2 * MINUTE_MS)]);
    expect(await getStats24h(monitorId)).toEqual({
      uptimePercent: 0,
      avgResponseTimeMs: null,
      totalChecks: 2,
    });
  });

  test('the 7 day window includes older checks the 24 h window leaves out', async () => {
    await Check.insertMany([up(HOUR_MS, 100), down(3 * DAY_MS), up(8 * DAY_MS, 100)]);

    const now = new Date();
    expect((await getStats24h(monitorId, now)).totalChecks).toBe(1);
    expect(await getStats7d(monitorId, now)).toEqual({
      uptimePercent: 50,
      avgResponseTimeMs: 100,
      totalChecks: 2,
    });
  });

  test('a check exactly at the start of the window is included', async () => {
    const since = new Date(Date.now() - HOUR_MS);
    await Check.insertMany([check({ result: 'up', responseTimeMs: 50, checkedAt: since })]);
    expect((await getStats(monitorId, since)).totalChecks).toBe(1);
  });

  test('matches a count done by hand with countDocuments', async () => {
    const checks = [];
    for (let i = 0; i < 40; i += 1) {
      // Every 7th check fails; times spread over the last 40 hours.
      checks.push(i % 7 === 0 ? down(i * HOUR_MS + MINUTE_MS) : up(i * HOUR_MS + MINUTE_MS, 100 + i));
    }
    await Check.insertMany(checks);

    const since = new Date(Date.now() - DAY_MS);
    const inWindow = { monitorId, checkedAt: { $gte: since } };
    const total = await Check.countDocuments(inWindow);
    const upCount = await Check.countDocuments({ ...inWindow, result: 'up' });
    const upChecks = await Check.find({ ...inWindow, result: 'up' });
    const avg = upChecks.reduce((sum, c) => sum + c.responseTimeMs, 0) / upChecks.length;

    expect(await getStats(monitorId, since)).toEqual({
      uptimePercent: Math.round((upCount / total) * 100 * 100) / 100,
      avgResponseTimeMs: Math.round(avg),
      totalChecks: total,
    });
    expect(total).toBe(24);
  });
});
