// Coverage validation: for every brand-process and every date, how many people are
// required and how many are actually available (assigned staff working + valid covers).

import { STATUS, dayStatus } from './availability.js';
import { operatingStatus, requiredStaff } from './calendarRules.js';
import { assigneesOf } from './context.js';
import { monthDates } from '../lib/dates.js';

export function coverageFor(ctx, roster, bp, iso) {
  const op = operatingStatus(ctx, bp, iso);
  const required = requiredStaff(ctx, bp, iso);
  const workers = [];
  const absent = [];
  for (const emp of assigneesOf(ctx, bp.id)) {
    const s = dayStatus(ctx, roster, emp.id, iso);
    if (s === STATUS.WORK) workers.push(emp.id);
    else absent.push({ employeeId: emp.id, status: s });
  }
  const covers = [];
  const invalidCovers = [];
  for (const c of roster?.covers || []) {
    if (c.bpId !== bp.id || c.date !== iso) continue;
    if (dayStatus(ctx, roster, c.employeeId, iso) === STATUS.WORK) covers.push(c);
    else invalidCovers.push(c);
  }
  const available = op.operates ? workers.length + covers.length : 0;
  return {
    bpId: bp.id,
    date: iso,
    operates: op.operates,
    closedReason: op.reason,
    holiday: op.holiday,
    required,
    available,
    met: Math.min(required, available),
    gap: Math.max(0, required - available),
    workers,
    covers,
    invalidCovers,
    absent,
  };
}

export function healthOf(required, met) {
  if (!required) return 'na';
  const r = met / required;
  if (r >= 1) return 'ok';
  if (r > 0) return 'warn';
  return 'bad';
}

/** Coverage for a whole month, with roll-ups by brand-process, brand, process, pod and date. */
export function monthCoverage(ctx, roster, month) {
  const dates = monthDates(month);
  const cells = new Map();
  const byBp = new Map();
  const byDate = new Map(dates.map((d) => [d, { required: 0, met: 0, gaps: 0, slots: 0 }]));
  let required = 0;
  let met = 0;

  for (const bp of ctx.bps) {
    const agg = { required: 0, met: 0, gapDays: 0, criticalDays: 0, operatingDays: 0 };
    for (const iso of dates) {
      const cov = coverageFor(ctx, roster, bp, iso);
      cells.set(bp.id + '|' + iso, cov);
      if (!cov.operates) continue;
      agg.operatingDays++;
      agg.required += cov.required;
      agg.met += cov.met;
      const day = byDate.get(iso);
      day.required += cov.required;
      day.met += cov.met;
      day.slots++;
      if (cov.gap > 0) {
        agg.gapDays++;
        day.gaps++;
        if (cov.available === 0) agg.criticalDays++;
      }
    }
    agg.rate = agg.required ? agg.met / agg.required : 1;
    byBp.set(bp.id, agg);
    required += agg.required;
    met += agg.met;
  }

  const rollup = (keyFn) => {
    const m = new Map();
    for (const bp of ctx.bps) {
      const k = keyFn(bp);
      if (k == null) continue;
      const a = byBp.get(bp.id);
      if (!m.has(k)) m.set(k, { required: 0, met: 0, gapDays: 0, criticalDays: 0, processes: 0 });
      const t = m.get(k);
      t.required += a.required;
      t.met += a.met;
      t.gapDays += a.gapDays;
      t.criticalDays += a.criticalDays;
      t.processes++;
    }
    for (const t of m.values()) t.rate = t.required ? t.met / t.required : 1;
    return m;
  };

  return {
    month,
    dates,
    cells,
    byBp,
    byDate,
    byBrand: rollup((bp) => bp.brandId),
    byProcess: rollup((bp) => bp.processId),
    byPod: rollup((bp) => ctx.brandById.get(bp.brandId)?.podId),
    required,
    met,
    rate: required ? met / required : 1,
  };
}
