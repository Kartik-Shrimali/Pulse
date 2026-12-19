const mongoose = require('mongoose');
const { Monitor } = require('../src/models/Monitor');
const { Check, CHECK_ERRORS } = require('../src/models/Check');
const { Incident } = require('../src/models/Incident');

// The three models from task 3.1 match DATA_MODEL.md 3.2 to 3.4: defaults,
// rules, toJSON output and the indexes MongoDB actually builds.

const userId = new mongoose.Types.ObjectId();
const monitorId = new mongoose.Types.ObjectId();

function newMonitor(fields = {}) {
  return new Monitor({ userId, name: 'Portfolio API', url: 'https://api.example.com/health', ...fields });
}

function newCheck(fields = {}) {
  return new Check({ monitorId, result: 'up', checkedAt: new Date(), ...fields });
}

function newIncident(fields = {}) {
  return new Incident({
    monitorId,
    status: 'open',
    startedAt: new Date(),
    cause: 'TIMEOUT',
    ...fields,
  });
}

// Resolves if valid, otherwise returns the paths Mongoose rejected.
async function invalidPaths(doc) {
  try {
    await doc.validate();
    return [];
  } catch (err) {
    return Object.keys(err.errors);
  }
}

// Index list as stored in MongoDB, without the default _id index.
async function indexesOf(Model) {
  await Model.init();
  const indexes = await Model.collection.indexes();
  return indexes.filter((index) => index.name !== '_id_');
}

beforeAll(async () => {
  await Promise.all([Monitor.init(), Check.init(), Incident.init()]);
});

beforeEach(async () => {
  await Promise.all([Monitor.deleteMany({}), Check.deleteMany({}), Incident.deleteMany({})]);
});

describe('Monitor model', () => {
  test('fills in every default from DATA_MODEL.md 3.2', async () => {
    const before = Date.now();
    const monitor = newMonitor();
    expect(await invalidPaths(monitor)).toEqual([]);

    expect(monitor.intervalMinutes).toBe(5);
    expect(monitor.timeoutSeconds).toBe(10);
    expect(monitor.expectedStatusCode).toBeNull();
    expect(monitor.isPaused).toBe(false);
    expect(monitor.status).toBe('pending');
    expect(monitor.consecutiveFailures).toBe(0);
    expect(monitor.lastCheckedAt).toBeNull();
    expect(monitor.lastResponseTimeMs).toBeNull();
    expect(monitor.nextCheckAt).toBeInstanceOf(Date);
    expect(monitor.nextCheckAt.getTime()).toBeGreaterThanOrEqual(before);
  });

  test('requires userId, name and url', async () => {
    const paths = await invalidPaths(new Monitor({}));
    expect(paths.sort()).toEqual(['name', 'url', 'userId']);
  });

  test('trims the name and limits it to 1 to 50 characters', async () => {
    const monitor = newMonitor({ name: '  API  ' });
    expect(monitor.name).toBe('API');
    expect(await invalidPaths(newMonitor({ name: '   ' }))).toEqual(['name']);
    expect(await invalidPaths(newMonitor({ name: 'a'.repeat(50) }))).toEqual([]);
    expect(await invalidPaths(newMonitor({ name: 'a'.repeat(51) }))).toEqual(['name']);
  });

  test('accepts http and https URLs up to 2048 characters', async () => {
    expect(await invalidPaths(newMonitor({ url: 'http://example.com' }))).toEqual([]);
    const longest = `https://example.com/${'a'.repeat(2048 - 20)}`;
    expect(longest).toHaveLength(2048);
    expect(await invalidPaths(newMonitor({ url: longest }))).toEqual([]);
    expect(await invalidPaths(newMonitor({ url: `${longest}a` }))).toEqual(['url']);
  });

  test.each(['ftp://example.com', 'not a url', 'javascript:alert(1)'])(
    'rejects the url %s',
    async (url) => {
      expect(await invalidPaths(newMonitor({ url }))).toEqual(['url']);
    }
  );

  test('intervalMinutes must be 1, 5 or 10', async () => {
    for (const intervalMinutes of [1, 5, 10]) {
      expect(await invalidPaths(newMonitor({ intervalMinutes }))).toEqual([]);
    }
    for (const intervalMinutes of [0, 2, 15, 1.5]) {
      expect(await invalidPaths(newMonitor({ intervalMinutes }))).toEqual(['intervalMinutes']);
    }
  });

  test('timeoutSeconds must be a whole number from 1 to 30', async () => {
    for (const timeoutSeconds of [1, 30]) {
      expect(await invalidPaths(newMonitor({ timeoutSeconds }))).toEqual([]);
    }
    for (const timeoutSeconds of [0, 31, 2.5]) {
      expect(await invalidPaths(newMonitor({ timeoutSeconds }))).toEqual(['timeoutSeconds']);
    }
  });

  test('expectedStatusCode must be null or a whole number from 100 to 599', async () => {
    for (const expectedStatusCode of [null, 100, 200, 599]) {
      expect(await invalidPaths(newMonitor({ expectedStatusCode }))).toEqual([]);
    }
    for (const expectedStatusCode of [99, 600, 200.5]) {
      expect(await invalidPaths(newMonitor({ expectedStatusCode }))).toEqual(['expectedStatusCode']);
    }
  });

  test('status must be pending, up or down', async () => {
    expect(await invalidPaths(newMonitor({ status: 'up' }))).toEqual([]);
    expect(await invalidPaths(newMonitor({ status: 'paused' }))).toEqual(['status']);
  });

  test('toJSON gives id and leaves out _id, __v and userId', async () => {
    const monitor = await newMonitor().save();
    const json = monitor.toJSON();

    expect(json.id).toBe(monitor._id.toString());
    expect(json).not.toHaveProperty('_id');
    expect(json).not.toHaveProperty('__v');
    expect(json).not.toHaveProperty('userId');
    expect(Object.keys(json).sort()).toEqual(
      [
        'id',
        'name',
        'url',
        'intervalMinutes',
        'timeoutSeconds',
        'expectedStatusCode',
        'isPaused',
        'status',
        'consecutiveFailures',
        'lastCheckedAt',
        'lastResponseTimeMs',
        'nextCheckAt',
        'createdAt',
        'updatedAt',
      ].sort()
    );
    // The owner is still stored, only hidden from responses.
    expect((await Monitor.findById(monitor._id)).userId.toString()).toBe(userId.toString());
  });

  test('MongoDB has the dashboard and checker indexes', async () => {
    const indexes = await indexesOf(Monitor);
    expect(indexes.map((index) => index.key)).toEqual(
      expect.arrayContaining([
        { userId: 1, createdAt: -1 },
        { isPaused: 1, nextCheckAt: 1 },
      ])
    );
    expect(indexes).toHaveLength(2);
  });
});

