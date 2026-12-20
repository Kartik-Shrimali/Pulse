// Loading state from UI.md 3.11: muted text inside the area being loaded,
// never stale zeros. role="status" lets screen readers announce it politely.
export default function Loading({ label = 'Loading...', className = '' }) {
  return (
    <p role="status" className={`py-16 text-center text-text-muted ${className}`}>
      {label}
    </p>
  );
}
