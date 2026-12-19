const express = require('express');
const { getHealth } = require('../controllers/healthController');
const { router: authRouter } = require('./authRoutes');

// Every API route hangs off this router, which app.js mounts under /api.
const router = express.Router();

router.get('/health', getHealth);
router.use('/auth', authRouter);

module.exports = { router };
