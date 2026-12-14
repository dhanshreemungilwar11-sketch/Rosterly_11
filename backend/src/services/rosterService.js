// Roster lifecycle on the server: save (REST contract), generate, validate, publish, covers,
// overrides, weekly offs, acknowledgements and repair — all through the frontend's engine.
import { rosterSchema } from '../validators/schemas.js';
import { parse } from '../validators/parse.js';
import { findRoster, writeRoster, decisionsKey, acknowledgementsKey } from '../repositories/rosterRepository.js';
import { loadCore } from '../repositories/workspaceRepository.js';
import {
  analyze, blockingConflicts, buildContext, generateRoster, repairRoster, emptyRoster, addCover, removeCover, setOverride,
  moveWeeklyOff, cloneRoster, monthLabel, monthOf, fmtDate, bpLabel, monthDates, rankCoverCandidates, weeklyOffMoves,
} from '../engine/index.js';
import { requireRole, STAFF, ADMIN_ONLY } from './collectionService.js';
import { logActivity, notify } from './auditService.js';
import { badRequest, conflict, notFound, unprocessable } from '../utils/httpError.js';
import { newId } from '../utils/ids.js';

const TX = { timeout: 60000, maxWait: 15000 };

const metaKey = (r) => JSON.stringify([r.status, r.version, r.generatedAt ?? null, r.validatedAt ?? null, r.publishedAt ?? null, r.changesSincePublish ?? 0]);
const ackKey = (r) => JSON.stringify(Object.entries(r.acknowledged || {}).map(([k, v]) => [k, v.note]).sort(([a], [b]) => a.localeCompare(b)));

function summarizeBlocking(blocking) {
  return blocking.slice(0, 25).map((c) => ({ key: c.key, type: c.type, severity: c.severity, title: c.title, date: c.date ?? null }));
}

/** Throws 409 when a roster can't be validated / published because of open mandatory issues. */
async function assertNoBlocking(tx, month, roster, verb) {
  const ws = await loadCore(tx);
  ws.rosters[month] = roster;
  const { analysis } = analyze(ws, month, roster);
  const blocking = blockingConflicts(analysis);
  const enforce = verb === 'validate' || ws.settings.scheduling.blockPublishOnCritical !== false;
  if (blocking.length && enforce) {
    throw conflict(
      `${blocking.length} critical or high issue${blocking.length > 1 ? 's' : ''} must be resolved or acknowledged before the roster can be ${verb === 'publish' ? 'published' : 'marked valid'}.`,
      summarizeBlocking(blocking),
      verb === 'publish' ? 'PUBLISH_BLOCKED' : 'VALIDATION_BLOCKED',
    );
  }
  return analysis;
}

async function assertReferences(tx, roster) {
  const empIds = new Set([...Object.keys(roster.weeklyOffs), ...Object.keys(roster.overrides), ...roster.covers.map((c) => c.employeeId)]);
  const bpIds = new Set(roster.covers.map((c) => c.bpId));
  const [emps, bps] = await Promise.all([
    empIds.size ? tx.employee.findMany({ where: { id: { in: [...empIds] } }, select: { id: true } }) : [],
    bpIds.size ? tx.brandProcess.findMany({ where: { id: { in: [...bpIds] } }, select: { id: true } }) : [],
  ]);
  const missingE = [...empIds].filter((id) => !emps.some((e) => e.id === id));
  const missingB = [...bpIds].filter((id) => !bps.some((b) => b.id === id));
  if (missingE.length || missingB.length) {
    throw unprocessable('The roster references records that do not exist', [...missingE.map((id) => ({ path: 'employeeId', message: `Unknown employee ${id}` })), ...missingB.map((id) => ({ path: 'bpId', message: `Unknown brand process ${id}` }))]);
  }
}

