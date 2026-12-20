import { api } from './client.js';

// GET /health -> { status: "ok" }
export async function getHealth() {
  const { data } = await api.get('/health');
  return data;
}
