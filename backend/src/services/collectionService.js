// Generic record writes behind the REST contract `PUT /:collection/:id` and `DELETE /:collection/:id`.
// PUT is an upsert that merges the body onto the stored record, because the frontend
// sometimes sends partial records (e.g. `{ id, status: 'inactive' }`).
import * as S from '../validators/schemas.js';
import {
  calendarMapper, shiftMapper, processMapper, podMapper, employeeMapper, employeeInclude, brandMapper, brandProcessMapper,
  assignmentMapper, holidayMapper, holidayInclude, leaveMapper,
} from '../repositories/mappers.js';
import { getOrgSettings } from '../repositories/settingsRepository.js';
import { notify, notifyEmployee } from './auditService.js';
import { forbidden, notFound, conflict, unprocessable, badRequest } from '../utils/httpError.js';
import { todayISO, fromDbDate } from '../utils/dates.js';
import { parse } from '../validators/parse.js';
import { fmtDate } from '../engine/index.js';

export const STAFF = ['ADMIN', 'MANAGER'];
export const ADMIN_ONLY = ['ADMIN'];
export const isStaff = (user) => STAFF.includes(user?.role);

export function requireRole(user, roles, action = 'make this change') {
  if (!user || !roles.includes(user.role)) throw forbidden(`Your role (${user?.role?.toLowerCase() ?? 'guest'}) can't ${action}.`);
}

const range = (l) => (l.startDate === l.endDate ? fmtDate(l.startDate) : `${fmtDate(l.startDate)}–${fmtDate(l.endDate)}`);

async function inUse(db, checks) {
  for (const [count, message] of checks) if ((await count) > 0) throw conflict(message, undefined, 'IN_USE');
}

/**
 * Collection definitions.
 *   delegate   Prisma model delegate
 *   write      roles allowed to create/update/delete
 *   label      noun used in messages
 */
