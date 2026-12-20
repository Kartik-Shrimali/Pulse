const { Check } = require('../models/Check');

// Uptime and response time stats (DATA_MODEL.md 5). They are calculated from
// the checks every time they are asked for, never stored, so they can never
// disagree with the real check data.

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

function roundTo(value, decimals) {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

// The formula on its own, with no database, so it can be unit tested.
// Zero checks means "no data yet", not 0% uptime, so both values are null
// (API.md 2.3). avgResponseTimeMs is null when no check in the window
// succeeded, because only successful checks have a response time to average.
function computeStats({ total = 0, up = 0, avgResponseTimeMs = null } = {}) {
  if (total === 0) {
    return { uptimePercent: null, avgResponseTimeMs: null, totalChecks: 0 };
  }
  return {
    uptimePercent: roundTo((up / total) * 100, 2),
    avgResponseTimeMs: avgResponseTimeMs === null ? null : Math.round(avgResponseTimeMs),
    totalChecks: total,
  };
}

// monitorId must be an ObjectId: aggregate() does not cast like find() does.
async function getStats(monitorId, since) {
  const [counts] = await Check.aggregate([
    { $match: { monitorId, checkedAt: { $gte: since } } },
    {
      $group: {
        _id: null,
        total: { $sum: 1 },
        up: { $sum: { $cond: [{ $eq: ['$result', 'up'] }, 1, 0] } },
        // $avg skips nulls, which is how failed checks are left out.
        avgResponseTimeMs: {
          $avg: { $cond: [{ $eq: ['$result', 'up'] }, '$responseTimeMs', null] },
        },
      },
    },
  ]);
  // No checks in the window means $group produces no document at all.
  return computeStats(counts);
}

function getStats24h(monitorId, now = new Date()) {
  return getStats(monitorId, new Date(now.getTime() - DAY_MS));
}

function getStats7d(monitorId, now = new Date()) {
  return getStats(monitorId, new Date(now.getTime() - 7 * DAY_MS));
}

module.exports = { computeStats, getStats, getStats24h, getStats7d };
