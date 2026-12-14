// Scenario Lab simulation. Works on an in-memory copy of the workspace and never writes,
// so a what-if can't change a saved or published roster.
import { loadCore } from '../repositories/workspaceRepository.js';
import {
  buildContext, analyzeMonth, diffAnalyses, generateRoster, repairRoster, rankCoverCandidates, monthOf, bpLabel, emptyRoster,
} from '../engine/index.js';
import { unprocessable } from '../utils/httpError.js';

const pick = (c) => ({ key: c.key, type: c.type, severity: c.severity, kind: c.kind, title: c.title, summary: c.summary, suggestion: c.suggestion, date: c.date ?? null, bpId: c.bpId ?? null, brandId: c.brandId ?? null, employeeIds: c.employeeIds || [] });

export async function simulate(db, { month, unavailable, autoCover }) {
  const ws = await loadCore(db);
  const ctxBefore = buildContext(ws);
  for (const u of unavailable) {
    if (!ctxBefore.empById.get(u.employeeId)) throw unprocessable(`Unknown employee ${u.employeeId}`);
    if (u.dates.some((d) => monthOf(d) !== month)) throw unprocessable(`Scenario dates must be in ${month}`);
  }
  let roster = ws.rosters[month];
  const generatedForSimulation = !roster || roster.status === 'not_generated';
  if (generatedForSimulation) roster = generateRoster(ctxBefore, month, null).roster;

  // Simulated absences are approved leaves on a copy of the workspace.
  const simulated = structuredClone(ws);
  for (const u of unavailable) {
    for (const d of [...new Set(u.dates)].sort()) {
      simulated.leaves.push({ id: `sim-${u.employeeId}-${d}`, employeeId: u.employeeId, type: u.type, startDate: d, endDate: d, status: 'approved', reason: 'Scenario simulation', requestedAt: d, decidedAt: d, decidedBy: 'Scenario Lab', note: '' });
    }
  }
  const ctxAfter = buildContext(simulated);
  const before = analyzeMonth(ctxBefore, roster, month);
  const after = analyzeMonth(ctxAfter, roster, month);
  const diff = diffAnalyses(before, after);

  const newGaps = diff.added.filter((c) => c.type === 'GAP');
  const suggestions = newGaps.map((g) => {
    const ranked = rankCoverCandidates(ctxAfter, roster, g.bpId, g.date);
    const eligible = ranked.filter((c) => c.eligible);
    return {
      gap: pick(g),
      label: bpLabel(ctxAfter, ctxAfter.bpById.get(g.bpId)),
      samePod: eligible.filter((c) => c.samePod).slice(0, 3).map(candidate),
      crossPod: eligible.filter((c) => !c.samePod).slice(0, 3).map(candidate),
      ineligibleInPod: ranked.filter((c) => !c.eligible && c.samePod).slice(0, 5).map((c) => ({ employeeId: c.employee.id, name: c.employee.name, reasons: c.reasons })),
    };
  });

  let withCover = null;
  if (autoCover) {
    const dates = [...new Set(unavailable.flatMap((u) => u.dates))];
    const repaired = repairRoster(ctxAfter, roster, dates, { scope: 'any' });
    const a = analyzeMonth({ ...ctxAfter, _opCache: new Map() }, repaired.roster, month);
    withCover = {
      coversAdded: repaired.added.map((c) => ({ date: c.date, employeeId: c.employeeId, name: ctxAfter.empById.get(c.employeeId)?.name, bpId: c.bpId, label: bpLabel(ctxAfter, ctxAfter.bpById.get(c.bpId)) })),
      coverage: a.coverage.rate,
      summary: a.summary,
      remainingGaps: a.conflicts.filter((c) => c.type === 'GAP' && dates.includes(c.date)).map(pick),
    };
  }

  return {
    persisted: false,
    month,
    generatedForSimulation,
    before: { coverage: before.coverage.rate, summary: before.summary },
    after: { coverage: after.coverage.rate, summary: after.summary },
    newConflicts: diff.added.map(pick),
    resolvedConflicts: diff.resolved.map(pick),
    blocking: diff.blocking.map(pick),
    suggestions,
    withCover,
  };
}

function candidate(c) {
  return { employeeId: c.employee.id, name: c.employee.name, podId: c.employee.podId, load: c.load, newLoad: c.newLoad, sameBrand: c.sameBrand, highlights: c.highlights, score: c.score };
}

export { emptyRoster };
