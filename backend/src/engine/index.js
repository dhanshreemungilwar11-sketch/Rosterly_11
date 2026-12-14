// The scheduling engine is the frontend's own src/services (plain JS, no React).
// The backend imports it directly instead of keeping a copy, so roster generation,
// coverage validation, conflict detection, allocation and analysis are one codebase.
export { buildContext, assigneesOf, bpLabel, bpShort, employeeBrandIds, employeeProcessIds, DEFAULT_SETTINGS } from '../../../src/services/context.js';
export { analyzeMonth, compareStates, diffAnalyses, statusGrid } from '../../../src/services/analysis.js';
export { generateRoster, repairRoster, regenerateAffected, affectedTeam, emptyRoster, cloneRoster, addCover, removeCover, setOverride, moveWeeklyOff, weeklyOffMoves, autoCover, gapsIfOff } from '../../../src/services/rosterEngine.js';
export { rankCoverCandidates, eligibleCovers, standingAllocation, dailyLoad, allocationOf, shiftsOn } from '../../../src/services/resourceAllocator.js';
export { coverageFor, monthCoverage, healthOf } from '../../../src/services/coverageValidator.js';
export { detectConflicts, summarizeConflicts, pendingLeaveImpact, withApprovedLeave } from '../../../src/services/conflictDetector.js';
export { dayStatus, dayInfo, dutiesOn, STATUS, STATUS_META, workedHoliday } from '../../../src/services/availability.js';
export { operatingStatus, requiredStaff, DEFAULT_CALENDARS } from '../../../src/services/calendarRules.js';
export { brandStaffing } from '../../../src/services/staffing.js';
export { monthDates, monthWeeks, rangeDates, monthOf, monthLabel, weekdayOf, addDays, shiftMonth, fmtDate } from '../../../src/lib/dates.js';

import { analyzeMonth } from '../../../src/services/analysis.js';
import { buildContext } from '../../../src/services/context.js';

/** Mandatory issues that block publishing (same rule as the frontend's useRosterActions / validate). */
export function blockingConflicts(analysis) {
  return analysis.conflicts.filter((c) => !c.acknowledged && c.kind === 'constraint' && (c.severity === 'critical' || c.severity === 'high'));
}

/** Analyse a month of a workspace. The engine's Maps are kept for internal use. */
export function analyze(ws, month, roster = ws.rosters?.[month]) {
  const ctx = buildContext(ws);
  return { ctx, analysis: analyzeMonth(ctx, roster || null, month) };
}

/** JSON-safe conflict (the engine already returns plain objects). */
export function serializeConflict(c) {
  return { ...c };
}

/** Coverage summary without the engine's Map internals. */
export function serializeCoverage(ctx, coverage) {
  const byBp = [];
  for (const [bpId, agg] of coverage.byBp || []) {
    const bp = ctx.bpById.get(bpId);
    byBp.push({ bpId, brandId: bp?.brandId, processId: bp?.processId, ...agg });
  }
  const byDate = [];
  for (const [date, agg] of coverage.byDate || []) byDate.push({ date, ...agg, rate: agg.required ? agg.met / agg.required : 1 });
  return { rate: coverage.rate, required: coverage.required, met: coverage.met, byBp, byDate };
}
