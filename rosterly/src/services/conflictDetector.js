// Conflict detection.
//
// Every issue has a severity and a kind:
//   kind 'constraint' — mandatory (client coverage, labour rules, capacity). Must be fixed or
//                        explicitly acknowledged by a manager before publishing.
//   kind 'preference' — employee preferences. Reported, never allowed to override coverage.
//   kind 'advisory'   — not yet a problem (e.g. a pending leave that would open a gap).

import { STATUS, STATUS_META, dayStatus, REST_STATUSES } from './availability.js';
import { coverageFor } from './coverageValidator.js';
import { dailyLoad, shiftsOn, standingAllocation } from './resourceAllocator.js';
import { operates, shiftSpan } from './calendarRules.js';
import { assigneesOf, bpLabel } from './context.js';
import { gapsIfOff } from './rosterEngine.js';
import { monthDates, monthWeeks, weekdayOf, WEEKDAYS_LONG, fmtDate, rangeDates, monthOf } from '../lib/dates.js';

export const SEVERITY_ORDER = { critical: 0, high: 1, medium: 2, low: 3 };

export const CONFLICT_TYPES = {
  GAP: 'Coverage gap',
  UNSTAFFED: 'Unstaffed process',
  SHIFT_CLASH_STANDING: 'Incompatible shifts',
  SHIFT_CLASH: 'Shift clash from cover',
  OVERLOAD: 'Overloaded day',
  INVALID_COVER: 'Backup no longer available',
  WEEKLY_OFF_MISSING: 'Weekly off missing',
  CONSECUTIVE: 'Too many consecutive days',
  PREFERENCE: 'Weekly-off preference not met',
  OVER_ALLOCATED: 'Over-allocated employee',
  INACTIVE_ASSIGNED: 'Inactive employee assigned',
  PENDING_LEAVE_RISK: 'Pending leave would open a gap',
};

const name = (ctx, id) => ctx.empById.get(id)?.name ?? 'Unknown';

function statusWords(s) {
  switch (s) {
    case STATUS.WO: return 'on weekly off';
    case STATUS.LEAVE: return 'on approved leave';
    case STATUS.COMPOFF: return 'on comp-off';
    case STATUS.HOLIDAY: return 'on a public holiday';
    case STATUS.OFF: return 'on a rest day';
    case STATUS.UNAVAILABLE: return 'outside their availability';
    case STATUS.INACTIVE: return 'inactive';
    default: return STATUS_META[s]?.label?.toLowerCase() || 'unavailable';
  }
}

function explainGap(ctx, roster, bp, cov) {
  const assignees = assigneesOf(ctx, bp.id);
  const parts = [];
  if (!assignees.length) {
    parts.push('No active employee is assigned to this process.');
  } else if (assignees.length === 1 && cov.absent.length === 1) {
    const a = cov.absent[0];
    parts.push(`The only assigned employee, ${name(ctx, a.employeeId)}, is ${statusWords(a.status)} on a required operating day.`);
  } else {
    const who = cov.absent.map((a) => `${name(ctx, a.employeeId)} (${statusWords(a.status)})`).join(', ');
    parts.push(`${cov.absent.length} of ${assignees.length} assigned employees are unavailable${who ? ': ' + who : ''}.`);
    parts.push(`${cov.available} available; ${cov.required} required${bp.dayMins?.[weekdayOf(cov.date)] != null ? ` on ${WEEKDAYS_LONG[weekdayOf(cov.date)]}s` : ''}.`);
  }
  for (const c of cov.invalidCovers) {
    parts.push(`The backup cover by ${name(ctx, c.employeeId)} no longer counts (${statusWords(dayStatus(ctx, roster, c.employeeId, cov.date))}).`);
  }
  return parts.join(' ');
}

function gapSuggestion(cov) {
  const hasWO = cov.absent.some((a) => a.status === STATUS.WO);
  if (hasWO) return 'Move the weekly off to a day with spare coverage, or assign an eligible backup.';
  if (!cov.absent.length) return 'Assign an employee to this process, or assign a backup for the day.';
  return 'Assign an eligible backup for the day (same pod first), or adjust the staffing allocation.';
}

