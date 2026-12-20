const { z } = require('zod');

const MAX_PASSWORD_BYTES = 72;

// Zod's default messages ("Invalid input: expected string, received undefined")
// are written for developers. These are shown to users by the client, so each
// rule says plainly what is wrong.
function requiredString(label) {
  return z.string({
    error: (issue) => (issue.input === undefined ? `${label} is required` : `${label} must be a string`),
  });
}

// Trim and lowercase before checking the format, so " Kartik@Example.com "
// passes and reaches the service already in the form it is stored in.
const email = requiredString('Email')
  .trim()
  .toLowerCase()
  .pipe(z.email('Must be a valid email address'));

// strictObject rejects any field not listed here (API.md: unknown fields are
// a VALIDATION_ERROR), so a client can never slip in something like passwordHash.
const signupSchema = z.strictObject(
  {
    name: requiredString('Name')
      .trim()
      .min(1, 'Name is required')
      .max(50, 'Name must be 50 characters or fewer'),
    email,
    // Not trimmed: spaces can be part of a password. bcrypt silently ignores
    // everything after the first 72 bytes, and "é" or an emoji takes 2 to 4
    // bytes, so the upper limit counts bytes, not characters (API.md 3.2).
    password: requiredString('Password')
      .min(8, 'Password must be at least 8 characters')
      .refine(
        (value) => Buffer.byteLength(value, 'utf8') <= MAX_PASSWORD_BYTES,
        'Password must be at most 72 bytes (accented letters and emoji count as more than one)'
      ),
  },
  { error: 'Request body must be a JSON object' }
);

// Login only checks that a password was sent (API.md 3.2). A password of the
// wrong length is simply a wrong password, and should get the same
// INVALID_CREDENTIALS answer as any other wrong password, not a hint.
const loginSchema = z.strictObject(
  {
    email,
    password: requiredString('Password').min(1, 'Password is required'),
  },
  { error: 'Request body must be a JSON object' }
);

module.exports = { signupSchema, loginSchema };
