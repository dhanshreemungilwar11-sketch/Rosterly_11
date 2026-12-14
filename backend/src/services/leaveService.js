// Leave management on the server. Approval modes match the frontend's decideLeave():
//   approve  — approve only; any gaps stay visible in Coverage & Conflicts
//   cover    — approve and fill the resulting gaps with backups (repairRoster)
//   replan   — approve and re-plan the affected weeks for co-workers (regenerateAffected)
import { upsertItem, getItem, requireRole, STAFF, isStaff } from './collectionService.js';
import { saveRoster } from './rosterService.js';
import { logActivity, notify } from './auditService.js';
import { loadCore } from '../repositories/workspaceRepository.js';
import { leaveMapper } from '../repositories/mappers.js';
import {
  buildContext, rangeDates, monthOf, repairRoster, regenerateAffected, affectedTeam, analyze, fmtDate, monthLabel, pendingLeaveImpact, withApprovedLeave, bpLabel,
} from '../engine/index.js';
import { conflict, forbidden, notFound, unprocessable } from '../utils/httpError.js';
import { newId } from '../utils/ids.js';
import { todayISO, toDbDate } from '../utils/dates.js';
import { pageMeta, parsePagination } from '../utils/pagination.js';

const TX = { timeout: 60000, maxWait: 15000 };
const range = (l) => (l.startDate === l.endDate ? fmtDate(l.startDate) : `${fmtDate(l.startDate)}–${fmtDate(l.endDate)}`);
const noun = (l) => (l.type === 'compoff' ? 'comp-off' : 'leave');

export async function list(db, user, query) {
  const p = parsePagination(query, { defaultSize: 50 });
  const where = {};
  if (!isStaff(user)) where.employeeId = user.employeeId || '__none__';
  else if (query.employeeId) where.employeeId = String(query.employeeId);
  if (query.status) where.status = { in: String(query.status).split(',') };
  if (query.type) where.type = String(query.type);
  if (query.month && /^\d{4}-\d{2}$/.test(query.month)) {
    const start = toDbDate(`${query.month}-01`);
    const end = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0));
    where.startDate = { lte: end };
    where.endDate = { gte: start };
  }
  const [total, rows] = await Promise.all([
    db.leaveRequest.count({ where }),
    db.leaveRequest.findMany({ where, orderBy: [{ startDate: 'desc' }], skip: p.skip, take: p.take, include: { employee: { select: { name: true, podId: true } } } }),
  ]);
  return { data: rows.map((r) => ({ ...leaveMapper.toApi(r), employeeName: r.employee.name, podId: r.employee.podId, approvalMode: r.approvalMode })), pagination: pageMeta(total, p) };
}

/** Employee self-service or a manager logging a request. Always starts as pending. */
export async function submit(prisma, user, body) {
  const employeeId = isStaff(user) ? body.employeeId : user.employeeId;
  if (!employeeId) throw unprocessable(isStaff(user) ? 'employeeId is required' : 'Your account is not linked to an employee record.');
  if (!isStaff(user) && body.employeeId && body.employeeId !== user.employeeId) throw forbidden('You can only submit leave for yourself.');
  return prisma.$transaction(async (tx) => {
    if (isStaff(user)) {
      const overlap = await tx.leaveRequest.findFirst({ where: { employeeId, status: { in: ['pending', 'approved'] }, startDate: { lte: toDbDate(body.endDate) }, endDate: { gte: toDbDate(body.startDate) } } });
      if (overlap) throw conflict('Overlaps an existing pending or approved request', undefined, 'LEAVE_OVERLAP');
    }
    const item = { id: newId('lv'), employeeId, type: body.type, startDate: body.startDate, endDate: body.endDate, status: 'pending', reason: body.reason, requestedAt: todayISO(), decidedAt: null, decidedBy: null, note: '' };
    const { item: saved } = await upsertItem(tx, 'leaves', item, { user });
    const emp = await tx.employee.findUnique({ where: { id: employeeId }, select: { name: true } });
    await logActivity(tx, { type: 'leave', text: `Leave request logged for ${emp.name} (${range(saved)})`, link: '/leave', userId: user.id, entity: 'leaves', entityId: saved.id });
    return saved;
  }, TX);
}

/** What approving would do to coverage, for each approval mode. Read-only. */
export async function impact(db, leaveId) {
  const ws = await loadCore(db);
  const leave = ws.leaves.find((l) => l.id === leaveId);
  if (!leave) throw notFound('Leave request not found');
  const ctx = buildContext(ws);
  const dates = rangeDates(leave.startDate, leave.endDate);
  const months = [...new Set(dates.map(monthOf))];
  const sim = withApprovedLeave(ctx, leave);
  const out = { leave, months: [] };
  for (const m of months) {
    const roster = ws.rosters[m];
    const ds = dates.filter((d) => monthOf(d) === m);
    const gaps = roster ? pendingLeaveImpact(ctx, roster, leave, ds) : [];
    const entry = { month: m, generated: !!roster && roster.status !== 'not_generated', gaps: gaps.map((g) => ({ date: g.date, bpId: g.bp.id, label: g.label, required: g.required, available: g.available })) };
    if (entry.generated) {
      const cover = repairRoster(sim, roster, ds);
      const replan = regenerateAffected(sim, roster, { employeeIds: affectedTeam(sim, [leave.employeeId]).filter((id) => id !== leave.employeeId), dates: ds });
      const wsAfter = { ...ws, leaves: ws.leaves.map((l) => (l.id === leave.id ? { ...l, status: 'approved' } : l)) };
      const remaining = (r) => analyze(wsAfter, m, r).analysis.conflicts.filter((c) => c.type === 'GAP' && ds.includes(c.date)).length;
      entry.modes = {
        approve: { remainingGaps: remaining(roster), coversAdded: 0 },
        cover: { remainingGaps: remaining(cover.roster), coversAdded: cover.added.length },
        replan: { remainingGaps: remaining(replan.roster), coversAdded: replan.added.length },
      };
    }
    out.months.push(entry);
  }
  return out;
}

