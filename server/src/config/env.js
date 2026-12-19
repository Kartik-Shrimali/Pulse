const path = require('path');
const dotenv = require('dotenv');

// Resolve the path from this file, not the working directory, so the server
// finds server/.env no matter where it is started from. dotenv never overrides
// variables that are already set, so the host (Render) or a test can win.
dotenv.config({ path: path.join(__dirname, '..', '..', '.env'), quiet: true });

const REQUIRED = ['MONGODB_URI', 'JWT_SECRET', 'CLIENT_URL'];

const DEFAULTS = {
  PORT: '5000',
  JWT_EXPIRES_IN: '7d',
  NODE_ENV: 'development',
  CHECKER_ENABLED: 'false',
  ALLOW_PRIVATE_URLS: 'false',
};

const BOOLEANS = ['CHECKER_ENABLED', 'ALLOW_PRIVATE_URLS'];

// A short HS256 secret can be cracked offline from any token a user gets by
// signing up, and then used to forge a token for any account. Only enforced in
// production, so local and test setups can keep short throwaway secrets.
const MIN_PRODUCTION_SECRET_LENGTH = 32;

function readValue(source, name) {
  const raw = source[name];
  if (raw === undefined || raw.trim() === '') return DEFAULTS[name];
  return raw.trim();
}

// Only the exact strings "true" and "false" are accepted, so a typo such as
// "ture" fails loudly instead of silently turning a safety switch on or off.
function parseBoolean(name, value, problems) {
  if (value === 'true') return true;
  if (value === 'false') return false;
  problems.push(`${name} must be "true" or "false"`);
  return false;
}

function parsePort(value, problems) {
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    problems.push('PORT must be a whole number between 1 and 65535');
  }
  return port;
}

// Collects every problem before failing, so one restart shows all of them.
// Takes the source as an argument so tests can pass a fake environment.
function loadEnv(source) {
  const problems = [];

  for (const name of REQUIRED) {
    if (readValue(source, name) === undefined) {
      problems.push(`${name} is required but not set`);
    }
  }

  const config = {
    PORT: parsePort(readValue(source, 'PORT'), problems),
    MONGODB_URI: readValue(source, 'MONGODB_URI'),
    JWT_SECRET: readValue(source, 'JWT_SECRET'),
    JWT_EXPIRES_IN: readValue(source, 'JWT_EXPIRES_IN'),
    CLIENT_URL: readValue(source, 'CLIENT_URL'),
    NODE_ENV: readValue(source, 'NODE_ENV'),
  };

  for (const name of BOOLEANS) {
    config[name] = parseBoolean(name, readValue(source, name), problems);
  }

  // Skipping URL safety in production would let users make the server call
  // internal addresses (SSRF), so this combination must never start.
  if (config.ALLOW_PRIVATE_URLS && config.NODE_ENV === 'production') {
    problems.push('ALLOW_PRIVATE_URLS cannot be true when NODE_ENV is production');
  }

  if (
    config.NODE_ENV === 'production' &&
    config.JWT_SECRET !== undefined &&
    config.JWT_SECRET.length < MIN_PRODUCTION_SECRET_LENGTH
  ) {
    problems.push(
      `JWT_SECRET must be at least ${MIN_PRODUCTION_SECRET_LENGTH} characters when NODE_ENV is production`
    );
  }

  if (problems.length > 0) {
    throw new Error(`Invalid configuration:\n  - ${problems.join('\n  - ')}`);
  }

  return Object.freeze(config);
}

let env;
try {
  env = loadEnv(process.env);
} catch (err) {
  // Print only the message: the stack trace adds noise and the message
  // already names every variable that needs fixing. Values are never printed.
  console.error(err.message);
  process.exit(1);
}

module.exports = { env, loadEnv };
