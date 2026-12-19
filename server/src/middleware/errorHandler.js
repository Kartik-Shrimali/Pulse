const mongoose = require('mongoose');
const { ZodError } = require('zod');
const { ApiError } = require('../utils/ApiError');

function sendError(res, statusCode, code, message, details) {
  const error = { code, message };
  if (details !== undefined) error.details = details;
  res.status(statusCode).json({ error });
}

// Turns Zod's issues into the { field, message } list from API.md 1.5.
// Zod reports all unknown fields as one issue, so it is split into one detail
// per field. An issue about the whole input (for example a JSON array instead
// of an object) has no field name, so field is null.
function zodDetails(zodError) {
  return zodError.issues.flatMap((issue) => {
    if (issue.code === 'unrecognized_keys') {
      return issue.keys.map((key) => ({
        field: [...issue.path, key].join('.'),
        message: 'Unknown field',
      }));
    }
    return [{ field: issue.path.length ? issue.path.join('.') : null, message: issue.message }];
  });
}

// The last middleware: every error in the app ends up here and leaves in the
// single shape described in API.md 1.5. Express recognises it as an error
// handler because it takes four arguments, so `next` must stay in the list.
function errorHandler(err, req, res, next) {
  // A response that has already started cannot be replaced, so let Express
  // close the connection instead.
  if (res.headersSent) return next(err);

  if (err instanceof ApiError) {
    return sendError(res, err.statusCode, err.code, err.message, err.details);
  }

  // Raised by the validate middleware when a body or query fails its schema.
  if (err instanceof ZodError) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Some fields are invalid', zodDetails(err));
  }

  // A model rule rejected a save. Zod checks the same rules first, so this is
  // a backstop: if the two ever drift apart, the client still gets a 400 with
  // field details instead of a 500.
  if (err instanceof mongoose.Error.ValidationError) {
    const details = Object.values(err.errors).map((fieldError) => ({
      field: fieldError.path,
      message: fieldError.message,
    }));
    return sendError(res, 400, 'VALIDATION_ERROR', 'Some fields are invalid', details);
  }

  // MongoDB's duplicate key error from the unique email index on users
  // (DATA_MODEL.md 3.1). Only the email key is mapped: a duplicate on any
  // other index is unexpected and should surface as a 500, not be mislabelled.
  if (err.code === 11000 && err.keyPattern && err.keyPattern.email) {
    return sendError(res, 409, 'EMAIL_TAKEN', 'An account with this email already exists');
  }

  // express.json() throws this for a body that is not valid JSON. It is the
  // client's mistake, so it must not look like a server failure.
  if (err.type === 'entity.parse.failed') {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Request body is not valid JSON');
  }

  // express.json() throws this for a body over its size limit (100 kb by
  // default). Also the client's mistake, and it would otherwise be a 500.
  if (err.type === 'entity.too.large') {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Request body is too large');
  }

  // Anything else is a bug. The details stay in the server log; the client
  // gets a generic message so stack traces and internals never leak.
  console.error(err);
  return sendError(res, 500, 'INTERNAL_ERROR', 'Something went wrong');
}

module.exports = { errorHandler };
