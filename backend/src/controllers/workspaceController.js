// The REST contract the frontend's httpRepository was written against:
//   GET /workspace · PUT /:collection/:id · DELETE /:collection/:id · PUT /rosters/:month · PUT /settings · POST /activity
// plus POST /sync for multi-part changes.
import { getPrisma } from '../config/database.js';
import { loadWorkspace } from '../repositories/workspaceRepository.js';
import { upsertItem, removeItem, COLLECTIONS } from '../services/collectionService.js';
import { upsertFromClient } from '../services/notificationService.js';
import { saveRoster } from '../services/rosterService.js';
import { saveSettings } from '../services/settingsService.js';
import { appendActivity } from '../services/notificationService.js';
import { applySync } from '../services/syncService.js';
import { getOrgSettings, userSettings } from '../repositories/settingsRepository.js';
import { notFound } from '../utils/httpError.js';
import { monthOfRequest } from '../middleware/validate.js';

const TX = { timeout: 60000, maxWait: 15000 };

export async function getWorkspace(req, res) {
  res.json(await loadWorkspace(getPrisma(), req.user));
}

export async function putRecord(req, res) {
  const { collection, id } = req.params;
  const prisma = getPrisma();
  if (collection === 'notifications') {
    await prisma.$transaction((tx) => upsertFromClient(tx, req.user, { ...req.body, id }), TX);
    return res.json({ id });
  }
  if (!COLLECTIONS[collection]) throw notFound(`Unknown collection "${collection}"`);
  const { item, created } = await prisma.$transaction((tx) => upsertItem(tx, collection, { ...req.body, id }, { user: req.user }), TX);
  res.status(created ? 201 : 200).json(item);
}

export async function deleteRecord(req, res) {
  const { collection, id } = req.params;
  if (!COLLECTIONS[collection]) throw notFound(`Unknown collection "${collection}"`);
  const { removed } = await getPrisma().$transaction((tx) => removeItem(tx, collection, id, { user: req.user }), TX);
  if (!removed) throw notFound(`No ${collection} record with id ${id}`);
  res.status(204).end();
}

export async function putRoster(req, res) {
  const month = monthOfRequest(req);
  const { roster } = await getPrisma().$transaction((tx) => saveRoster(tx, req.user, month, req.body), TX);
  res.json(roster);
}

export async function getSettings(req, res) {
  res.json({ ...(await getOrgSettings(getPrisma())), user: userSettings(req.user) });
}

export async function putSettings(req, res) {
  const out = await getPrisma().$transaction((tx) => saveSettings(tx, req.user, req.body), TX);
  res.json(out.settings);
}

export async function postActivity(req, res) {
  res.status(201).json(await appendActivity(getPrisma(), req.user, req.body));
}

export async function postSync(req, res) {
  res.json(await applySync(getPrisma(), req.user, req.body));
}
