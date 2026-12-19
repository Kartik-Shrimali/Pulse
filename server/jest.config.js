module.exports = {
  testEnvironment: 'node',
  roots: ['<rootDir>/tests'],
  // env.js must run before any test file requires the app, because requiring
  // src/config/env.js validates process.env straight away.
  setupFiles: ['<rootDir>/tests/setup/env.js'],
  setupFilesAfterEnv: ['<rootDir>/tests/setup/db.js'],
};
