// Roster engine: deterministic monthly roster generation and repair.
//
// Generation (per Monday–Sunday week segment of the month):
//   1. Rest already given by the calendar (e.g. Sunday for a Mon–Sat brand) and
//      manual WO overrides count toward the weekly-off requirement.
//   2. Everyone else gets a weekly off chosen by score:
//        - day where the off leaves every process at or above minimum ......... 1000
//        - day where it opens a gap but an in-scope backup can cover it ....... 500
//        - day where it opens a gap nobody can cover ........................... -50/gap
//        - preferred weekday ................................................... +100
//        - spreading offs within the pod and among co-assignees ............... penalties
//      Coverage always outranks preference, so a required client day beats a
//      preferred weekly off. Flexible employees are planned first so the people
//      with no slack (single-resource owners) see the final picture.
//   3. Remaining gaps are filled with backup covers (in-pod by default). Anything
//      still uncovered is left as a gap and reported by the conflict detector —
//      the engine never pretends a roster is valid.

import { STATUS, dayStatus, dutiesOn, REST_STATUSES, overrideOf } from './availability.js';
import { coverageFor } from './coverageValidator.js';
import { eligibleCovers } from './resourceAllocator.js';
import { requiredStaff } from './calendarRules.js';
import { assigneesOf } from './context.js';
import { monthDates, monthWeeks, weekdayOf, monthOf, addDays } from '../lib/dates.js';

let seq = 0;
const uid = (p) => `${p}_${Date.now().toString(36)}${(seq++).toString(36)}`;

export function emptyRoster(month) {
  return {
    month,
    status: 'not_generated',
    version: 0,
    generatedAt: null,
    validatedAt: null,
    publishedAt: null,
    changesSincePublish: 0,
    weeklyOffs: {},
    covers: [],
    overrides: {},
    acknowledged: {},
  };
}

export function cloneRoster(r) {
  return {
    ...r,
    weeklyOffs: Object.fromEntries(Object.entries(r.weeklyOffs || {}).map(([k, v]) => [k, [...v]])),
    covers: (r.covers || []).map((c) => ({ ...c })),
    overrides: Object.fromEntries(Object.entries(r.overrides || {}).map(([k, v]) => [k, { ...v }])),
    acknowledged: { ...(r.acknowledged || {}) },
  };
}

function maxRequired(bp) {
  const vals = [bp.minStaff, ...Object.values(bp.dayMins || {})];
  return Math.max(...vals);
}

/** Employees who cannot be spared on some processes (assignees <= required) are planned last. */
function planningOrder(ctx) {
  const scored = ctx.activeEmployees.map((emp) => {
    let tight = 0;
    for (const a of ctx.assignmentsByEmp.get(emp.id) || []) {
      const bp = ctx.bpById.get(a.bpId);
      if (!bp || !bp.active) continue;
      const n = assigneesOf(ctx, bp.id).length;
      if (n <= maxRequired(bp)) tight += 2;
      else if (n - 1 <= maxRequired(bp)) tight += 1;
    }
    return { emp, tight };
  });
  scored.sort((a, b) => a.tight - b.tight || a.emp.code.localeCompare(b.emp.code));
  return scored.map((s) => s.emp);
}

function addOff(roster, empId, iso) {
  if (!roster.weeklyOffs[empId]) roster.weeklyOffs[empId] = [];
  if (!roster.weeklyOffs[empId].includes(iso)) roster.weeklyOffs[empId].push(iso);
}

function removeOff(roster, empId, iso) {
  const list = roster.weeklyOffs[empId];
  if (!list) return;
  roster.weeklyOffs[empId] = list.filter((d) => d !== iso);
}

/** Gaps this employee would open on `iso` if they were off. */
export function gapsIfOff(ctx, roster, empId, iso) {
  const gaps = [];
  for (const bp of dutiesOn(ctx, empId, iso)) {
    const cov = coverageFor(ctx, roster, bp, iso);
    const isWorker = cov.workers.includes(empId);
    const after = cov.available - (isWorker ? 1 : 0);
    if (after < cov.required) gaps.push({ bp, required: cov.required, available: after });
  }
  return gaps;
}

