import { Link } from 'react-router';

// The small "← All monitors" link at the top of the form and detail pages.
export default function BackLink({ to, children }) {
  return (
    <Link to={to} className="self-start rounded text-[13px] text-text-muted hover:text-text">
      <span aria-hidden="true">← </span>
      {children}
    </Link>
  );
}
