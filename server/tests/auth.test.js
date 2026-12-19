const request = require('supertest');
const jwt = require('jsonwebtoken');
const { app } = require('../src/app');
const { User } = require('../src/models/User');

// The three auth endpoints behave as API.md 3.2 describes. The first blocks
// came with task 2.3; task 2.4 adds invalid input through the real endpoints,
// the token contents and the passwordHash sweep at the end of the file.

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

function expectValidationError(res, details) {
  expect(res.status).toBe(400);
  expect(res.body).toEqual({
    error: { code: 'VALIDATION_ERROR', message: 'Some fields are invalid', details },
  });
}

function postRawJson(path, rawBody) {
  return request(app).post(path).set('Content-Type', 'application/json').send(rawBody);
}

describe('POST /api/auth/signup with invalid input', () => {
  it('lists every missing field and creates no user', async () => {
    const res = await signup({});

    expectValidationError(res, [
      { field: 'name', message: 'Name is required' },
      { field: 'email', message: 'Email is required' },
      { field: 'password', message: 'Password is required' },
    ]);
    expect(await User.countDocuments()).toBe(0);
  });

  it('rejects an invalid email and creates no user', async () => {
    const res = await signup({ ...validSignup, email: 'not-an-email' });

    expectValidationError(res, [{ field: 'email', message: 'Must be a valid email address' }]);
    expect(await User.countDocuments()).toBe(0);
  });

  it('rejects a client-sent passwordHash without storing or echoing it', async () => {
    const clientHash = 'client-chosen-hash-value';
    const res = await signup({ ...validSignup, passwordHash: clientHash });

    expectValidationError(res, [{ field: 'passwordHash', message: 'Unknown field' }]);
    expect(res.text).not.toContain(clientHash);
    expect(await User.countDocuments()).toBe(0);
  });

  it('returns 400, not 500, for a body that is not valid JSON', async () => {
    const res = await postRawJson('/api/auth/signup', '{"email": ');

    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      error: { code: 'VALIDATION_ERROR', message: 'Request body is not valid JSON' },
    });
    expect(await User.countDocuments()).toBe(0);
  });

  it('returns 400, not 500, for a body over the 100 kb limit', async () => {
    const res = await signup({ ...validSignup, name: 'x'.repeat(101 * 1024) });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      error: { code: 'VALIDATION_ERROR', message: 'Request body is too large' },
    });
    expect(await User.countDocuments()).toBe(0);
  });

  it('does not let a duplicate sign up change the existing account', async () => {
    await signup();
    const res = await signup({ ...validSignup, name: 'Someone else', password: 'another-pass' });
    expect(res.status).toBe(409);

    const original = await login({ email: validSignup.email, password: validSignup.password });
    const other = await login({ email: validSignup.email, password: 'another-pass' });
    expect(original.status).toBe(200);
    expect(original.body.user.name).toBe('Kartik');
    expect(other.status).toBe(401);
  });
});

