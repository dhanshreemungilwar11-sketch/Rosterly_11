// Dashboard and reports. Every figure comes from database records run through the engine.
// Series are arrays of plain objects, the shape Recharts consumes directly.
import { loadCore, notificationWhere } from '../repositories/workspaceRepository.js';
import { listRevisions } from '../repositories/rosterRepository.js';
import { activityMapper } from '../repositories/mappers.js';
import {
  buildContext, analyzeMonth, emptyRoster, standingAllocation, brandStaffing, monthLabel, rangeDates, monthOf, blockingConflicts,
} from '../engine/index.js';
import { isStaff } from './collectionService.js';
import * as leaveService from './leaveService.js';
import { todayISO } from '../utils/dates.js';

const round1 = (x) => Math.round(x * 1000) / 10; // rate -> % with one decimal

function monthAnalysis(ws, month) {
  const ctx = buildContext(ws);
  const roster = ws.rosters[month] || emptyRoster(month);
  return { ctx, roster, a: analyzeMonth(ctx, roster, month) };
}

export async function dashboard(db, user, month) {
  const ws = await loadCore(db);
  const { ctx, roster, a } = monthAnalysis(ws, month);
  const today = todayISO();
  const from = today > `${month}-01` ? today : `${month}-01`;

  const [activity, unread, recentNotifications] = await Promise.all([
    db.activityLog.findMany({ where: isStaff(user) ? {} : { userId: user.id }, orderBy: { at: 'desc' }, take: 10 }),
    db.notification.count({ where: { ...notificationWhere(user), reads: { none: { userId: user.id } } } }),
    db.notification.findMany({ where: notificationWhere(user), orderBy: { at: 'desc' }, take: 5, include: { reads: { where: { userId: user.id } } } }),
  ]);

  const monthly = Object.keys(ws.rosters).sort().map((m) => {
    const r = ws.rosters[m];
    const x = m === month ? a : analyzeMonth(buildContext(ws), r, m);
    return { month: m, label: monthLabel(m), status: r.status, version: r.version, coverage: round1(x.coverage.rate), critical: x.summary.critical, high: x.summary.high, openIssues: x.summary.open, covers: r.covers.length, changesSincePublish: r.changesSincePublish };
  });

  return {
    month,
    roster: { status: roster.status, version: roster.version, generatedAt: roster.generatedAt, validatedAt: roster.validatedAt, publishedAt: roster.publishedAt, changesSincePublish: roster.changesSincePublish, covers: roster.covers.length },
    totals: {
      employees: ctx.activeEmployees.length,
      inactiveEmployees: ws.employees.length - ctx.activeEmployees.length,
      brands: ws.brands.filter((b) => b.status === 'active').length,
      pods: ws.pods.length,
      processes: ws.processes.filter((p) => p.status === 'active').length,
      brandProcesses: ws.brandProcesses.filter((b) => b.active).length,
    },
    coverage: { rate: a.coverage.rate, percent: round1(a.coverage.rate), required: a.coverage.required, met: a.coverage.met },
    conflicts: { ...a.summary, blocking: blockingConflicts(a).length },
    criticalConflicts: a.conflicts.filter((c) => c.severity === 'critical' && !c.acknowledged).slice(0, 10).map((c) => ({ key: c.key, title: c.title, summary: c.summary, date: c.date ?? null, bpId: c.bpId ?? null })),
    pendingLeave: ws.leaves.filter((l) => l.status === 'pending').length,
    upcomingHolidays: ws.holidays.filter((h) => h.date >= from).slice(0, 5),
    recentActivity: activity.map(activityMapper.toApi),
    notifications: { unread, recent: recentNotifications.map((n) => ({ id: n.id, at: n.at.getTime(), text: n.text, link: n.link, read: n.reads.length > 0 })) },
    dailyCoverage: a.dates.map((d) => {
      const day = a.coverage.byDate.get(d);
      const counts = a.daily.get(d);
      return { date: d, coverage: round1(day.required ? day.met / day.required : 1), gaps: day.gaps, working: counts.WORK, weeklyOff: counts.WO, leave: counts.LEAVE, critical: counts.critical };
    }),
    monthly,
  };
}

const SECTIONS = ['coverage', 'brands', 'processes', 'pods', 'employees', 'conflicts', 'leave', 'publishing'];

