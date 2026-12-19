const { verifyToken } = require('../services/authService');
const { ApiError } = require('../utils/ApiError');

// Protects a route: reads "Authorization: Bearer <token>", checks it and puts
// the user id on req.user. It does not load the user from the database, so
// protected routes cost no extra query; services filter by req.user.id.
function auth(req, res, next) {
  const header = req.get('Authorization') || '';
  const match = header.match(/^Bearer\s+(\S+)$/i);
  if (!match) {
    return next(new ApiError(401, 'UNAUTHORIZED', 'You need to log in'));
  }

  try {
    req.user = { id: verifyToken(match[1]) };
    return next();
  } catch (err) {
    return next(err);
  }
}

module.exports = { auth };