describe('POST /api/auth/login with invalid input', () => {
  beforeEach(async () => {
    await signup();
  });

  it('rejects a missing password', async () => {
    const res = await login({ email: validSignup.email });

    expectValidationError(res, [{ field: 'password', message: 'Password is required' }]);
  });

  it('rejects an invalid email', async () => {
    const res = await login({ email: 'not-an-email', password: validSignup.password });

    expectValidationError(res, [{ field: 'email', message: 'Must be a valid email address' }]);
  });

  it('rejects an unknown field even with the right email and password', async () => {
    const res = await login({
      email: validSignup.email,
      password: validSignup.password,
      passwordHash: 'x',
    });

    expectValidationError(res, [{ field: 'passwordHash', message: 'Unknown field' }]);
  });

  it('rejects MongoDB query operators instead of logging in', async () => {
    // If { $ne: null } ever reached User.findOne as the email, it would match
    // the stored user and the right password would log in without the email.
    const operatorEmail = await login({ email: { $ne: null }, password: validSignup.password });
    const operatorPassword = await login({ email: validSignup.email, password: { $gt: '' } });

    expectValidationError(operatorEmail, [{ field: 'email', message: 'Email must be a string' }]);
    expectValidationError(operatorPassword, [
      { field: 'password', message: 'Password must be a string' },
    ]);
  });

  it('treats a password too short for sign up as a wrong password, not a 400', async () => {
    const res = await login({ email: validSignup.email, password: 'short' });

    expect(res.status).toBe(401);
    expect(res.body).toEqual({
      error: { code: 'INVALID_CREDENTIALS', message: 'Email or password is incorrect' },
    });
  });

  it('returns 400, not 500, for a body that is not valid JSON', async () => {
    const res = await postRawJson('/api/auth/login', '{"email": ');

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('the token from sign up and login', () => {
  it('login returns the same User object as sign up, and a token for that user', async () => {
    const created = (await signup()).body;
    const res = await login({ email: validSignup.email, password: validSignup.password });

    expect(res.body.user).toEqual(created.user);
    expect(jwt.verify(res.body.token, TEST_SECRET).sub).toBe(created.user.id);
  });

  it('a login token works on /auth/me', async () => {
    const created = (await signup()).body;
    const { body } = await login({ email: validSignup.email, password: validSignup.password });
    const res = await getMe(`Bearer ${body.token}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ user: created.user });
  });

  it('holds only the user id, uses HS256 and lasts 7 days', async () => {
    const { body } = await signup();
    const { header, payload } = jwt.decode(body.token, { complete: true });

    expect(header.alg).toBe('HS256');
    // Anyone can read a JWT, so nothing but the id and the times belongs in it.
    expect(Object.keys(payload).sort()).toEqual(['exp', 'iat', 'sub']);
    expect(payload.exp - payload.iat).toBe(7 * 24 * 60 * 60);
  });

  it('is rejected when signed with the "none" algorithm', async () => {
    const { body } = await signup();
    const unsigned = jwt.sign({ sub: body.user.id }, null, { algorithm: 'none' });

    expectUnauthorized(await getMe(`Bearer ${unsigned}`));
  });
});

// Returns what a response leaked, so a failure names the leak. The raw text
// is searched rather than top-level keys, so a hash nested anywhere or echoed
// in an error message is caught too. The token payload is decoded and searched
// as well, because base64 would hide a leak from a plain text search.
function findLeaks(res, secrets) {
  const texts = [res.text];
  if (res.body && typeof res.body.token === 'string') {
    texts.push(JSON.stringify(jwt.decode(res.body.token)));
  }
  const leaks = [];
  for (const text of texts) {
    if (/passwordHash/i.test(text)) leaks.push('the word passwordHash');
    if (/\$2[aby]\$\d{2}\$/.test(text)) leaks.push('a bcrypt hash');
    for (const secret of secrets) {
      if (text.includes(secret)) leaks.push(`"${secret}"`);
    }
  }
  return leaks;
}

describe('passwordHash never leaves the server', () => {
  it('is missing from every auth response, success or error, with the hash and the password', async () => {
    const created = await signup();
    const stored = await User.findOne({ email: validSignup.email }).select('+passwordHash');
    const secrets = [stored.passwordHash, validSignup.password, 'wrong-password'];

    const responses = {
      signup201: created,
      signup409: await signup(),
      signup400: await signup({ ...validSignup, email: 'not-an-email' }),
      login200: await login({ email: validSignup.email, password: validSignup.password }),
      login401WrongPassword: await login({ email: validSignup.email, password: 'wrong-password' }),
      login401UnknownEmail: await login({ email: 'nobody@example.com', password: 'wrong-password' }),
      login400: await login({ email: 'kartik@', password: validSignup.password }),
      me200: await getMe(`Bearer ${created.body.token}`),
      me401: await getMe('Bearer not.a.token'),
    };

    // Each case must really produce the status it is named after, or the
    // sweep would be checking the wrong responses.
    for (const [name, res] of Object.entries(responses)) {
      expect({ name, status: res.status }).toEqual({ name, status: Number(name.match(/\d{3}/)[0]) });
      expect({ name, leaks: findLeaks(res, secrets) }).toEqual({ name, leaks: [] });
    }
  });
});
