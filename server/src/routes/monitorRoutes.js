const express = require('express');
const monitorController = require('../controllers/monitorController');
const { auth } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const {
  createMonitorSchema,
  updateMonitorSchema,
  listChecksQuerySchema,
  listIncidentsQuerySchema,
} = require('../validators/monitorSchemas');

// Mounted at /api/monitors (API.md 3.3). Every route needs a logged-in user.
const router = express.Router();

router.use(auth);

router.get('/', monitorController.list);
router.post('/', validate(createMonitorSchema), monitorController.create);
router.get('/:id', monitorController.getOne);
router.patch('/:id', validate(updateMonitorSchema), monitorController.update);
router.post('/:id/pause', monitorController.pause);
router.post('/:id/resume', monitorController.resume);
router.delete('/:id', monitorController.remove);
// API.md 3.4 and 3.5.
router.get('/:id/checks', validate(listChecksQuerySchema, 'query'), monitorController.checks);
router.get('/:id/incidents', validate(listIncidentsQuerySchema, 'query'), monitorController.incidents);

module.exports = { router };
