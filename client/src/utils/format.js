// Display formats from UI.md section 7. Every function takes plain values
// from the API (numbers, ISO strings or null) and returns text.

export const NO_DATA = 'No data yet';
export const NONE = 'none';

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

function isMissing(value) {
  return value === null || value === undefined;
}

// 98.6123 -> "98.61%". null means no checks in the window, which must never
// be shown as "0%" (UI.md 3.11).
export function formatUptime(percent) {
  if (isMissing(percent)) return NO_DATA;
  return `${Number(percent).toFixed(2)}%`;
}

// 156.4 -> "156 ms"
export function formatResponseTime(ms) {
  if (isMissing(ms)) return NO_DATA;
  return `${Math.round(ms)} ms`;
}

// "20 s ago", "3 min ago", "2 h ago", "4 d ago". now is a parameter so the
// caller decides when "now" is (and tests could pass a fixed time).
export function formatRelativeTime(date, now = Date.now()) {
  if (isMissing(date)) return 'Never';
  // A clock slightly behind the server's could give a negative gap.
  const elapsed = Math.max(0, new Date(now).getTime() - new Date(date).getTime());
  if (elapsed < MINUTE) return `${Math.floor(elapsed / SECOND)} s ago`;
  if (elapsed < HOUR) return `${Math.floor(elapsed / MINUTE)} min ago`;
  if (elapsed < DAY) return `${Math.floor(elapsed / HOUR)} h ago`;
  return `${Math.floor(elapsed / DAY)} d ago`;
}

// 840 -> "14 min", 4800 -> "1 h 20 min". Under a minute shows "< 1 min"
// rather than "0 min", which would read as "no time at all".
export function formatDuration(seconds) {
  if (isMissing(seconds)) return NONE;
  const totalMinutes = Math.floor(seconds / 60);
  if (totalMinutes < 1) return '< 1 min';
  if (totalMinutes < 60) return `${totalMinutes} min`;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return minutes === 0 ? `${hours} h` : `${hours} h ${minutes} min`;
}

// en-US is fixed so the format matches UI.md ("3:41 PM") on every machine;
// the time itself is still the browser's local time.
const clockFormat = new Intl.DateTimeFormat('en-US', {
  hour: 'numeric',
  minute: '2-digit',
});

const dateTimeFormat = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});

// "3:41 PM"
export function formatClockTime(date) {
  if (isMissing(date)) return NONE;
  return clockFormat.format(new Date(date));
}

// "3:41 PM" for today, "Dec 18, 11:02 PM" for anything older.
export function formatDateTime(date, now = Date.now()) {
  if (isMissing(date)) return NONE;
  const value = new Date(date);
  return value.toDateString() === new Date(now).toDateString()
    ? clockFormat.format(value)
    : dateTimeFormat.format(value);
}

// Any value that may be null in a table cell: shows "none" instead.
export function orNone(value) {
  return isMissing(value) || value === '' ? NONE : String(value);
}

// "Dec 18, 11:02 PM to 11:08 PM": the end only repeats the date when the
// incident ran past midnight.
export function formatTimeRange(start, end, now = Date.now()) {
  const from = formatDateTime(start, now);
  if (isMissing(end)) return from;
  const sameDay = new Date(start).toDateString() === new Date(end).toDateString();
  return `${from} to ${sameDay ? formatClockTime(end) : formatDateTime(end, now)}`;
}

// 1440 -> "1,440"
export function formatCount(value) {
  if (isMissing(value)) return NO_DATA;
  return Number(value).toLocaleString('en-US');
}
