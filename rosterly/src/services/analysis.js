// One entry point the UI uses: analyse a month (statuses, coverage, conflicts, metrics),
// and compare two states to show the impact of a change before it is applied.

import { buildContext } from './context.js';
import { dayStatus, STATUS, workedHoliday } from './availability.js';
import { monthCoverage } from './coverageValidator.js';
import { detectConflicts, summarizeConflicts } from './conflictDetector.js';
import { dailyLoad } from './resourceAllocator.js';
import { emptyRoster } from './rosterEngine.js';
import { monthDates } from '../lib/dates.js';

export function statusGrid(ctx, roster, month) {
  const dates = monthDates(month);
  const grid = new Map();
  for (const emp of ctx.employees) {
    const row = new Map();
    for (const d of dates) row.set(d, dayStatus(ctx, roster, emp.id, d));
    grid.set(emp.id, row);
  }
  return grid;
}

export function analyzeMonth(ctx, roster, month) {
  const r = roster || emptyRoster(month);
  const coverage = monthCoverage(ctx, r, month);
  const conflicts = detectConflicts(ctx, r, month, coverage);
  const summary = summarizeConflicts(conflicts);
  const grid = statusGrid(ctx, r, month);
  const dates = coverage.dates;

  // Per-day counts for calendar cells.
  const daily = new Map();
  for (const d of dates) {
    const counts = { WORK: 0, WO: 0, LEAVE: 0, OFF: 0, HOLIDAY: 0, pending: 0, conflicts: 0, critical: 0 };
    for (const emp of ctx.activeEmployees) {
      const s = grid.get(emp.id).get(d);
      if (s === STATUS.WORK) counts.WORK++;
      else if (s === STATUS.WO) counts.WO++;
      else if (s === STATUS.LEAVE || s === STATUS.COMPOFF) counts.LEAVE++;
      else if (s === STATUS.HOLIDAY) counts.HOLIDAY++;
      else counts.OFF++;
      if (ctx.pendingLeave.get(emp.id)?.has(d)) counts.pending++;
    }
    daily.set(d, counts);
  }
  for (const c of conflicts) {
    if (!c.date || c.acknowledged) continue;
    const day = daily.get(c.date);
    if (!day) continue;
    if (c.type === 'GAP' || c.type === 'OVERLOAD' || c.type === 'SHIFT_CLASH' || c.type === 'INVALID_COVER') {
      day.conflicts++;
      if (c.severity === 'critical') day.critical++;
    }
  }

  // Employee metrics for the month.
  const empStats = new Map();
  for (const emp of ctx.activeEmployees) {
    const row = grid.get(emp.id);
    let work = 0, wo = 0, leave = 0, holidayWorked = 0, loadSum = 0;
    for (const d of dates) {
      const s = row.get(d);
      if (s === STATUS.WORK) {
        work++;
        loadSum += dailyLoad(ctx, r, emp.id, d);
        if (workedHoliday(ctx, r, emp.id, d)) holidayWorked++;
      } else if (s === STATUS.WO || s === STATUS.OFF) wo++;
      else if (s === STATUS.LEAVE || s === STATUS.COMPOFF) leave++;
    }
    const covers = r.covers.filter((c) => c.employeeId === emp.id).length;
    empStats.set(emp.id, { work, wo, leave, holidayWorked, covers, avgLoad: work ? Math.round(loadSum / work) : 0 });
  }

  return { month, roster: r, coverage, conflicts, summary, grid, daily, empStats, dates };
}

/**
 * Impact of a change: conflicts that appear and disappear, and the coverage delta.
 * `after` is { ws?, roster? } — anything omitted is taken from `before`.
 */
export function compareStates(beforeWs, beforeRoster, after, month) {
  const ctxA = buildContext(beforeWs);
  const ctxB = after.ws ? buildContext(after.ws) : ctxA;
  const rA = beforeRoster || emptyRoster(month);
  const rB = after.roster || rA;
  const a = analyzeMonth(ctxA, rA, month);
  const b = analyzeMonth(after.ws ? ctxB : { ...ctxA, _opCache: new Map() }, rB, month);
  return diffAnalyses(a, b);
}

export function diffAnalyses(a, b) {
  const keysA = new Map(a.conflicts.map((c) => [c.key, c]));
  const keysB = new Map(b.conflicts.map((c) => [c.key, c]));
  const added = b.conflicts.filter((c) => !keysA.has(c.key));
  const resolved = a.conflicts.filter((c) => !keysB.has(c.key));
  return {
    added,
    resolved,
    before: a.summary,
    after: b.summary,
    coverageBefore: a.coverage.rate,
    coverageAfter: b.coverage.rate,
    blocking: added.filter((c) => c.kind === 'constraint' && (c.severity === 'critical' || c.severity === 'high')),
  };
}