export async function report(db, month, section) {
  const ws = await loadCore(db);
  const { ctx, roster, a } = monthAnalysis(ws, month);
  const out = { month, label: monthLabel(month), rosterStatus: roster.status, version: roster.version };
  const want = (s) => !section || section === s;

  if (want('coverage')) {
    out.coverage = {
      percent: round1(a.coverage.rate),
      required: a.coverage.required,
      met: a.coverage.met,
      daily: a.dates.map((d) => {
        const x = a.coverage.byDate.get(d);
        return { date: d, day: Number(d.slice(8)), coverage: round1(x.required ? x.met / x.required : 1), required: x.required, met: x.met, gaps: x.gaps };
      }),
    };
  }
  if (want('brands')) {
    out.brands = ws.brands.map((b) => {
      const cov = a.coverage.byBrand.get(b.id);
      const st = brandStaffing(ctx, b.id);
      return { brandId: b.id, code: b.code, name: b.name, podId: b.podId, status: b.status, staffing: st.type, staffingLabel: st.label, people: st.people.length, processes: st.bps.length, coverage: cov ? round1(cov.rate) : null, gapDays: cov?.gapDays ?? 0, criticalDays: cov?.criticalDays ?? 0 };
    });
  }
  if (want('processes')) {
    out.processes = ws.processes.map((p) => {
      const cov = a.coverage.byProcess.get(p.id);
      const bps = ctx.bps.filter((bp) => bp.processId === p.id && bp.active);
      const people = new Set(bps.flatMap((bp) => (ctx.assignmentsByBp.get(bp.id) || []).map((x) => x.employeeId)));
      return { processId: p.id, code: p.code, name: p.name, color: p.color, brands: bps.length, assignees: people.size, trained: ctx.activeEmployees.filter((e) => e.skills?.includes(p.id)).length, coverage: cov ? round1(cov.rate) : null, gapDays: cov?.gapDays ?? 0, criticalDays: cov?.criticalDays ?? 0 };
    });
  }
  if (want('pods')) {
    out.pods = ws.pods.map((p) => {
      const members = ctx.activeEmployees.filter((e) => e.podId === p.id);
      const allocations = members.map((e) => standingAllocation(ctx, e.id));
      const stats = members.map((e) => a.empStats.get(e.id));
      const cov = a.coverage.byPod.get(p.id);
      const coversGiven = roster.covers.filter((c) => ctx.empById.get(c.employeeId)?.podId === p.id).length;
      const coversReceived = roster.covers.filter((c) => ctx.brandById.get(ctx.bpById.get(c.bpId)?.brandId)?.podId === p.id).length;
      return {
        podId: p.id, code: p.code, name: p.name, color: p.color, employees: members.length, brands: ws.brands.filter((b) => b.podId === p.id && b.status === 'active').length,
        capacity: members.length * 100, allocated: allocations.reduce((s, x) => s + x, 0),
        utilization: members.length ? Math.round(allocations.reduce((s, x) => s + x, 0) / members.length) : 0,
        workDays: stats.reduce((s, x) => s + (x?.work || 0), 0), leaveDays: stats.reduce((s, x) => s + (x?.leave || 0), 0),
        coversGiven, coversReceived, coverage: cov ? round1(cov.rate) : null, gapDays: cov?.gapDays ?? 0,
      };
    });
  }
  if (want('employees')) {
    out.employees = ctx.activeEmployees.map((e) => {
      const s = a.empStats.get(e.id);
      return { employeeId: e.id, code: e.code, name: e.name, podId: e.podId, role: e.role, allocation: standingAllocation(ctx, e.id), avgDailyLoad: s.avgLoad, workDays: s.work, weeklyOffs: s.wo, leaveDays: s.leave, covers: s.covers, holidaysWorked: s.holidayWorked, assignments: (ctx.assignmentsByEmp.get(e.id) || []).length };
    });
  }
  if (want('conflicts')) {
    const byType = {};
    const bySeverity = { critical: 0, high: 0, medium: 0, low: 0 };
    for (const c of a.conflicts) {
      if (c.acknowledged) continue;
      byType[c.type] = (byType[c.type] || 0) + 1;
      bySeverity[c.severity]++;
    }
    out.conflicts = { summary: a.summary, bySeverity: Object.entries(bySeverity).map(([severity, count]) => ({ severity, count })), byType: Object.entries(byType).map(([type, count]) => ({ type, count })).sort((x, y) => y.count - x.count) };
  }
  if (want('leave')) out.leave = await leaveService.stats(db, month);
  if (want('publishing')) {
    const months = Object.keys(ws.rosters).sort();
    const history = [];
    for (const m of months) for (const r of await listRevisions(db, m)) if (['publish', 'post-publish-edit', 'generate', 'leave'].includes(r.action) || r.status === 'published') history.push({ month: m, ...r });
    out.publishing = history.sort((x, y) => y.at - x.at).slice(0, 100);
  }
  return out;
}

export { SECTIONS, rangeDates, monthOf };
