import { notificationSchema, activitySchema } from '../validators/schemas.js';
import { parse } from '../validators/parse.js';
import { notificationWhere } from '../repositories/workspaceRepository.js';
import { notificationMapper, activityMapper } from '../repositories/mappers.js';
import { isStaff, requireRole, STAFF } from './collectionService.js';
import { notify, logActivity } from './auditService.js';
import { notFound } from '../utils/httpError.js';
import { pageMeta, parsePagination } from '../utils/pagination.js';

async function visible(db, user, id) {
  const n = await db.notification.findFirst({ where: { id, ...notificationWhere(user) } });
  if (!n) throw notFound('Notification not found');
  return n;
}

export async function setRead(db, user, id, read = true) {
  await visible(db, user, id);
  if (read) await db.notificationRead.upsert({ where: { notificationId_userId: { notificationId: id, userId: user.id } }, create: { notificationId: id, userId: user.id }, update: {} });
  else await db.notificationRead.deleteMany({ where: { notificationId: id, userId: user.id } });
}

export async function markAllRead(db, user) {
  const rows = await db.notification.findMany({ where: { ...notificationWhere(user), reads: { none: { userId: user.id } } }, select: { id: true } });
  if (rows.length) await db.notificationRead.createMany({ data: rows.map((r) => ({ notificationId: r.id, userId: user.id })), skipDuplicates: true });
  return rows.length;
}

/**
 * `PUT /notifications/:id` from the frontend: flips the caller's read state, or (staff only)
 * creates a notification the UI raised, e.g. "Published January 2027 roster changed".
 */
export async function upsertFromClient(db, user, raw) {
  const item = parse(notificationSchema, raw, 'Invalid notification');
  const exists = await db.notification.findUnique({ where: { id: item.id }, select: { id: true } });
  if (!exists) {
    requireRole(user, STAFF, 'create notifications');
    if (!item.text) return null;
    await notify(db, { id: item.id, at: item.at, text: item.text, link: item.link || '/', audience: 'ALL' });
  }
  if (typeof item.read === 'boolean') await setRead(db, user, item.id, item.read);
  return item.id;
}

export async function list(db, user, query) {
  const p = parsePagination(query, { defaultSize: 20 });
  const where = { ...notificationWhere(user), ...(query.unread === 'true' ? { reads: { none: { userId: user.id } } } : {}) };
  const [total, rows, unread] = await Promise.all([
    db.notification.count({ where }),
    db.notification.findMany({ where, include: { reads: { where: { userId: user.id } } }, orderBy: { at: 'desc' }, skip: p.skip, take: p.take }),
    db.notification.count({ where: { ...notificationWhere(user), reads: { none: { userId: user.id } } } }),
  ]);
  return { data: rows.map((r) => notificationMapper.toApi(r, user.id)), unread, pagination: pageMeta(total, p) };
}

export async function create(db, user, { text, link, audience = 'ALL', recipientUserId = null }) {
  requireRole(user, STAFF, 'send notifications');
  const n = await notify(db, { text, link, audience, recipientUserId });
  return notificationMapper.toApi({ ...n, reads: [] }, user.id);
}

// ------------------------------------------------------------------ activity

/** POST /activity: append a UI activity entry, attributed to the caller. */
export async function appendActivity(db, user, raw) {
  const item = parse(activitySchema, raw, 'Invalid activity entry');
  if (item.id) {
    const dup = await db.activityLog.findUnique({ where: { id: item.id }, select: { id: true } });
    if (dup) return activityMapper.toApi(await db.activityLog.findUnique({ where: { id: item.id } }));
  }
  const row = await logActivity(db, { ...item, userId: user.id });
  return activityMapper.toApi(row);
}

export async function listActivity(db, user, query) {
  const p = parsePagination(query, { defaultSize: 30 });
  const where = {
    ...(isStaff(user) ? {} : { userId: user.id }),
    ...(query.type ? { type: String(query.type) } : {}),
    ...(query.userId && isStaff(user) ? { userId: String(query.userId) } : {}),
  };
  const [total, rows] = await Promise.all([
    db.activityLog.count({ where }),
    db.activityLog.findMany({ where, orderBy: { at: 'desc' }, skip: p.skip, take: p.take, include: { user: { select: { id: true, name: true } } } }),
  ]);
  return { data: rows.map((r) => ({ ...activityMapper.toApi(r), user: r.user, entity: r.entity, entityId: r.entityId })), pagination: pageMeta(total, p) };
}
