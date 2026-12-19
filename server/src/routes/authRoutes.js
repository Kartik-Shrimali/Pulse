const express = require('express');
const { signup, login, getMe } = require('../controllers/authController');
const { auth } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { signupSchema, loginSchema } = require('../validators/authSchemas');

// Mounted at /api/auth (API.md 3.2).
const router = express.Router();

router.post('/signup', validate(signupSchema), signup);
router.post('/login', validate(loginSchema), login);
router.get('/me', auth, getMe);

module.exports = { router };
