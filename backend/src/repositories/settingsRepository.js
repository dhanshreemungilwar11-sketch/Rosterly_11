// Organisation-wide settings sections stored as JSON rows (app_settings).
import { DEFAULT_SETTINGS } from '../engine/index.js';

export const ORG_SECTIONS = ['company', 'scheduling', 'notifications'];

export const DEFAULT_ORG_SETTINGS = {
  company: { name: 'OrbitCX Operations', legalName: 'OrbitCX Services Pvt. Ltd.', timezone: 'Asia/Kolkata', weekStartsOn: 'Monday', supportEmail: 'ops@orbitcx.io' },
  scheduling: { ...DEFAULT_SETTINGS },
  notifications: { rosterPublished: true, rosterChanged: true, leaveRequests: true, criticalGaps: true, dailyDigest: false },
};

export const DEFAULT_USER_PREFS = { density: 'comfortable', defaultView: 'company' };

export async function getOrgSettings(db) {
  const rows = await db.appSetting.findMany({ where: { key: { in: ORG_SECTIONS } } });
  const out = structuredClone(DEFAULT_ORG_SETTINGS);
  for (const r of rows) out[r.key] = { ...out[r.key], ...(r.value || {}) };
  return out;
}

export async function saveOrgSection(db, key, value, userId) {
  await db.appSetting.upsert({ where: { key }, create: { key, value, updatedById: userId ?? null }, update: { value, updatedById: userId ?? null } });
}

export function userSettings(user) {
  return { name: user?.name ?? 'Operations Manager', email: user?.email ?? '', ...DEFAULT_USER_PREFS, ...(user?.preferences || {}) };
}
