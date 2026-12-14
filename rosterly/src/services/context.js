// Builds an indexed, read-only view of the workspace for the scheduling services.
// The services never mutate the workspace; they return new roster objects.

import { DEFAULT_CALENDARS } from './calendarRules.js';
import { rangeDates } from '../lib/dates.js';

export const DEFAULT_SETTINGS = {
  weeklyOffsPerWeek: 1,
  minWeekSegmentDays: 3, // partial weeks shorter than this at month edges get no weekly off
  maxConsecutiveDays: 6,
  maxDailyLoad: 130, // % of one person's day, including temporary cover
  maxShiftSpanHours: 11,
  autoCoverScope: 'pod', // 'pod' | 'any' | 'off'
  blockPublishOnCritical: true,
  treatPreferencesAsWarnings: true,
};

export function buildContext(ws) {
  const settings = { ...DEFAULT_SETTINGS, ...(ws.settings?.scheduling || {}) };
  const calendars = ws.calendars?.length ? ws.calendars : DEFAULT_CALENDARS;

  const byId = (arr) => new Map(arr.map((x) => [x.id, x]));
  const group = (arr, key) => {
    const m = new Map();
    for (const x of arr) {
      const k = x[key];
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(x);
    }
    return m;
  };

  const bps = ws.brandProcesses;
  const assignments = ws.assignments.filter((a) => {
    const bp = bps.find((b) => b.id === a.bpId);
    return !!bp;
  });

  const holidaysByDate = new Map();
  for (const h of ws.holidays) {
    if (!holidaysByDate.has(h.date)) holidaysByDate.set(h.date, []);
    holidaysByDate.get(h.date).push(h);
  }

  // Leaves indexed by employee -> date (approved and pending separately).
  const approvedLeave = new Map();
  const pendingLeave = new Map();
  for (const l of ws.leaves) {
    if (l.status !== 'approved' && l.status !== 'pending') continue;
    const target = l.status === 'approved' ? approvedLeave : pendingLeave;
    if (!target.has(l.employeeId)) target.set(l.employeeId, new Map());
    const m = target.get(l.employeeId);
    for (const d of rangeDates(l.startDate, l.endDate)) m.set(d, l);
  }

  return {
    ws,
    settings,
    calendars,
    calById: byId(calendars),
    shifts: ws.shifts,
    shiftById: byId(ws.shifts),
    employees: ws.employees,
    activeEmployees: ws.employees.filter((e) => e.status === 'active'),
    empById: byId(ws.employees),
    brands: ws.brands,
    brandById: byId(ws.brands),
    processes: ws.processes,
    procById: byId(ws.processes),
    pods: ws.pods,
    podById: byId(ws.pods),
    bps,
    bpById: byId(bps),
    bpsByBrand: group(bps, 'brandId'),
    assignments,
    assignmentsByEmp: group(assignments, 'employeeId'),
    assignmentsByBp: group(assignments, 'bpId'),
    holidaysByDate,
    approvedLeave,
    pendingLeave,
    _opCache: new Map(),
  };
}

export function bpLabel(ctx, bp) {
  const brand = ctx.brandById.get(bp.brandId);
  const proc = ctx.procById.get(bp.processId);
  return `${brand?.name ?? 'Unknown brand'} · ${proc?.name ?? 'Process'}`;
}

export function bpShort(ctx, bp) {
  const brand = ctx.brandById.get(bp.brandId);
  const proc = ctx.procById.get(bp.processId);
  return `${brand?.code ?? '?'} ${proc?.code ?? '?'}`;
}

/** Active employees assigned to a brand-process. */
export function assigneesOf(ctx, bpId) {
  return (ctx.assignmentsByBp.get(bpId) || [])
    .map((a) => ctx.empById.get(a.employeeId))
    .filter((e) => e && e.status === 'active');
}

export function employeeBrandIds(ctx, empId) {
  const set = new Set();
  for (const a of ctx.assignmentsByEmp.get(empId) || []) {
    const bp = ctx.bpById.get(a.bpId);
    if (bp) set.add(bp.brandId);
  }
  return [...set];
}

export function employeeProcessIds(ctx, empId) {
  const set = new Set();
  for (const a of ctx.assignmentsByEmp.get(empId) || []) {
    const bp = ctx.bpById.get(a.bpId);
    if (bp) set.add(bp.processId);
  }
  return [...set];
}
