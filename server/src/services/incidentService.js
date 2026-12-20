const { Incident } = require('../models/Incident');

// Closes the monitor's open incident, if there is one. Used when the URL
// changes (url_changed), when the monitor is paused (paused), and later by the
// checker (recovered). Returns the resolved incident or null.
async function resolveOpenIncident(monitorId, resolution, resolvedAt = new Date()) {
  const incident = await Incident.findOne({ monitorId, status: 'open' });
  if (!incident) return null;

  incident.status = 'resolved';
  incident.resolvedAt = resolvedAt;
  // Never negative, even if the clocks of two writes disagree slightly.
  incident.durationSeconds = Math.max(
    0,
    Math.round((resolvedAt.getTime() - incident.startedAt.getTime()) / 1000)
  );
  incident.resolution = resolution;
  return incident.save();
}

const DUPLICATE_KEY = 11000;

// Opens an incident for the monitor (used by the checker, task 4.2). The
// partial unique index allows only one open incident per monitor, so if one is
// already open MongoDB refuses the insert; that means "already open", not a
// failure, and null is returned.
async function openIncident(monitorId, startedAt, cause) {
  try {
    return await Incident.create({ monitorId, status: 'open', startedAt, cause });
  } catch (err) {
    if (err.code === DUPLICATE_KEY) return null;
    throw err;
  }
}

// At most one can be open, thanks to the partial unique index.
function findOpenIncident(monitorId) {
  return Incident.findOne({ monitorId, status: 'open' });
}

// Newest first, on the { monitorId, startedAt } index (API.md 3.5). Ownership
// is checked by the caller (monitorService) before this runs.
function listIncidents(monitorId, { limit }) {
  return Incident.find({ monitorId }).sort({ startedAt: -1 }).limit(limit);
}

module.exports = { resolveOpenIncident, openIncident, findOpenIncident, listIncidents };
