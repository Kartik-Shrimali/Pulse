import { useEffect } from 'react';
import { Navigate, useLocation } from 'react-router';
import { useAuth } from '../context/AuthContext.jsx';
import Logo from './Logo.jsx';
import Loading from './Loading.jsx';

// Shared shell for the login and sign up pages (UI.md 4.1): no header,
// centred column, 48px logo, title, subtitle, form card and a footer link.
//
// It also sends logged-in users away. That one redirect covers both "opened
// /login while logged in" and "just logged in": as soon as AuthContext says
// authenticated, this renders <Navigate> to where the user was going.
export default function AuthLayout({ title, pageTitle, footer, children }) {
  const { status } = useAuth();
  const location = useLocation();

  useEffect(() => {
    document.title = `${pageTitle} · Pulse`;
  }, [pageTitle]);

  if (status === 'authenticated') {
    const from = location.state?.from;
    const target = from ? `${from.pathname}${from.search ?? ''}` : '/';
    return <Navigate to={target} replace />;
  }

  // A saved token is being checked: wait instead of flashing the form.
  if (status === 'checking') {
    return <Loading />;
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-[420px] flex-col justify-center px-5 py-16 sm:px-6">
      <div className="flex justify-center">
        <Logo size={48} showName={false} />
      </div>
      <h1 className="mt-5 text-center text-[26px] font-bold tracking-[-0.02em]">{title}</h1>
      <p className="mt-2 text-center text-text-muted">
        Know when your services go down, before your users do.
      </p>
      <div className="mt-7 rounded-xl border border-border bg-surface p-7">{children}</div>
      <p className="mt-6 text-center text-text-muted">{footer}</p>
    </main>
  );
}
