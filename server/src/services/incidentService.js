const { Incident } = require('../models/Incident');

// Closes the monitor's open incident, if there is one. Used when the URL
// changes (url_changed), and later by pause (paused, task 3.4) and the checker
// (recovered, task 4.2). Returns the resolved incident or null.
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

module.exports = { resolveOpenIncident };
