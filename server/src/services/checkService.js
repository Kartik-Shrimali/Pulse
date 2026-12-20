const { Check } = require('../models/Check');

// Reading a monitor's checks (API.md 3.4). Ownership is checked by the caller
// (monitorService) before this runs, so this only sees an owned monitor's id.

// Newest first, on the { monitorId, checkedAt } index. `since` is inclusive.
function listChecks(monitorId, { limit, since }) {
  const filter = { monitorId };
  if (since) filter.checkedAt = { $gte: since };
  return Check.find(filter).sort({ checkedAt: -1 }).limit(limit);
}

module.exports = { listChecks };
