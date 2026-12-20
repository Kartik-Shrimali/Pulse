import { Navigate, Outlet, useLocation } from 'react-router';
import { useAuth } from '../context/AuthContext.jsx';

// Wraps every logged-in route. While the saved token is being checked it
// shows "Loading..." so the login page never flashes for a valid session.
export default function ProtectedRoute() {
  const { status, retry } = useAuth();
  const location = useLocation();

  if (status === 'checking') {
    return (
      <p role="status" className="py-16 text-center text-text-muted">
        Loading...
      </p>
    );
  }

  if (status === 'error') {
    return (
      <div className="mx-auto flex max-w-[420px] flex-col items-center gap-4 px-6 py-16">
        <div
          role="alert"
          className="w-full rounded-lg border border-danger-border bg-danger-surface px-3.5 py-2.5 text-[13px] text-danger-text-strong"
        >
          Could not reach the server. Check your connection and try again.
        </div>
        <button
          type="button"
          onClick={retry}
          className="rounded-lg border border-border-strong px-[18px] py-[11px] font-medium text-text-secondary"
        >
          Try again
        </button>
      </div>
    );
  }

  if (status === 'anonymous') {
    // from lets the login page send the user back where they were going.
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  return <Outlet />;
}
