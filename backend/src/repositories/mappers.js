// Row <-> API-record mappers. API records have exactly the shape the frontend workspace uses.
import { fromDbDate, fromDbInstant, toDbDate, toDbInstant } from '../utils/dates.js';

const omitNil = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

export const calendarMapper = {
  toApi: (r) => omitNil({ id: r.id, name: r.name, short: r.short, days: r.days, holidays: r.holidays, description: r.description, custom: r.custom || undefined }),
  toDb: (i) => ({ name: i.name, short: i.short || i.name, days: [...new Set(i.days)].sort(), holidays: i.holidays, description: i.description ?? '', custom: !!i.custom }),
};

export const shiftMapper = {
  toApi: (r) => ({ id: r.id, name: r.name, start: r.start, end: r.end }),
  toDb: (i) => ({ name: i.name, start: i.start, end: i.end }),
};

export const processMapper = {
  toApi: (r) => ({ id: r.id, code: r.code, name: r.name, description: r.description, color: r.color, defaultLoad: r.defaultLoad, defaultCalendarId: r.defaultCalendarId, status: r.status }),
  toDb: (i) => ({ code: i.code, name: i.name, description: i.description ?? '', color: i.color, defaultLoad: i.defaultLoad, defaultCalendarId: i.defaultCalendarId, status: i.status }),
};

export const podMapper = {
  toApi: (r) => ({ id: r.id, name: r.name, code: r.code, leadId: r.leadId ?? null, color: r.color, focus: r.focus }),
  toDb: (i) => ({ name: i.name, code: i.code, leadId: i.leadId || null, color: i.color, focus: i.focus ?? '' }),
};

export const employeeInclude = { skills: { select: { processId: true }, orderBy: { createdAt: 'asc' } } };

export const employeeMapper = {
  toApi: (r) => ({
    id: r.id,
    code: r.code,
    name: r.name,
    email: r.email,
    podId: r.podId,
    role: r.role,
    skills: (r.skills || []).map((s) => s.processId),
    preferredOffDays: Array.isArray(r.preferredOffDays) ? r.preferredOffDays : [],
    baseLoad: r.baseLoad,
    availability: r.availabilityCalendarId,
    weeklyOffs: r.weeklyOffsPerWeek ?? null,
    status: r.status,
    joinDate: fromDbDate(r.joinDate),
    phone: r.phone,
    location: r.location,
  }),
  toDb: (i) => ({
    code: i.code,
    name: i.name,
    email: i.email,
    podId: i.podId,
    role: i.role,
    preferredOffDays: [...new Set(i.preferredOffDays)],
    baseLoad: i.baseLoad,
    availabilityCalendarId: i.availability,
    weeklyOffsPerWeek: i.weeklyOffs ?? null,
    status: i.status,
    joinDate: toDbDate(i.joinDate),
    phone: i.phone ?? '',
    location: i.location ?? '',
  }),
};

export const brandMapper = {
  toApi: (r) => omitNil({ id: r.id, code: r.code, name: r.name, podId: r.podId, industry: r.industry, tier: r.tier, status: r.status, since: fromDbDate(r.since), accountManager: r.accountManager ?? undefined }),
  toDb: (i) => ({ code: i.code, name: i.name, podId: i.podId, industry: i.industry ?? '', tier: i.tier ?? 'Starter', status: i.status, since: toDbDate(i.since), accountManager: i.accountManager ?? null }),
};

export const brandProcessMapper = {
  toApi: (r) => ({ id: r.id, brandId: r.brandId, processId: r.processId, calendarId: r.calendarId, shiftId: r.shiftId, minStaff: r.minStaff, dayMins: r.dayMins || {}, load: r.load, active: r.active, notes: r.notes }),
  toDb: (i) => ({ brandId: i.brandId, processId: i.processId, calendarId: i.calendarId, shiftId: i.shiftId, minStaff: i.minStaff, dayMins: i.dayMins || {}, load: i.load, active: i.active, notes: i.notes ?? '' }),
};

export const assignmentMapper = {
  toApi: (r) => omitNil({ id: r.id, employeeId: r.employeeId, bpId: r.bpId, allocation: r.allocation ?? undefined }),
  toDb: (i) => ({ employeeId: i.employeeId, bpId: i.bpId, allocation: typeof i.allocation === 'number' ? i.allocation : null }),
};

