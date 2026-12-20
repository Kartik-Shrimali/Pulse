const mongoose = require('mongoose');
const { Monitor } = require('../models/Monitor');
const { Check } = require('../models/Check');
const { Incident } = require('../models/Incident');
const { ApiError } = require('../utils/ApiError');
const { assertSafeUrl } = require('../utils/urlSafety');
const { resolveOpenIncident, findOpenIncident, listIncidents } = require('./incidentService');
const { getStats24h, getStats7d } = require('./statsService');
const { listChecks } = require('./checkService');

// Business rules for monitors (DATA_MODEL.md 3.2, API.md 3.3). Every query
// includes the owner's id, so one user can never read or change another
// user's monitor.

const MONITOR_LIMIT = 10;
const MINUTE_MS = 60 * 1000;

function notFound() {
  // The same 404 for "does not exist", "belongs to someone else" and "not a
  // valid id", so the API never reveals that another user's monitor exists.
  return new ApiError(404, 'NOT_FOUND', 'Monitor not found');
}

// A hostname that does not resolve yet is accepted (decided by Kartik, see
// API.md 3.3): its first check records DNS_FAILURE, and the checker repeats
// the safety check before every check. Only DNS lookup errors are let through;
// UNSAFE_URL stays a 400 and anything else is a real bug.
async function ensureUrlIsSafe(url) {
  try {
    await assertSafeUrl(url);
  } catch (err) {
    if (err.syscall === 'getaddrinfo') return;
    throw err;
  }
}

async function findOwnedMonitor(userId, monitorId) {
  if (!mongoose.isValidObjectId(monitorId)) throw notFound();
  const monitor = await Monitor.findOne({ _id: monitorId, userId });
  if (!monitor) throw notFound();
  return monitor;
}

function listMonitors(userId) {
  return Monitor.find({ userId }).sort({ createdAt: -1 });
}

// One small aggregation per monitor, run in parallel. A user has at most 10
// monitors and each uses the { monitorId, checkedAt } index, so this stays
// cheap. Returns plain objects because stats24h is not a Monitor field.
async function listMonitorsWithStats(userId) {
  const monitors = await listMonitors(userId);
  const now = new Date();
  const stats = await Promise.all(monitors.map((monitor) => getStats24h(monitor._id, now)));
  return monitors.map((monitor, i) => ({ ...monitor.toJSON(), stats24h: stats[i] }));
}

// Ownership first, so another user's monitor is a 404 before any stats are
// calculated. One `now` for both windows keeps them consistent.
async function getMonitorDetail(userId, monitorId) {
  const monitor = await findOwnedMonitor(userId, monitorId);
  const now = new Date();
  const [last24h, last7d, openIncident] = await Promise.all([
    getStats24h(monitor._id, now),
    getStats7d(monitor._id, now),
    findOpenIncident(monitor._id),
  ]);
  return { monitor, stats: { last24h, last7d }, openIncident };
}

// The ownership check lives here rather than in checkService and
// incidentService, because incidentService is already required by this file;
// requiring this file back from there would be a circular import.
async function listMonitorChecks(userId, monitorId, query) {
  const monitor = await findOwnedMonitor(userId, monitorId);
  return listChecks(monitor._id, query);
}

async function listMonitorIncidents(userId, monitorId, query) {
  const monitor = await findOwnedMonitor(userId, monitorId);
  return listIncidents(monitor._id, query);
}

async function createMonitor(userId, fields) {
  // Checked before the URL so a user at the limit gets the real reason, and
  // no DNS lookup is wasted. Two creates at the very same moment could both
  // pass (see PROGRESS.md known issues).
  const count = await Monitor.countDocuments({ userId });
  if (count >= MONITOR_LIMIT) {
    throw new ApiError(
      409,
      'MONITOR_LIMIT_REACHED',
      `You can have at most ${MONITOR_LIMIT} monitors`
    );
  }

  await ensureUrlIsSafe(fields.url);
  // status "pending" and nextCheckAt "now" come from the model defaults.
  return Monitor.create({ ...fields, userId });
}

// Only fields whose value really changes count as "new", so resending the
// current URL does not reset the monitor or close its incident.
async function updateMonitor(userId, monitorId, changes) {
  const monitor = await findOwnedMonitor(userId, monitorId);
  const urlChanged = changes.url !== undefined && changes.url !== monitor.url;
  const intervalChanged =
    changes.intervalMinutes !== undefined && changes.intervalMinutes !== monitor.intervalMinutes;

  if (urlChanged) await ensureUrlIsSafe(changes.url);

  const now = new Date();
  monitor.set(changes);

  if (intervalChanged) {
    monitor.nextCheckAt = new Date(now.getTime() + changes.intervalMinutes * MINUTE_MS);
  }
  // Applied after the interval rule on purpose: when both change, the new URL
  // has no results yet, so it is checked straight away (decided by Kartik).
  if (urlChanged) {
    monitor.status = 'pending';
    monitor.consecutiveFailures = 0;
    monitor.nextCheckAt = now;
  }

  await monitor.save();
  // The old incident described the old URL, so it must not stay open.
  if (urlChanged) await resolveOpenIncident(monitor._id, 'url_changed', now);
  return monitor;
}

// Calling pause on a paused monitor changes nothing (API.md 3.3), so a double
// click or a retried request is harmless.
async function pauseMonitor(userId, monitorId) {
  const monitor = await findOwnedMonitor(userId, monitorId);
  if (monitor.isPaused) return monitor;

  const now = new Date();
  monitor.isPaused = true;
  await monitor.save();
  // Closed at the pause time so the incident's duration never includes time
  // when nobody was checking the monitor (DATA_MODEL.md 3.4).
  await resolveOpenIncident(monitor._id, 'paused', now);
  return monitor;
}

// Old results say nothing about the service now, so the monitor starts again
// as pending and is checked straight away (DATA_MODEL.md 3.2).
async function resumeMonitor(userId, monitorId) {
  const monitor = await findOwnedMonitor(userId, monitorId);
  if (!monitor.isPaused) return monitor;

  monitor.isPaused = false;
  monitor.status = 'pending';
  monitor.consecutiveFailures = 0;
  monitor.nextCheckAt = new Date();
  return monitor.save();
}

// Monitor first, then its data: if the server stopped in between, only
// orphaned checks (removed by the TTL index) and incidents would remain, never
// a monitor with missing history (DATA_MODEL.md 7).
async function deleteMonitor(userId, monitorId) {
  if (!mongoose.isValidObjectId(monitorId)) throw notFound();
  const monitor = await Monitor.findOneAndDelete({ _id: monitorId, userId });
  if (!monitor) throw notFound();

  await Check.deleteMany({ monitorId: monitor._id });
  await Incident.deleteMany({ monitorId: monitor._id });
}

module.exports = {
  MONITOR_LIMIT,
  listMonitors,
  listMonitorsWithStats,
  createMonitor,
  getMonitorDetail,
  listMonitorChecks,
  listMonitorIncidents,
  updateMonitor,
  pauseMonitor,
  resumeMonitor,
  deleteMonitor,
};
