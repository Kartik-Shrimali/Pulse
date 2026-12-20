// Status pill from UI.md 3.4. Each status has a text label, so it never
// relies on colour alone.
const STYLES = {
  up: { label: 'Up', classes: 'bg-accent-tint text-accent', dot: 'bg-accent' },
  down: { label: 'Down', classes: 'bg-danger-tint text-danger', dot: 'bg-danger' },
  pending: { label: 'Pending', classes: 'bg-warning-tint text-warning', dot: 'bg-warning' },
};

function PauseIcon() {
  return (
    <svg width="8" height="8" viewBox="0 0 8 8" aria-hidden="true">
      <rect x="1" y="0.5" width="2" height="7" rx="0.5" fill="currentColor" />
      <rect x="5" y="0.5" width="2" height="7" rx="0.5" fill="currentColor" />
    </svg>
  );
}

const PILL = 'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-semibold leading-none';

export default function StatusBadge({ status, isPaused = false }) {
  // A paused monitor keeps its last status in the database, but the user
  // stopped it, so Paused always wins.
  if (isPaused) {
    return (
      <span className={`${PILL} bg-paused-tint text-paused`}>
        <PauseIcon />
        Paused
      </span>
    );
  }

  const style = STYLES[status] ?? STYLES.pending;
  return (
    <span className={`${PILL} ${style.classes}`}>
      <span className={`size-[7px] rounded-full ${style.dot}`} aria-hidden="true" />
      {style.label}
    </span>
  );
}