describe('Check model', () => {
  test('a successful check needs no error, status code or response time', async () => {
    const check = newCheck();
    expect(await invalidPaths(check)).toEqual([]);
    expect(check.error).toBeNull();
    expect(check.statusCode).toBeNull();
    expect(check.responseTimeMs).toBeNull();
  });

  test('requires monitorId, result and checkedAt', async () => {
    const paths = await invalidPaths(new Check({}));
    expect(paths.sort()).toEqual(['checkedAt', 'monitorId', 'result']);
  });

  test('result must be up or down', async () => {
    expect(await invalidPaths(newCheck({ result: 'down', error: 'TIMEOUT' }))).toEqual([]);
    expect(await invalidPaths(newCheck({ result: 'pending' }))).toEqual(['result']);
  });

  test('error must be null or one of the 7 codes in DATA_MODEL.md 3.3', async () => {
    expect(CHECK_ERRORS).toEqual([
      'TIMEOUT',
      'DNS_FAILURE',
      'CONNECTION_REFUSED',
      'TLS_ERROR',
      'UNEXPECTED_STATUS',
      'UNSAFE_URL',
      'UNKNOWN_ERROR',
    ]);
    for (const error of CHECK_ERRORS) {
      expect(await invalidPaths(newCheck({ result: 'down', error }))).toEqual([]);
    }
    expect(await invalidPaths(newCheck({ result: 'down', error: 'ECONNRESET' }))).toEqual(['error']);
  });

  test('has no createdAt or updatedAt', async () => {
    const check = await newCheck().save();
    expect(check.createdAt).toBeUndefined();
    expect(check.updatedAt).toBeUndefined();
  });

  test('toJSON matches the API.md 2.4 Check object', async () => {
    const check = await newCheck({ statusCode: 200, responseTimeMs: 182 }).save();
    const json = check.toJSON();
    expect(json).toEqual({
      id: check._id.toString(),
      monitorId: monitorId.toString(),
      result: 'up',
      statusCode: 200,
      responseTimeMs: 182,
      error: null,
      checkedAt: check.checkedAt,
    });
  });

  test('MongoDB has the compound index and the 7 day TTL index', async () => {
    const indexes = await indexesOf(Check);
    expect(indexes).toHaveLength(2);

    const compound = indexes.find((index) => index.key.monitorId === 1);
    expect(compound.key).toEqual({ monitorId: 1, checkedAt: -1 });
    expect(compound.expireAfterSeconds).toBeUndefined();

    const ttl = indexes.find((index) => index.expireAfterSeconds !== undefined);
    expect(ttl.key).toEqual({ checkedAt: 1 });
    expect(ttl.expireAfterSeconds).toBe(604800);
  });
});

