// Form level and page level errors (UI.md 3.9). role="alert" makes screen
// readers announce it as soon as it appears.
export function CircleIcon({ className = '' }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <circle cx="8" cy="8" r="6.25" stroke="currentColor" strokeWidth="1.5" />
      <path d="M8 4.75v4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="8" cy="11.25" r="0.9" fill="currentColor" />
    </svg>
  );
}

export default function Alert({ children, className = '' }) {
  return (
    <div
      role="alert"
      className={`flex items-center gap-2.5 rounded-lg border border-danger-border bg-danger-surface px-3.5 py-2.5 text-[13px] text-danger-text-strong ${className}`}
    >
      <CircleIcon />
      <span>{children}</span>
    </div>
  );
}
