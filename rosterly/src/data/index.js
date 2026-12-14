import { pods } from './pods.js';
import { processes, shifts } from './processes.js';
import { employees } from './employees.js';
import { brands, brandProcesses, assignments } from './brands.js';
import { holidays } from './holidays.js';
import { leaves } from './leaves.js';
import { DEFAULT_CALENDARS } from '../services/calendarRules.js';
import { DEFAULT_SETTINGS } from '../services/context.js';

export const WORKSPACE_VERSION = 3;

const hoursAgo = (h) => Date.now() - h * 3600 * 1000;

export function createSeedWorkspace() {
  return structuredClone({
    version: WORKSPACE_VERSION,
    pods,
    processes,
    shifts,
    calendars: DEFAULT_CALENDARS,
    employees,
    brands,
    brandProcesses,
    assignments,
    holidays,
    leaves,
    rosters: {},
    settings: {
      company: { name: 'OrbitCX Operations', legalName: 'OrbitCX Services Pvt. Ltd.', timezone: 'Asia/Kolkata', weekStartsOn: 'Monday', supportEmail: 'ops@orbitcx.io' },
      scheduling: { ...DEFAULT_SETTINGS },
      notifications: { rosterPublished: true, rosterChanged: true, leaveRequests: true, criticalGaps: true, dailyDigest: false },
      user: { name: 'Operations Manager', email: 'ops.manager@orbitcx.io', density: 'comfortable', defaultView: 'company' },
    },
    activity: [
      { id: 'act-s1', at: hoursAgo(2), type: 'leave', text: 'Approved planned leave for Sakshi Patil (Jan 19–22)', link: '/leave' },
      { id: 'act-s2', at: hoursAgo(5), type: 'rule', text: 'Glowberry Customer Support: Monday minimum raised to 2', link: '/brands/brd-glw' },
      { id: 'act-s3', at: hoursAgo(9), type: 'assign', text: 'Harsh Vardhan assigned to Auralite · Abandoned Cart Conversion', link: '/allocation' },
      { id: 'act-s4', at: hoursAgo(26), type: 'roster', text: 'December 2026 roster published to all pods', link: '/roster' },
      { id: 'act-s5', at: hoursAgo(30), type: 'resolve', text: 'Coverage gap resolved: UrbanNest CS on Dec 25 (backup: Ananya Iyer)', link: '/coverage' },
      { id: 'act-s6', at: hoursAgo(50), type: 'leave', text: 'Rejected leave for Neha Agarwal (Jan 27–28): Spicetrail sale week', link: '/leave' },
    ],
    notifications: [
      { id: 'ntf-s1', at: hoursAgo(1), text: '3 leave requests are waiting for approval', link: '/leave', read: false },
      { id: 'ntf-s2', at: hoursAgo(6), text: 'Nimbus Sleep escalations have no backup during Sakshi’s leave', link: '/coverage', read: false },
    ],
  });
}