export function detectConflicts(ctx, roster, month, coverage) {
  const out = [];
  const dates = monthDates(month);
  const generated = roster && roster.status !== 'not_generated';
  const ack = roster?.acknowledged || {};
  const push = (c) => {
    c.acknowledged = ack[c.key] || null;
    out.push(c);
  };

  // --- Assignment-level checks (not date specific) --------------------------------
  for (const bp of ctx.bps) {
    if (!bp.active || ctx.brandById.get(bp.brandId)?.status !== 'active') continue;
    if (!assigneesOf(ctx, bp.id).length) {
      push({
        key: `UNSTAFFED|${bp.id}`, type: 'UNSTAFFED', severity: 'critical', kind: 'constraint',
        title: `No one assigned · ${bpLabel(ctx, bp)}`,
        summary: 'This process requires coverage but has no active employee assigned, so every operating day is a gap.',
        suggestion: 'Assign at least one trained employee in Resource Allocation.',
        bpId: bp.id, brandId: bp.brandId, processId: bp.processId, employeeIds: [],
      });
    }
  }

  for (const emp of ctx.employees) {
    const assigns = ctx.assignmentsByEmp.get(emp.id) || [];
    if (emp.status !== 'active') {
      if (assigns.length) {
        push({
          key: `INACTIVE|${emp.id}`, type: 'INACTIVE_ASSIGNED', severity: 'medium', kind: 'constraint',
          title: `Inactive employee still assigned · ${emp.name}`,
          summary: `${emp.name} is inactive but still holds ${assigns.length} assignment${assigns.length > 1 ? 's' : ''}. They are not counted toward coverage.`,
          suggestion: 'Reassign their processes to an active employee.',
          employeeIds: [emp.id],
        });
      }
      continue;
    }
    const alloc = standingAllocation(ctx, emp.id);
    if (alloc > 100) {
      push({
        key: `OVERALLOC|${emp.id}`, type: 'OVER_ALLOCATED', severity: 'medium', kind: 'constraint',
        title: `Allocated ${alloc}% · ${emp.name}`,
        summary: `${emp.name}'s standing allocation (base duties plus all assignments) is ${alloc}% of their capacity.`,
        suggestion: 'Move an assignment to someone with spare capacity or reduce allocations.',
        employeeIds: [emp.id],
      });
    }
    // Incompatible shifts across their own assignments (on days they run together).
    const clashDays = [];
    let worstSpan = 0;
    for (const iso of dates) {
      const shifts = [];
      for (const a of assigns) {
        const bp = ctx.bpById.get(a.bpId);
        if (bp && operates(ctx, bp, iso)) shifts.push(ctx.shiftById.get(bp.shiftId));
      }
      const span = shiftSpan(shifts.filter(Boolean));
      if (span > ctx.settings.maxShiftSpanHours) {
        clashDays.push(iso);
        worstSpan = Math.max(worstSpan, span);
      }
    }
    if (clashDays.length) {
      const names = [...new Set(assigns.map((a) => ctx.shiftById.get(ctx.bpById.get(a.bpId)?.shiftId)?.name).filter(Boolean))].join(' + ');
      push({
        key: `SHIFTSTAND|${emp.id}`, type: 'SHIFT_CLASH_STANDING', severity: 'high', kind: 'constraint',
        title: `Incompatible shifts · ${emp.name}`,
        summary: `${emp.name} is assigned to ${names} shifts. Together they make a ${worstSpan}-hour working day (limit ${ctx.settings.maxShiftSpanHours}h) on ${clashDays.length} day${clashDays.length > 1 ? 's' : ''} this month.`,
        suggestion: 'Move one of the processes to an employee on a matching shift, or change the process shift.',
        employeeIds: [emp.id], dates: clashDays,
      });
    }
  }

  // --- Daily coverage -----------------------------------------------------------------
  for (const bp of ctx.bps) {
    for (const iso of dates) {
      const cov = coverage?.cells.get(bp.id + '|' + iso) || coverageFor(ctx, roster, bp, iso);
      if (!cov.operates || cov.gap <= 0) continue;
      if (!assigneesOf(ctx, bp.id).length) continue; // reported once as UNSTAFFED
      const critical = cov.available === 0;
      const brand = ctx.brandById.get(bp.brandId);
      const proc = ctx.procById.get(bp.processId);
      push({
        key: `GAP|${bp.id}|${iso}`, type: 'GAP', severity: critical ? 'critical' : 'high', kind: 'constraint',
        title: critical ? `No coverage · ${brand?.name} ${proc?.name}` : `Understaffed · ${brand?.name} ${proc?.name}`,
        summary: explainGap(ctx, roster, bp, cov),
        suggestion: gapSuggestion(cov),
        date: iso, bpId: bp.id, brandId: bp.brandId, processId: bp.processId,
        required: cov.required, available: cov.available,
        employeeIds: cov.absent.map((a) => a.employeeId),
        causes: cov.absent.filter((a) => a.status !== STATUS.OFF).map((a) => a.employeeId),
      });
    }
  }

  // --- Covers, load and shift checks per employee-day -------------------------------
  for (const c of roster?.covers || []) {
    if (monthOf(c.date) !== month) continue;
    const s = dayStatus(ctx, roster, c.employeeId, c.date);
    if (s !== STATUS.WORK) {
      const bp = ctx.bpById.get(c.bpId);
      push({
        key: `BADCOVER|${c.id}`, type: 'INVALID_COVER', severity: 'high', kind: 'constraint',
        title: `Backup unavailable · ${name(ctx, c.employeeId)}`,
        summary: `${name(ctx, c.employeeId)} was assigned to cover ${bp ? bpLabel(ctx, bp) : 'a process'} on ${fmtDate(c.date)} but is now ${statusWords(s)}.`,
        suggestion: 'Remove this cover and choose another backup.',
        date: c.date, bpId: c.bpId, brandId: bp?.brandId, processId: bp?.processId, employeeIds: [c.employeeId], coverId: c.id,
      });
    }
  }

  if (roster?.covers?.length) {
    const coverDays = new Set(roster.covers.filter((c) => monthOf(c.date) === month).map((c) => c.employeeId + '|' + c.date));
    for (const key of coverDays) {
      const [empId, iso] = key.split('|');
      const emp = ctx.empById.get(empId);
      if (!emp) continue;
      const load = dailyLoad(ctx, roster, empId, iso);
      if (load > ctx.settings.maxDailyLoad) {
        push({
          key: `OVERLOAD|${empId}|${iso}`, type: 'OVERLOAD', severity: 'high', kind: 'constraint',
          title: `${load}% load · ${emp.name}`,
          summary: `With backup cover, ${emp.name} carries ${load}% of a day's work on ${fmtDate(iso)} (limit ${ctx.settings.maxDailyLoad}%).`,
          suggestion: 'Move one of the covers to another backup.',
          date: iso, employeeIds: [empId],
        });
      }
      const span = shiftSpan(shiftsOn(ctx, roster, empId, iso));
      if (span > ctx.settings.maxShiftSpanHours) {
        push({
          key: `SHIFTCLASH|${empId}|${iso}`, type: 'SHIFT_CLASH', severity: 'high', kind: 'constraint',
          title: `Shift clash · ${emp.name}`,
          summary: `Covers on ${fmtDate(iso)} give ${emp.name} a ${span}-hour working day (limit ${ctx.settings.maxShiftSpanHours}h).`,
          suggestion: 'Choose a backup whose own shift matches.',
          date: iso, employeeIds: [empId],
        });
      }
    }
  }

  // --- Weekly offs, consecutive days, preferences (only for a generated roster) -------
  if (generated) {
    const weeks = monthWeeks(month).filter((w) => w.length >= ctx.settings.minWeekSegmentDays);
    for (const emp of ctx.activeEmployees) {
      const required = emp.weeklyOffs ?? ctx.settings.weeklyOffsPerWeek;
      const statuses = new Map(dates.map((d) => [d, dayStatus(ctx, roster, emp.id, d)]));
      const missedPrefs = [];
      for (const week of weeks) {
        const rest = week.filter((d) => REST_STATUSES.has(statuses.get(d))).length;
        const working = week.filter((d) => statuses.get(d) === STATUS.WORK).length;
        if (week.length === 7 && rest < required && working >= 4) {
          push({
            key: `NOWO|${emp.id}|${week[0]}`, type: 'WEEKLY_OFF_MISSING', severity: 'high', kind: 'constraint',
            title: `No weekly off · ${emp.name}`,
            summary: `${emp.name} works ${working} of ${week.length} days in the week of ${fmtDate(week[0])} with no weekly off.`,
            suggestion: 'Give a weekly off on a day with spare coverage (manual edits may have removed it).',
            date: week[0], dates: week, employeeIds: [emp.id],
          });
        }
        // Preference check: engine-assigned offs that missed every preferred weekday.
        const prefs = emp.preferredOffDays || [];
        if (prefs.length) {
          const offs = week.filter((d) => statuses.get(d) === STATUS.WO);
          const prefDays = week.filter((d) => prefs.includes(weekdayOf(d)));
          if (offs.length && prefDays.length && !offs.some((d) => prefs.includes(weekdayOf(d)))) {
            for (const pd of prefDays) {
              const s = statuses.get(pd);
              let reason;
              if (s !== STATUS.WORK && s !== STATUS.WO) reason = `unavailable (${statusWords(s)})`;
              else {
                const gaps = gapsIfOff(ctx, roster, emp.id, pd);
                reason = gaps.length ? `would leave ${gaps.map((g) => bpLabel(ctx, g.bp)).join(', ')} short` : 'traded to spread offs across the team';
              }
              missedPrefs.push({ off: offs[0], pd, reason });
            }
          }
        }
      }
      if (missedPrefs.length) {
        const prefNames = (emp.preferredOffDays || []).map((d) => WEEKDAYS_LONG[d]).join(' / ');
        const byReason = new Map();
        for (const m of missedPrefs) {
          if (!byReason.has(m.reason)) byReason.set(m.reason, []);
          byReason.get(m.reason).push(m.pd);
        }
        const text = [...byReason].map(([reason, ds]) => `${ds.map((d) => fmtDate(d)).join(', ')} ${reason}`).join('; ');
        const weeksMissed = new Set(missedPrefs.map((m) => m.off)).size;
        push({
          key: `PREF|${emp.id}`, type: 'PREFERENCE', severity: 'low', kind: 'preference',
          title: `Preferred off day missed ${weeksMissed}× · ${emp.name}`,
          summary: `${emp.name} prefers ${prefNames} off. Coverage took priority: ${text}.`,
          suggestion: 'No action needed unless the preference is contractual. Swap with a co-assignee if possible.',
          dates: [...new Set(missedPrefs.map((m) => m.off))], employeeIds: [emp.id],
        });
      }

      let streak = 0;
      let start = null;
      let worst = { len: 0, start: null };
      for (const d of dates) {
        if (statuses.get(d) === STATUS.WORK) {
          if (!streak) start = d;
          streak++;
          if (streak > worst.len) worst = { len: streak, start };
        } else streak = 0;
      }
      if (worst.len > ctx.settings.maxConsecutiveDays) {
        push({
          key: `STREAK|${emp.id}`, type: 'CONSECUTIVE', severity: 'medium', kind: 'constraint',
          title: `${worst.len} days in a row · ${emp.name}`,
          summary: `${emp.name} works ${worst.len} consecutive days from ${fmtDate(worst.start)} (limit ${ctx.settings.maxConsecutiveDays}).`,
          suggestion: 'Move a weekly off earlier to break the streak.',
          date: worst.start, employeeIds: [emp.id],
        });
      }
    }
  }

  // --- Pending leave that would open gaps if approved ---------------------------------
  for (const l of ctx.ws.leaves) {
    if (l.status !== 'pending') continue;
    const days = rangeDates(l.startDate, l.endDate).filter((d) => monthOf(d) === month);
    if (!days.length) continue;
    const gaps = pendingLeaveImpact(ctx, roster, l, days);
    if (gaps.length) {
      push({
        key: `PENDING|${l.id}`, type: 'PENDING_LEAVE_RISK', severity: 'medium', kind: 'advisory',
        title: `Pending leave needs cover · ${name(ctx, l.employeeId)}`,
        summary: `Approving ${name(ctx, l.employeeId)}'s leave (${fmtDate(l.startDate)}–${fmtDate(l.endDate)}) would open ${gaps.length} gap${gaps.length > 1 ? 's' : ''}: ${[...new Set(gaps.map((g) => g.label))].join(', ')}.`,
        suggestion: 'Approve with auto-cover, or line up a backup before approving.',
        date: l.startDate, employeeIds: [l.employeeId], leaveId: l.id,
      });
    }
  }

  out.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] || (a.date || '').localeCompare(b.date || '') || a.title.localeCompare(b.title));
  return out;
}

