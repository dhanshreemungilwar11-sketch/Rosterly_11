// Operating-calendar rules.
//
// A calendar answers one question: "does this brand-process need coverage on this date?"
// Calendars are data (workspace.calendars), so an operations manager can add a new
// pattern (e.g. "Tue–Sun, holidays worked") without code changes.
//
// The brand's operating calendar is deliberately separate from an employee's schedule:
// a brand can operate 7 days a week while each employee works 6 and rotates a weekly off.

import { weekdayOf } from '../lib/dates.js';

/** Default calendar templates shipped with the sample workspace. */
export const DEFAULT_CALENDARS = [
  { id: 'ALL_DAYS', name: '365-day operations', short: '365 days', days: [0, 1, 2, 3, 4, 5, 6], holidays: 'work', description: 'Every day including Sundays and public holidays.' },
  { id: 'NO_HOLIDAYS', name: 'Daily, public holidays off', short: 'Daily · holidays off', days: [0, 1, 2, 3, 4, 5, 6], holidays: 'off', description: 'Every day of the week except applicable public holidays.' },
  { id: 'MON_SAT', name: 'Mon–Sat, Sundays & holidays off', short: 'Mon–Sat', days: [1, 2, 3, 4, 5, 6], holidays: 'off', description: 'Monday to Saturday. Sundays and public holidays are off.' },
  { id: 'MON_FRI', name: 'Mon–Fri, weekends & holidays off', short: 'Mon–Fri', days: [1, 2, 3, 4, 5], holidays: 'off', description: 'Weekdays only. Weekends and public holidays are off.' },
];

/**
 * Holidays that apply to a brand-process on a date.
 * Empty brandIds / processIds on a holiday mean "all brands" / "all processes".
 */
export function holidaysFor(ctx, bp, iso) {
  const list = ctx.holidaysByDate.get(iso);
  if (!list) return [];
  return list.filter((h) => (!h.brandIds?.length || h.brandIds.includes(bp.brandId)) && (!h.processIds?.length || h.processIds.includes(bp.processId)));
}

export function calendarOf(ctx, id) {
  return ctx.calById.get(id) || ctx.calById.get('ALL_DAYS') || DEFAULT_CALENDARS[0];
}

/** Does the calendar include this weekday? (ignores holidays) */
export function calendarHasWeekday(cal, iso) {
  return cal.days.includes(weekdayOf(iso));
}

/**
 * Does a brand-process require coverage on this date?
 * Returns { operates, holiday } where holiday is the holiday that closed it (if any).
 */
export function operatingStatus(ctx, bp, iso) {
  const key = bp.id + '|' + iso;
  const cached = ctx._opCache.get(key);
  if (cached) return cached;
  let result;
  const brand = ctx.brandById.get(bp.brandId);
  if (!bp.active || !brand || brand.status !== 'active') {
    result = { operates: false, holiday: null, reason: 'inactive' };
  } else {
    const cal = calendarOf(ctx, bp.calendarId);
    if (!calendarHasWeekday(cal, iso)) {
      result = { operates: false, holiday: null, reason: 'closed-day' };
    } else {
      const hols = holidaysFor(ctx, bp, iso);
      if (hols.length && cal.holidays === 'off') result = { operates: false, holiday: hols[0], reason: 'holiday' };
      else result = { operates: true, holiday: hols[0] || null, reason: null };
    }
  }
  ctx._opCache.set(key, result);
  return result;
}

export function operates(ctx, bp, iso) {
  return operatingStatus(ctx, bp, iso).operates;
}

/** Minimum staff a brand-process needs on a date (0 when it doesn't operate). */
export function requiredStaff(ctx, bp, iso) {
  if (!operates(ctx, bp, iso)) return 0;
  const wd = weekdayOf(iso);
  const override = bp.dayMins?.[wd];
  return typeof override === 'number' ? override : bp.minStaff;
}

/** Is an employee generally available to work on this date (their availability pattern)? */
export function employeeAvailableOn(ctx, emp, iso) {
  const cal = calendarOf(ctx, emp.availability || 'ALL_DAYS');
  return calendarHasWeekday(cal, iso);
}

export function shiftHours(shift) {
  if (!shift) return { start: 9, end: 18 };
  const [sh, sm] = shift.start.split(':').map(Number);
  const [eh, em] = shift.end.split(':').map(Number);
  return { start: sh + sm / 60, end: eh + em / 60 };
}

/** Length of the working day if one person works all these shifts (hours from first start to last end). */
export function shiftSpan(shifts) {
  if (!shifts.length) return 0;
  let start = 24;
  let end = 0;
  for (const s of shifts) {
    const h = shiftHours(s);
    start = Math.min(start, h.start);
    end = Math.max(end, h.end);
  }
  return end - start;
}