function assignWeeklyOffs(ctx, roster, emp, week, scope, decisions) {
  const required = emp.weeklyOffs ?? ctx.settings.weeklyOffsPerWeek;
  const statuses = week.map((d) => dayStatus(ctx, roster, emp.id, d));
  const rest = statuses.filter((s) => REST_STATUSES.has(s)).length;
  let need = required - rest;
  if (need <= 0) return;
  const covering = new Set(roster.covers.filter((c) => c.employeeId === emp.id).map((c) => c.date));
  const candidates = week.filter((d, i) => statuses[i] === STATUS.WORK && overrideOf(roster, emp.id, d) !== STATUS.WORK && !covering.has(d));
  // Someone mostly away this week (leave, holidays) doesn't get an extra weekly off on top.
  if (candidates.length < Math.min(4, week.length - 1)) return;

  const podmates = ctx.activeEmployees.filter((e) => e.podId === emp.podId && e.id !== emp.id);
  const coassignees = new Set();
  for (const a of ctx.assignmentsByEmp.get(emp.id) || []) {
    for (const e of assigneesOf(ctx, a.bpId)) if (e.id !== emp.id) coassignees.add(e.id);
  }
  const prefs = emp.preferredOffDays || [];
  const maxRun = ctx.settings.maxConsecutiveDays;

  const scored = candidates.map((d) => {
    // Days already worked in a row right before d (crossing into the previous week).
    let run = 0;
    let cur = addDays(d, -1);
    while (run <= maxRun && monthOf(cur) === monthOf(d) && dayStatus(ctx, roster, emp.id, cur) === STATUS.WORK) {
      run++;
      cur = addDays(cur, -1);
    }
    const gaps = gapsIfOff(ctx, roster, emp.id, d);
    let score;
    let kind;
    if (!gaps.length) {
      score = 1000;
      kind = 'safe';
    } else {
      const uncoverable = scope === 'off' ? gaps.length : gaps.filter((g) => eligibleCovers(ctx, roster, g.bp.id, d, scope).length === 0).length;
      if (uncoverable === 0) {
        score = 500;
        kind = 'needs-cover';
      } else {
        score = -50 * uncoverable;
        kind = 'gap';
      }
    }
    const preferred = prefs.includes(weekdayOf(d));
    if (preferred) score += 100;
    const podOff = podmates.filter((p) => (roster.weeklyOffs[p.id] || []).includes(d)).length;
    const coOff = [...coassignees].filter((id) => (roster.weeklyOffs[id] || []).includes(d)).length;
    score -= podOff * 20 + coOff * 30;
    // Mild preference for lighter days (e.g. Sunday minimums are often lower).
    for (const bp of dutiesOn(ctx, emp.id, d)) score -= requiredStaff(ctx, bp, d) * 4;
    // Labour rule: an off placed after more than maxConsecutiveDays of work is too late.
    if (run > maxRun) score -= 400;
    else if (run === maxRun) score += 40;
    return { d, score, kind, preferred, gaps };
  });

  scored.sort((a, b) => b.score - a.score || a.d.localeCompare(b.d));
  // In a partial week at the month edge, don't force an off that nobody can cover;
  // the next full week (and the consecutive-days rule) will place it instead.
  if (week.length < 7 && scored[0]?.kind === 'gap') return;
  for (const pick of scored.slice(0, need)) {
    addOff(roster, emp.id, pick.d);
    // Reserve the backup now so later decisions see that person's load.
    if (pick.kind === 'needs-cover') {
      for (const g of pick.gaps) {
        const cands = eligibleCovers(ctx, roster, g.bp.id, pick.d, scope);
        if (cands.length) roster.covers.push({ id: uid('cov'), date: pick.d, employeeId: cands[0].employee.id, bpId: g.bp.id, source: 'auto', createdAt: Date.now() });
      }
    }
    decisions?.push({ employeeId: emp.id, date: pick.d, kind: pick.kind, preferred: pick.preferred, preferenceAvailable: prefs.length > 0 });
  }
}

/** Fill coverage gaps on the given dates with backup covers. Returns the covers added. */
export function autoCover(ctx, roster, dates, scope = ctx.settings.autoCoverScope) {
  const added = [];
  if (scope === 'off') return added;
  for (const iso of dates) {
    const gaps = [];
    for (const bp of ctx.bps) {
      const cov = coverageFor(ctx, roster, bp, iso);
      if (cov.operates && cov.gap > 0) gaps.push({ bp, cov });
    }
    gaps.sort((a, b) => a.cov.available - b.cov.available || (b.bp.load || 0) - (a.bp.load || 0));
    for (const { bp, cov } of gaps) {
      let missing = cov.gap;
      while (missing > 0) {
        const cands = eligibleCovers(ctx, roster, bp.id, iso, scope);
        if (!cands.length) break;
        const c = { id: uid('cov'), date: iso, employeeId: cands[0].employee.id, bpId: bp.id, source: 'auto', createdAt: Date.now() };
        roster.covers.push(c);
        added.push(c);
        missing--;
      }
    }
  }
  return added;
}

/**
 * Generate a month's roster. Manual overrides and manually assigned covers from
 * the existing roster are kept; auto-generated decisions are rebuilt.
 */
export function generateRoster(ctx, month, existing, opts = {}) {
  const scope = opts.scope ?? ctx.settings.autoCoverScope;
  const base = existing ? cloneRoster(existing) : emptyRoster(month);
  const roster = {
    ...base,
    month,
    status: 'draft',
    version: (existing?.version || 0) + 1,
    generatedAt: Date.now(),
    validatedAt: null,
    weeklyOffs: {},
    covers: base.covers.filter((c) => c.source === 'manual' && monthOf(c.date) === month),
  };
  const decisions = [];
  const weeks = monthWeeks(month).filter((w) => w.length >= ctx.settings.minWeekSegmentDays);
  const order = planningOrder(ctx);
  for (const week of weeks) {
    for (const emp of order) assignWeeklyOffs(ctx, roster, emp, week, scope, decisions);
  }
  autoCover(ctx, roster, monthDates(month), scope);
  return { roster, decisions, coversAdded: roster.covers.filter((c) => c.source === 'auto').length };
}