/** decision: 'approved' | 'rejected'. Mirrors AppStore.decideLeave(). */
export async function decide(prisma, user, leaveId, decision, { mode = 'approve', note = '' } = {}) {
  requireRole(user, STAFF, 'approve or reject leave');
  return prisma.$transaction(async (tx) => {
    const leave = await getItem(tx, 'leaves', leaveId);
    if (!leave) throw notFound('Leave request not found');
    if (leave.status !== 'pending') throw conflict(`This request is already ${leave.status}.`, undefined, 'ALREADY_DECIDED');
    const { item: updated } = await upsertItem(tx, 'leaves', { ...leave, status: decision, note: note || leave.note }, { user });
    await tx.leaveRequest.update({ where: { id: leaveId }, data: { approvalMode: decision === 'approved' ? mode : null } });

    const summary = { added: 0, removed: 0, months: [] };
    if (decision === 'approved' && mode !== 'approve') {
      const ws = await loadCore(tx);
      const ctx = buildContext(ws);
      const dates = rangeDates(leave.startDate, leave.endDate);
      for (const m of [...new Set(dates.map(monthOf))]) {
        const r = ws.rosters[m];
        if (!r || r.status === 'not_generated') continue;
        const ds = dates.filter((d) => monthOf(d) === m);
        const res = mode === 'replan'
          ? regenerateAffected(ctx, r, { employeeIds: affectedTeam(ctx, [leave.employeeId]).filter((id) => id !== leave.employeeId), dates: ds })
          : repairRoster(ctx, r, ds);
        const nr = { ...res.roster };
        if (r.status === 'published') {
          nr.changesSincePublish = (r.changesSincePublish || 0) + 1;
          nr.version = (r.version || 1) + 1;
          if (ws.settings.notifications.rosterChanged) await notify(tx, { text: `Published ${monthLabel(m)} roster changed: leave approved with ${mode === 'replan' ? 're-plan' : 'auto-cover'}`, link: '/roster' });
        }
        await saveRoster(tx, user, m, nr, { action: 'leave', summary: `Leave ${leaveId} approved (${mode})` });
        summary.added += res.added.length;
        summary.removed += res.removed?.length || 0;
        summary.months.push(m);
      }
    }
    const emp = await tx.employee.findUnique({ where: { id: leave.employeeId }, select: { name: true } });
    const verb = decision === 'approved' ? 'Approved' : 'Rejected';
    await logActivity(tx, {
      type: 'leave', link: '/leave', userId: user.id, entity: 'leaves', entityId: leaveId, meta: { mode, ...summary },
      text: `${verb} ${noun(leave)} for ${emp?.name} (${range(leave)})${summary.added ? ` · ${summary.added} backup cover${summary.added > 1 ? 's' : ''} added` : ''}`,
    });
    return { leave: updated, ...summary };
  }, TX);
}

export async function cancel(prisma, user, leaveId, { note = '' } = {}) {
  return prisma.$transaction(async (tx) => {
    const leave = await getItem(tx, 'leaves', leaveId);
    if (!leave) throw notFound('Leave request not found');
    if (leave.status === 'cancelled' || leave.status === 'rejected') throw conflict(`This request is already ${leave.status}.`);
    if (!isStaff(user) && leave.status !== 'pending') throw forbidden('Only a manager can cancel an approved leave.');
    const { item } = await upsertItem(tx, 'leaves', { ...leave, status: 'cancelled', note: note || leave.note }, { user });
    const emp = await tx.employee.findUnique({ where: { id: leave.employeeId }, select: { name: true } });
    await logActivity(tx, { type: 'leave', text: `Cancelled ${noun(leave)} for ${emp?.name} (${range(leave)})`, link: '/leave', userId: user.id, entity: 'leaves', entityId: leaveId });
    // Covers added for an approved leave are kept: the manager can remove redundant ones
    // with "repair" (which drops auto covers that are no longer needed).
    return { leave: item };
  }, TX);
}

export async function stats(db, month) {
  const ws = await loadCore(db);
  const ctx = buildContext(ws);
  const inMonth = (l) => !month || rangeDates(l.startDate, l.endDate).some((d) => monthOf(d) === month);
  const leaves = ws.leaves.filter(inMonth);
  const by = (key) => leaves.reduce((m, l) => ((m[l[key]] = (m[l[key]] || 0) + 1), m), {});
  const daysIn = (l) => rangeDates(l.startDate, l.endDate).filter((d) => !month || monthOf(d) === month).length;
  const byPod = {};
  for (const l of leaves.filter((x) => x.status === 'approved')) {
    const pod = ctx.empById.get(l.employeeId)?.podId || 'unknown';
    byPod[pod] = (byPod[pod] || 0) + daysIn(l);
  }
  return {
    month: month || null,
    total: leaves.length,
    byStatus: by('status'),
    byType: by('type'),
    approvedDays: leaves.filter((l) => l.status === 'approved').reduce((s, l) => s + daysIn(l), 0),
    pendingDays: leaves.filter((l) => l.status === 'pending').reduce((s, l) => s + daysIn(l), 0),
    approvedDaysByPod: Object.entries(byPod).map(([podId, days]) => ({ podId, pod: ctx.podById.get(podId)?.name ?? podId, days })),
  };
}

export { bpLabel };
