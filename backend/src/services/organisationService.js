// Employees, pods, brands, processes, allocation and holidays: computed reads plus
// convenience writes. All writes go through collectionService so the rules are identical
// to the REST contract the frontend uses.
import { loadCore } from '../repositories/workspaceRepository.js';
import {
  buildContext, analyzeMonth, emptyRoster, standingAllocation, dailyLoad, dayInfo, monthDates, brandStaffing, assigneesOf, bpLabel, coverageFor, detectConflicts,
} from '../engine/index.js';
import { upsertItem, getItem, requireRole, STAFF, ADMIN_ONLY } from './collectionService.js';
import { logActivity } from './auditService.js';
import { conflict, notFound, unprocessable } from '../utils/httpError.js';
import { newId } from '../utils/ids.js';
import { paginate } from '../utils/pagination.js';

const TX = { timeout: 60000, maxWait: 15000 };
const lower = (s) => String(s || '').toLowerCase();

async function withCtx(db) {
  const ws = await loadCore(db);
  return { ws, ctx: buildContext(ws) };
}

// ------------------------------------------------------------------ employees

export async function listEmployees(db, query) {
  const { ws, ctx } = await withCtx(db);
  const q = lower(query.q || query.search);
  const skills = query.skill ? String(query.skill).split(',') : [];
  let rows = ws.employees.filter((e) =>
    (!q || lower(e.name).includes(q) || lower(e.email).includes(q) || lower(e.code).includes(q)) &&
    (!query.podId || e.podId === query.podId) &&
    (!query.role || e.role === query.role) &&
    (!query.status || e.status === query.status) &&
    skills.every((s) => e.skills.includes(s)),
  );
  rows = rows.map((e) => ({ ...e, allocation: standingAllocation(ctx, e.id), assignments: (ctx.assignmentsByEmp.get(e.id) || []).length }));
  return paginate(rows, query, { defaultSize: 50 });
}

export async function employeeDetail(db, id, month) {
  const { ws, ctx } = await withCtx(db);
  const e = ctx.empById.get(id);
  if (!e) throw notFound('Employee not found');
  const roster = ws.rosters[month] || emptyRoster(month);
  const a = analyzeMonth(ctx, roster, month);
  return {
    employee: e,
    pod: ctx.podById.get(e.podId) || null,
    allocation: standingAllocation(ctx, id),
    assignments: (ctx.assignmentsByEmp.get(id) || []).map((x) => {
      const bp = ctx.bpById.get(x.bpId);
      return { ...x, label: bpLabel(ctx, bp), brandId: bp.brandId, processId: bp.processId, shiftId: bp.shiftId, load: typeof x.allocation === 'number' ? x.allocation : bp.load, coAssignees: assigneesOf(ctx, bp.id).filter((p) => p.id !== id).map((p) => ({ id: p.id, name: p.name })) };
    }),
    month,
    stats: a.empStats.get(id) || null,
    conflicts: a.conflicts.filter((c) => c.employeeIds?.includes(id)).map((c) => ({ key: c.key, type: c.type, severity: c.severity, title: c.title, date: c.date ?? null })),
    leaves: ws.leaves.filter((l) => l.employeeId === id),
  };
}

export async function employeeRoster(db, id, month) {
  const { ws, ctx } = await withCtx(db);
  const e = ctx.empById.get(id);
  if (!e) throw notFound('Employee not found');
  const roster = ws.rosters[month] || emptyRoster(month);
  return {
    employeeId: id, month, rosterStatus: roster.status, version: roster.version,
    weeklyOffs: roster.weeklyOffs[id] || [],
    days: monthDates(month).map((d) => {
      const info = dayInfo(ctx, roster, id, d);
      return { date: d, status: info.status, duties: info.duties.map((bp) => ({ bpId: bp.id, label: bpLabel(ctx, bp), shiftId: bp.shiftId })), covers: info.covers.map((c) => ({ id: c.id, bpId: c.bpId, label: bpLabel(ctx, ctx.bpById.get(c.bpId)), source: c.source })), override: info.override, pendingLeave: !!info.pending, holiday: info.holiday?.name ?? null, load: dailyLoad(ctx, roster, id, d) };
    }),
  };
}

