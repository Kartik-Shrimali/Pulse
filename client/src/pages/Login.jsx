import { useState } from 'react';
import { Link, useLocation } from 'react-router';
import { useAuth } from '../context/AuthContext.jsx';
import { getApiError } from '../api/client.js';
import { splitApiError, validateLogin } from '../utils/validation.js';
import AuthLayout from '../components/AuthLayout.jsx';
import Alert from '../components/Alert.jsx';
import Button from '../components/Button.jsx';
import FormField from '../components/FormField.jsx';

const FIELDS = ['email', 'password'];

export default function Login() {
  const { login } = useAuth();
  const location = useLocation();
  const [values, setValues] = useState({ email: '', password: '' });
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  function handleChange(event) {
    const { name, value } = event.target;
    setValues((current) => ({ ...current, [name]: value }));
    // The old message no longer describes what is typed now.
    setFieldErrors((current) => ({ ...current, [name]: undefined }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (isSubmitting) return;

    const errors = validateLogin(values);
    setFieldErrors(errors);
    setFormError(null);
    if (Object.keys(errors).length > 0) return;

    setIsSubmitting(true);
    try {
      // On success AuthContext becomes authenticated and AuthLayout
      // redirects; nothing else to do here.
      await login({ email: values.email.trim(), password: values.password });
    } catch (error) {
      // INVALID_CREDENTIALS has no details, so it lands in the Alert, as in
      // the design. Network errors do too.
      const split = splitApiError(getApiError(error), FIELDS);
      setFieldErrors(split.fieldErrors);
      setFormError(split.formError);
      setIsSubmitting(false);
    }
  }

  return (
    <AuthLayout
      title="Log in to Pulse"
      pageTitle="Log in"
      footer={
        <>
          No account yet?{' '}
          {/* state is passed on so sign up also returns the user to the page they wanted. */}
          <Link to="/signup" state={location.state} className="font-semibold text-accent-hover">
            Sign up
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-5">
        {formError && <Alert>{formError}</Alert>}
        <FormField
          id="email"
          name="email"
          type="email"
          label="Email"
          autoComplete="email"
          value={values.email}
          onChange={handleChange}
          error={fieldErrors.email}
        />
        <FormField
          id="password"
          name="password"
          type="password"
          label="Password"
          autoComplete="current-password"
          value={values.password}
          onChange={handleChange}
          error={fieldErrors.password}
        />
        <Button type="submit" disabled={isSubmitting} className="w-full">
          {isSubmitting ? 'Logging in...' : 'Log in'}
        </Button>
      </form>
    </AuthLayout>
  );
}
