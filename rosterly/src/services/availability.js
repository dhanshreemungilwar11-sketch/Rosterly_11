// Employee day-status resolution.
//
// A person's status on a date is derived, in priority order, from:
//   1. employment status (inactive)
//   2. approved leave / comp-off
//   3. a manual override set by the operations manager (WORK or WO)
//   4. their availability pattern (e.g. a Mon–Fri part-timer)
//   5. the weekly offs chosen by the roster engine
//   6. whether any of their assigned brand-processes operate that day
//
// Deriving status (instead of storing every cell) means an approved leave or a
// changed brand calendar is reflected everywhere immediately.

import { operatingStatus, employeeAvailableOn, holidaysFor } from './calendarRules.js';

export const STATUS = {
  WORK: 'WORK',
  WO: 'WO', // weekly off assigned by roster
  OFF: 'OFF', // rest day: none of their processes operate (e.g. Sunday for a Mon–Sat brand)
  HOLIDAY: 'HOLIDAY',
  LEAVE: 'LEAVE',
  COMPOFF: 'COMPOFF',
  UNAVAILABLE: 'UNAVAILABLE', // outside the employee's availability pattern
  INACTIVE: 'INACTIVE',
};

export const STATUS_META = {
  WORK: { label: 'Working', short: 'W', tone: 'ok' },
  WO: { label: 'Weekly off', short: 'WO', tone: 'off' },
  OFF: { label: 'Rest day (processes closed)', short: 'R', tone: 'off' },
  HOLIDAY: { label: 'Public holiday', short: 'H', tone: 'holiday' },
  LEAVE: { label: 'On leave', short: 'L', tone: 'warn' },
  COMPOFF: { label: 'Comp-off', short: 'CO', tone: 'warn' },
  UNAVAILABLE: { label: 'Unavailable', short: 'U', tone: 'off' },
  INACTIVE: { label: 'Inactive', short: '—', tone: 'off' },
};

/** Statuses that count as "rest" toward the weekly-off requirement. */
export const REST_STATUSES = new Set([STATUS.WO, STATUS.OFF]);
export const ABSENT_STATUSES = new Set([STATUS.WO, STATUS.LEAVE, STATUS.COMPOFF, STATUS.UNAVAILABLE, STATUS.INACTIVE, STATUS.HOLIDAY, STATUS.OFF]);

export function hasWeeklyOff(roster, empId, iso) {
  const list = roster?.weeklyOffs?.[empId];
  return !!list && list.includes(iso);
}

export function overrideOf(roster, empId, iso) {
  return roster?.overrides?.[empId]?.[iso] || null;
}

/** Brand-processes assigned to the employee that operate on this date. */
export function dutiesOn(ctx, empId, iso) {
  const out = [];
  for (const a of ctx.assignmentsByEmp.get(empId) || []) {
    const bp = ctx.bpById.get(a.bpId);
    if (bp && operatingStatus(ctx, bp, iso).operates) out.push(bp);
  }
  return out;
}

export function dayStatus(ctx, roster, empId, iso, offSet) {
  const emp = ctx.empById.get(empId);
  if (!emp || emp.status !== 'active') return STATUS.INACTIVE;

  const leave = ctx.approvedLeave.get(empId)?.get(iso);
  if (leave) return leave.type === 'compoff' ? STATUS.COMPOFF : STATUS.LEAVE;

  const ov = overrideOf(roster, empId, iso);
  if (ov === STATUS.WO) return STATUS.WO;
  if (ov === STATUS.WORK) return STATUS.WORK;

  if (!employeeAvailableOn(ctx, emp, iso)) return STATUS.UNAVAILABLE;

  const isOff = offSet ? offSet.has(iso) : hasWeeklyOff(roster, empId, iso);
  if (isOff) return STATUS.WO;

  const assigned = ctx.assignmentsByEmp.get(empId) || [];
  if (!assigned.length) {
    // Pod leads and relief staff without queue assignments follow the company calendar.
    const hol = ctx.holidaysByDate.get(iso)?.find((h) => !h.brandIds?.length && !h.processIds?.length);
    return hol ? STATUS.HOLIDAY : STATUS.WORK;
  }

  let closedByHoliday = false;
  for (const a of assigned) {
    const bp = ctx.bpById.get(a.bpId);
    if (!bp) continue;
    const op = operatingStatus(ctx, bp, iso);
    if (op.operates) return STATUS.WORK;
    if (op.reason === 'holiday') closedByHoliday = true;
  }
  return closedByHoliday ? STATUS.HOLIDAY : STATUS.OFF;
}

/** Full detail for one employee-day, used by the UI. */
export function dayInfo(ctx, roster, empId, iso) {
  const status = dayStatus(ctx, roster, empId, iso);
  const duties = status === STATUS.WORK ? dutiesOn(ctx, empId, iso) : [];
  const covers = (roster?.covers || []).filter((c) => c.employeeId === empId && c.date === iso);
  const pending = ctx.pendingLeave.get(empId)?.get(iso) || null;
  const leave = ctx.approvedLeave.get(empId)?.get(iso) || null;
  const holiday = ctx.holidaysByDate.get(iso)?.[0] || null;
  return { status, duties, covers, pending, leave, holiday, override: overrideOf(roster, empId, iso) };
}

/** True when the employee works a public holiday that applies to one of their processes (comp-off eligible). */
export function workedHoliday(ctx, roster, empId, iso) {
  if (!ctx.holidaysByDate.has(iso)) return false;
  if (dayStatus(ctx, roster, empId, iso) !== STATUS.WORK) return false;
  return dutiesOn(ctx, empId, iso).some((bp) => holidaysFor(ctx, bp, iso).length > 0);
}