export async function employeeWorkload(db, id, month) {
  const { ws, ctx } = await withCtx(db);
  const e = ctx.empById.get(id);
  if (!e) throw notFound('Employee not found');
  const roster = ws.rosters[month] || emptyRoster(month);
  const days = monthDates(month).map((d) => ({ date: d, load: dailyLoad(ctx, roster, id, d) }));
  const worked = days.filter((d) => d.load > 0);
  return {
    employeeId: id, month, standingAllocation: standingAllocation(ctx, id), baseLoad: e.baseLoad, maxDailyLoad: ctx.settings.maxDailyLoad,
    overAllocated: standingAllocation(ctx, id) > 100,
    averageDailyLoad: worked.length ? Math.round(worked.reduce((s, d) => s + d.load, 0) / worked.length) : 0,
    peakDailyLoad: Math.max(0, ...days.map((d) => d.load)),
    daily: days,
  };
}

function nextEmployeeCode(ws) {
  const n = Math.max(0, ...ws.employees.map((e) => Number(String(e.code).replace(/\D/g, '')) || 0)) + 1;
  return `EMP-${String(n).padStart(3, '0')}`;
}

export async function createEmployee(prisma, user, body) {
  requireRole(user, STAFF, 'add employees');
  return prisma.$transaction(async (tx) => {
    const ws = await loadCore(tx);
    const item = { status: 'active', phone: '', location: '', availability: 'ALL_DAYS', preferredOffDays: [0], baseLoad: 0, weeklyOffs: null, ...body, id: body.id || newId('emp'), code: body.code || nextEmployeeCode(ws) };
    if (ws.employees.some((e) => e.id === item.id)) throw conflict(`Employee ${item.id} already exists`);
    const { item: saved } = await upsertItem(tx, 'employees', item, { user });
    await logActivity(tx, { type: 'employees', text: `Added employee ${saved.name}`, link: `/team/${saved.id}`, userId: user.id, entity: 'employees', entityId: saved.id });
    return saved;
  }, TX);
}

export async function updateEmployee(prisma, user, id, patch, text) {
  return prisma.$transaction(async (tx) => {
    const existing = await getItem(tx, 'employees', id);
    if (!existing) throw notFound('Employee not found');
    const { item } = await upsertItem(tx, 'employees', { ...patch, id }, { user });
    await logActivity(tx, { type: 'employees', text: text || `Updated ${item.name}'s profile`, link: `/team/${id}`, userId: user.id, entity: 'employees', entityId: id });
    return item;
  }, TX);
}

/** Replace an employee's set of brand-process assignments (trained processes are added to skills). */
export async function setEmployeeAssignments(prisma, user, id, bpIds) {
  requireRole(user, STAFF, 'change assignments');
  return prisma.$transaction(async (tx) => {
    const emp = await getItem(tx, 'employees', id);
    if (!emp) throw notFound('Employee not found');
    const bps = await tx.brandProcess.findMany({ where: { id: { in: bpIds } } });
    const missing = bpIds.filter((b) => !bps.some((x) => x.id === b));
    if (missing.length) throw unprocessable(`Unknown brand processes: ${missing.join(', ')}`);
    const current = await tx.assignment.findMany({ where: { employeeId: id } });
    const remove = current.filter((a) => !bpIds.includes(a.bpId)).map((a) => a.id);
    if (remove.length) await tx.assignment.deleteMany({ where: { id: { in: remove } } });
    for (const bpId of bpIds.filter((b) => !current.some((a) => a.bpId === b))) await upsertItem(tx, 'assignments', { id: newId('asg'), employeeId: id, bpId }, { user });
    const skills = [...new Set([...emp.skills, ...bps.map((b) => b.processId)])];
    if (skills.length !== emp.skills.length) await upsertItem(tx, 'employees', { id, skills }, { user });
    await logActivity(tx, { type: 'assign', text: `Updated ${emp.name}'s assignments (${bpIds.length})`, link: '/allocation', userId: user.id, entity: 'employees', entityId: id });
    return (await tx.assignment.findMany({ where: { employeeId: id } })).map((a) => ({ id: a.id, employeeId: a.employeeId, bpId: a.bpId, allocation: a.allocation }));
  }, TX);
}

