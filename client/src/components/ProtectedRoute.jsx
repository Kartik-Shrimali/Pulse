import { Navigate, Outlet, useLocation } from 'react-router';
import { useAuth } from '../context/AuthContext.jsx';
import Loading from './Loading.jsx';
import ErrorState from './ErrorState.jsx';

// Wraps every logged-in route. While the saved token is being checked it
// shows "Loading..." so the login page never flashes for a valid session.
export default function ProtectedRoute() {
  const { status, retry } = useAuth();
  const location = useLocation();

  if (status === 'checking') {
    return <Loading />;
  }

  if (status === 'error') {
    return (
      <ErrorState
        className="px-5 sm:px-6"
        message="Could not reach the server. Check your connection and try again."
        onRetry={retry}
      />
    );
  }

  if (status === 'anonymous') {
    // from lets the login page send the user back where they were going.
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  return <Outlet />;
}
