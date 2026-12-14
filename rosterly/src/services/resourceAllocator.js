// Resource allocation: workload, capacity and backup (cover) eligibility.
//
// Workload model
//   - Each brand-process has a per-seat `load`: the % of one person's day that one
//     seat on that process takes (e.g. CS for a small brand = 55%).
//   - An assignment's allocation defaults to that seat load (editable per assignment).
//   - Employees carry a `baseLoad` for non-queue work (pod leads supervise: 45%).
//   - Standing allocation = baseLoad + all assignment allocations (should be <= 100%).
//   - Daily load = baseLoad + allocations of processes operating that day + covers taken.
//   - Temporary cover may stretch a day up to settings.maxDailyLoad (default 130%).

import { STATUS, dayStatus, dutiesOn } from './availability.js';
import { operates, shiftSpan } from './calendarRules.js';
import { assigneesOf } from './context.js';

export function allocationOf(ctx, a) {
  if (typeof a.allocation === 'number') return a.allocation;
  return ctx.bpById.get(a.bpId)?.load ?? 0;
}

export function standingAllocation(ctx, empId) {
  const emp = ctx.empById.get(empId);
  if (!emp) return 0;
  let total = emp.baseLoad || 0;
  for (const a of ctx.assignmentsByEmp.get(empId) || []) total += allocationOf(ctx, a);
  return Math.round(total);
}

export function coversOn(roster, empId, iso) {
  return (roster?.covers || []).filter((c) => c.employeeId === empId && c.date === iso);
}

export function dailyLoad(ctx, roster, empId, iso) {
  if (dayStatus(ctx, roster, empId, iso) !== STATUS.WORK) return 0;
  const emp = ctx.empById.get(empId);
  let total = emp.baseLoad || 0;
  for (const a of ctx.assignmentsByEmp.get(empId) || []) {
    const bp = ctx.bpById.get(a.bpId);
    if (bp && operates(ctx, bp, iso)) total += allocationOf(ctx, a);
  }
  for (const c of coversOn(roster, empId, iso)) total += ctx.bpById.get(c.bpId)?.load ?? 0;
  return Math.round(total);
}

export function shiftsOn(ctx, roster, empId, iso) {
  const shifts = [];
  for (const bp of dutiesOn(ctx, empId, iso)) {
    const s = ctx.shiftById.get(bp.shiftId);
    if (s) shifts.push(s);
  }
  for (const c of coversOn(roster, empId, iso)) {
    const s = ctx.shiftById.get(ctx.bpById.get(c.bpId)?.shiftId);
    if (s) shifts.push(s);
  }
  return shifts;
}

function monthCoverCount(roster, empId) {
  return (roster?.covers || []).filter((c) => c.employeeId === empId).length;
}

/**
 * Rank every active employee as a possible backup for `bpId` on `iso`.
 * Ineligible people are returned too, with the reason, so the UI can explain
 * why someone can't be used instead of hiding them.
 */
export function rankCoverCandidates(ctx, roster, bpId, iso) {
  const bp = ctx.bpById.get(bpId);
  if (!bp) return [];
  const brand = ctx.brandById.get(bp.brandId);
  const assigned = new Set(assigneesOf(ctx, bpId).map((e) => e.id));
  const already = new Set((roster?.covers || []).filter((c) => c.bpId === bpId && c.date === iso).map((c) => c.employeeId));
  const seatShift = ctx.shiftById.get(bp.shiftId);
  const max = ctx.settings.maxDailyLoad;
  const out = [];

  for (const emp of ctx.activeEmployees) {
    if (assigned.has(emp.id) || already.has(emp.id)) continue;
    const reasons = [];
    const status = dayStatus(ctx, roster, emp.id, iso);
    const skilled = emp.skills?.includes(bp.processId);
    if (!skilled) reasons.push(`Not trained on ${ctx.procById.get(bp.processId)?.code}`);
    if (status !== STATUS.WORK) reasons.push(statusReason(status));
    const load = status === STATUS.WORK ? dailyLoad(ctx, roster, emp.id, iso) : 0;
    const newLoad = load + (bp.load || 0);
    if (status === STATUS.WORK && newLoad > max) reasons.push(`Would reach ${newLoad}% load (limit ${max}%)`);
    let span = 0;
    if (status === STATUS.WORK && seatShift) {
      span = shiftSpan([...shiftsOn(ctx, roster, emp.id, iso), seatShift]);
      if (span > ctx.settings.maxShiftSpanHours) reasons.push(`Shift clash: ${span}h working day`);
    }
    const samePod = emp.podId === brand?.podId;
    const sameBrand = (ctx.assignmentsByEmp.get(emp.id) || []).some((a) => ctx.bpById.get(a.bpId)?.brandId === bp.brandId);
    const covers = monthCoverCount(roster, emp.id);

    let score = 0;
    if (samePod) score += 100;
    if (sameBrand) score += 60;
    if (emp.role === 'Pod Lead' || emp.role === 'Relief Associate') score += 15;
    score += Math.max(0, max - newLoad) * 0.6;
    score -= covers * 6;

    const highlights = [];
    if (sameBrand) highlights.push('Already works on this brand');
    if (samePod) highlights.push('Same pod');
    else highlights.push('Different pod');
    if (emp.role === 'Pod Lead') highlights.push('Pod lead');
    if (emp.role === 'Relief Associate') highlights.push('Relief associate');

    out.push({
      employee: emp,
      eligible: reasons.length === 0,
      reasons,
      highlights,
      load,
      newLoad,
      span,
      samePod,
      sameBrand,
      covers,
      score: Math.round(score),
    });
  }

  out.sort((a, b) => (a.eligible === b.eligible ? b.score - a.score : a.eligible ? -1 : 1));
  return out;
}

export function eligibleCovers(ctx, roster, bpId, iso, scope = 'any') {
  return rankCoverCandidates(ctx, roster, bpId, iso).filter((c) => c.eligible && (scope === 'any' || c.samePod));
}

function statusReason(status) {
  switch (status) {
    case STATUS.WO: return 'On weekly off';
    case STATUS.LEAVE: return 'On leave';
    case STATUS.COMPOFF: return 'On comp-off';
    case STATUS.HOLIDAY: return 'On public holiday';
    case STATUS.OFF: return 'Rest day';
    case STATUS.UNAVAILABLE: return 'Outside availability';
    default: return 'Not working';
  }
}