// ------------------------------------------------------------------ pods

function podSummary(ctx, p, roster) {
  const members = ctx.employees.filter((e) => e.podId === p.id);
  const active = members.filter((e) => e.status === 'active');
  const alloc = active.map((e) => standingAllocation(ctx, e.id));
  const allocated = alloc.reduce((s, x) => s + x, 0);
  return {
    ...p,
    lead: ctx.empById.get(p.leadId) ? { id: p.leadId, name: ctx.empById.get(p.leadId).name } : null,
    employees: active.length,
    inactiveEmployees: members.length - active.length,
    brands: ctx.brands.filter((b) => b.podId === p.id).length,
    capacity: { people: active.length, capacityPct: active.length * 100, allocatedPct: allocated, sparePct: Math.max(0, active.length * 100 - allocated), utilization: active.length ? Math.round(allocated / active.length) : 0, overAllocated: active.filter((e) => standingAllocation(ctx, e.id) > 100).map((e) => e.id) },
    coversThisMonth: roster ? roster.covers.filter((c) => ctx.empById.get(c.employeeId)?.podId === p.id).length : 0,
  };
}

export async function listPods(db, month) {
  const { ws, ctx } = await withCtx(db);
  return ws.pods.map((p) => podSummary(ctx, p, ws.rosters[month]));
}

export async function podDetail(db, id, month) {
  const { ws, ctx } = await withCtx(db);
  const p = ctx.podById.get(id);
  if (!p) throw notFound('Pod not found');
  const roster = ws.rosters[month] || emptyRoster(month);
  const a = analyzeMonth(ctx, roster, month);
  const members = ctx.employees.filter((e) => e.podId === id);
  return {
    pod: podSummary(ctx, p, roster),
    members: members.map((e) => ({ id: e.id, name: e.name, role: e.role, status: e.status, allocation: standingAllocation(ctx, e.id), stats: a.empStats.get(e.id) || null })),
    brands: ctx.brands.filter((b) => b.podId === id).map((b) => ({ id: b.id, name: b.name, code: b.code, status: b.status, staffing: brandStaffing(ctx, b.id).type, coverage: a.coverage.byBrand.get(b.id)?.rate ?? null })),
    assignments: ctx.assignments.filter((x) => ctx.empById.get(x.employeeId)?.podId === id).map((x) => ({ ...x, label: bpLabel(ctx, ctx.bpById.get(x.bpId)) })),
    workload: { month, coverage: a.coverage.byPod.get(id) ?? null, covers: roster.covers.filter((c) => ctx.empById.get(c.employeeId)?.podId === id).length },
  };
}

export async function movePodMember(prisma, user, podId, employeeId, toPodId) {
  requireRole(user, STAFF, 'move employees between pods');
  return prisma.$transaction(async (tx) => {
    const [pod, target, emp] = await Promise.all([tx.pod.findUnique({ where: { id: podId } }), tx.pod.findUnique({ where: { id: toPodId } }), getItem(tx, 'employees', employeeId)]);
    if (!pod || !target) throw notFound('Pod not found');
    if (!emp) throw notFound('Employee not found');
    if (pod.leadId === employeeId && podId !== toPodId) throw conflict(`${emp.name} leads ${pod.name}. Choose another lead first.`, undefined, 'POD_LEAD');
    const { item } = await upsertItem(tx, 'employees', { id: employeeId, podId: toPodId }, { user });
    await logActivity(tx, { type: 'pods', text: `${emp.name} moved to ${target.name}`, link: `/pods/${toPodId}`, userId: user.id, entity: 'employees', entityId: employeeId });
    return item;
  }, TX);
}

export async function createRecord(prisma, user, collection, body, text, link) {
  return prisma.$transaction(async (tx) => {
    const id = body.id || newId(collection === 'pods' ? 'pod' : collection === 'holidays' ? 'hol' : collection.slice(0, 3));
    if (await getItem(tx, collection, id)) throw conflict(`${id} already exists`);
    const { item } = await upsertItem(tx, collection, { ...body, id }, { user });
    await logActivity(tx, { type: collection, text: text(item), link: link?.(item) ?? null, userId: user.id, entity: collection, entityId: item.id });
    return item;
  }, TX);
}