export const holidayInclude = { brands: { select: { brandId: true } }, processes: { select: { processId: true } } };

export const holidayMapper = {
  toApi: (r) => ({
    id: r.id,
    name: r.name,
    date: fromDbDate(r.date),
    type: r.type,
    brandIds: (r.brands || []).map((b) => b.brandId),
    processIds: (r.processes || []).map((p) => p.processId),
    description: r.description,
  }),
  toDb: (i) => ({ name: i.name, date: toDbDate(i.date), type: i.type, description: i.description ?? '' }),
};

export const leaveMapper = {
  toApi: (r) => ({
    id: r.id,
    employeeId: r.employeeId,
    type: r.type,
    startDate: fromDbDate(r.startDate),
    endDate: fromDbDate(r.endDate),
    status: r.status,
    reason: r.reason,
    requestedAt: fromDbDate(r.requestedAt),
    decidedAt: fromDbDate(r.decidedAt),
    decidedBy: r.decidedBy ?? null,
    note: r.note,
  }),
  toDb: (i) => ({
    employeeId: i.employeeId,
    type: i.type,
    startDate: toDbDate(i.startDate),
    endDate: toDbDate(i.endDate),
    status: i.status,
    reason: i.reason ?? '',
    requestedAt: toDbDate(i.requestedAt),
    decidedAt: toDbDate(i.decidedAt),
    decidedBy: i.decidedBy ?? null,
    note: i.note ?? '',
  }),
};

export const rosterInclude = {
  weeklyOffs: { orderBy: [{ employeeId: 'asc' }, { date: 'asc' }] },
  covers: { orderBy: [{ date: 'asc' }, { createdAt: 'asc' }] },
  overrides: true,
  acknowledgements: true,
};

export const rosterMapper = {
  toApi(r) {
    const weeklyOffs = {};
    for (const w of r.weeklyOffs || []) (weeklyOffs[w.employeeId] ||= []).push(fromDbDate(w.date));
    const overrides = {};
    for (const o of r.overrides || []) (overrides[o.employeeId] ||= {})[fromDbDate(o.date)] = o.value;
    const acknowledged = {};
    for (const a of r.acknowledgements || []) acknowledged[a.conflictKey] = { note: a.note, at: fromDbInstant(a.at) };
    const out = {
      month: r.month,
      status: r.status,
      version: r.version,
      generatedAt: fromDbInstant(r.generatedAt),
      validatedAt: fromDbInstant(r.validatedAt),
      publishedAt: fromDbInstant(r.publishedAt),
      changesSincePublish: r.changesSincePublish,
      weeklyOffs,
      covers: (r.covers || []).map((c) => omitNil({ id: c.id, date: fromDbDate(c.date), employeeId: c.employeeId, bpId: c.bpId, source: c.source, note: c.note || undefined, createdAt: fromDbInstant(c.createdAt) })),
      overrides,
      acknowledged,
    };
    if (r.lastValidation) out.lastValidation = r.lastValidation;
    return out;
  },
  rowData: (i) => ({
    status: i.status,
    version: i.version ?? 0,
    generatedAt: toDbInstant(i.generatedAt),
    validatedAt: toDbInstant(i.validatedAt),
    publishedAt: toDbInstant(i.publishedAt),
    changesSincePublish: i.changesSincePublish ?? 0,
    lastValidation: i.lastValidation ?? null,
  }),
};

export const activityMapper = {
  toApi: (r) => omitNil({ id: r.id, at: fromDbInstant(r.at), type: r.type, text: r.text, link: r.link ?? undefined }),
};

export const notificationMapper = {
  toApi: (r, userId) => ({ id: r.id, at: fromDbInstant(r.at), text: r.text, link: r.link, read: (r.reads || []).some((x) => x.userId === userId) }),
};

export const userMapper = {
  /** Never exposes passwordHash or tokenVersion. */
  toApi: (u) => ({ id: u.id, email: u.email, name: u.name, role: u.role, active: u.active, employeeId: u.employeeId ?? null, lastLoginAt: u.lastLoginAt, createdAt: u.createdAt }),
};
