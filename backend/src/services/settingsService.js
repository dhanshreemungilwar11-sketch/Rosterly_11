// PUT /settings: organisation sections need ADMIN; the "user" section is each person's own.
import { settingsSchema } from '../validators/schemas.js';
import { parse } from '../validators/parse.js';
import { getOrgSettings, saveOrgSection, userSettings, ORG_SECTIONS } from '../repositories/settingsRepository.js';
import { requireRole, ADMIN_ONLY } from './collectionService.js';
import { conflict } from '../utils/httpError.js';

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export async function saveSettings(db, user, raw) {
  const input = parse(settingsSchema, raw, 'Invalid settings');
  const current = await getOrgSettings(db);
  const changed = [];
  for (const section of ORG_SECTIONS) {
    if (!input[section]) continue;
    const next = { ...current[section], ...input[section] };
    if (same(next, current[section])) continue;
    requireRole(user, ADMIN_ONLY, `change ${section} settings (organisation-wide)`);
    await saveOrgSection(db, section, next, user.id);
    changed.push(section);
  }
  if (input.user) {
    const now = userSettings(user);
    const next = { ...now, ...input.user };
    if (!same(next, now)) {
      if (next.email.toLowerCase() !== user.email.toLowerCase()) {
        const taken = await db.user.findUnique({ where: { email: next.email.toLowerCase() } });
        if (taken && taken.id !== user.id) throw conflict('Another account already uses this email', undefined, 'EMAIL_TAKEN');
      }
      const { name, email, ...prefs } = next;
      await db.user.update({ where: { id: user.id }, data: { name, email: email.toLowerCase(), preferences: prefs } });
      Object.assign(user, { name, email: email.toLowerCase(), preferences: prefs });
      changed.push('user');
    }
  }
  return { changed, settings: { ...(await getOrgSettings(db)), user: userSettings(user) } };
}