export async function patchRecord(prisma, user, collection, id, body, text, link) {
  return prisma.$transaction(async (tx) => {
    if (!(await getItem(tx, collection, id))) throw notFound('Not found');
    const { item } = await upsertItem(tx, collection, { ...body, id }, { user });
    await logActivity(tx, { type: collection, text: text(item), link: link?.(item) ?? null, userId: user.id, entity: collection, entityId: id });
    return item;
  }, TX);
}

// ------------------------------------------------------------------ brands & processes

export async function listBrands(db, query, month) {
  const { ws, ctx } = await withCtx(db);
  const roster = ws.rosters[month] || emptyRoster(month);
  const a = analyzeMonth(ctx, roster, month);
  const rows = ws.brands
    .filter((b) => (!query.podId || b.podId === query.podId) && (!query.status || b.status === query.status) && (!query.q || lower(b.name).includes(lower(query.q))))
    .map((b) => {
      const st = brandStaffing(ctx, b.id);
      return { ...b, staffing: { type: st.type, label: st.label, people: st.people.map((p) => ({ id: p.id, name: p.name })) }, processes: (ctx.bpsByBrand.get(b.id) || []).map((bp) => ({ id: bp.id, processId: bp.processId, active: bp.active })), coverage: a.coverage.byBrand.get(b.id)?.rate ?? null };
    });
  return paginate(rows, query, { defaultSize: 100 });
}

export async function brandDetail(db, id, month) {
  const { ws, ctx } = await withCtx(db);
  const b = ctx.brandById.get(id);
  if (!b) throw notFound('Brand not found');
  const roster = ws.rosters[month] || emptyRoster(month);
  const a = analyzeMonth(ctx, roster, month);
  const st = brandStaffing(ctx, id);
  return {
    brand: b,
    staffing: { type: st.type, label: st.label, description: st.description, people: st.people.map((p) => ({ id: p.id, name: p.name })) },
    processes: (ctx.bpsByBrand.get(id) || []).map((bp) => ({
      ...bp, label: bpLabel(ctx, bp), calendar: ctx.calById.get(bp.calendarId)?.name, shift: ctx.shiftById.get(bp.shiftId)?.name,
      assignees: assigneesOf(ctx, bp.id).map((e) => ({ id: e.id, name: e.name })), coverage: a.coverage.byBp.get(bp.id) ?? null,
      spare: assigneesOf(ctx, bp.id).length > Math.max(bp.minStaff, ...Object.values(bp.dayMins || {})),
    })),
    month,
    coverage: a.coverage.byBrand.get(id) ?? null,
    conflicts: a.conflicts.filter((c) => c.brandId === id).map((c) => ({ key: c.key, type: c.type, severity: c.severity, title: c.title, date: c.date ?? null })),
    holidays: ws.holidays.filter((h) => !h.brandIds.length || h.brandIds.includes(id)),
  };
}

/** Create a brand with its process configuration in one call. */
export async function createBrand(prisma, user, body) {
  requireRole(user, ADMIN_ONLY, 'add brands');
  const { processes = [], ...brand } = body;
  return prisma.$transaction(async (tx) => {
    const code = String(brand.code || '').toUpperCase();
    const id = brand.id || `brd-${code.toLowerCase()}-${Date.now().toString(36).slice(-4)}`;
    if (await getItem(tx, 'brands', id)) throw conflict(`${id} already exists`);
    const { item } = await upsertItem(tx, 'brands', { since: new Date().toISOString().slice(0, 10), status: 'active', ...brand, code, id }, { user });
    for (const p of processes) await configureBrandProcess(tx, user, id, p.processId, p);
    await logActivity(tx, { type: 'brands', text: `Added brand ${item.name}`, link: `/brands/${id}`, userId: user.id, entity: 'brands', entityId: id });
    return item;
  }, TX);
}

