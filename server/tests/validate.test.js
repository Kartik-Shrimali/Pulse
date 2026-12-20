const express = require('express');
const request = require('supertest');
const { z } = require('zod');
const { validate } = require('../src/middleware/validate');
const { errorHandler } = require('../src/middleware/errorHandler');
const { signupSchema, loginSchema } = require('../src/validators/authSchemas');

// A tiny app just for these tests, so no test-only route is added to the real
// app. Each route echoes back what the controller would receive after
// validation, which lets the tests check the parsed (cleaned) data too.
const querySchema = z.strictObject({
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

const testApp = express();
testApp.use(express.json());
testApp.post('/signup', validate(signupSchema), (req, res) => res.json({ body: req.body }));
testApp.post('/login', validate(loginSchema), (req, res) => res.json({ body: req.body }));
testApp.get('/items', validate(querySchema, 'query'), (req, res) => res.json({ query: req.query }));
testApp.use(errorHandler);

const validSignup = { name: 'Kartik', email: 'kartik@example.com', password: 'secret123' };

function expectValidationError(res, details) {
  expect(res.status).toBe(400);
  expect(res.body).toEqual({
    error: { code: 'VALIDATION_ERROR', message: 'Some fields are invalid', details },
  });
}

describe('validate middleware with the signup schema', () => {
  it('lets valid data through and passes on the cleaned values', async () => {
    const res = await request(testApp)
      .post('/signup')
      .send({ name: '  Kartik  ', email: '  Kartik@Example.COM ', password: ' secret123 ' });

    expect(res.status).toBe(200);
    // Name and email are trimmed and the email lowercased; the password is
    // left exactly as typed.
    expect(res.body.body).toEqual({
      name: 'Kartik',
      email: 'kartik@example.com',
      password: ' secret123 ',
    });
  });

  it('lists every missing field for an empty object', async () => {
    const res = await request(testApp).post('/signup').send({});

    expectValidationError(res, [
      { field: 'name', message: 'Name is required' },
      { field: 'email', message: 'Email is required' },
      { field: 'password', message: 'Password is required' },
    ]);
  });

  it('treats a request with no body at all like an empty object', async () => {
    const res = await request(testApp).post('/signup');

    expectValidationError(res, [
      { field: 'name', message: 'Name is required' },
      { field: 'email', message: 'Email is required' },
      { field: 'password', message: 'Password is required' },
    ]);
  });

  it('rejects an invalid email', async () => {
    const res = await request(testApp).post('/signup').send({ ...validSignup, email: 'not-an-email' });

    expectValidationError(res, [{ field: 'email', message: 'Must be a valid email address' }]);
  });

  const TOO_LONG = 'Password must be at most 72 bytes (accented letters and emoji count as more than one)';

  it('rejects a password shorter than 8 characters or longer than 72 bytes', async () => {
    const short = await request(testApp).post('/signup').send({ ...validSignup, password: '1234567' });
    const long = await request(testApp).post('/signup').send({ ...validSignup, password: 'a'.repeat(73) });

    expectValidationError(short, [{ field: 'password', message: 'Password must be at least 8 characters' }]);
    expectValidationError(long, [{ field: 'password', message: TOO_LONG }]);
  });

  it('accepts passwords of exactly 8 characters and 72 bytes', async () => {
    const min = await request(testApp).post('/signup').send({ ...validSignup, password: 'a'.repeat(8) });
    const max = await request(testApp).post('/signup').send({ ...validSignup, password: 'a'.repeat(72) });

    expect(min.status).toBe(200);
    expect(max.status).toBe(200);
  });

  // "€" is 3 bytes in UTF-8, so 25 of them is only 25 characters but 75 bytes,
  // which bcrypt would cut down to the first 24.
  it('counts bytes, not characters, for the upper limit', async () => {
    const over = await request(testApp).post('/signup').send({ ...validSignup, password: '€'.repeat(25) });
    const exact = await request(testApp).post('/signup').send({ ...validSignup, password: '€'.repeat(24) });

    expectValidationError(over, [{ field: 'password', message: TOO_LONG }]);
    expect(exact.status).toBe(200);
    expect(exact.body.body.password).toBe('€'.repeat(24));
  });

  it('rejects a name that is blank after trimming or longer than 50 characters', async () => {
    const blank = await request(testApp).post('/signup').send({ ...validSignup, name: '   ' });
    const long = await request(testApp).post('/signup').send({ ...validSignup, name: 'a'.repeat(51) });

    expectValidationError(blank, [{ field: 'name', message: 'Name is required' }]);
    expectValidationError(long, [{ field: 'name', message: 'Name must be 50 characters or fewer' }]);
  });

  it('rejects a field of the wrong type', async () => {
    const res = await request(testApp).post('/signup').send({ ...validSignup, name: 123 });

    expectValidationError(res, [{ field: 'name', message: 'Name must be a string' }]);
  });

  it('rejects unknown fields, one detail per field', async () => {
    const res = await request(testApp)
      .post('/signup')
      .send({ ...validSignup, passwordHash: 'x', role: 'admin' });

    expectValidationError(res, [
      { field: 'passwordHash', message: 'Unknown field' },
      { field: 'role', message: 'Unknown field' },
    ]);
  });

  it('rejects a body that is not an object, with a null field', async () => {
    const res = await request(testApp).post('/signup').send([validSignup]);

    expectValidationError(res, [{ field: null, message: 'Request body must be a JSON object' }]);
  });
});

describe('validate middleware with the login schema', () => {
  it('accepts any non-empty password and lowercases the email', async () => {
    const res = await request(testApp).post('/login').send({ email: 'Kartik@Example.com', password: 'x' });

    expect(res.status).toBe(200);
    expect(res.body.body).toEqual({ email: 'kartik@example.com', password: 'x' });
  });

  it('rejects an empty password and an invalid email', async () => {
    const res = await request(testApp).post('/login').send({ email: 'kartik@', password: '' });

    expectValidationError(res, [
      { field: 'email', message: 'Must be a valid email address' },
      { field: 'password', message: 'Password is required' },
    ]);
  });

  it('rejects unknown fields', async () => {
    const res = await request(testApp)
      .post('/login')
      .send({ email: 'kartik@example.com', password: 'secret123', name: 'Kartik' });

    expectValidationError(res, [{ field: 'name', message: 'Unknown field' }]);
  });
});

describe('validate middleware on req.query', () => {
  it('replaces req.query with the parsed values', async () => {
    const withLimit = await request(testApp).get('/items?limit=5');
    const withDefault = await request(testApp).get('/items');

    expect(withLimit.status).toBe(200);
    // Query values arrive as strings; the controller gets a real number.
    expect(withLimit.body.query).toEqual({ limit: 5 });
    expect(withDefault.body.query).toEqual({ limit: 20 });
  });

  it('rejects an invalid query value', async () => {
    const res = await request(testApp).get('/items?limit=abc');

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details).toHaveLength(1);
    expect(res.body.error.details[0].field).toBe('limit');
  });

  it('rejects an unknown query parameter', async () => {
    const res = await request(testApp).get('/items?sort=name');

    expectValidationError(res, [{ field: 'sort', message: 'Unknown field' }]);
  });
});
