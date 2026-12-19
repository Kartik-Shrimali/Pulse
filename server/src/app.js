const express = require('express');
const cors = require('cors');
const { env } = require('./config/env');
const { router } = require('./routes');
const { notFound } = require('./middleware/notFound');
const { errorHandler } = require('./middleware/errorHandler');

// Builds the app without listening, so tests can import it and call routes
// with Supertest without opening a port, connecting a database or starting
// the checker.
const app = express();

// The client is served from another domain (Vercel), so the browser needs
// CORS permission. Only CLIENT_URL gets it.
app.use(cors({ origin: env.CLIENT_URL }));
app.use(express.json());

app.use('/api', router);

// Order matters: notFound only runs when no route above matched, and
// errorHandler must be last so it catches errors from everything before it.
app.use(notFound);
app.use(errorHandler);

module.exports = { app };
