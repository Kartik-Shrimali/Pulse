const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const { env } = require('../config/env');
const { User } = require('../models/User');
const { ApiError } = require('../utils/ApiError');

// Cost factor from ARCHITECTURE.md 4.3. Each step up doubles the work, which
// slows down anyone trying to guess passwords from a stolen hash.
const BCRYPT_COST = 10;

// Pinned on both sides so a token can never be accepted with a different
// algorithm than the one we sign with (for example "none").
const JWT_ALGORITHM = 'HS256';

// Login compares against this when the email has no account, so an unknown
// email takes as long as a wrong password and response time does not reveal
// which emails are registered. Hashed once when the server starts.
const DUMMY_HASH = bcrypt.hashSync('pulse-no-such-account', BCRYPT_COST);

const INVALID_CREDENTIALS = 'Email or password is incorrect';

function signToken(userId) {
  return jwt.sign({ sub: userId.toString() }, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN,
    algorithm: JWT_ALGORITHM,
  });
}

// Returns the user id inside a valid token. A missing signature, a wrong
// secret, an expired token or a malformed payload all become the same 401.
function verifyToken(token) {
  let payload;
  try {
    payload = jwt.verify(token, env.JWT_SECRET, { algorithms: [JWT_ALGORITHM] });
  } catch {
    throw new ApiError(401, 'UNAUTHORIZED', 'Your session is invalid or has expired');
  }
  if (!mongoose.isValidObjectId(payload.sub)) {
    throw new ApiError(401, 'UNAUTHORIZED', 'Your session is invalid or has expired');
  }
  return payload.sub;
}

// The input has already passed signupSchema, so the email is trimmed and
// lowercased. A taken email is not checked here first: the unique index
// rejects it (even when two sign ups race) and errorHandler turns that into
// 409 EMAIL_TAKEN.
async function signup({ name, email, password }) {
  const passwordHash = await bcrypt.hash(password, BCRYPT_COST);
  const user = await User.create({ name, email, passwordHash });
  return { token: signToken(user._id), user };
}

async function login({ email, password }) {
  // passwordHash has select: false, so it must be asked for explicitly.
  const user = await User.findOne({ email }).select('+passwordHash');
  const matches = await bcrypt.compare(password, user ? user.passwordHash : DUMMY_HASH);

  // One error for both cases, so the API never says which emails exist.
  if (!user || !matches) {
    throw new ApiError(401, 'INVALID_CREDENTIALS', INVALID_CREDENTIALS);
  }
  return { token: signToken(user._id), user };
}

// A token can outlive its account, so /auth/me treats a missing user like a
// bad token rather than a 404.
async function getUserById(userId) {
  const user = await User.findById(userId);
  if (!user) {
    throw new ApiError(401, 'UNAUTHORIZED', 'Your session is invalid or has expired');
  }
  return user;
}

module.exports = { signup, login, getUserById, signToken, verifyToken };
