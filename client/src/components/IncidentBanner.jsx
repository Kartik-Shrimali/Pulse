import { formatDateTime, formatDuration } from '../utils/format.js';

// The open incident banner on the detail page (UI.md 3.9). Only rendered
// when GET /monitors/:id returns an openIncident.
function WarningIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true" className="mt-0.5 shrink-0 text-danger">
      <path
        d="M10 2.75 18 16.5H2L10 2.75Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path d="M10 8v4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="10" cy="14.25" r="0.9" fill="currentColor" />
    </svg>
  );
}

// "2 failed checks in a row" is fixed: an incident opens after the second
// failure in a row (PRD.md 7, checker/incidentLogic.js).
export default function IncidentBanner({ incident, now }) {
  const ongoingSeconds = Math.max(0, (now - new Date(incident.startedAt).getTime()) / 1000);
  return (
    <div
      role="status"
      className="flex gap-3.5 rounded-xl border border-danger-border bg-danger-surface px-5 py-4"
    >
      <WarningIcon />
      <div>
        <p className="font-semibold text-danger-text-strong">
          Incident ongoing for {formatDuration(ongoingSeconds)}
        </p>
        <p className="mt-0.5 text-[13px] text-danger-text-soft">
          Started {formatDateTime(incident.startedAt, now)} after 2 failed checks in a row · cause{' '}
          <span className="font-mono">{incident.cause}</span>
        </p>
      </div>
    </div>
  );
}
