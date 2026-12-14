// POST /sync — applies a set of changes from the frontend atomically, in dependency order.
//
// The UI often changes several collections in one action (a new employee + their
// assignments + the pod they lead; a leave approval + the repaired roster). Sending
// those as separate PUTs could leave the database half-updated if one fails, so the
// frontend repository sends them together and they commit or roll back as one unit.
import { syncSchema } from '../validators/schemas.js';
import { parse } from '../validators/parse.js';
import { COLLECTIONS, UPSERT_ORDER, LEAF_REMOVE_ORDER, PARENT_REMOVE_ORDER, upsertItem, removeItem } from './collectionService.js';
import { saveRoster } from './rosterService.js';
import { saveSettings } from './settingsService.js';
import { upsertFromClient, appendActivity } from './notificationService.js';
import { badRequest, unprocessable } from '../utils/httpError.js';

const KNOWN = new Set([...Object.keys(COLLECTIONS), 'notifications']);

export async function applySync(prisma, user, body) {
  const { ops } = parse(syncSchema, body, 'Invalid sync batch');
  for (const op of ops) {
    if ((op.type === 'upsert' || op.type === 'remove') && !KNOWN.has(op.collection)) throw badRequest(`Unknown collection "${op.collection}"`);
  }
  const of = (type, collection) => ops.filter((o) => o.type === type && o.collection === collection);

  return prisma.$transaction(
    async (tx) => {
      const ctx = {
        user,
        deferredLeads: [],
        pendingIds: Object.fromEntries(UPSERT_ORDER.map((c) => [c, new Set(of('upsert', c).map((o) => o.item.id))])),
      };
      const result = { upserted: 0, removed: 0, rosters: [], settings: false, activity: 0, notifications: 0 };

      for (const c of LEAF_REMOVE_ORDER) for (const op of of('remove', c)) if ((await removeItem(tx, c, op.id, ctx)).removed) result.removed++;
      for (const c of UPSERT_ORDER) {
        for (const op of of('upsert', c)) {
          await upsertItem(tx, c, op.item, ctx);
          result.upserted++;
        }
      }
      for (const { podId, leadId } of ctx.deferredLeads) {
        const lead = await tx.employee.findUnique({ where: { id: leadId }, select: { id: true } });
        if (!lead) throw unprocessable(`Pod lead ${leadId} does not exist`);
        await tx.pod.update({ where: { id: podId }, data: { leadId } });
      }
      for (const c of PARENT_REMOVE_ORDER) for (const op of of('remove', c)) if ((await removeItem(tx, c, op.id, ctx)).removed) result.removed++;

      for (const op of ops.filter((o) => o.type === 'settings')) {
        await saveSettings(tx, user, op.settings);
        result.settings = true;
      }
      for (const op of ops.filter((o) => o.type === 'roster')) {
        const res = await saveRoster(tx, user, op.month, op.roster);
        result.rosters.push({ month: op.month, version: res.roster.version, status: res.roster.status, changesSincePublish: res.roster.changesSincePublish, changed: res.changed });
      }
      for (const op of of('upsert', 'notifications')) {
        await upsertFromClient(tx, user, op.item);
        result.notifications++;
      }
      for (const op of ops.filter((o) => o.type === 'activity')) {
        await appendActivity(tx, user, op.item);
        result.activity++;
      }
      return result;
    },
    { timeout: 60000, maxWait: 15000 },
  );
}
