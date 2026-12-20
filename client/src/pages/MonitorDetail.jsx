import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import {
  deleteMonitor,
  getMonitor,
  listChecks,
  listIncidents,
  pauseMonitor,
  resumeMonitor,
} from '../api/monitors.js';
import { getApiError } from '../api/client.js';
import { usePolling } from '../hooks/usePolling.js';
import {
  NONE,
  NO_DATA,
  formatCount,
  formatDateTime,
  formatDuration,
  formatResponseTime,
  formatTimeRange,
  formatUptime,
} from '../utils/format.js';
import Alert from '../components/Alert.jsx';
import BackLink from '../components/BackLink.jsx';
import Button from '../components/Button.jsx';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import ErrorState from '../components/ErrorState.jsx';
import IncidentBanner from '../components/IncidentBanner.jsx';
import Loading from '../components/Loading.jsx';
import ResponseTimeChart from '../components/ResponseTimeChart.jsx';
import SectionCard from '../components/SectionCard.jsx';
import StatTile from '../components/StatTile.jsx';
import StatusBadge from '../components/StatusBadge.jsx';

const POLL_INTERVAL_MS = 30 * 1000;
const RECENT_CHECKS = 10;
// API.md 3.4: 1440 is a full day of 1 minute checks, the most the chart needs.
const CHART_CHECK_LIMIT = 1440;
const DAY_MS = 24 * 60 * 60 * 1000;

const RESOLUTION_LABELS = { recovered: 'recovered', paused: 'paused', url_changed: 'url changed' };

// A new id is a new page: the key resets all state (data, dialog, errors).
export default function MonitorDetailPage() {
  const { id } = useParams();
  return <MonitorDetail key={id} id={id} />;
}

// Everything the page shows, fetched together so it is all from one moment.
function useMonitorDetail(id) {
  const fetchDetail = useCallback(async () => {
    const since = new Date(Date.now() - DAY_MS);
    const [detail, recent, chart, incidents] = await Promise.all([
      getMonitor(id),
      listChecks(id, { limit: RECENT_CHECKS }),
      listChecks(id, { since, limit: CHART_CHECK_LIMIT }),
      listIncidents(id),
    ]);
    return {
      ...detail,
      recentChecks: recent.checks,
      chartChecks: chart.checks,
      incidents: incidents.incidents,
    };
  }, [id]);

  return usePolling(fetchDetail, POLL_INTERVAL_MS);
}

function settingsLine(monitor) {
  const expects = monitor.expectedStatusCode ?? '200 to 399';
  return `Every ${monitor.intervalMinutes} min · timeout ${monitor.timeoutSeconds} s · expects ${expects}`;
}

function MonitorDetail({ id }) {
  const navigate = useNavigate();
  const { data, error, isLoading, refetch } = useMonitorDetail(id);
  // 'pause' | 'resume' | 'delete' | null: which action is waiting for the API.
  const [busyAction, setBusyAction] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);

  const monitorName = data?.monitor.name;
  useEffect(() => {
    document.title = monitorName ? `${monitorName} · Pulse` : 'Monitor · Pulse';
  }, [monitorName]);

  async function togglePause() {
    const action = data.monitor.isPaused ? 'resume' : 'pause';
    setBusyAction(action);
    setActionError(null);
    try {
      await (action === 'pause' ? pauseMonitor(id) : resumeMonitor(id));
      // Pausing also closes an open incident, so reload everything, not just
      // the monitor. The button stays disabled until the new data is in.
      await refetch();
    } catch (err) {
      setActionError(getApiError(err).message);
    } finally {
      setBusyAction(null);
    }
  }

  async function confirmDelete() {
    setBusyAction('delete');
    setActionError(null);
    try {
      await deleteMonitor(id);
      navigate('/', { replace: true });
    } catch (err) {
      setIsConfirmingDelete(false);
      setActionError(getApiError(err).message);
      setBusyAction(null);
    }
  }

  let content;
  if (isLoading) {
    content = <Loading />;
  } else if (data === null) {
    const apiError = getApiError(error);
    // A missing monitor won't appear by trying again.
    content = (
      <ErrorState message={apiError.message} onRetry={apiError.code === 'NOT_FOUND' ? undefined : refetch} />
    );
  } else {
    content = (
      <DetailContent
        data={data}
        refreshError={error}
        actionError={actionError}
        busyAction={busyAction}
        onTogglePause={togglePause}
        onDelete={() => setIsConfirmingDelete(true)}
      />
    );
  }

  return (
    <main className="mx-auto flex max-w-[1200px] flex-col gap-6 px-5 pt-8 pb-16 sm:px-8">
      <BackLink to="/">All monitors</BackLink>
      {content}
      {data && (
        <ConfirmDialog
          open={isConfirmingDelete}
          title="Delete monitor"
          message={`Delete ${data.monitor.name}? This also deletes its check history and incidents.`}
          confirmLabel="Delete"
          busyLabel="Deleting..."
          isBusy={busyAction === 'delete'}
          onConfirm={confirmDelete}
          onCancel={() => setIsConfirmingDelete(false)}
        />
      )}
    </main>
  );
}

