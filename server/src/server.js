const { env } = require('./config/env');
const { connectDB } = require('./config/db');
const { app } = require('./app');
const { startScheduler } = require('./checker/scheduler');

async function start() {
  // Connect first: the API and the checker are useless without the database,
  // so it is better to fail at startup than on the first request.
  await connectDB(env.MONGODB_URI);

  app.listen(env.PORT, () => {
    console.log(`Pulse API listening on port ${env.PORT}`);
  });

  // Off in tests and when running a second copy of the API, because two
  // checkers would check every monitor twice (ARCHITECTURE.md 5.4).
  if (env.CHECKER_ENABLED) {
    startScheduler();
  }
}

start().catch((err) => {
  console.error('Failed to start the server:', err);
  process.exit(1);
});
