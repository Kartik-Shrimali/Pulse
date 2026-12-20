const { z } = require('zod');
const { INTERVAL_MINUTES, MAX_URL_LENGTH } = require('../models/Monitor');

// Rules from API.md 3.3 POST /monitors. Messages are plain English because the
// client shows them next to the form fields.

function typed(kind, label) {
  return {
    error: (issue) => (issue.input === undefined ? `${label} is required` : `${label} must be a ${kind}`),
  };
}

function isHttpUrl(value) {
  try {
    const { protocol } = new URL(value);
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
}

const name = z
  .string(typed('string', 'Name'))
  .trim()
  .min(1, 'Name is required')
  .max(50, 'Name must be 50 characters or fewer');

// Only the format is checked here. Where the URL points (private addresses)
// needs a DNS lookup, so the service checks that with utils/urlSafety.js.
const url = z
  .string(typed('string', 'URL'))
  .trim()
  // abort: a 10 000 character string only needs one message, not two.
  .max(MAX_URL_LENGTH, { error: `URL must be ${MAX_URL_LENGTH} characters or fewer`, abort: true })
  .refine(isHttpUrl, 'Must be a valid http or https URL');

const intervalMinutes = z.literal(INTERVAL_MINUTES, {
  error: 'Interval must be 1, 5 or 10 minutes',
});

const timeoutSeconds = z
  .number(typed('number', 'Timeout'))
  .int('Timeout must be a whole number from 1 to 30')
  .min(1, 'Timeout must be a whole number from 1 to 30')
  .max(30, 'Timeout must be a whole number from 1 to 30');

// null is a real value here: "any status from 200 to 399 counts as up".
const expectedStatusCode = z
  .number(typed('number', 'Expected status code'))
  .int('Expected status code must be a whole number from 100 to 599')
  .min(100, 'Expected status code must be a whole number from 100 to 599')
  .max(599, 'Expected status code must be a whole number from 100 to 599')
  .nullable();

const NOT_AN_OBJECT = { error: 'Request body must be a JSON object' };

// strictObject rejects every field not listed, so server-controlled fields
// such as status, isPaused or nextCheckAt can never be set by the client.
// Defaults (5 minutes, 10 seconds, null) come from the Monitor model.
const createMonitorSchema = z.strictObject(
  {
    name,
    url,
    intervalMinutes: intervalMinutes.optional(),
    timeoutSeconds: timeoutSeconds.optional(),
    expectedStatusCode: expectedStatusCode.optional(),
  },
  NOT_AN_OBJECT
);

const updateMonitorSchema = z
  .strictObject(
    {
      name: name.optional(),
      url: url.optional(),
      intervalMinutes: intervalMinutes.optional(),
      timeoutSeconds: timeoutSeconds.optional(),
      expectedStatusCode: expectedStatusCode.optional(),
    },
    NOT_AN_OBJECT
  )
  .refine((changes) => Object.keys(changes).length > 0, {
    error: 'At least one field is required',
    // Only when everything else passed: a body of only unknown fields should
    // list those fields, not also claim that nothing was sent.
    when: (payload) => payload.issues.length === 0,
  });

// Query values always arrive as strings, so `limit` is coerced to a number
// first. "abc" becomes NaN and fails like any other bad value. The default
// only applies when `limit` is not sent at all.
function limitSchema(max, defaultValue) {
  const message = `Limit must be a whole number from 1 to ${max}`;
  return z.coerce
    .number({ error: message })
    .int(message)
    .min(1, message)
    .max(max, message)
    .default(defaultValue);
}

// A full ISO date-time with Z or an offset (for example
// 2026-12-19T10:00:00.000Z or 2026-12-19T15:30:00+05:30), so the moment is
// never ambiguous. The service gets a Date.
const since = z.iso
  .datetime({ offset: true, error: 'Since must be an ISO date and time, for example 2026-12-19T10:00:00Z' })
  .transform((value) => new Date(value));

// GET /monitors/:id/checks (API.md 3.4). 1440 is a day of 1 minute checks.
const listChecksQuerySchema = z.strictObject({
  limit: limitSchema(1440, 50),
  since: since.optional(),
});

// GET /monitors/:id/incidents (API.md 3.5).
const listIncidentsQuerySchema = z.strictObject({
  limit: limitSchema(100, 20),
});

module.exports = {
  createMonitorSchema,
  updateMonitorSchema,
  listChecksQuerySchema,
  listIncidentsQuerySchema,
};
