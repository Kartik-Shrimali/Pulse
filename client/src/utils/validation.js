// Client-side checks that mirror server/src/validators/authSchemas.js, with
// the same messages. They only save a round trip: the server still decides,
// and its errors are shown too. Each function returns { field: message }.

// Loose on purpose (same idea as the User model backstop): no spaces, one @,
// a dot after it. The server's Zod check is the real one.
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_PASSWORD_BYTES = 72;

function checkEmail(email) {
  const trimmed = email.trim();
  if (trimmed === '') return 'Email is required';
  if (!EMAIL_PATTERN.test(trimmed)) return 'Must be a valid email address';
  return null;
}

export function validateLogin({ email, password }) {
  const errors = {};
  const emailError = checkEmail(email);
  if (emailError) errors.email = emailError;
  // Login only needs a password; length rules would hint at what is valid.
  if (password === '') errors.password = 'Password is required';
  return errors;
}

export function validateSignup({ name, email, password }) {
  const errors = {};
  const trimmedName = name.trim();
  if (trimmedName === '') errors.name = 'Name is required';
  else if (trimmedName.length > 50) errors.name = 'Name must be 50 characters or fewer';

  const emailError = checkEmail(email);
  if (emailError) errors.email = emailError;

  if (password === '') errors.password = 'Password is required';
  else if (password.length < 8) errors.password = 'Password must be at least 8 characters';
  // bcrypt ignores bytes after 72, and "é" or an emoji is 2 to 4 bytes.
  else if (new TextEncoder().encode(password).length > MAX_PASSWORD_BYTES) {
    errors.password = 'Password must be at most 72 bytes (accented letters and emoji count as more than one)';
  }
  return errors;
}

// Turns an API error (from getApiError) into { fieldErrors, formError }:
// details with a field go under that field, anything else is one message
// for the Alert at the top of the form. knownFields stops a detail about a
// field the form does not show from disappearing silently.
export function splitApiError(apiError, knownFields) {
  const fieldErrors = {};
  const leftover = [];
  for (const detail of apiError.details) {
    if (detail.field && knownFields.includes(detail.field)) {
      // Keep only the first message per field; one is enough to fix it.
      fieldErrors[detail.field] ??= detail.message;
    } else {
      leftover.push(detail.message);
    }
  }
  let formError = null;
  if (leftover.length > 0) formError = leftover.join('. ');
  else if (Object.keys(fieldErrors).length === 0) formError = apiError.message;
  return { fieldErrors, formError };
}

// ---- Monitor form (task 7.4). Mirrors server/src/validators/monitorSchemas.js.

const MAX_URL_LENGTH = 2048;
const WHOLE_NUMBER = /^\d+$/;
export const INTERVAL_OPTIONS = [1, 5, 10];
const TIMEOUT_MESSAGE = 'Timeout must be a whole number from 1 to 30';
const STATUS_MESSAGE = 'Expected status code must be a whole number from 100 to 599';
export const CREDENTIALS_MESSAGE = 'URLs with a username or password are not allowed';

function checkWholeNumber(text, min, max) {
  const trimmed = text.trim();
  if (!WHOLE_NUMBER.test(trimmed)) return false;
  const value = Number(trimmed);
  return value >= min && value <= max;
}

function checkUrl(text) {
  const trimmed = text.trim();
  if (trimmed === '') return 'URL is required';
  if (trimmed.length > MAX_URL_LENGTH) return `URL must be ${MAX_URL_LENGTH} characters or fewer`;
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return 'Must be a valid http or https URL';
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return 'Must be a valid http or https URL';
  // The server answers this with UNSAFE_URL too. Catching it here means an
  // UNSAFE_URL from the server always means "private address", so the form
  // can show UI.md's sentence for that case without guessing.
  if (parsed.username !== '' || parsed.password !== '') return CREDENTIALS_MESSAGE;
  return null;
}

// values hold what the inputs hold: text for name, url, timeoutSeconds and
// expectedStatusCode, a number for intervalMinutes.
export function validateMonitor(values) {
  const errors = {};
  const name = values.name.trim();
  if (name === '') errors.name = 'Name is required';
  else if (name.length > 50) errors.name = 'Name must be 50 characters or fewer';

  const urlError = checkUrl(values.url);
  if (urlError) errors.url = urlError;

  if (!INTERVAL_OPTIONS.includes(values.intervalMinutes)) {
    errors.intervalMinutes = 'Interval must be 1, 5 or 10 minutes';
  }
  if (!checkWholeNumber(values.timeoutSeconds, 1, 30)) errors.timeoutSeconds = TIMEOUT_MESSAGE;
  if (values.expectedStatusCode.trim() !== '' && !checkWholeNumber(values.expectedStatusCode, 100, 599)) {
    errors.expectedStatusCode = STATUS_MESSAGE;
  }
  return errors;
}

// Turns valid form values into the API body. An empty status code is null:
// "any status from 200 to 399 counts as up" (API.md 3.3).
export function toMonitorBody(values) {
  const status = values.expectedStatusCode.trim();
  return {
    name: values.name.trim(),
    url: values.url.trim(),
    intervalMinutes: values.intervalMinutes,
    timeoutSeconds: Number(values.timeoutSeconds.trim()),
    expectedStatusCode: status === '' ? null : Number(status),
  };
}

// The reverse, to fill the edit form from a Monitor object.
export function toMonitorFormValues(monitor) {
  return {
    name: monitor.name,
    url: monitor.url,
    intervalMinutes: monitor.intervalMinutes,
    timeoutSeconds: String(monitor.timeoutSeconds),
    expectedStatusCode: monitor.expectedStatusCode === null ? '' : String(monitor.expectedStatusCode),
  };
}

// Only the fields whose value really changed, for PATCH (API.md 3.3:
// "Only the fields sent are changed").
export function changedFields(body, monitor) {
  const changes = {};
  for (const [field, value] of Object.entries(body)) {
    if (value !== monitor[field]) changes[field] = value;
  }
  return changes;
}
