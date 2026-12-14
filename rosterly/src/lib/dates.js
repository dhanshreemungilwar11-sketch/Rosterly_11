// Date helpers. All roster dates are local calendar dates stored as "YYYY-MM-DD".
// We never do arithmetic on Date objects with time zones; we build dates at noon
// local time so DST or UTC offsets can never shift a day.

export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const WEEKDAYS_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const pad = (n) => String(n).padStart(2, '0');

export function toISO(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parseISO(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d, 12, 0, 0);
}

export function weekdayOf(iso) {
  return parseISO(iso).getDay();
}

export function addDays(iso, n) {
  const d = parseISO(iso);
  d.setDate(d.getDate() + n);
  return toISO(d);
}

export function diffDays(a, b) {
  return Math.round((parseISO(b) - parseISO(a)) / 86400000);
}

/** "2027-01" -> ["2027-01-01", ... "2027-01-31"] */
export function monthDates(month) {
  const [y, m] = month.split('-').map(Number);
  const days = new Date(y, m, 0).getDate();
  return Array.from({ length: days }, (_, i) => `${y}-${pad(m)}-${pad(i + 1)}`);
}

export function shiftMonth(month, delta) {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1, 12);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

export function monthOf(iso) {
  return iso.slice(0, 7);
}

export function monthLabel(month) {
  const [y, m] = month.split('-').map(Number);
  return `${MONTHS[m - 1]} ${y}`;
}

/**
 * Split a month into Monday–Sunday week segments, clipped to the month.
 * Weekly-off rules are evaluated per segment.
 */
export function monthWeeks(month) {
  const dates = monthDates(month);
  const weeks = [];
  let current = [];
  for (const iso of dates) {
    if (weekdayOf(iso) === 1 && current.length) {
      weeks.push(current);
      current = [];
    }
    current.push(iso);
  }
  if (current.length) weeks.push(current);
  return weeks;
}

export function rangeDates(start, end) {
  const out = [];
  let cur = start;
  let guard = 0;
  while (cur <= end && guard < 400) {
    out.push(cur);
    cur = addDays(cur, 1);
    guard++;
  }
  return out;
}

export function fmtDate(iso, opts = { day: 'numeric', month: 'short' }) {
  if (!iso) return '—';
  return parseISO(iso).toLocaleDateString('en-IN', opts);
}

export function fmtDateLong(iso) {
  return fmtDate(iso, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}

export function fmtDay(iso) {
  return fmtDate(iso, { weekday: 'short', day: 'numeric', month: 'short' });
}

export function fmtDateTime(ts) {
  const d = new Date(ts);
  return d.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export function relativeTime(ts) {
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 60) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24);
  return `${d}d ago`;
}