function assertDatesInMonth(month, roster) {
  const bad = [];
  for (const [emp, dates] of Object.entries(roster.weeklyOffs)) for (const d of dates) if (monthOf(d) !== month) bad.push(`weeklyOffs.${emp}: ${d}`);
  for (const [emp, days] of Object.entries(roster.overrides)) for (const d of Object.keys(days)) if (monthOf(d) !== month) bad.push(`overrides.${emp}: ${d}`);
  for (const c of roster.covers) if (monthOf(c.date) !== month) bad.push(`covers.${c.id}: ${c.date}`);
  if (bad.length) throw unprocessable(`Roster dates must fall in ${month}`, bad.slice(0, 20).map((m) => ({ path: 'date', message: m })));
}

/**
 * Save a month's roster (PUT /rosters/:month and POST /sync). Enforces:
 *   - only ADMIN / MANAGER edit rosters; only ADMIN publishes;
 *   - publishing (and "validated") is refused while mandatory issues are open;
 *   - editing a published roster bumps its version and counts the change.
 */
export async function saveRoster(tx, user, month, raw, opts = {}) {
  requireRole(user, STAFF, 'edit rosters');
  const incoming = parse(rosterSchema, raw, 'Invalid roster');
  if (incoming.month && incoming.month !== month) throw badRequest(`Roster month ${incoming.month} does not match ${month}`);
  incoming.month = month;
  assertDatesInMonth(month, incoming);
  await assertReferences(tx, incoming);

  const existing = await findRoster(tx, month);
  const prev = existing?.status ?? 'not_generated';
  let action = opts.action;

  if (incoming.status === 'published' && prev !== 'published') {
    requireRole(user, ADMIN_ONLY, 'publish rosters');
    await assertNoBlocking(tx, month, incoming, 'publish');
    action ||= 'publish';
  } else if (incoming.status === 'validated' && prev !== 'validated') {
    await assertNoBlocking(tx, month, incoming, 'validate');
    action ||= 'validate';
  }

  const decisionsChanged = !existing || decisionsKey(existing) !== decisionsKey(incoming);
  if (existing && prev === 'published' && incoming.status === 'published' && decisionsChanged && incoming.version <= existing.version) {
    // Defence in depth: a client that forgot to bump the version still gets change tracking.
    incoming.version = existing.version + 1;
    incoming.changesSincePublish = existing.changesSincePublish + 1;
  }
  if (!action) {
    if (existing && incoming.generatedAt !== existing.generatedAt) action = 'generate';
    else if (existing && prev === 'published' && incoming.status === 'published' && decisionsChanged) action = 'post-publish-edit';
    else if (existing && !decisionsChanged && acknowledgementsKey(existing) !== acknowledgementsKey(incoming)) action = 'acknowledge';
    else action = 'edit';
  }
  if (existing && !decisionsChanged && metaKey(existing) === metaKey(incoming) && ackKey(existing) === ackKey(incoming)) {
    return { roster: existing, changed: false };
  }
  const roster = await writeRoster(tx, month, incoming, { userId: user.id, action, summary: opts.summary });
  return { roster, changed: true, action };
}

// ------------------------------------------------------------------ server-side operations

async function loadMonth(tx, month) {
  const ws = await loadCore(tx);
  const roster = ws.rosters[month] || null;
  return { ws, roster, ctx: buildContext(ws) };
}

function requireGenerated(roster, month) {
  if (!roster || roster.status === 'not_generated') throw conflict(`${monthLabel(month)} has no roster yet. Generate it first.`, undefined, 'NOT_GENERATED');
}

/** Same rules as the frontend's saveRoster(): edits to a published roster bump the version; edits invalidate "validated". */
async function saveEdit(tx, user, month, prevRoster, nextRoster, text, ws, { keepStatus = false, action = 'edit' } = {}) {
  const r = { ...nextRoster };
  if (!keepStatus && prevRoster?.status === 'published' && r.status === 'published') {
    r.changesSincePublish = (prevRoster.changesSincePublish || 0) + 1;
    r.version = (prevRoster.version || 1) + 1;
    if (ws.settings.notifications.rosterChanged) await notify(tx, { text: `Published ${monthLabel(month)} roster changed: ${text}`, link: '/roster' });
    action = 'post-publish-edit';
  } else if (!keepStatus && prevRoster?.status === 'validated' && r.status === 'validated') {
    r.status = 'draft';
  }
  const res = await saveRoster(tx, user, month, r, { action, summary: text });
  await logActivity(tx, { type: 'roster', text, link: '/roster', userId: user.id, entity: 'rosters', entityId: month });
  return res.roster;
}

