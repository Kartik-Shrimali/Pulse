const monitorService = require('../services/monitorService');
const { asyncHandler } = require('../utils/asyncHandler');

// Thin on purpose: read the request, call the service, send the response.
// req.body has already passed the Zod schema, and req.user comes from auth.
// res.json() runs the Monitor model's toJSON, which removes userId.
//
// Stats and the open incident are null until the stats service exists
// (task 5.1). The response shapes already match API.md 3.3.

const list = asyncHandler(async (req, res) => {
  const monitors = await monitorService.listMonitors(req.user.id);
  res.json({ monitors: monitors.map((monitor) => ({ ...monitor.toJSON(), stats24h: null })) });
});

const create = asyncHandler(async (req, res) => {
  const monitor = await monitorService.createMonitor(req.user.id, req.body);
  res.status(201).json({ monitor });
});

const getOne = asyncHandler(async (req, res) => {
  const monitor = await monitorService.getMonitor(req.user.id, req.params.id);
  res.json({ monitor, stats: null, openIncident: null });
});

const update = asyncHandler(async (req, res) => {
  const monitor = await monitorService.updateMonitor(req.user.id, req.params.id, req.body);
  res.json({ monitor });
});

// Pause and resume take no body (API.md 3.3 lists no validation error for
// them), so anything sent is ignored.
const pause = asyncHandler(async (req, res) => {
  const monitor = await monitorService.pauseMonitor(req.user.id, req.params.id);
  res.json({ monitor });
});

const resume = asyncHandler(async (req, res) => {
  const monitor = await monitorService.resumeMonitor(req.user.id, req.params.id);
  res.json({ monitor });
});

const remove = asyncHandler(async (req, res) => {
  await monitorService.deleteMonitor(req.user.id, req.params.id);
  res.status(204).end();
});

module.exports = { list, create, getOne, update, pause, resume, remove };
