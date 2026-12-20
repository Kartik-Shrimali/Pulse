import { api } from './client.js';

// POST /auth/signup -> { token, user }
export async function signup({ name, email, password }) {
  const { data } = await api.post('/auth/signup', { name, email, password });
  return data;
}

// POST /auth/login -> { token, user }
export async function login({ email, password }) {
  const { data } = await api.post('/auth/login', { email, password });
  return data;
}

// GET /auth/me -> { user }
export async function getMe() {
  const { data } = await api.get('/auth/me');
  return data;
}
