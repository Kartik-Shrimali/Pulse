const cron = require('node-cron');
const { Monitor } = require('../models/Monitor');
const { runCheck } = require('./runCheck');

// Every 30 seconds, finds the monitors that are due and checks them
// (ARCHITECTURE.md 5.1). The schedule itself lives in each monitor's
// nextCheckAt, so a restart loses nothing and one loop serves every interval.

const TICK_EVERY_30_SECONDS = '*/30 * * * * *';
const MAX_PARALLEL_CHECKS = 10;

// Set while a tick is running, so a slow tick is never overlapped by the next
// one (two ticks could otherwise check the same due monitor twice).
let isTickRunning = false;

function findDueMonitors(now = new Date()) {
  // Served by the { isPaused: 1, nextCheckAt: 1 } index.
  return Monitor.find({ isPaused: false, nextCheckAt: { $lte: now } });
}

// Runs task(item) for every item with at most `limit` running at once, and
// returns one allSettled-style result per item, in order. A pool of workers
// rather than fixed batches: a slow URL only holds up its own slot, not the
// other nine checks of its batch.
async function runWithLimit(items, limit, task) {
  const results = new Array(items.length);
  let nextIndex = 0;

  async function worker() {
    while (nextIndex < items.length) {
      const index = nextIndex;
      nextIndex += 1;
      // allSettled turns a rejection into a result, so one failed check never
      // stops this worker or the others.
      [results[index]] = await Promise.allSettled([task(items[index])]);
    }
  }

  const workerCount = Math.min(limit, items.length);
  await Promise.all(Array.from({ length: workerCount }, worker));
  return results;
}

function countResults(results) {
  const counts = { due: results.length, saved: 0, discarded: 0, failed: 0 };
  for (const result of results) {
    if (result.status === 'rejected') counts.failed += 1;
    else if (result.value === null) counts.discarded += 1;
    else counts.saved += 1;
  }
  return counts;
}

// One tick. Returns the counts, or null if it was skipped or could not run.
// Never throws, so a database hiccup only costs one tick.
async function runTick() {
  if (isTickRunning) {
    console.log('[checker] previous tick still running, skipping this one');
    return null;
  }
  isTickRunning = true;
  try {
    const monitors = await findDueMonitors();
    // runCheck already logs its own database errors, so failures are only
    // counted here.
    const results = await runWithLimit(monitors, MAX_PARALLEL_CHECKS, (monitor) =>
      runCheck(monitor)
    );
    const counts = countResults(results);
    console.log(
      `[checker] tick: ${counts.due} due, ${counts.saved} saved, ` +
        `${counts.discarded} discarded, ${counts.failed} failed`
    );
    return counts;
  } catch (err) {
    console.error(`[checker] tick failed: ${err.message}`);
    return null;
  } finally {
    isTickRunning = false;
  }
}

// Called from server.js only when CHECKER_ENABLED is true. Returns the cron
// task so it can be stopped.
function startScheduler() {
  const task = cron.schedule(TICK_EVERY_30_SECONDS, runTick);
  console.log('[checker] started, ticking every 30 seconds');
  return task;
}

module.exports = { startScheduler, runTick, runWithLimit, MAX_PARALLEL_CHECKS };
