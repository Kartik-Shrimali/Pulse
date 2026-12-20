const monitorService = require('../services/monitorService');
const { asyncHandler } = require('../utils/asyncHandler');

// Thin on purpose: read the request, call the service, send the response.
// req.body has already passed the Zod schema, and req.user comes from auth.
// res.json() runs the Monitor model's toJSON, which removes userId.

const list = asyncHandler(async (req, res) => {
  const monitors = await monitorService.listMonitorsWithStats(req.user.id);
  res.json({ monitors });
});

const create = asyncHandler(async (req, res) => {
  const monitor = await monitorService.createMonitor(req.user.id, req.body);
  res.status(201).json({ monitor });
});

const getOne = asyncHandler(async (req, res) => {
  const detail = await monitorService.getMonitorDetail(req.user.id, req.params.id);
  res.json(detail);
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

// req.query has already passed its Zod schema: limit is a number with its
// default filled in, and since (if sent) is a Date.
const checks = asyncHandler(async (req, res) => {
  const found = await monitorService.listMonitorChecks(req.user.id, req.params.id, req.query);
  res.json({ checks: found });
});

const incidents = asyncHandler(async (req, res) => {
  const found = await monitorService.listMonitorIncidents(req.user.id, req.params.id, req.query);
  res.json({ incidents: found });
});

module.exports = { list, create, getOne, update, pause, resume, remove, checks, incidents };
