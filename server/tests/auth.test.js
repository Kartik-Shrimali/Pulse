const request = require('supertest');
const jwt = require('jsonwebtoken');
const { app } = require('../src/app');
const { User } = require('../src/models/User');

// Task 2.3 checks: the three auth endpoints behave as API.md 3.2 describes.
// Task 2.4 adds the rest of the auth test list to this file.

const validSignup = { name: 'Kartik', email: 'kartik@example.com', password: 'secret123' };
const TEST_SECRET = process.env.JWT_SECRET;

function signup(body = validSignup) {
  return request(app).post('/api/auth/signup').send(body);
}

function login(body) {
  return request(app).post('/api/auth/login').send(body);
}

function getMe(authHeader) {
  const req = request(app).get('/api/auth/me');
  return authHeader === undefined ? req : req.set('Authorization', authHeader);
}

function expectUnauthorized(res) {
  expect(res.status).toBe(401);
  expect(res.body.error.code).toBe('UNAUTHORIZED');
  expect(res.body.error.details).toBeUndefined();
}

beforeAll(async () => {
  // The unique email index is built in the background after connecting.
  // Waiting for it makes the duplicate email test reliable.
  await User.init();
});

beforeEach(async () => {
  await User.deleteMany({});
});

describe('POST /api/auth/signup', () => {
  it('creates the user and returns 201 with a token and the user', async () => {
    const res = await signup({ ...validSignup, email: '  Kartik@Example.COM ' });

    expect(res.status).toBe(201);
    expect(typeof res.body.token).toBe('string');
    expect(res.body.user).toEqual({
      id: expect.any(String),
      name: 'Kartik',
      email: 'kartik@example.com',
      createdAt: expect.any(String),
      updatedAt: expect.any(String),
    });

    // The token carries the new user's id.
    const payload = jwt.verify(res.body.token, TEST_SECRET);
    expect(payload.sub).toBe(res.body.user.id);
  });

  it('stores a bcrypt hash, never the plain password', async () => {
    await signup();

    const stored = await User.findOne({ email: validSignup.email }).select('+passwordHash');
    expect(stored.passwordHash).not.toBe(validSignup.password);
    expect(stored.passwordHash).toMatch(/^\$2[aby]\$10\$/);
  });

  it('returns 409 EMAIL_TAKEN for an email that already has an account, in any case', async () => {
    await signup();
    const res = await signup({ ...validSignup, name: 'Someone else', email: 'KARTIK@example.com' });

    expect(res.status).toBe(409);
    expect(res.body).toEqual({
      error: { code: 'EMAIL_TAKEN', message: 'An account with this email already exists' },
    });
    expect(await User.countDocuments()).toBe(1);
  });

  it('runs the signup validation before the controller', async () => {
    const res = await signup({ ...validSignup, password: 'short' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(await User.countDocuments()).toBe(0);
  });
});

describe('POST /api/auth/login', () => {
  beforeEach(async () => {
    await signup();
  });

  it('returns 200 with a token and the user for the right password', async () => {
    const res = await login({ email: 'KARTIK@example.com', password: validSignup.password });

    expect(res.status).toBe(200);
    expect(typeof res.body.token).toBe('string');
    expect(res.body.user).toMatchObject({ name: 'Kartik', email: 'kartik@example.com' });
    expect(res.body.user).not.toHaveProperty('passwordHash');
  });

  it('gives a wrong password and an unknown email exactly the same 401', async () => {
    const wrongPassword = await login({ email: validSignup.email, password: 'wrong-password' });
    const unknownEmail = await login({ email: 'nobody@example.com', password: validSignup.password });

    const expected = {
      error: { code: 'INVALID_CREDENTIALS', message: 'Email or password is incorrect' },
    };
    expect(wrongPassword.status).toBe(401);
    expect(wrongPassword.body).toEqual(expected);
    expect(unknownEmail.status).toBe(401);
    expect(unknownEmail.body).toEqual(expected);
  });
});

describe('GET /api/auth/me', () => {
  it('returns the logged-in user for a valid token', async () => {
    const { body } = await signup();
    const res = await getMe(`Bearer ${body.token}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ user: body.user });
  });

  it('returns 401 UNAUTHORIZED without a token or with a malformed header', async () => {
    const { body } = await signup();

    expectUnauthorized(await getMe());
    expectUnauthorized(await getMe(body.token));
    expectUnauthorized(await getMe('Bearer'));
    expectUnauthorized(await getMe(`Basic ${body.token}`));
  });

  it('returns 401 UNAUTHORIZED for a token signed with another secret or already expired', async () => {
    const { body } = await signup();
    const wrongSecret = jwt.sign({ sub: body.user.id }, 'some-other-secret');
    const expired = jwt.sign(
      { sub: body.user.id, exp: Math.floor(Date.now() / 1000) - 60 },
      TEST_SECRET
    );

    expectUnauthorized(await getMe(`Bearer ${wrongSecret}`));
    expectUnauthorized(await getMe(`Bearer ${expired}`));
    expectUnauthorized(await getMe('Bearer not.a.token'));
  });

  it('returns 401 UNAUTHORIZED for a token whose user no longer exists', async () => {
    const { body } = await signup();
    await User.deleteMany({});

    expectUnauthorized(await getMe(`Bearer ${body.token}`));
  });
});
