const { env } = require('./config/env');
const { connectDB } = require('./config/db');
const { app } = require('./app');

async function start() {
  // Connect first: the API and the checker are useless without the database,
  // so it is better to fail at startup than on the first request.
  await connectDB(env.MONGODB_URI);

  app.listen(env.PORT, () => {
    console.log(`Pulse API listening on port ${env.PORT}`);
  });

  if (env.CHECKER_ENABLED) {
    // The scheduler is started here once it exists (task 4.3).
    console.log('CHECKER_ENABLED is true, but the checker is not built yet');
  }
}

start().catch((err) => {
  console.error('Failed to start the server:', err);
  process.exit(1);
});
