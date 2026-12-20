import { useEffect } from 'react';
import { useAuth } from '../context/AuthContext.jsx';

// Placeholder for task 6.2. The real dashboard is built in task 7.3.
export default function Dashboard() {
  const { user, logout } = useAuth();

  useEffect(() => {
    document.title = 'Dashboard · Pulse';
  }, []);

  return (
    <main className="mx-auto max-w-[1200px] px-8 pt-10 pb-16">
      <h1 className="text-[28px] font-bold tracking-[-0.02em]">Monitors</h1>
      <p className="mt-1 text-text-muted">Logged in as {user?.name}</p>
      <button
        type="button"
        onClick={logout}
        className="mt-6 rounded-lg border border-border-strong px-[18px] py-[11px] font-medium text-text-secondary"
      >
        Log out
      </button>
    </main>
  );
}
