import axios from 'axios';

const baseURL = import.meta.env.VITE_API_URL;

// Fail loudly instead of guessing a default: a deploy without the variable
// would otherwise quietly call localhost.
if (!baseURL) {
  throw new Error('VITE_API_URL is not set. Copy client/.env.example to client/.env.');
}

const TOKEN_KEY = 'pulse_token';

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token) {
  localStorage.setItem(TOKEN_KEY, token);
}

export function clearToken() {
  localStorage.removeItem(TOKEN_KEY);
}

export const api = axios.create({
  baseURL,
  headers: { 'Content-Type': 'application/json' },
});

api.interceptors.request.use((config) => {
  const token = getToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// AuthContext registers this, so a 401 updates React state and the router
// redirects, instead of a full page reload from here.
let onUnauthorized = null;

export function setUnauthorizedHandler(handler) {
  onUnauthorized = handler;
}

function sentToken(config) {
  const header = config?.headers?.Authorization;
  return typeof header === 'string' && header.startsWith('Bearer ')
    ? header.slice('Bearer '.length)
    : null;
}

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const { response, config } = error;
    // Only UNAUTHORIZED means "your token is bad". A 401 INVALID_CREDENTIALS
    // from login is a wrong password and must not log anyone out. Comparing
    // tokens stops a slow request from an old session wiping a fresh login.
    if (
      response?.status === 401 &&
      response.data?.error?.code === 'UNAUTHORIZED' &&
      sentToken(config) !== null &&
      sentToken(config) === getToken()
    ) {
      clearToken();
      onUnauthorized?.();
    }
    return Promise.reject(error);
  },
);

const NETWORK_ERROR_MESSAGE = 'Could not reach the server. Check your connection and try again.';

// Returns the API.md 1.5 error as { code, message, details }. code is null
// when the error did not come from the API (no response at all).
export function getApiError(error) {
  const apiError = error?.response?.data?.error;
  if (apiError) {
    return {
      code: apiError.code ?? null,
      message: apiError.message ?? 'Something went wrong',
      details: apiError.details ?? [],
    };
  }
  return { code: null, message: NETWORK_ERROR_MESSAGE, details: [] };
}