describe('Incident model', () => {
  test('an open incident has resolvedAt, durationSeconds and resolution null', async () => {
    const incident = newIncident();
    expect(await invalidPaths(incident)).toEqual([]);
    expect(incident.resolvedAt).toBeNull();
    expect(incident.durationSeconds).toBeNull();
    expect(incident.resolution).toBeNull();
  });

  test('requires monitorId, status, startedAt and cause', async () => {
    const paths = await invalidPaths(new Incident({}));
    expect(paths.sort()).toEqual(['cause', 'monitorId', 'startedAt', 'status']);
  });

  test('status must be open or resolved', async () => {
    expect(await invalidPaths(newIncident({ status: 'closed' }))).toEqual(['status']);
  });

  test('cause must be one of the check error codes', async () => {
    for (const cause of CHECK_ERRORS) {
      expect(await invalidPaths(newIncident({ cause }))).toEqual([]);
    }
    expect(await invalidPaths(newIncident({ cause: 'BROKEN' }))).toEqual(['cause']);
  });

  test('resolution must be null, recovered, paused or url_changed', async () => {
    for (const resolution of [null, 'recovered', 'paused', 'url_changed']) {
      expect(await invalidPaths(newIncident({ status: 'resolved', resolution }))).toEqual([]);
    }
    expect(await invalidPaths(newIncident({ status: 'resolved', resolution: 'deleted' }))).toEqual([
      'resolution',
    ]);
  });

  test('toJSON matches the API.md 2.5 Incident object', async () => {
    const startedAt = new Date('2026-12-19T10:20:00.000Z');
    const resolvedAt = new Date('2026-12-19T10:32:00.000Z');
    const incident = await newIncident({
      status: 'resolved',
      startedAt,
      resolvedAt,
      durationSeconds: 720,
      resolution: 'recovered',
    }).save();

    expect(incident.toJSON()).toEqual({
      id: incident._id.toString(),
      monitorId: monitorId.toString(),
      status: 'resolved',
      startedAt,
      resolvedAt,
      durationSeconds: 720,
      cause: 'TIMEOUT',
      resolution: 'recovered',
      createdAt: incident.createdAt,
      updatedAt: incident.updatedAt,
    });
  });

  test('MongoDB has the list index and the partial unique index on open incidents', async () => {
    const indexes = await indexesOf(Incident);
    expect(indexes).toHaveLength(2);

    const list = indexes.find((index) => index.key.startedAt !== undefined);
    expect(list.key).toEqual({ monitorId: 1, startedAt: -1 });
    expect(list.unique).toBeUndefined();

    const openOnly = indexes.find((index) => index.partialFilterExpression !== undefined);
    expect(openOnly.key).toEqual({ monitorId: 1 });
    expect(openOnly.unique).toBe(true);
    expect(openOnly.partialFilterExpression).toEqual({ status: 'open' });
  });

  test('MongoDB refuses a second open incident for the same monitor', async () => {
    await newIncident().save();
    await expect(newIncident().save()).rejects.toMatchObject({ code: 11000 });
    expect(await Incident.countDocuments({ monitorId, status: 'open' })).toBe(1);
  });

  test('allows many resolved incidents, and an open one alongside them', async () => {
    const resolved = { status: 'resolved', resolvedAt: new Date(), durationSeconds: 60, resolution: 'recovered' };
    await newIncident(resolved).save();
    await newIncident(resolved).save();
    await newIncident().save();
    expect(await Incident.countDocuments({ monitorId })).toBe(3);
  });

  test('allows one open incident per monitor for different monitors', async () => {
    await newIncident().save();
    await newIncident({ monitorId: new mongoose.Types.ObjectId() }).save();
    expect(await Incident.countDocuments({ status: 'open' })).toBe(2);
  });

  test('a resolved incident can be reopened only if no other incident is open', async () => {
    const old = await newIncident({ status: 'resolved', resolution: 'recovered' }).save();
    await newIncident().save();
    old.status = 'open';
    await expect(old.save()).rejects.toMatchObject({ code: 11000 });
  });
});
