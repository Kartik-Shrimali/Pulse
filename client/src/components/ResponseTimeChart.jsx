import { useState } from 'react';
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
import { useMediaQuery } from '../hooks/useMediaQuery.js';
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

const MARGIN = { top: 8, right: 8, bottom: 0, left: 0 };
const Y_AXIS_WIDTH = 64;
// On a 24 hour axis a 3 minute outage is about 2px on desktop and under 1px
// on a phone, so it would be invisible. Every band is drawn at least this wide.
const MIN_BAND_PX = 6;
// Used before the chart has measured itself (the first render).
const FALLBACK_PLOT_WIDTH = 1000;
// With no successful check there is nothing to scale the y axis by, and
// Recharts would drop its labels. This keeps a readable 0 to 400 ms axis.
// It only works together with allowDataOverflow on the YAxis (see there).
const EMPTY_Y_DOMAIN = [0, 400];
const EMPTY_Y_TICKS = [0, 100, 200, 300, 400];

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

// Makes every band at least minMs wide so it can be seen. A short band grows
// around its middle and stays inside the window; bands that then overlap are
// merged, so the red never doubles up. Only the drawing changes: the real
// times are still in the checks table and the incident list.
function widenBands(bands, minMs, windowStart, windowEnd) {
  const widened = bands
    .map(({ start, end }) => {
      let from = Math.max(start, windowStart);
      let to = Math.min(end, windowEnd);
      if (to - from < minMs) {
        const middle = (from + to) / 2;
        from = middle - minMs / 2;
        to = middle + minMs / 2;
        if (from < windowStart) {
          from = windowStart;
          to = windowStart + minMs;
        }
        if (to > windowEnd) {
          to = windowEnd;
          from = windowEnd - minMs;
        }
      }
      return { start: from, end: to };
    })
    .sort((a, b) => a.start - b.start);

  const merged = [];
  for (const band of widened) {
    const last = merged[merged.length - 1];
    if (last && band.start <= last.end) last.end = Math.max(last.end, band.end);
    else merged.push({ ...band });
  }
  return merged;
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
  // Under 640px five x labels overlap, so phones get three.
  const isWide = useMediaQuery('(min-width: 640px)');
  // Width of the plotting area in px, measured by ResponsiveContainer.
  const [plotWidth, setPlotWidth] = useState(null);

  const start = now - WINDOW;
  const ticks = isWide
    ? [start, now - 18 * HOUR, now - 12 * HOUR, now - 6 * HOUR, now]
    : [start, now - 12 * HOUR, now];

  const points = toPoints(checks);
  const hasResponseTimes = points.some((point) => point.responseTimeMs !== null);
  const minBandMs = (MIN_BAND_PX / (plotWidth ?? FALLBACK_PLOT_WIDTH)) * WINDOW;
  const bands = widenBands(findDowntime(checks, now), minBandMs, start, now);

  function handleResize(width) {
    setPlotWidth(Math.max(1, width - Y_AXIS_WIDTH - MARGIN.left - MARGIN.right));
  }

  return (
    <SectionCard title="Response time, last 24 hours" aside={<Legend />}>
      <div className="px-6 pt-5 pb-4">
        {checks.length === 0 ? (
          <p className="flex h-[240px] items-center justify-center text-text-muted">
            No checks in the last 24 hours yet
          </p>
        ) : (
          <div role="img" aria-label={describe(checks)} className="h-[240px]">
            <ResponsiveContainer width="100%" height="100%" onResize={handleResize}>
              <LineChart data={points} margin={MARGIN}>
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
                  width={Y_AXIS_WIDTH}
                  allowDecimals={false}
                  domain={hasResponseTimes ? [0, 'auto'] : EMPTY_Y_DOMAIN}
                  ticks={hasResponseTimes ? undefined : EMPTY_Y_TICKS}
                  // Recharts only uses a fixed domain without data when
                  // allowDataOverflow is on; otherwise it throws the domain
                  // away, the y axis gets no scale, and neither the labels nor
                  // the full-height downtime band are drawn. It stays off when
                  // there is data, so a slow check above 400 ms is never cut.
                  allowDataOverflow={!hasResponseTimes}
                />
                {bands.map((band) => (
                  <ReferenceArea
                    key={band.start}
                    // widenBands keeps every band inside the window; one
                    // outside it would be dropped by Recharts.
                    x1={band.start}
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