function analysisSummary(ws, month, roster) {
  const { analysis } = analyze(ws, month, roster);
  return { summary: analysis.summary, coverage: analysis.coverage.rate, blocking: summarizeBlocking(blockingConflicts(analysis)) };
}

export async function generate(prisma, user, month) {
  requireRole(user, STAFF, 'generate rosters');
  return prisma.$transaction(async (tx) => {
    const { ws, roster: existing, ctx } = await loadMonth(tx, month);
    const { roster, coversAdded } = generateRoster(ctx, month, existing);
    const a = analysisSummary(ws, month, roster);
    const text = `${monthLabel(month)} roster generated (v${roster.version}): ${coversAdded} backup covers, ${a.summary.critical} critical issues`;
    const saved = (await saveRoster(tx, user, month, roster, { action: 'generate', summary: text })).roster;
    await logActivity(tx, { type: 'roster', text, link: '/roster', userId: user.id, entity: 'rosters', entityId: month });
    if (existing?.status === 'published' && ws.settings.notifications.rosterChanged) await notify(tx, { text: `Published ${monthLabel(month)} roster was regenerated and is back in draft`, link: '/roster' });
    return { roster: saved, coversAdded, ...a };
  }, TX);
}

export async function validate(prisma, user, month) {
  requireRole(user, STAFF, 'validate rosters');
  return prisma.$transaction(async (tx) => {
    const { ws, roster } = await loadMonth(tx, month);
    requireGenerated(roster, month);
    const { analysis } = analyze(ws, month, roster);
    const blocking = blockingConflicts(analysis);
    const status = roster.status === 'published' ? 'published' : blocking.length ? 'draft' : 'validated';
    const now = Date.now();
    const next = { ...roster, status, validatedAt: now, lastValidation: { at: now, ...analysis.summary, coverage: analysis.coverage.rate } };
    const text = `Validated ${monthLabel(month)}: ${blocking.length ? `${blocking.length} blocking issue${blocking.length > 1 ? 's' : ''}` : 'no blocking issues'}`;
    const saved = (await saveRoster(tx, user, month, next, { action: 'validate', summary: text })).roster;
    await logActivity(tx, { type: 'validate', text, link: '/coverage', userId: user.id, entity: 'rosters', entityId: month });
    return { ok: blocking.length === 0, roster: saved, summary: analysis.summary, coverage: analysis.coverage.rate, blocking: summarizeBlocking(blocking) };
  }, TX);
}

export async function publish(prisma, user, month) {
  requireRole(user, ADMIN_ONLY, 'publish rosters');
  return prisma.$transaction(async (tx) => {
    const { ws, roster } = await loadMonth(tx, month);
    requireGenerated(roster, month);
    if (roster.status === 'published') throw conflict(`${monthLabel(month)} is already published (v${roster.version}).`, undefined, 'ALREADY_PUBLISHED');
    const next = { ...roster, status: 'published', publishedAt: Date.now(), changesSincePublish: 0 };
    const saved = (await saveRoster(tx, user, month, next, { action: 'publish', summary: `${monthLabel(month)} roster published` })).roster;
    if (ws.settings.notifications.rosterPublished) await notify(tx, { text: `${monthLabel(month)} roster published to all pods`, link: '/roster' });
    await logActivity(tx, { type: 'roster', text: `${monthLabel(month)} roster published`, link: '/roster', userId: user.id, entity: 'rosters', entityId: month });
    return { roster: saved };
  }, TX);
}

