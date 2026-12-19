// Set before the app loads. dotenv never overrides variables that are already
// set, so these win over server/.env and tests can never reach the real
// database or start the checker.
process.env.NODE_ENV = 'test';
// Placeholder only: tests connect to the in-memory URI from tests/setup/db.js.
process.env.MONGODB_URI = 'mongodb://127.0.0.1:1/pulse-test-unused';
process.env.JWT_SECRET = 'test-only-jwt-secret';
process.env.CLIENT_URL = 'http://localhost:5173';
process.env.CHECKER_ENABLED = 'false';
process.env.ALLOW_PRIVATE_URLS = 'false';
