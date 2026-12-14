// Request validation (Zod). Item schemas mirror the frontend's workspace records exactly.
import { z } from 'zod';
import { ISO_DATE, MONTH, isValidISODate } from '../utils/dates.js';

export const id = z.string().trim().min(1).max(191).regex(/^[A-Za-z0-9_.:-]+$/, 'Use letters, digits, "-", "_", "." or ":"');
export const isoDate = z.string().regex(ISO_DATE, 'Use YYYY-MM-DD').refine(isValidISODate, 'Not a real date');
export const month = z.string().regex(MONTH, 'Use YYYY-MM');
const weekday = z.number().int().min(0).max(6);
const text = (max) => z.string().max(max);
const label = z.string().trim().min(1, 'Required').max(191);
const status = z.enum(['active', 'inactive']);
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM');
const color = z.string().max(32);

export const calendarSchema = z.object({
  id,
  name: label,
  short: z.string().trim().max(191).default(''),
  days: z.array(weekday).min(1).max(7),
  holidays: z.enum(['work', 'off']),
  description: text(5000).default(''),
  custom: z.boolean().optional(),
});

export const shiftSchema = z.object({ id, name: label, start: time, end: time });

export const processSchema = z.object({
  id,
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{2,6}$/, '2–6 letters or digits'),
  name: label,
  description: text(5000).default(''),
  color: color.default('#338ced'),
  defaultLoad: z.number().int().min(0).max(100),
  defaultCalendarId: id,
  status: status.default('active'),
});

export const podSchema = z.object({
  id,
  name: label,
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{2,6}$/, '2–6 letters or digits'),
  leadId: id.nullable().optional(),
  color: color.default('#338ced'),
  focus: text(2000).default(''),
});

export const employeeSchema = z.object({
  id,
  code: z.string().trim().min(1).max(40),
  name: z.string().trim().min(2).max(191),
  email: z.email().max(191),
  podId: id,
  role: z.string().trim().min(1).max(60),
  skills: z.array(id).max(50).default([]),
  preferredOffDays: z.array(weekday).max(7).default([]),
  baseLoad: z.number().int().min(0).max(100).default(0),
  availability: id.default('ALL_DAYS'),
  weeklyOffs: z.number().int().min(0).max(7).nullable().default(null),
  status: status.default('active'),
  joinDate: isoDate.nullable().default(null),
  phone: text(40).default(''),
  location: text(120).default(''),
});

export const brandSchema = z.object({
  id,
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{2,6}$/, '2–6 letters or digits'),
  name: label,
  podId: id,
  industry: text(120).default(''),
  tier: text(40).default('Starter'),
  status: status.default('active'),
  since: isoDate.nullable().default(null),
  accountManager: z.string().max(191).nullable().optional(),
});

export const brandProcessSchema = z.object({
  id,
  brandId: id,
  processId: id,
  calendarId: id,
  shiftId: id,
  minStaff: z.number().int().min(0).max(20),
  dayMins: z.record(z.string().regex(/^[0-6]$/, 'Weekday 0–6'), z.number().int().min(0).max(20)).default({}),
  load: z.number().int().min(0).max(200),
  active: z.boolean().default(true),
  notes: text(5000).default(''),
});

export const assignmentSchema = z.object({
  id,
  employeeId: id,
  bpId: id,
  allocation: z.number().int().min(0).max(200).nullable().optional(),
});

export const holidaySchema = z.object({
  id,
  name: label,
  date: isoDate,
  type: z.string().trim().min(1).max(60),
  brandIds: z.array(id).default([]),
  processIds: z.array(id).default([]),
  description: text(5000).default(''),
});

export const leaveSchema = z
  .object({
    id,
    employeeId: id,
    type: z.enum(['planned', 'sick', 'compoff', 'unplanned']),
    startDate: isoDate,
    endDate: isoDate,
    status: z.enum(['pending', 'approved', 'rejected', 'cancelled']).default('pending'),
    reason: text(2000).default(''),
    requestedAt: isoDate,
    decidedAt: isoDate.nullable().default(null),
    decidedBy: z.string().max(191).nullable().default(null),
    note: text(2000).default(''),
  })
  .refine((l) => l.endDate >= l.startDate, { message: 'End date is before start date', path: ['endDate'] });

export const notificationSchema = z.object({
  id,
  at: z.number().optional(),
  text: text(2000).optional(),
  link: z.string().max(191).optional(),
  read: z.boolean().optional(),
});

export const activitySchema = z.object({
  id: id.optional(),
  at: z.number().optional(),
  type: z.string().trim().min(1).max(60),
  text: z.string().trim().min(1).max(2000),
  link: z.string().max(191).nullable().optional(),
});

const coverSchema = z.object({
  id,
  date: isoDate,
  employeeId: id,
  bpId: id,
  source: z.enum(['auto', 'manual']).default('manual'),
  note: z.string().max(191).optional(),
  createdAt: z.number().optional(),
});

