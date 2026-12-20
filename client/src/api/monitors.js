import { api } from './client.js';

// GET /monitors -> { monitors: [...] }, each with stats24h
export async function listMonitors() {
  const { data } = await api.get('/monitors');
  return data;
}

// POST /monitors -> { monitor }
export async function createMonitor(body) {
  const { data } = await api.post('/monitors', body);
  return data;
}

// GET /monitors/:id -> { monitor, stats: { last24h, last7d }, openIncident }
export async function getMonitor(id) {
  const { data } = await api.get(`/monitors/${encodeURIComponent(id)}`);
  return data;
}

// PATCH /monitors/:id with only the changed fields -> { monitor }
export async function updateMonitor(id, changes) {
  const { data } = await api.patch(`/monitors/${encodeURIComponent(id)}`, changes);
  return data;
}

// POST /monitors/:id/pause -> { monitor }. No body (API.md 3.3).
export async function pauseMonitor(id) {
  const { data } = await api.post(`/monitors/${encodeURIComponent(id)}/pause`);
  return data;
}

// POST /monitors/:id/resume -> { monitor }. No body (API.md 3.3).
export async function resumeMonitor(id) {
  const { data } = await api.post(`/monitors/${encodeURIComponent(id)}/resume`);
  return data;
}

// DELETE /monitors/:id -> 204, empty body
export async function deleteMonitor(id) {
  await api.delete(`/monitors/${encodeURIComponent(id)}`);
}

// GET /monitors/:id/checks?limit&since -> { checks: [...] }, newest first.
// Only parameters that are given are sent: the API rejects empty or unknown
// ones. since must be a full date-time with Z, so a Date is sent as ISO.
export async function listChecks(id, { limit, since } = {}) {
  const params = {};
  if (limit !== undefined) params.limit = limit;
  if (since !== undefined) params.since = since instanceof Date ? since.toISOString() : since;
  const { data } = await api.get(`/monitors/${encodeURIComponent(id)}/checks`, { params });
  return data;
}

// GET /monitors/:id/incidents?limit -> { incidents: [...] }, newest first
export async function listIncidents(id, { limit } = {}) {
  const params = {};
  if (limit !== undefined) params.limit = limit;
  const { data } = await api.get(`/monitors/${encodeURIComponent(id)}/incidents`, { params });
  return data;
}
