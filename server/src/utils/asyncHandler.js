// Sends any error from an async controller to the error handler. Express 5
// already does this for rejected promises, but wrapping keeps the error path
// explicit and does not depend on that framework detail.
function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

module.exports = { asyncHandler };
