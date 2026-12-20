import { useEffect } from 'react';
import { Link } from 'react-router';

// Placeholder for task 6.2. The real form is built in task 7.1.
export default function Signup() {
  useEffect(() => {
    document.title = 'Sign up · Pulse';
  }, []);

  return (
    <main className="mx-auto flex min-h-screen max-w-[420px] flex-col justify-center px-6 py-16">
      <h1 className="text-center text-[26px] font-bold tracking-[-0.02em]">Create your Pulse account</h1>
      <p className="mt-2 text-center text-text-muted">
        Know when your services go down, before your users do.
      </p>
      <div className="mt-7 rounded-xl border border-border bg-surface p-7 text-center text-text-muted">
        The sign up form arrives in task 7.1.
      </div>
      <p className="mt-6 text-center text-text-muted">
        Already have an account?{' '}
        <Link to="/login" className="font-semibold text-accent-hover">
          Log in
        </Link>
      </p>
    </main>
  );
}
