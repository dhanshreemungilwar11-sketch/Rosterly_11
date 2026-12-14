// Conversions between the frontend's formats and database columns.
//   Calendar dates: "YYYY-MM-DD" strings  <->  DATE columns (UTC midnight Date objects)
//   Instants:       epoch milliseconds     <->  DATETIME(3) columns
export const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
export const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

export function toDbDate(iso) {
  if (iso === null || iso === undefined || iso === '') return null;
  if (!ISO_DATE.test(iso)) throw new Error(`Invalid date "${iso}"`);
  const d = new Date(`${iso}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== iso) throw new Error(`Invalid date "${iso}"`);
  return d;
}

export function fromDbDate(d) {
  return d ? d.toISOString().slice(0, 10) : null;
}

export function toDbInstant(ms) {
  if (ms === null || ms === undefined) return null;
  const d = new Date(typeof ms === 'number' ? ms : Date.parse(ms));
  return Number.isNaN(d.getTime()) ? null : d;
}

export function fromDbInstant(d) {
  return d ? d.getTime() : null;
}

export function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

export function isValidISODate(iso) {
  try {
    return !!toDbDate(iso);
  } catch {
    return false;
  }
}

export function monthBounds(month) {
  const [y, m] = month.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { start: `${month}-01`, end: `${month}-${String(last).padStart(2, '0')}` };
}
