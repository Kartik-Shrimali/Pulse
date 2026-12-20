// Client-side checks that mirror server/src/validators/authSchemas.js, with
// the same messages. They only save a round trip: the server still decides,
// and its errors are shown too. Each function returns { field: message }.

// Loose on purpose (same idea as the User model backstop): no spaces, one @,
// a dot after it. The server's Zod check is the real one.
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_PASSWORD_BYTES = 72;

function checkEmail(email) {
  const trimmed = email.trim();
  if (trimmed === '') return 'Email is required';
  if (!EMAIL_PATTERN.test(trimmed)) return 'Must be a valid email address';
  return null;
}

export function validateLogin({ email, password }) {
  const errors = {};
  const emailError = checkEmail(email);
  if (emailError) errors.email = emailError;
  // Login only needs a password; length rules would hint at what is valid.
  if (password === '') errors.password = 'Password is required';
  return errors;
}

export function validateSignup({ name, email, password }) {
  const errors = {};
  const trimmedName = name.trim();
  if (trimmedName === '') errors.name = 'Name is required';
  else if (trimmedName.length > 50) errors.name = 'Name must be 50 characters or fewer';

  const emailError = checkEmail(email);
  if (emailError) errors.email = emailError;

  if (password === '') errors.password = 'Password is required';
  else if (password.length < 8) errors.password = 'Password must be at least 8 characters';
  // bcrypt ignores bytes after 72, and "é" or an emoji is 2 to 4 bytes.
  else if (new TextEncoder().encode(password).length > MAX_PASSWORD_BYTES) {
    errors.password = 'Password must be at most 72 bytes (accented letters and emoji count as more than one)';
  }
  return errors;
}

// Turns an API error (from getApiError) into { fieldErrors, formError }:
// details with a field go under that field, anything else is one message
// for the Alert at the top of the form. knownFields stops a detail about a
// field the form does not show from disappearing silently.
export function splitApiError(apiError, knownFields) {
  const fieldErrors = {};
  const leftover = [];
  for (const detail of apiError.details) {
    if (detail.field && knownFields.includes(detail.field)) {
      // Keep only the first message per field; one is enough to fix it.
      fieldErrors[detail.field] ??= detail.message;
    } else {
      leftover.push(detail.message);
    }
  }
  let formError = null;
  if (leftover.length > 0) formError = leftover.join('. ');
  else if (Object.keys(fieldErrors).length === 0) formError = apiError.message;
  return { fieldErrors, formError };
}