/** Enable / configure one process for a brand: calendar, shift, minimum staff, weekday overrides, seat load. */
export async function configureBrandProcess(db, user, brandId, processId, cfg) {
  requireRole(user, ADMIN_ONLY, 'change brand working rules');
  const brand = await db.brand.findUnique({ where: { id: brandId } });
  if (!brand) throw notFound('Brand not found');
  const proc = await db.process.findUnique({ where: { id: processId } });
  if (!proc) throw unprocessable(`Unknown process ${processId}`);
  const existing = await db.brandProcess.findUnique({ where: { brandId_processId: { brandId, processId } } });
  const item = {
    id: existing?.id || `bp-${brand.code.toLowerCase()}-${processId}`,
    brandId, processId,
    calendarId: cfg.calendarId ?? existing?.calendarId ?? proc.defaultCalendarId,
    shiftId: cfg.shiftId ?? existing?.shiftId ?? 'GEN',
    minStaff: cfg.minStaff ?? existing?.minStaff ?? 1,
    dayMins: cfg.dayMins ?? existing?.dayMins ?? {},
    load: cfg.load ?? existing?.load ?? proc.defaultLoad,
    active: cfg.active ?? existing?.active ?? true,
    notes: cfg.notes ?? existing?.notes ?? '',
  };
  return (await upsertItem(db, 'brandProcesses', item, { user })).item;
}

export async function listProcesses(db) {
  const { ws, ctx } = await withCtx(db);
  return ws.processes.map((p) => {
    const bps = ctx.bps.filter((bp) => bp.processId === p.id);
    return { ...p, brands: bps.filter((b) => b.active).map((b) => b.brandId), brandProcesses: bps.length, assignees: new Set(bps.flatMap((bp) => assigneesOf(ctx, bp.id).map((e) => e.id))).size, trained: ctx.activeEmployees.filter((e) => e.skills.includes(p.id)).length };
  });
}

// ------------------------------------------------------------------ allocation

export async function allocationOverview(db, month) {
  const { ws, ctx } = await withCtx(db);
  const roster = ws.rosters[month] || emptyRoster(month);
  const conflicts = detectConflicts(ctx, roster, month, null).filter((c) => c.type === 'UNSTAFFED' || c.type === 'OVER_ALLOCATED' || c.type === 'INACTIVE_ASSIGNED');
  const employees = ctx.activeEmployees.map((e) => ({ id: e.id, name: e.name, podId: e.podId, role: e.role, allocation: standingAllocation(ctx, e.id), baseLoad: e.baseLoad, assignments: (ctx.assignmentsByEmp.get(e.id) || []).map((a) => ({ id: a.id, bpId: a.bpId, label: bpLabel(ctx, ctx.bpById.get(a.bpId)), allocation: typeof a.allocation === 'number' ? a.allocation : ctx.bpById.get(a.bpId).load })) }));
  return {
    month,
    employees,
    overAllocated: employees.filter((e) => e.allocation > 100).sort((x, y) => y.allocation - x.allocation),
    spareCapacity: employees.filter((e) => e.allocation <= 60).sort((x, y) => x.allocation - y.allocation),
    unassignedProcesses: ctx.bps.filter((bp) => bp.active && ctx.brandById.get(bp.brandId)?.status === 'active' && !assigneesOf(ctx, bp.id).length).map((bp) => ({ bpId: bp.id, label: bpLabel(ctx, bp) })),
    noSpare: ctx.bps.filter((bp) => bp.active && assigneesOf(ctx, bp.id).length > 0 && assigneesOf(ctx, bp.id).length <= Math.max(bp.minStaff, ...Object.values(bp.dayMins || {}))).length,
    pods: ws.pods.map((p) => {
      const m = employees.filter((e) => e.podId === p.id);
      const total = m.reduce((s, e) => s + e.allocation, 0);
      return { podId: p.id, name: p.name, employees: m.length, allocated: total, utilization: m.length ? Math.round(total / m.length) : 0, overAllocated: m.filter((e) => e.allocation > 100).length };
    }),
    issues: conflicts.map((c) => ({ key: c.key, type: c.type, severity: c.severity, title: c.title, summary: c.summary })),
  };
}

export async function brandCoverageOn(db, bpId, date) {
  const { ws, ctx } = await withCtx(db);
  const bp = ctx.bpById.get(bpId);
  if (!bp) throw notFound('Brand process not found');
  const roster = ws.rosters[date.slice(0, 7)] || emptyRoster(date.slice(0, 7));
  return coverageFor(ctx, roster, bp, date);
}
