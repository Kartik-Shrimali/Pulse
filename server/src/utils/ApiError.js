// An error we expect and can describe to the client, for example "monitor not
// found". The error handler sends it as-is; anything that is not an ApiError is
// treated as a bug and hidden behind a generic 500.
class ApiError extends Error {
  constructor(statusCode, code, message, details) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.code = code;
    // Only validation errors carry field-level details (API.md 1.5).
    if (details !== undefined) this.details = details;
  }
}

module.exports = { ApiError };