/**
 * Repair after a change, keeping everyone's weekly offs:
 * drop auto covers that are no longer valid or needed, then fill new gaps.
 */
export function repairRoster(ctx, roster, dates, opts = {}) {
  const scope = opts.scope ?? ctx.settings.autoCoverScope;
  const next = cloneRoster(roster);
  const dateSet = new Set(dates);
  const removed = [];
  for (const c of [...next.covers]) {
    if (!dateSet.has(c.date) || c.source !== 'auto') continue;
    const bp = ctx.bpById.get(c.bpId);
    const invalid = !bp || dayStatus(ctx, next, c.employeeId, c.date) !== STATUS.WORK;
    let redundant = false;
    if (!invalid) {
      const cov = coverageFor(ctx, next, bp, c.date);
      redundant = cov.available - 1 >= cov.required;
    }
    if (invalid || redundant) {
      next.covers = next.covers.filter((x) => x.id !== c.id);
      removed.push(c);
    }
  }
  const added = autoCover(ctx, next, dates, scope);
  return { roster: next, added, removed };
}

/**
 * Re-plan weekly offs for specific employees in the weeks touching `dates`,
 * holding everyone else fixed, then fill gaps. Used after leave or availability changes.
 */
export function regenerateAffected(ctx, roster, { employeeIds, dates }, opts = {}) {
  const scope = opts.scope ?? ctx.settings.autoCoverScope;
  const next = cloneRoster(roster);
  const weeks = monthWeeks(roster.month).filter((w) => w.some((d) => dates.includes(d)) && w.length >= ctx.settings.minWeekSegmentDays);
  const touched = weeks.flat();
  const ids = new Set(employeeIds);
  for (const id of ids) for (const d of touched) removeOff(next, id, d);
  next.covers = next.covers.filter((c) => !(c.source === 'auto' && touched.includes(c.date)));
  const order = planningOrder(ctx).filter((e) => ids.has(e.id));
  const decisions = [];
  for (const week of weeks) for (const emp of order) assignWeeklyOffs(ctx, next, emp, week, scope, decisions);
  const added = autoCover(ctx, next, touched, scope);
  return { roster: next, added, decisions };
}

/** Everyone who shares a brand-process with the given employees (including themselves). */
export function affectedTeam(ctx, employeeIds) {
  const out = new Set(employeeIds);
  for (const id of employeeIds) {
    for (const a of ctx.assignmentsByEmp.get(id) || []) {
      for (const e of assigneesOf(ctx, a.bpId)) out.add(e.id);
    }
  }
  return [...out];
}

/** Options for moving an employee's weekly off away from `iso` within the same week. */
export function weeklyOffMoves(ctx, roster, empId, iso) {
  const week = monthWeeks(roster.month).find((w) => w.includes(iso));
  if (!week) return [];
  const out = [];
  const trial = cloneRoster(roster);
  removeOff(trial, empId, iso);
  const emp = ctx.empById.get(empId);
  for (const d of week) {
    if (d === iso) continue;
    if (dayStatus(ctx, trial, empId, d) !== STATUS.WORK) continue;
    const gaps = gapsIfOff(ctx, trial, empId, d);
    out.push({ date: d, newGaps: gaps, preferred: (emp.preferredOffDays || []).includes(weekdayOf(d)) });
  }
  out.sort((a, b) => a.newGaps.length - b.newGaps.length || Number(b.preferred) - Number(a.preferred) || a.date.localeCompare(b.date));
  return out;
}

export function moveWeeklyOff(roster, empId, from, to) {
  const next = cloneRoster(roster);
  removeOff(next, empId, from);
  addOff(next, empId, to);
  return next;
}

export function addCover(roster, { date, employeeId, bpId, note }) {
  const next = cloneRoster(roster);
  next.covers.push({ id: uid('cov'), date, employeeId, bpId, source: 'manual', note: note || '', createdAt: Date.now() });
  return next;
}

export function removeCover(roster, coverId) {
  const next = cloneRoster(roster);
  next.covers = next.covers.filter((c) => c.id !== coverId);
  return next;
}

/** Manual status edit. value: 'WORK' | 'WO' | null (clear override). */
export function setOverride(roster, empId, iso, value) {
  const next = cloneRoster(roster);
  if (!next.overrides[empId]) next.overrides[empId] = {};
  if (value) next.overrides[empId][iso] = value;
  else delete next.overrides[empId][iso];
  // A manual WORK replaces an engine weekly off on that day.
  if (value === STATUS.WORK) removeOff(next, empId, iso);
  return next;
}