export const COLLECTIONS = {
  calendars: {
    delegate: 'operatingCalendar', schema: S.calendarSchema, mapper: calendarMapper, write: ADMIN_ONLY, label: 'operating calendar',
    beforeRemove: (db, id) => inUse(db, [
      [db.brandProcess.count({ where: { calendarId: id } }), 'This calendar is used by a brand process.'],
      [db.process.count({ where: { defaultCalendarId: id } }), 'This calendar is a process default.'],
      [db.employee.count({ where: { availabilityCalendarId: id } }), 'This calendar is an employee availability pattern.'],
    ]),
  },
  shifts: {
    delegate: 'shift', schema: S.shiftSchema, mapper: shiftMapper, write: ADMIN_ONLY, label: 'shift',
    beforeRemove: (db, id) => inUse(db, [[db.brandProcess.count({ where: { shiftId: id } }), 'This shift is used by a brand process.']]),
  },
  processes: {
    delegate: 'process', schema: S.processSchema, mapper: processMapper, write: ADMIN_ONLY, label: 'process',
    beforeRemove: (db, id) => inUse(db, [[db.brandProcess.count({ where: { processId: id } }), 'Brands still run this process. Disable it on those brands (or deactivate the process) first.']]),
  },
  pods: {
    delegate: 'pod', schema: S.podSchema, mapper: podMapper, write: ADMIN_ONLY, label: 'pod',
    async beforeWrite(db, item, ctx) {
      if (!item.leadId) return;
      const lead = await db.employee.findUnique({ where: { id: item.leadId }, select: { id: true } });
      if (lead) return;
      // In a batch the lead may be created later in the same transaction.
      if (ctx.deferredLeads && ctx.pendingIds?.employees?.has(item.leadId)) {
        ctx.deferredLeads.push({ podId: item.id, leadId: item.leadId });
        item.leadId = null;
        return;
      }
      throw unprocessable(`Pod lead ${item.leadId} does not exist`);
    },
    beforeRemove: (db, id) => inUse(db, [
      [db.employee.count({ where: { podId: id } }), 'Move this pod’s employees to another pod before deleting it.'],
      [db.brand.count({ where: { podId: id } }), 'Move this pod’s brands to another pod before deleting it.'],
    ]),
  },
  employees: {
    delegate: 'employee', schema: S.employeeSchema, mapper: employeeMapper, include: employeeInclude, write: STAFF, label: 'employee',
    async afterWrite(db, item) {
      await db.employeeSkill.deleteMany({ where: { employeeId: item.id } });
      const skills = [...new Set(item.skills)];
      const t0 = Date.now();
      if (skills.length) await db.employeeSkill.createMany({ data: skills.map((processId, i) => ({ employeeId: item.id, processId, createdAt: new Date(t0 + i) })) });
    },
    beforeRemove: (db, id) => inUse(db, [
      [db.leaveRequest.count({ where: { employeeId: id } }), 'This employee has leave history. Deactivate them instead of deleting.'],
      [db.rosterCover.count({ where: { employeeId: id } }), 'This employee appears in saved rosters. Deactivate them instead of deleting.'],
      [db.rosterWeeklyOff.count({ where: { employeeId: id } }), 'This employee appears in saved rosters. Deactivate them instead of deleting.'],
    ]),
  },
  brands: {
    delegate: 'brand', schema: S.brandSchema, mapper: brandMapper, write: ADMIN_ONLY, label: 'brand',
    beforeRemove: (db, id) => inUse(db, [[db.rosterCover.count({ where: { brandProcess: { brandId: id } } }), 'Saved rosters reference this brand. Deactivate it instead of deleting.']]),
  },
  brandProcesses: {
    delegate: 'brandProcess', schema: S.brandProcessSchema, mapper: brandProcessMapper, write: ADMIN_ONLY, label: 'brand process',
    beforeRemove: (db, id) => inUse(db, [[db.rosterCover.count({ where: { bpId: id } }), 'Saved rosters reference this brand process. Disable it instead of deleting.']]),
  },
  assignments: { delegate: 'assignment', schema: S.assignmentSchema, mapper: assignmentMapper, write: STAFF, label: 'assignment' },
  holidays: {
    delegate: 'holiday', schema: S.holidaySchema, mapper: holidayMapper, include: holidayInclude, write: STAFF, label: 'holiday',
    async afterWrite(db, item) {
      await db.holidayBrand.deleteMany({ where: { holidayId: item.id } });
      await db.holidayProcess.deleteMany({ where: { holidayId: item.id } });
      const brandIds = [...new Set(item.brandIds)];
      const processIds = [...new Set(item.processIds)];
      if (brandIds.length) await db.holidayBrand.createMany({ data: brandIds.map((brandId) => ({ holidayId: item.id, brandId })) });
      if (processIds.length) await db.holidayProcess.createMany({ data: processIds.map((processId) => ({ holidayId: item.id, processId })) });
    },
  },
  leaves: {
    delegate: 'leaveRequest', schema: S.leaveSchema, mapper: leaveMapper, write: [...STAFF, 'EMPLOYEE'], label: 'leave request',
    authorize: authorizeLeave,
    beforeWrite: prepareLeave,
    afterWrite: leaveSideEffects,
    async beforeRemove(db, id, ctx) {
      if (isStaff(ctx.user)) return;
      const l = await db.leaveRequest.findUnique({ where: { id } });
      if (!l || l.employeeId !== ctx.user.employeeId || l.status !== 'pending') throw forbidden('You can only withdraw your own pending requests.');
    },
  },
};

/** Writable collections in dependency order (parents first). */
export const UPSERT_ORDER = ['calendars', 'shifts', 'processes', 'pods', 'employees', 'brands', 'brandProcesses', 'assignments', 'holidays', 'leaves'];
/** Removed before upserts (nothing depends on them, and re-adding a pair needs the old row gone). */
export const LEAF_REMOVE_ORDER = ['assignments', 'leaves', 'holidays', 'brandProcesses'];
/** Removed after upserts, children first. */
export const PARENT_REMOVE_ORDER = ['brands', 'employees', 'pods', 'processes', 'shifts', 'calendars'];

function def(collection) {
  const d = COLLECTIONS[collection];
  if (!d) throw notFound(`Unknown collection "${collection}"`);
  return d;
}

export async function getItem(db, collection, id) {
  const d = def(collection);
  const row = await db[d.delegate].findUnique({ where: { id }, include: d.include });
  return row ? d.mapper.toApi(row) : null;
}

/**
 * Create or update one record. `ctx` = { user, deferredLeads?, pendingIds? }.
 * Returns { item, created }.
 */
export async function upsertItem(db, collection, raw, ctx) {
  const d = def(collection);
  if (!raw || typeof raw !== 'object' || !raw.id) throw badRequest('The record needs an id');
  const existing = await getItem(db, collection, raw.id);
  const merged = { ...(existing || {}), ...raw, id: existing?.id ?? raw.id };
  const item = parse(d.schema, merged, `Invalid ${d.label}`);
  if (d.authorize) await d.authorize(db, item, existing, ctx);
  else requireRole(ctx.user, d.write, `change ${d.label}s`);
  if (d.beforeWrite) await d.beforeWrite(db, item, ctx, existing);
  const data = d.mapper.toDb(item);
  await db[d.delegate].upsert({ where: { id: item.id }, create: { id: item.id, ...data }, update: data });
  if (d.afterWrite) await d.afterWrite(db, item, ctx, existing);
  return { item: await getItem(db, collection, item.id), created: !existing };
}

