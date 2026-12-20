const mongoose = require('mongoose');
const { Monitor } = require('../src/models/Monitor');

// The scheduler (task 4.3): which monitors a tick picks up, that one failed
// check does not stop the others, overlap protection and the 10 check limit.
// runCheck is replaced with a fake, so no request is ever sent; the real runner
// is tested in runCheck.test.js. startScheduler is never called here, because
// its cron timer would keep Jest running.
jest.mock('../src/checker/runCheck', () => ({ runCheck: jest.fn() }));
const { runCheck } = require('../src/checker/runCheck');
const { runTick, runWithLimit, MAX_PARALLEL_CHECKS } = require('../src/checker/scheduler');

const MINUTE_MS = 60 * 1000;
const userId = new mongoose.Types.ObjectId();

function createMonitor(fields = {}) {
  return Monitor.create({ userId, name: 'Test', url: 'https://api.example.com', ...fields });
}

// A promise plus the function that settles it, so a test decides when a fake
// check finishes.
function deferred() {
  let resolve;
  const promise = new Promise((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

beforeEach(async () => {
  await Monitor.deleteMany({});
  runCheck.mockReset();
  // Tick lines are intentional server logs; keep them out of the test output.
  jest.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('runTick', () => {
  test('checks only monitors that are due and not paused', async () => {
    const dueNow = await createMonitor({ name: 'due now', nextCheckAt: new Date() });
    const overdue = await createMonitor({
      name: 'overdue',
      nextCheckAt: new Date(Date.now() - 10 * MINUTE_MS),
    });
    await createMonitor({ name: 'later', nextCheckAt: new Date(Date.now() + MINUTE_MS) });
    await createMonitor({ name: 'paused', isPaused: true, nextCheckAt: new Date(0) });
    runCheck.mockResolvedValue({});

    const counts = await runTick();

    const checkedIds = runCheck.mock.calls.map(([monitor]) => String(monitor._id)).sort();
    expect(checkedIds).toEqual([String(dueNow._id), String(overdue._id)].sort());
    expect(counts).toEqual({ due: 2, saved: 2, discarded: 0, failed: 0 });
  });

  test('calls runCheck with the URL safety check on', async () => {
    await createMonitor();
    runCheck.mockResolvedValue({});

    await runTick();

    expect(runCheck).toHaveBeenCalledTimes(1);
    // Only the monitor is passed, so skipUrlSafety keeps its default (false).
    expect(runCheck.mock.calls[0]).toHaveLength(1);
  });

  test('a failed check does not stop the others and is counted', async () => {
    await createMonitor({ name: 'a' });
    await createMonitor({ name: 'b' });
    await createMonitor({ name: 'c' });
    runCheck
      .mockRejectedValueOnce(new Error('database went away'))
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({});

    const counts = await runTick();

    expect(runCheck).toHaveBeenCalledTimes(3);
    expect(counts).toEqual({ due: 3, saved: 1, discarded: 1, failed: 1 });
  });

  test('logs one line per tick, even with nothing due', async () => {
    const counts = await runTick();

    expect(counts).toEqual({ due: 0, saved: 0, discarded: 0, failed: 0 });
    expect(console.log).toHaveBeenCalledWith(
      '[checker] tick: 0 due, 0 saved, 0 discarded, 0 failed'
    );
  });

  test('skips a tick while the previous one is still running', async () => {
    await createMonitor();
    const slowCheck = deferred();
    runCheck.mockReturnValueOnce(slowCheck.promise);

    const firstTick = runTick();
    // Wait until the first tick has reached runCheck.
    while (runCheck.mock.calls.length === 0) {
      await new Promise((res) => setTimeout(res, 5));
    }

    const secondTick = await runTick();
    expect(secondTick).toBeNull();
    expect(runCheck).toHaveBeenCalledTimes(1);
    expect(console.log).toHaveBeenCalledWith(
      '[checker] previous tick still running, skipping this one'
    );

    slowCheck.resolve({});
    expect(await firstTick).toEqual({ due: 1, saved: 1, discarded: 0, failed: 0 });

    // Once the first tick has finished, the next one runs normally.
    runCheck.mockResolvedValue({});
    expect(await runTick()).not.toBeNull();
  });

  test('a database error while finding monitors is logged and the next tick still runs', async () => {
    const errorLog = jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.spyOn(Monitor, 'find').mockImplementationOnce(() => {
      throw new Error('connection lost');
    });

    expect(await runTick()).toBeNull();
    expect(errorLog).toHaveBeenCalledWith('[checker] tick failed: connection lost');

    // The flag was cleared, so the scheduler is not stuck.
    expect(await runTick()).toEqual({ due: 0, saved: 0, discarded: 0, failed: 0 });
  });
});

describe('runWithLimit', () => {
  test('the limit is 10', () => {
    expect(MAX_PARALLEL_CHECKS).toBe(10);
  });

  test('never runs more than the limit at once, and runs every item', async () => {
    let running = 0;
    let mostAtOnce = 0;
    const items = Array.from({ length: 15 }, (_, i) => i);

    const results = await runWithLimit(items, 10, async (item) => {
      running += 1;
      mostAtOnce = Math.max(mostAtOnce, running);
      await new Promise((res) => setTimeout(res, 10));
      running -= 1;
      return item * 2;
    });

    expect(mostAtOnce).toBe(10);
    expect(results.map((r) => r.value)).toEqual(items.map((i) => i * 2));
  });

  test('a slow item only holds up its own slot', async () => {
    const order = [];
    const items = ['slow', 'fast1', 'fast2', 'fast3'];

    await runWithLimit(items, 2, async (item) => {
      await new Promise((res) => setTimeout(res, item === 'slow' ? 80 : 5));
      order.push(item);
    });

    // The three fast items all finish on the second slot before the slow one.
    expect(order).toEqual(['fast1', 'fast2', 'fast3', 'slow']);
  });

  test('returns allSettled-style results in item order, rejections included', async () => {
    const results = await runWithLimit([1, 2, 3], 10, async (item) => {
      if (item === 2) throw new Error('boom');
      return item;
    });

    expect(results[0]).toEqual({ status: 'fulfilled', value: 1 });
    expect(results[1].status).toBe('rejected');
    expect(results[1].reason.message).toBe('boom');
    expect(results[2]).toEqual({ status: 'fulfilled', value: 3 });
  });

  test('handles an empty list', async () => {
    expect(await runWithLimit([], 10, jest.fn())).toEqual([]);
  });
});
