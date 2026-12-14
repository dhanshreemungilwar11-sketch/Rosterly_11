// Builds the workspace object the frontend's AppStore and engine expect (src/data/index.js shape)
// from the relational tables.
import {
  calendarMapper, shiftMapper, processMapper, podMapper, employeeMapper, employeeInclude, brandMapper, brandProcessMapper,
  assignmentMapper, holidayMapper, holidayInclude, leaveMapper, rosterMapper, rosterInclude, activityMapper, notificationMapper,
} from './mappers.js';
import { getOrgSettings, userSettings } from './settingsRepository.js';

/** Must match WORKSPACE_VERSION in src/data/index.js. */
export const WORKSPACE_VERSION = 3;
export const ACTIVITY_LIMIT = 80;
export const NOTIFICATION_LIMIT = 50;

const isStaff = (user) => !user || user.role === 'ADMIN' || user.role === 'MANAGER';

/** Notification visibility: broadcast to everyone, to staff only, or to one person. */
export function notificationWhere(user) {
  if (!user) return {};
  const audiences = isStaff(user) ? ['ALL', 'MANAGERS'] : ['ALL'];
  return { OR: [{ recipientUserId: user.id }, { recipientUserId: null, audience: { in: audiences } }] };
}

/** The core data the scheduling engine needs (no per-user parts). */
export async function loadCore(db) {
  const [calendars, shifts, processes, pods, employees, brands, brandProcesses, assignments, holidays, leaves, rosters, settings] = await Promise.all([
    db.operatingCalendar.findMany({ orderBy: { createdAt: 'asc' } }),
    db.shift.findMany({ orderBy: { createdAt: 'asc' } }),
    db.process.findMany({ orderBy: { createdAt: 'asc' } }),
    db.pod.findMany({ orderBy: { createdAt: 'asc' } }),
    db.employee.findMany({ include: employeeInclude, orderBy: [{ createdAt: 'asc' }, { code: 'asc' }] }),
    db.brand.findMany({ orderBy: { createdAt: 'asc' } }),
    db.brandProcess.findMany({ orderBy: { createdAt: 'asc' } }),
    db.assignment.findMany({ orderBy: { createdAt: 'asc' } }),
    db.holiday.findMany({ include: holidayInclude, orderBy: { date: 'asc' } }),
    db.leaveRequest.findMany({ orderBy: [{ startDate: 'asc' }, { createdAt: 'asc' }] }),
    db.roster.findMany({ include: rosterInclude, orderBy: { month: 'asc' } }),
    getOrgSettings(db),
  ]);
  return {
    version: WORKSPACE_VERSION,
    pods: pods.map(podMapper.toApi),
    processes: processes.map(processMapper.toApi),
    shifts: shifts.map(shiftMapper.toApi),
    calendars: calendars.map(calendarMapper.toApi),
    employees: employees.map(employeeMapper.toApi),
    brands: brands.map(brandMapper.toApi),
    brandProcesses: brandProcesses.map(brandProcessMapper.toApi),
    assignments: assignments.map(assignmentMapper.toApi),
    holidays: holidays.map(holidayMapper.toApi),
    leaves: leaves.map(leaveMapper.toApi),
    rosters: Object.fromEntries(rosters.map((r) => [r.month, rosterMapper.toApi(r)])),
    settings: { ...settings, user: userSettings(null) },
    activity: [],
    notifications: [],
  };
}

/**
 * Full workspace for one user. Employees (role EMPLOYEE) get the data the roster views
 * need, with other people's private details removed (leave reasons/notes, phone numbers),
 * and only their own activity.
 */
export async function loadWorkspace(db, user) {
  const ws = await loadCore(db);
  const staff = isStaff(user);
  const [activity, notifications] = await Promise.all([
    db.activityLog.findMany({ where: staff ? {} : { userId: user.id }, orderBy: { at: 'desc' }, take: ACTIVITY_LIMIT }),
    db.notification.findMany({ where: notificationWhere(user), include: { reads: { where: { userId: user?.id ?? '' } } }, orderBy: { at: 'desc' }, take: NOTIFICATION_LIMIT }),
  ]);
  ws.activity = activity.map(activityMapper.toApi);
  ws.notifications = notifications.map((n) => notificationMapper.toApi(n, user?.id));
  ws.settings.user = userSettings(user);
  if (!staff) redactForEmployee(ws, user);
  return ws;
}

export function redactForEmployee(ws, user) {
  const own = user.employeeId;
  ws.leaves = ws.leaves.map((l) => (l.employeeId === own ? l : { ...l, reason: '', note: '', decidedBy: l.decidedBy ? 'Operations' : null }));
  ws.employees = ws.employees.map((e) => (e.id === own ? e : { ...e, phone: '' }));
  return ws;
}
