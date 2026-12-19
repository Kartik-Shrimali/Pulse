const { ApiError } = require('../utils/ApiError');

// Runs only when no route matched. req.path leaves out the query string, so
// nothing a client put in the URL query is echoed back.
function notFound(req, res, next) {
  next(new ApiError(404, 'ROUTE_NOT_FOUND', `No route for ${req.method} ${req.path}`));
}

module.exports = { notFound };
