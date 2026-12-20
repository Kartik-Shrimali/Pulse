import { useCallback, useEffect } from 'react';
import { Link } from 'react-router';
import { listMonitors } from '../api/monitors.js';
import { getApiError } from '../api/client.js';
import { usePolling } from '../hooks/usePolling.js';
import { formatRelativeTime, formatResponseTime, formatUptime, NO_DATA } from '../utils/format.js';
import Alert from '../components/Alert.jsx';
import Button from '../components/Button.jsx';
import ErrorState from '../components/ErrorState.jsx';
import Loading from '../components/Loading.jsx';
import StatTile from '../components/StatTile.jsx';
import StatusBadge from '../components/StatusBadge.jsx';

const POLL_INTERVAL_MS = 30 * 1000;
// The per-user limit from PRD/API.md (MONITOR_LIMIT_REACHED).
const MONITOR_LIMIT = 10;

function PlusIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
      <path d="M7 1.5v11M1.5 7h11" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function AddMonitorButton() {
  return (
    <Button to="/monitors/new">
      <PlusIcon />
      Add monitor
    </Button>
  );
}

// Paused monitors count only as Paused, whatever their last status was,
// matching how StatusBadge shows them.
function countMonitors(monitors) {
  const counts = { total: monitors.length, up: 0, down: 0, paused: 0 };
  for (const monitor of monitors) {
    if (monitor.isPaused) counts.paused += 1;
    else if (monitor.status === 'up') counts.up += 1;
    else if (monitor.status === 'down') counts.down += 1;
  }
  return counts;
}

// "No data yet" is a sentence, not a number, so it is not set in mono.
function NumberCell({ text, isPaused }) {
  const isMissing = text === NO_DATA;
  const colour = isMissing || isPaused ? 'text-text-faint' : 'text-text-secondary';
  return (
    <td className={`px-5 py-4 text-right ${isMissing ? 'text-text-muted' : `font-mono ${colour}`}`}>
      {text}
    </td>
  );
}

function MonitorRow({ monitor, now }) {
  const { isPaused, stats24h } = monitor;
  // GET /monitors has no incident details, so a down row only says
  // "Incident ongoing" (UI.md 4.2); the detail page shows the rest.
  const isDown = !isPaused && monitor.status === 'down';

  return (
    <tr className={`border-t border-divider ${isDown ? 'bg-danger-row' : ''}`}>
      <td className="px-5 py-4">
        <Link
          to={`/monitors/${monitor.id}`}
          className={`rounded font-semibold break-words hover:text-accent-hover ${isPaused ? 'text-text-muted' : 'text-text'}`}
        >
          {monitor.name}
        </Link>
        <p className={`mt-0.5 break-all font-mono text-[12px] ${isPaused ? 'text-text-faint' : 'text-text-muted'}`}>
          {monitor.url}
        </p>
        {isDown && <p className="mt-1 text-[12px] text-danger-text">Incident ongoing</p>}
      </td>
      <td className="px-5 py-4">
        <StatusBadge status={monitor.status} isPaused={isPaused} />
      </td>
      <NumberCell text={formatUptime(stats24h?.uptimePercent)} isPaused={isPaused} />
      <NumberCell text={formatResponseTime(stats24h?.avgResponseTimeMs)} isPaused={isPaused} />
      <td className="px-5 py-4 text-right text-text-muted">
        {monitor.lastCheckedAt ? (
          <time dateTime={monitor.lastCheckedAt} title={new Date(monitor.lastCheckedAt).toLocaleString()}>
            {formatRelativeTime(monitor.lastCheckedAt, now)}
          </time>
        ) : (
          'Never'
        )}
      </td>
    </tr>
  );
}

const HEADER_CELL = 'px-5 py-4 text-[12px] font-medium uppercase tracking-[0.06em] text-text-muted';

function MonitorTable({ monitors }) {
  // One "now" per render, so every row is measured from the same moment.
  // Each poll re-renders, which also moves the relative times forward.
  const now = Date.now();
  return (
    <div className="overflow-hidden rounded-xl border border-border bg-surface">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] border-collapse text-left">
          <thead>
            <tr>
              <th scope="col" className={`${HEADER_CELL} w-[36%]`}>Monitor</th>
              <th scope="col" className={HEADER_CELL}>Status</th>
              <th scope="col" className={`${HEADER_CELL} text-right`}>Uptime 24h</th>
              <th scope="col" className={`${HEADER_CELL} text-right`}>Avg response</th>
              <th scope="col" className={`${HEADER_CELL} text-right`}>Last check</th>
            </tr>
          </thead>
          <tbody>
            {monitors.map((monitor) => (
              <MonitorRow key={monitor.id} monitor={monitor} now={now} />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function EmptyState() {
  return (
    <div className="flex flex-col items-center gap-5 rounded-xl border border-border bg-surface px-6 py-12 text-center">
      <p className="text-text-muted">No monitors yet. Add your first URL and Pulse will start checking it.</p>
      <AddMonitorButton />
    </div>
  );
}

function MonitorsOverview({ monitors, refreshError }) {
  const counts = countMonitors(monitors);
  return (
    <>
      {refreshError && (
        <Alert>
          {getApiError(refreshError).message} Showing the last data loaded.
        </Alert>
      )}
      <section aria-label="Summary" className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <StatTile label="Total" value={counts.total} />
        <StatTile label="Up" value={counts.up} tone="up" />
        {/* Red only when something is actually down: a red "0" would look
            like an alarm on a healthy dashboard. */}
        <StatTile label="Down" value={counts.down} tone={counts.down > 0 ? 'down' : 'default'} />
        <StatTile label="Paused" value={counts.paused} tone="paused" />
      </section>
      <MonitorTable monitors={monitors} />
    </>
  );
}

export default function Dashboard() {
  useEffect(() => {
    document.title = 'Dashboard · Pulse';
  }, []);

  const fetchMonitors = useCallback(async () => (await listMonitors()).monitors, []);
  const { data: monitors, error, isLoading, refetch } = usePolling(fetchMonitors, POLL_INTERVAL_MS);

  let content;
  if (isLoading) {
    content = <Loading />;
  } else if (monitors === null) {
    // The first load failed, so there is nothing to show yet.
    content = <ErrorState message={getApiError(error).message} onRetry={refetch} />;
  } else if (monitors.length === 0) {
    content = <EmptyState />;
  } else {
    content = <MonitorsOverview monitors={monitors} refreshError={error} />;
  }

  return (
    <main className="mx-auto flex max-w-[1200px] flex-col gap-7 px-5 pt-10 pb-16 sm:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-bold tracking-[-0.02em]">Monitors</h1>
          {monitors !== null && (
            <p className="mt-1 text-text-muted">
              {monitors.length} of {MONITOR_LIMIT} monitors · updates every 30 seconds
            </p>
          )}
        </div>
        <AddMonitorButton />
      </div>
      {content}
    </main>
  );
}
