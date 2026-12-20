import { Link } from 'react-router';
import { useAuth } from '../context/AuthContext.jsx';
import Logo from './Logo.jsx';
import Button from './Button.jsx';

// Top bar on every logged-in page (UI.md 3.2). flex-wrap lets the name and
// button drop under the logo on narrow phones.
export default function Header() {
  const { user, logout } = useAuth();

  return (
    <header className="border-b border-border bg-bg-header">
      <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-3 px-8 py-4">
        <Link to="/" aria-label="Pulse, all monitors" className="rounded-lg">
          <Logo />
        </Link>
        <div className="flex flex-wrap items-center gap-4">
          {user && <span className="text-text-muted">{user.name}</span>}
          <Button variant="secondary" size="sm" onClick={logout}>
            Log out
          </Button>
        </div>
      </div>
    </header>
  );
}