export async function removeItem(db, collection, id, ctx) {
  const d = def(collection);
  requireRole(ctx.user, d.write, `delete ${d.label}s`);
  const existing = await db[d.delegate].findUnique({ where: { id }, select: { id: true } });
  if (!existing) return { removed: false };
  if (d.beforeRemove) await d.beforeRemove(db, id, ctx);
  await db[d.delegate].delete({ where: { id } });
  return { removed: true };
}

// ------------------------------------------------------------------ leave rules

async function authorizeLeave(db, item, existing, ctx) {
  const { user } = ctx;
  if (isStaff(user)) return;
  if (user?.role !== 'EMPLOYEE') throw forbidden();
  if (!user.employeeId) throw forbidden('Your account is not linked to an employee record.');
  if (item.employeeId !== user.employeeId || (existing && existing.employeeId !== user.employeeId)) throw forbidden('You can only submit leave for yourself.');
  if (!existing) {
    // A new request from an employee is always pending, whatever the client sent.
    Object.assign(item, { status: 'pending', decidedAt: null, decidedBy: null, note: '', requestedAt: todayISO() });
    return;
  }
  if (existing.status !== 'pending') throw forbidden('Only pending requests can be changed. Ask your manager to cancel an approved leave.');
  if (!['pending', 'cancelled'].includes(item.status)) throw forbidden('Only a manager can approve or reject leave.');
  Object.assign(item, { decidedAt: null, decidedBy: null, note: existing.note });
}

async function prepareLeave(db, item, ctx, existing) {
  const days = Math.round((Date.parse(item.endDate) - Date.parse(item.startDate)) / 86400000) + 1;
  if (days > (isStaff(ctx.user) ? 366 : 31)) throw unprocessable(`A leave request can cover at most ${isStaff(ctx.user) ? 366 : 31} days`);
  const employee = await db.employee.findUnique({ where: { id: item.employeeId }, select: { id: true } });
  if (!employee) throw unprocessable(`Employee ${item.employeeId} does not exist`);
  const decided = ['approved', 'rejected'].includes(item.status);
  if (decided && existing?.status !== item.status) {
    // The server records who decided; the client's "Operations Manager" label is replaced.
    item.decidedAt = item.decidedAt || todayISO();
    item.decidedBy = ctx.user.name;
    ctx.leaveDecision = { id: item.id, userId: ctx.user.id };
  }
  if (!existing && !isStaff(ctx.user)) {
    const overlap = await db.leaveRequest.findFirst({
      where: { employeeId: item.employeeId, status: { in: ['pending', 'approved'] }, startDate: { lte: new Date(`${item.endDate}T00:00:00Z`) }, endDate: { gte: new Date(`${item.startDate}T00:00:00Z`) } },
    });
    if (overlap) throw conflict(`Overlaps your ${overlap.status} request (${fromDbDate(overlap.startDate)} to ${fromDbDate(overlap.endDate)})`, undefined, 'LEAVE_OVERLAP');
  }
}

async function leaveSideEffects(db, item, ctx, existing) {
  if (ctx.leaveDecision?.id === item.id) {
    await db.leaveRequest.update({ where: { id: item.id }, data: { decidedByUserId: ctx.user.id } });
    if (existing?.status !== item.status && (item.status === 'approved' || item.status === 'rejected')) {
      await notifyEmployee(db, item.employeeId, { text: `Your ${item.type === 'compoff' ? 'comp-off' : 'leave'} for ${range(item)} was ${item.status}${item.note ? `: ${item.note}` : ''}`, link: '/leave' });
    }
  }
  if (!existing && item.status === 'pending' && ctx.user.role === 'EMPLOYEE') {
    const settings = await getOrgSettings(db);
    if (settings.notifications.leaveRequests) {
      const emp = await db.employee.findUnique({ where: { id: item.employeeId }, select: { name: true } });
      await notify(db, { text: `${emp?.name} requested ${item.type === 'compoff' ? 'a comp-off' : 'leave'} for ${range(item)}`, link: '/leave', audience: 'MANAGERS' });
    }
  }
}
