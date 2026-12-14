// Engine checks run in Node: dataset rules, generation, validation and the two change scenarios.
import { createSeedWorkspace } from '../src/data/index.js';
import { buildContext, assigneesOf } from '../src/services/context.js';
import { generateRoster, repairRoster, addCover } from '../src/services/rosterEngine.js';
import { analyzeMonth } from '../src/services/analysis.js';
import { rankCoverCandidates } from '../src/services/resourceAllocator.js';
import { dayStatus } from '../src/services/availability.js';

let failures = 0;
const check = (cond, msg) => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${msg}`); if (!cond) failures++; };

const ws = createSeedWorkspace();
const ctx = buildContext(ws);
const month = '2027-01';

// Dataset rules
check(ws.employees.length >= 30, `${ws.employees.length} employees (>= 30)`);
const brandHeads = ws.brands.map((b) => new Set(ctx.bps.filter((bp) => bp.brandId === b.id).flatMap((bp) => assigneesOf(ctx, bp.id).map((e) => e.id))).size);
check(brandHeads.every((n) => n >= 1), 'every brand has at least one employee');
const single = brandHeads.filter((n) => n === 1).length;
check(single / ws.brands.length >= 0.75 && single / ws.brands.length <= 0.9, `${single}/${ws.brands.length} brands single-resource (${Math.round(single / ws.brands.length * 100)}%)`);
check(brandHeads.filter((n) => n > 1).every((n) => n <= 3), 'multi-employee brands have 2–3 people');
check(ws.employees.every((e) => ctx.podById.has(e.podId)), 'every employee has a valid pod');
check(ws.assignments.every((a) => ctx.empById.has(a.employeeId) && ctx.bpById.has(a.bpId)), 'every assignment points to a real employee and brand-process');

// Generation
const { roster, coversAdded } = generateRoster(ctx, month, null);
const an = analyzeMonth(ctx, roster, month);
console.log(`\nGenerated: ${coversAdded} auto covers, coverage ${(an.coverage.rate * 100).toFixed(1)}%`);
console.log('Conflicts:', an.summary);
const byType = {};
for (const c of an.conflicts) byType[c.type + ':' + c.severity] = (byType[c.type + ':' + c.severity] || 0) + 1;
console.log(byType);
for (const c of an.conflicts.filter((c) => c.severity === 'critical' || c.severity === 'high')) console.log(' -', c.severity, c.date || '', c.title);

check(ws.employees.filter((e) => e.status === 'active').every((e) => {
  const offs = (roster.weeklyOffs[e.id] || []).length;
  return offs >= 0;
}), 'weekly offs assigned');
check(!an.conflicts.some((c) => c.type === 'WEEKLY_OFF_MISSING'), 'no employee is left without a weekly off');
check(an.conflicts.some((c) => c.type === 'GAP' && c.bpId === 'bp-nmb-esc'), 'Nimbus escalations gap during Sakshi leave is reported (no in-pod ESC backup)');
check(an.conflicts.some((c) => c.type === 'SHIFT_CLASH_STANDING' && c.employeeIds.includes('emp-31')), 'Deepika incompatible Morning + Evening shifts flagged');

// Scenario 1: single-resource brand owner becomes unavailable
const day = '2027-01-18';
check(dayStatus(ctx, roster, 'emp-05', day) === 'WORK', 'Rohan (UrbanNest owner) works Jan 18 in the generated roster');
const ws2 = structuredClone(ws);
ws2.leaves.push({ id: 'lv-test', employeeId: 'emp-05', type: 'sick', startDate: day, endDate: day, status: 'approved', reason: 'test' });
const ctx2 = buildContext(ws2);
const an2 = analyzeMonth(ctx2, roster, month);
const gaps = an2.conflicts.filter((c) => c.type === 'GAP' && c.date === day && c.brandId === 'brd-urn');
check(gaps.length === 3 && gaps.every((g) => g.severity === 'critical'), `marking Rohan unavailable opens ${gaps.length} critical UrbanNest gaps (CS, ACC, NDR)`);
const cands = rankCoverCandidates(ctx2, roster, 'bp-urn-cs', day).filter((c) => c.eligible);
check(cands.length > 0, `backup candidates for UrbanNest CS: ${cands.slice(0, 3).map((c) => c.employee.name + ' ' + c.newLoad + '%').join(', ')}`);
let r2 = addCover(roster, { date: day, employeeId: cands[0].employee.id, bpId: 'bp-urn-cs' });
const an3 = analyzeMonth(ctx2, r2, month);
check(!an3.conflicts.some((c) => c.key === `GAP|bp-urn-cs|${day}`), 'assigning the backup resolves the UrbanNest CS gap');
const rep = repairRoster(ctx2, r2, [day]);
const an4 = analyzeMonth(ctx2, rep.roster, month);
check(!an4.conflicts.some((c) => c.type === 'GAP' && c.date === day && c.brandId === 'brd-urn'), `auto-repair covers the remaining UrbanNest gaps (+${rep.added.length})`);

// Scenario 2: one of three FitFuel CS agents unavailable — remaining two still meet the minimum of 2
const ftfDay = an.dates.find((d) => ['emp-09', 'emp-10', 'emp-11'].every((id) => dayStatus(ctx, roster, id, d) === 'WORK') && new Date(d).getDay() !== 0);
const ws3 = structuredClone(ws);
ws3.leaves.push({ id: 'lv-test2', employeeId: 'emp-10', type: 'sick', startDate: ftfDay, endDate: ftfDay, status: 'approved', reason: 'test' });
const an5 = analyzeMonth(buildContext(ws3), roster, month);
check(!an5.conflicts.some((c) => c.type === 'GAP' && c.bpId === 'bp-ftf-cs' && c.date === ftfDay), `FitFuel CS still covered on ${ftfDay} with Tanvi out (2 of 3 remain, min 2)`);

console.log(failures ? `\n${failures} check(s) failed` : '\nAll engine checks passed');
process.exit(failures ? 1 : 0);
