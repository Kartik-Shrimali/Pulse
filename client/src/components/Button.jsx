import { Link } from 'react-router';

// Variants and sizes from UI.md 3.3. "sm" is the detail page action size.
const VARIANTS = {
  primary: 'bg-accent font-semibold text-accent-on',
  secondary: 'border border-border-strong font-medium text-text-secondary',
  danger: 'border border-danger-border font-medium text-danger',
};

const SIZES = {
  md: 'px-[18px] py-[11px]',
  sm: 'px-4 py-2.5',
};

// Renders a router <Link> when given `to` (navigation), otherwise a real
// <button> (an action), as UI.md 6 asks.
export default function Button({
  variant = 'primary',
  size = 'md',
  to,
  type = 'button',
  className = '',
  children,
  ...rest
}) {
  const classes = [
    'inline-flex items-center justify-center gap-2 rounded-lg leading-[1.5]',
    'disabled:cursor-not-allowed disabled:opacity-50',
    VARIANTS[variant],
    SIZES[size],
    className,
  ].join(' ');

  if (to) {
    return (
      <Link to={to} className={classes} {...rest}>
        {children}
      </Link>
    );
  }

  return (
    <button type={type} className={classes} {...rest}>
      {children}
    </button>
  );
}