export const rosterSchema = z.object({
  month: month.optional(),
  status: z.enum(['not_generated', 'draft', 'validated', 'published']),
  version: z.number().int().min(0).default(0),
  generatedAt: z.number().nullable().optional(),
  validatedAt: z.number().nullable().optional(),
  publishedAt: z.number().nullable().optional(),
  changesSincePublish: z.number().int().min(0).default(0),
  weeklyOffs: z.record(id, z.array(isoDate)).default({}),
  covers: z.array(coverSchema).default([]),
  overrides: z.record(id, z.record(isoDate, z.enum(['WORK', 'WO']))).default({}),
  acknowledged: z.record(z.string().min(1).max(191), z.object({ note: z.string().max(2000), at: z.number() })).default({}),
  lastValidation: z.record(z.string(), z.unknown()).nullable().optional(),
});

export const settingsSchema = z.object({
  company: z.record(z.string(), z.unknown()).optional(),
  scheduling: z
    .object({
      weeklyOffsPerWeek: z.number().int().min(0).max(3),
      minWeekSegmentDays: z.number().int().min(1).max(7),
      maxConsecutiveDays: z.number().int().min(1).max(14),
      maxDailyLoad: z.number().int().min(50).max(300),
      maxShiftSpanHours: z.number().min(4).max(24),
      autoCoverScope: z.enum(['pod', 'any', 'off']),
      blockPublishOnCritical: z.boolean(),
      treatPreferencesAsWarnings: z.boolean(),
    })
    .partial()
    .optional(),
  notifications: z.record(z.string(), z.boolean()).optional(),
  user: z
    .object({ name: z.string().trim().min(1).max(191), email: z.email().max(191), density: z.string().max(40), defaultView: z.string().max(40) })
    .partial()
    .optional(),
});

// ------------------------------------------------------------------ auth & users

const password = z.string().min(8, 'At least 8 characters').max(128).regex(/[A-Za-z]/, 'Include a letter').regex(/\d/, 'Include a digit');

export const loginSchema = z.object({ email: z.email(), password: z.string().min(1).max(128) });
export const registerSchema = z.object({
  name: z.string().trim().min(2).max(191),
  email: z.email().max(191),
  password,
  role: z.enum(['ADMIN', 'MANAGER', 'EMPLOYEE']).optional(),
  employeeId: id.nullable().optional(),
});
export const changePasswordSchema = z.object({ currentPassword: z.string().min(1).max(128), newPassword: password });
export const userUpdateSchema = z.object({
  name: z.string().trim().min(2).max(191).optional(),
  role: z.enum(['ADMIN', 'MANAGER', 'EMPLOYEE']).optional(),
  active: z.boolean().optional(),
  employeeId: id.nullable().optional(),
  password: password.optional(),
});

// ------------------------------------------------------------------ operations

export const leaveDecisionSchema = z.object({
  mode: z.enum(['approve', 'cover', 'replan']).default('approve'),
  note: z.string().max(2000).default(''),
});
export const leaveSubmitSchema = z
  .object({
    employeeId: id.optional(),
    type: z.enum(['planned', 'sick', 'compoff', 'unplanned']),
    startDate: isoDate,
    endDate: isoDate,
    reason: z.string().trim().min(3, 'Add a short reason').max(2000),
  })
  .refine((l) => l.endDate >= l.startDate, { message: 'End date is before start date', path: ['endDate'] });

export const coverCreateSchema = z.object({ date: isoDate, employeeId: id, bpId: id, note: z.string().max(191).optional() });
export const overrideSchema = z.object({ employeeId: id, date: isoDate, value: z.enum(['WORK', 'WO']).nullable() });
export const weeklyOffsSchema = z.object({ employeeId: id, dates: z.array(isoDate).max(31) });
export const moveOffSchema = z.object({ employeeId: id, from: isoDate, to: isoDate });
export const acknowledgeSchema = z.object({ key: z.string().min(1).max(191), note: z.string().trim().min(4, 'Give a reason (4+ characters)').max(2000) });
export const repairSchema = z.object({ dates: z.array(isoDate).max(31).optional() });

export const scenarioSchema = z.object({
  month,
  unavailable: z
    .array(z.object({ employeeId: id, dates: z.array(isoDate).min(1).max(31), type: z.enum(['planned', 'sick', 'compoff', 'unplanned']).default('unplanned') }))
    .min(1)
    .max(50),
  autoCover: z.boolean().default(false),
});

export const allocationSchema = z.object({ allocation: z.number().int().min(0).max(200).nullable() });
export const assignmentCreateSchema = z.object({ employeeId: id, bpId: id, allocation: z.number().int().min(0).max(200).nullable().optional() });

/** Ordered batch of changes from the frontend repository (POST /sync). */
export const syncSchema = z.object({
  ops: z
    .array(
      z.discriminatedUnion('type', [
        z.object({ type: z.literal('upsert'), collection: z.string(), item: z.record(z.string(), z.unknown()) }),
        z.object({ type: z.literal('remove'), collection: z.string(), id }),
        z.object({ type: z.literal('roster'), month, roster: z.record(z.string(), z.unknown()) }),
        z.object({ type: z.literal('settings'), settings: z.record(z.string(), z.unknown()) }),
        z.object({ type: z.literal('activity'), item: z.record(z.string(), z.unknown()) }),
      ]),
    )
    .max(2000),
});