export async function addCoverOp(prisma, user, month, { date, employeeId, bpId, note }) {
  requireRole(user, STAFF, 'assign backups');
  if (monthOf(date) !== month) throw badRequest(`${date} is not in ${month}`);
  return prisma.$transaction(async (tx) => {
    const { ws, roster, ctx } = await loadMonth(tx, month);
    requireGenerated(roster, month);
    const bp = ctx.bpById.get(bpId);
    const emp = ctx.empById.get(employeeId);
    if (!bp || !emp) throw unprocessable('Unknown employee or brand process');
    const cand = rankCoverCandidates(ctx, roster, bpId, date).find((c) => c.employee.id === employeeId);
    if (!cand) throw conflict(`${emp.name} is already assigned to or covering ${bpLabel(ctx, bp)} on ${fmtDate(date)}.`, undefined, 'ALREADY_COVERING');
    const next = addCover(roster, { date, employeeId, bpId, note });
    const text = `${emp.name} assigned as backup for ${bpLabel(ctx, bp)} on ${fmtDate(date)}`;
    const saved = await saveEdit(tx, user, month, roster, next, text, ws, { action: 'cover' });
    // The cover is saved even if the person is ineligible (managers may override); the warning says why.
    return { roster: saved, cover: saved.covers.find((c) => !roster.covers.some((x) => x.id === c.id)), warnings: cand.eligible ? [] : cand.reasons };
  }, TX);
}

export async function removeCoverOp(prisma, user, month, coverId) {
  requireRole(user, STAFF, 'remove backups');
  return prisma.$transaction(async (tx) => {
    const { ws, roster, ctx } = await loadMonth(tx, month);
    requireGenerated(roster, month);
    const c = roster.covers.find((x) => x.id === coverId);
    if (!c) throw notFound('Cover not found');
    const text = `Removed backup ${ctx.empById.get(c.employeeId)?.name} from ${bpLabel(ctx, ctx.bpById.get(c.bpId))} on ${fmtDate(c.date)}`;
    return { roster: await saveEdit(tx, user, month, roster, removeCover(roster, coverId), text, ws, { action: 'cover' }) };
  }, TX);
}

export async function setOverrideOp(prisma, user, month, { employeeId, date, value }) {
  requireRole(user, STAFF, 'edit rosters');
  if (monthOf(date) !== month) throw badRequest(`${date} is not in ${month}`);
  return prisma.$transaction(async (tx) => {
    const { ws, roster, ctx } = await loadMonth(tx, month);
    requireGenerated(roster, month);
    const emp = ctx.empById.get(employeeId);
    if (!emp) throw unprocessable('Unknown employee');
    const label = value === 'WORK' ? 'marked working' : value === 'WO' ? 'given a weekly off' : 'reset to the generated plan';
    return { roster: await saveEdit(tx, user, month, roster, setOverride(roster, employeeId, date, value), `${emp.name} ${label} on ${fmtDate(date)}`, ws, { action: 'override' }) };
  }, TX);
}

export async function setWeeklyOffsOp(prisma, user, month, { employeeId, dates }) {
  requireRole(user, STAFF, 'edit rosters');
  if (dates.some((d) => monthOf(d) !== month)) throw badRequest(`Weekly offs must be in ${month}`);
  return prisma.$transaction(async (tx) => {
    const { ws, roster, ctx } = await loadMonth(tx, month);
    requireGenerated(roster, month);
    const emp = ctx.empById.get(employeeId);
    if (!emp) throw unprocessable('Unknown employee');
    const next = cloneRoster(roster);
    next.weeklyOffs[employeeId] = [...new Set(dates)].sort();
    return { roster: await saveEdit(tx, user, month, roster, next, `${emp.name}'s weekly offs set to ${dates.map((d) => fmtDate(d)).join(', ') || 'none'}`, ws, { action: 'weekly-offs' }) };
  }, TX);
}