function DetailContent({ data, refreshError, actionError, busyAction, onTogglePause, onDelete }) {
  const { monitor, stats, openIncident } = data;
  // One "now" per render, so banner, chart and lists agree. Each poll
  // re-renders, which moves it forward.
  const now = Date.now();
  const isBusy = busyAction !== null;

  let pauseLabel = monitor.isPaused ? 'Resume' : 'Pause';
  if (busyAction === 'pause') pauseLabel = 'Pausing...';
  if (busyAction === 'resume') pauseLabel = 'Resuming...';

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-[28px] font-bold tracking-[-0.02em] break-words">{monitor.name}</h1>
            <StatusBadge status={monitor.status} isPaused={monitor.isPaused} />
          </div>
          <p className="mt-1.5 font-mono text-[13px] break-all text-text-muted">{monitor.url}</p>
          <p className="mt-1 text-[13px] text-text-muted">{settingsLine(monitor)}</p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Button variant="secondary" size="sm" to={`/monitors/${monitor.id}/edit`}>
            Edit
          </Button>
          <Button variant="secondary" size="sm" onClick={onTogglePause} disabled={isBusy}>
            {pauseLabel}
          </Button>
          <Button variant="danger" size="sm" onClick={onDelete} disabled={isBusy}>
            Delete
          </Button>
        </div>
      </div>

      {actionError && <Alert>{actionError}</Alert>}
      {refreshError && <Alert>{getApiError(refreshError).message} Showing the last data loaded.</Alert>}
      {openIncident && <IncidentBanner incident={openIncident} now={now} />}

      <section aria-label="Stats" className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <DetailTile label="Uptime 24h" value={formatUptime(stats.last24h.uptimePercent)} />
        <DetailTile label="Uptime 7d" value={formatUptime(stats.last7d.uptimePercent)} />
        <DetailTile label="Avg response 24h" value={formatResponseTime(stats.last24h.avgResponseTimeMs)} />
        <DetailTile label="Checks 24h" value={formatCount(stats.last24h.totalChecks)} />
      </section>

      <ResponseTimeChart checks={data.chartChecks} now={now} />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
        <RecentChecks checks={data.recentChecks} now={now} className="lg:col-span-3" />
        <IncidentList incidents={data.incidents} now={now} className="lg:col-span-2" />
      </div>
    </>
  );
}

// "No data yet" is a sentence in muted text; real values are mono (UI.md 4.3).
function DetailTile({ label, value }) {
  const isMissing = value === NO_DATA;
  return <StatTile label={label} value={value} size="md" mono={!isMissing} tone={isMissing ? 'muted' : 'default'} />;
}

function MissingValue() {
  return <span className="text-text-muted">{NONE}</span>;
}

const CHECK_HEADER = 'px-6 py-2.5 text-[12px] font-medium text-text-muted';
const CHECK_CELL = 'px-6 py-2.5 font-mono';

function RecentChecks({ checks, now, className }) {
  return (
    <SectionCard title="Recent checks" className={className}>
      {checks.length === 0 ? (
        <p className="px-6 py-10 text-center text-text-muted">No checks yet</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] border-collapse text-left">
            <thead>
              <tr>
                <th scope="col" className={CHECK_HEADER}>Time</th>
                <th scope="col" className={CHECK_HEADER}>Result</th>
                <th scope="col" className={CHECK_HEADER}>Status</th>
                <th scope="col" className={`${CHECK_HEADER} text-right`}>Response</th>
                <th scope="col" className={CHECK_HEADER}>Error</th>
              </tr>
            </thead>
            <tbody>
              {checks.map((check) => (
                <tr key={check.id} className="border-t border-divider">
                  <td className={`${CHECK_CELL} text-text-secondary`}>
                    <time dateTime={check.checkedAt}>{formatDateTime(check.checkedAt, now)}</time>
                  </td>
                  <td className={`${CHECK_CELL} ${check.result === 'up' ? 'text-accent' : 'text-danger'}`}>
                    {check.result === 'up' ? 'Up' : 'Down'}
                  </td>
                  <td className={`${CHECK_CELL} text-text-secondary`}>
                    {check.statusCode ?? <MissingValue />}
                  </td>
                  <td className={`${CHECK_CELL} text-right text-text-secondary`}>
                    {check.responseTimeMs === null ? <MissingValue /> : formatResponseTime(check.responseTimeMs)}
                  </td>
                  <td className={`${CHECK_CELL} text-danger-text`}>{check.error ?? <MissingValue />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </SectionCard>
  );
}

function IncidentList({ incidents, now, className }) {
  return (
    <SectionCard title="Incidents" className={className}>
      {incidents.length === 0 ? (
        <p className="px-6 py-10 text-center text-text-muted">No incidents yet</p>
      ) : (
        <ul>
          {incidents.map((incident, index) => (
            <IncidentItem key={incident.id} incident={incident} now={now} isFirst={index === 0} />
          ))}
        </ul>
      )}
    </SectionCard>
  );
}

function IncidentItem({ incident, now, isFirst }) {
  const isOpen = incident.status === 'open';
  // An open incident has no durationSeconds yet, so it is measured up to now.
  const seconds = isOpen
    ? Math.max(0, (now - new Date(incident.startedAt).getTime()) / 1000)
    : incident.durationSeconds;
  const title = isOpen ? 'Ongoing' : `Resolved · ${RESOLUTION_LABELS[incident.resolution] ?? incident.resolution}`;

  return (
    <li className={`px-6 py-4 ${isFirst ? '' : 'border-t border-divider'}`}>
      <div className="flex items-baseline justify-between gap-3">
        <p className={`font-semibold ${isOpen ? 'text-danger-text' : 'text-text'}`}>{title}</p>
        <p className="shrink-0 font-mono text-text-secondary">{formatDuration(seconds)}</p>
      </div>
      <p className="mt-1 text-[13px] break-words text-text-muted">
        {formatTimeRange(incident.startedAt, incident.resolvedAt, now)} ·{' '}
        <span className="font-mono">{incident.cause}</span>
      </p>
    </li>
  );
}
