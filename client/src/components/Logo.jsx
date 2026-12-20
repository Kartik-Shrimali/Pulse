// The heartbeat mark from UI.md 3.1. The viewBox stays 28x28, so the 48px
// login version is the same drawing scaled up.
export default function Logo({ size = 28, showName = true }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <svg width={size} height={size} viewBox="0 0 28 28" fill="none" aria-hidden="true">
        <rect width="28" height="28" rx="8" fill="#13261F" />
        <path
          d="M4 15h5l2.5-6 4 11 3-8 1.5 3H24"
          stroke="#4ADE9B"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      {showName && <span className="text-[18px] font-bold text-text">Pulse</span>}
    </span>
  );
}
