const { loadEnv } = require('../src/config/env');

// loadEnv takes the environment as an argument, so these tests pass fake
// values and never touch process.env or exit the test process.

const SECRET_32 = 'a'.repeat(32);

function baseEnv(overrides = {}) {
  return {
    MONGODB_URI: 'mongodb://127.0.0.1:1/pulse-test-unused',
    JWT_SECRET: SECRET_32,
    CLIENT_URL: 'http://localhost:5173',
    NODE_ENV: 'production',
    ...overrides,
  };
}

const SHORT_SECRET_PROBLEM = 'JWT_SECRET must be at least 32 characters when NODE_ENV is production';

describe('JWT_SECRET length in production', () => {
  it('refuses a secret shorter than 32 characters', () => {
    expect(() => loadEnv(baseEnv({ JWT_SECRET: 'a'.repeat(31) }))).toThrow(SHORT_SECRET_PROBLEM);
  });

  it('accepts a secret of exactly 32 characters', () => {
    expect(loadEnv(baseEnv()).JWT_SECRET).toBe(SECRET_32);
  });

  it('counts the secret after trimming, so padding with spaces does not pass', () => {
    const padded = `${'a'.repeat(20)}            `;

    expect(() => loadEnv(baseEnv({ JWT_SECRET: padded }))).toThrow(SHORT_SECRET_PROBLEM);
  });

  it('allows a short secret outside production', () => {
    for (const NODE_ENV of ['development', 'test']) {
      expect(loadEnv(baseEnv({ NODE_ENV, JWT_SECRET: 'short' })).JWT_SECRET).toBe('short');
    }
  });

  it('reports a missing secret once, as missing, not also as too short', () => {
    let message;
    try {
      loadEnv(baseEnv({ JWT_SECRET: undefined }));
    } catch (err) {
      ({ message } = err);
    }

    expect(message).toContain('JWT_SECRET is required but not set');
    expect(message).not.toContain(SHORT_SECRET_PROBLEM);
  });
});
