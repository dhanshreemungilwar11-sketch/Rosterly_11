// Roster persistence: one row per month plus one row per decision (weekly off, cover,
// override, acknowledgement), and a revision row for every save.
import { rosterInclude, rosterMapper } from './mappers.js';
import { toDbDate, toDbInstant } from '../utils/dates.js';

export async function findRoster(db, month) {
  const r = await db.roster.findUnique({ where: { month }, include: rosterInclude });
  return r ? rosterMapper.toApi(r) : null;
}

/** Canonical form of a roster's decisions, for change detection. */
export function decisionsKey(r) {
  if (!r) return '';
  const offs = Object.entries(r.weeklyOffs || {}).filter(([, v]) => v?.length).map(([k, v]) => [k, [...v].sort()]).sort(([a], [b]) => a.localeCompare(b));
  const covers = (r.covers || []).map((c) => [c.id, c.date, c.employeeId, c.bpId, c.source]).sort((a, b) => a[0].localeCompare(b[0]));
  const ovs = Object.entries(r.overrides || {}).map(([k, v]) => [k, Object.entries(v || {}).sort()]).filter(([, v]) => v.length).sort(([a], [b]) => a.localeCompare(b));
  return JSON.stringify([offs, covers, ovs]);
}

export function acknowledgementsKey(r) {
  return JSON.stringify(Object.keys(r?.acknowledged || {}).sort());
}

/**
 * Replace a month's roster with `roster` (already validated) inside a transaction.
 * Returns the stored roster in API shape.
 */
export async function writeRoster(tx, month, roster, { userId = null, action = 'edit', summary = '' } = {}) {
  const data = rosterMapper.rowData(roster);
  const row = await tx.roster.upsert({ where: { month }, create: { month, ...data }, update: data });

  await tx.rosterWeeklyOff.deleteMany({ where: { rosterId: row.id } });
  await tx.rosterCover.deleteMany({ where: { rosterId: row.id } });
  await tx.rosterOverride.deleteMany({ where: { rosterId: row.id } });

  const offs = [];
  for (const [employeeId, dates] of Object.entries(roster.weeklyOffs || {})) {
    for (const d of new Set(dates)) offs.push({ rosterId: row.id, employeeId, date: toDbDate(d) });
  }
  if (offs.length) await tx.rosterWeeklyOff.createMany({ data: offs });

  const seenCovers = new Set();
  const covers = [];
  for (const c of roster.covers || []) {
    if (seenCovers.has(c.id)) continue;
    seenCovers.add(c.id);
    covers.push({ id: c.id, rosterId: row.id, employeeId: c.employeeId, bpId: c.bpId, date: toDbDate(c.date), source: c.source || 'manual', note: c.note || '', createdAt: toDbInstant(c.createdAt) || new Date() });
  }
  if (covers.length) {
    // Cover ids are client-generated; a cover moved between months keeps its id.
    await tx.rosterCover.deleteMany({ where: { id: { in: covers.map((c) => c.id) } } });
    await tx.rosterCover.createMany({ data: covers });
  }

  const ovs = [];
  for (const [employeeId, days] of Object.entries(roster.overrides || {})) {
    for (const [d, value] of Object.entries(days || {})) if (value) ovs.push({ rosterId: row.id, employeeId, date: toDbDate(d), value });
  }
  if (ovs.length) await tx.rosterOverride.createMany({ data: ovs });

  // Acknowledgements keep who acknowledged them; only add/remove the ones that changed.
  const existingAcks = await tx.rosterAcknowledgement.findMany({ where: { rosterId: row.id } });
  const incoming = roster.acknowledged || {};
  const stale = existingAcks.filter((a) => !incoming[a.conflictKey]).map((a) => a.id);
  if (stale.length) await tx.rosterAcknowledgement.deleteMany({ where: { id: { in: stale } } });
  for (const [conflictKey, a] of Object.entries(incoming)) {
    const prev = existingAcks.find((x) => x.conflictKey === conflictKey);
    if (prev && prev.note === a.note) continue;
    await tx.rosterAcknowledgement.upsert({
      where: { rosterId_conflictKey: { rosterId: row.id, conflictKey } },
      create: { rosterId: row.id, conflictKey, note: a.note, at: toDbInstant(a.at) || new Date(), userId },
      update: { note: a.note, at: toDbInstant(a.at) || new Date(), userId },
    });
  }

  const last = await tx.rosterRevision.findFirst({ where: { rosterId: row.id }, orderBy: { revision: 'desc' }, select: { revision: true } });
  await tx.rosterRevision.create({
    data: {
      rosterId: row.id,
      revision: (last?.revision || 0) + 1,
      version: data.version,
      status: data.status,
      action,
      summary: summary || action,
      snapshot: { weeklyOffs: roster.weeklyOffs || {}, covers: roster.covers || [], overrides: roster.overrides || {}, acknowledged: roster.acknowledged || {} },
      userId,
    },
  });

  return findRoster(tx, month);
}

export async function listRevisions(db, month) {
  const r = await db.roster.findUnique({ where: { month }, select: { id: true } });
  if (!r) return [];
  const rows = await db.rosterRevision.findMany({
    where: { rosterId: r.id },
    orderBy: { revision: 'desc' },
    select: { revision: true, version: true, status: true, action: true, summary: true, createdAt: true, user: { select: { id: true, name: true } } },
  });
  return rows.map((x) => ({ revision: x.revision, version: x.version, status: x.status, action: x.action, summary: x.summary, at: x.createdAt.getTime(), user: x.user }));
}
