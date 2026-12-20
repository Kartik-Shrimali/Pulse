import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceArea,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatClockTime, formatResponseTime } from '../utils/format.js';
import SectionCard from './SectionCard.jsx';

// Recharts draws SVG and needs real colour values, not Tailwind classes.
// These are the UI.md 2.1 tokens they stand for.
const ACCENT = '#4ADE9B'; // accent
const GRID = '#22262E'; // border
const AXIS_TEXT = '#9BA3AF'; // text-muted
const CURSOR = '#2A2F38'; // border-strong
const DOWNTIME_FILL = 'rgba(248,81,73,0.18)'; // UI.md 3.10

const HOUR = 60 * 60 * 1000;
const WINDOW = 24 * HOUR;

// checks come newest first from the API; the chart wants oldest first.
// A failed check has responseTimeMs null, so the line breaks there.
function toPoints(checks) {
  return checks
    .map((check) => ({
      time: new Date(check.checkedAt).getTime(),
      responseTimeMs: check.result === 'up' ? check.responseTimeMs : null,
    }))
    .reverse();
}

// Each run of failed checks becomes one shaded band, from the first failure
// to the next good check, or to now if it is still failing.
function findDowntime(checks, now) {
  const bands = [];
  let start = null;
  for (let i = checks.length - 1; i >= 0; i -= 1) {
    const check = checks[i];
    const time = new Date(check.checkedAt).getTime();
    if (check.result === 'down' && start === null) start = time;
    if (check.result === 'up' && start !== null) {
      bands.push({ start, end: time });
      start = null;
    }
  }
  if (start !== null) bands.push({ start, end: now });
  return bands;
}

function formatXTick(time, now) {
  const hoursAgo = Math.round((now - time) / HOUR);
  if (hoursAgo === 0) return 'Now';
  if (hoursAgo === 24) return '24h ago';
  return `${hoursAgo}h`;
}

function formatYTick(ms) {
  return ms === 0 ? '0' : `${ms} ms`;
}

function ChartTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const point = payload[0].payload;
  return (
    <div className="rounded-lg border border-border-strong bg-bg px-3 py-2 text-[12px]">
      <p className="font-mono text-text-muted">{formatClockTime(point.time)}</p>
      <p className={`font-mono ${point.responseTimeMs === null ? 'text-danger-text' : 'text-text'}`}>
        {point.responseTimeMs === null ? 'Failed check' : formatResponseTime(point.responseTimeMs)}
      </p>
    </div>
  );
}

function Legend() {
  return (
    <div className="flex items-center gap-4 text-[12px] text-text-muted" aria-hidden="true">
      <span className="flex items-center gap-1.5">
        <span className="h-0.5 w-3.5 rounded-full bg-accent" />
        Response time
      </span>
      <span className="flex items-center gap-1.5">
        <span className="size-3 rounded-sm border border-danger-border" style={{ background: DOWNTIME_FILL }} />
        Downtime
      </span>
    </div>
  );
}

// A sentence for screen readers, since they can't see the line.
function describe(checks) {
  const failed = checks.filter((check) => check.result === 'down').length;
  const times = checks.filter((check) => check.result === 'up').map((check) => check.responseTimeMs);
  const average = times.length ? Math.round(times.reduce((sum, ms) => sum + ms, 0) / times.length) : null;
  const parts = [`${checks.length} checks in the last 24 hours`, `${failed} failed`];
  if (average !== null) parts.push(`average response time ${average} ms`);
  return `Response time chart: ${parts.join(', ')}.`;
}

// Response time over the last 24 hours (UI.md 3.10). checks are the
// monitor's checks since 24 hours ago, newest first, as the API sends them.
export default function ResponseTimeChart({ checks, now }) {
  const start = now - WINDOW;
  const ticks = [start, now - 18 * HOUR, now - 12 * HOUR, now - 6 * HOUR, now];

  return (
    <SectionCard title="Response time, last 24 hours" aside={<Legend />}>
      <div className="px-6 pt-5 pb-4">
        {checks.length === 0 ? (
          <p className="flex h-[240px] items-center justify-center text-text-muted">
            No checks in the last 24 hours yet
          </p>
        ) : (
          <div role="img" aria-label={describe(checks)} className="h-[240px]">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={toPoints(checks)} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                <CartesianGrid vertical={false} stroke={GRID} />
                <XAxis
                  dataKey="time"
                  type="number"
                  scale="time"
                  domain={[start, now]}
                  ticks={ticks}
                  tickFormatter={(time) => formatXTick(time, now)}
                  tick={{ fill: AXIS_TEXT, fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
                  axisLine={{ stroke: GRID }}
                  tickLine={false}
                  allowDataOverflow
                />
                <YAxis
                  tickFormatter={formatYTick}
                  tick={{ fill: AXIS_TEXT, fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
                  axisLine={false}
                  tickLine={false}
                  width={64}
                  allowDecimals={false}
                />
                {findDowntime(checks, now).map((band) => (
                  <ReferenceArea
                    key={band.start}
                    // A band that began before the window is cut at its edge,
                    // or Recharts would drop it.
                    x1={Math.max(band.start, start)}
                    x2={band.end}
                    fill={DOWNTIME_FILL}
                    fillOpacity={1}
                    strokeOpacity={0}
                  />
                ))}
                <Tooltip content={<ChartTooltip />} cursor={{ stroke: CURSOR }} isAnimationActive={false} />
                <Line
                  type="linear"
                  dataKey="responseTimeMs"
                  stroke={ACCENT}
                  strokeWidth={2}
                  dot={false}
                  activeDot={{ r: 4, fill: ACCENT, stroke: '#12151A', strokeWidth: 2 }}
                  connectNulls={false}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </SectionCard>
  );
}
