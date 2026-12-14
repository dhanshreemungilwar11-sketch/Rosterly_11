// Activity log and notifications.
import { newId } from '../utils/ids.js';
import { toDbInstant } from '../utils/dates.js';

export async function logActivity(db, { id, at, type, text, link = null, userId = null, entity = null, entityId = null, meta = null }) {
  return db.activityLog.create({
    data: { id: id || newId('act'), at: toDbInstant(at) || new Date(), type, text, link, userId, entity, entityId, meta: meta ?? undefined },
  });
}

/** audience: 'ALL' | 'MANAGERS'; recipientUserId targets one person. */
export async function notify(db, { id, at, text, link = '/', audience = 'ALL', recipientUserId = null }) {
  return db.notification.create({
    data: { id: id || newId('ntf'), at: toDbInstant(at) || new Date(), text, link, audience, recipientUserId },
  });
}

/** Notify the user account linked to an employee, if there is one. */
export async function notifyEmployee(db, employeeId, payload) {
  const user = await db.user.findUnique({ where: { employeeId }, select: { id: true, active: true } });
  if (!user?.active) return null;
  return notify(db, { ...payload, audience: 'ALL', recipientUserId: user.id });
}
