const mongoose = require('mongoose');

// The URI is passed in rather than read from env.js, so tests can connect to
// an in-memory database without loading the real configuration.
async function connectDB(uri) {
  await mongoose.connect(uri);
  // Log the database name only: the URI contains the database password.
  console.log(`MongoDB connected (database: ${mongoose.connection.name})`);
  return mongoose.connection;
}

module.exports = { connectDB };