/** Gaps that approving a leave would create (on top of what's already short). */
export function pendingLeaveImpact(ctx, roster, leave, days) {
  const sim = withApprovedLeave(ctx, leave);
  const gaps = [];
  for (const d of days || rangeDates(leave.startDate, leave.endDate)) {
    for (const a of ctx.assignmentsByEmp.get(leave.employeeId) || []) {
      const bp = ctx.bpById.get(a.bpId);
      if (!bp) continue;
      const before = coverageFor(ctx, roster, bp, d);
      const after = coverageFor(sim, roster, bp, d);
      if (after.operates && after.gap > before.gap) gaps.push({ date: d, bp, label: bpLabel(ctx, bp), required: after.required, available: after.available });
    }
  }
  return gaps;
}

/** A context in which `leave` is approved (used for what-if previews). */
export function withApprovedLeave(ctx, leave) {
  const approvedLeave = new Map(ctx.approvedLeave);
  const m = new Map(approvedLeave.get(leave.employeeId) || []);
  for (const d of rangeDates(leave.startDate, leave.endDate)) m.set(d, { ...leave, status: 'approved' });
  approvedLeave.set(leave.employeeId, m);
  const pendingLeave = new Map(ctx.pendingLeave);
  if (pendingLeave.has(leave.employeeId)) {
    const pm = new Map(pendingLeave.get(leave.employeeId));
    for (const [d, l] of pm) if (l.id === leave.id) pm.delete(d);
    pendingLeave.set(leave.employeeId, pm);
  }
  return { ...ctx, approvedLeave, pendingLeave };
}

export function summarizeConflicts(conflicts) {
  const open = conflicts.filter((c) => !c.acknowledged);
  const by = (sev) => open.filter((c) => c.severity === sev).length;
  return {
    total: conflicts.length,
    open: open.length,
    critical: by('critical'),
    high: by('high'),
    medium: by('medium'),
    low: by('low'),
    acknowledged: conflicts.length - open.length,
    constraints: open.filter((c) => c.kind === 'constraint').length,
    preferences: open.filter((c) => c.kind === 'preference').length,
  };
}
