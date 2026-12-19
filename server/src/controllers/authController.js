const authService = require('../services/authService');
const { asyncHandler } = require('../utils/asyncHandler');

// Thin on purpose: read the request, call the service, send the response.
// req.body has already been cleaned by validate(), and res.json() runs the
// User model's toJSON, which removes passwordHash.

const signup = asyncHandler(async (req, res) => {
  const { token, user } = await authService.signup(req.body);
  res.status(201).json({ token, user });
});

const login = asyncHandler(async (req, res) => {
  const { token, user } = await authService.login(req.body);
  res.json({ token, user });
});

const getMe = asyncHandler(async (req, res) => {
  const user = await authService.getUserById(req.user.id);
  res.json({ user });
});

module.exports = { signup, login, getMe };