export async function moveWeeklyOffOp(prisma, user, month, { employeeId, from, to }) {
  requireRole(user, STAFF, 'edit rosters');
  return prisma.$transaction(async (tx) => {
    const { ws, roster, ctx } = await loadMonth(tx, month);
    requireGenerated(roster, month);
    const emp = ctx.empById.get(employeeId);
    if (!emp) throw unprocessable('Unknown employee');
    if (!(roster.weeklyOffs[employeeId] || []).includes(from)) throw conflict(`${emp.name} has no weekly off on ${fmtDate(from)}`);
    return { roster: await saveEdit(tx, user, month, roster, moveWeeklyOff(roster, employeeId, from, to), `${emp.name}'s weekly off moved from ${fmtDate(from)} to ${fmtDate(to)}`, ws, { action: 'weekly-offs' }) };
  }, TX);
}

export async function acknowledgeOp(prisma, user, month, { key, note }) {
  requireRole(user, STAFF, 'acknowledge issues');
  return prisma.$transaction(async (tx) => {
    const { ws, roster } = await loadMonth(tx, month);
    const r = roster || emptyRoster(month);
    const next = { ...r, acknowledged: { ...r.acknowledged, [key]: { note, at: Date.now() } } };
    return { roster: await saveEdit(tx, user, month, r, next, `Acknowledged an issue: ${note}`, ws, { keepStatus: true, action: 'acknowledge' }) };
  }, TX);
}

export async function unacknowledgeOp(prisma, user, month, key) {
  requireRole(user, STAFF, 'reopen issues');
  return prisma.$transaction(async (tx) => {
    const { ws, roster } = await loadMonth(tx, month);
    requireGenerated(roster, month);
    if (!roster.acknowledged[key]) throw notFound('That issue is not acknowledged');
    const acknowledged = { ...roster.acknowledged };
    delete acknowledged[key];
    return { roster: await saveEdit(tx, user, month, roster, { ...roster, acknowledged }, `Reopened issue ${key}`, ws, { keepStatus: true, action: 'acknowledge' }) };
  }, TX);
}

export async function repairOp(prisma, user, month, dates) {
  requireRole(user, STAFF, 'repair rosters');
  return prisma.$transaction(async (tx) => {
    const { ws, roster, ctx } = await loadMonth(tx, month);
    requireGenerated(roster, month);
    const res = repairRoster(ctx, roster, dates?.length ? dates : monthDates(month));
    const text = `Auto-repair: ${res.added.length} backup covers added, ${res.removed.length} redundant covers removed`;
    const saved = await saveEdit(tx, user, month, roster, res.roster, text, ws, { action: 'repair' });
    return { roster: saved, added: res.added.length, removed: res.removed.length, ...analysisSummary(ws, month, saved) };
  }, TX);
}

/** Ranked backups for a gap, including cross-pod people and the reasons others can't cover. */
export async function candidates(prisma, month, { bpId, date, includeIneligible = true }) {
  const ws = await loadCore(prisma);
  const ctx = buildContext(ws);
  const roster = ws.rosters[month] || emptyRoster(month);
  if (!ctx.bpById.get(bpId)) throw notFound('Brand process not found');
  const list = rankCoverCandidates(ctx, roster, bpId, date).filter((c) => includeIneligible || c.eligible);
  return list.map((c) => ({
    employeeId: c.employee.id, name: c.employee.name, podId: c.employee.podId, role: c.employee.role, eligible: c.eligible, reasons: c.reasons,
    highlights: c.highlights, load: c.load, newLoad: c.newLoad, span: c.span, samePod: c.samePod, sameBrand: c.sameBrand, coversThisMonth: c.covers, score: c.score,
  }));
}

export async function offMoves(prisma, month, { employeeId, date }) {
  const ws = await loadCore(prisma);
  const ctx = buildContext(ws);
  const roster = ws.rosters[month];
  requireGenerated(roster, month);
  return weeklyOffMoves(ctx, roster, employeeId, date).map((m) => ({ date: m.date, preferred: m.preferred, newGaps: m.newGaps.map((g) => ({ bpId: g.bp.id, label: bpLabel(ctx, g.bp), required: g.required, available: g.available })) }));
}

export { newId };
