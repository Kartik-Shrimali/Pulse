const express = require('express');
const { getHealth } = require('../controllers/healthController');

// Every API route hangs off this router, which app.js mounts under /api.
const router = express.Router();

router.get('/health', getHealth);

module.exports = { router };
