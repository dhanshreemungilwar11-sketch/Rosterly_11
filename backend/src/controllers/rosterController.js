import { getPrisma } from '../config/database.js';
import * as rosters from '../services/rosterService.js';
import { listRevisions, findRoster } from '../repositories/rosterRepository.js';
import { loadCore } from '../repositories/workspaceRepository.js';
import { analyze, blockingConflicts, serializeCoverage, emptyRoster, monthLabel } from '../engine/index.js';
import { monthOfRequest } from '../middleware/validate.js';
import { badRequest } from '../utils/httpError.js';
import { paginate } from '../utils/pagination.js';
import { isoDate, id as idSchema } from '../validators/schemas.js';

export async function list(req, res) {
  const ws = await loadCore(getPrisma());
  res.json(Object.values(ws.rosters).map((r) => {
    const { analysis } = analyze(ws, r.month, r);
    return { month: r.month, label: monthLabel(r.month), status: r.status, version: r.version, generatedAt: r.generatedAt, validatedAt: r.validatedAt, publishedAt: r.publishedAt, changesSincePublish: r.changesSincePublish, covers: r.covers.length, coverage: analysis.coverage.rate, summary: analysis.summary };
  }));
}

export async function get(req, res) {
  const month = monthOfRequest(req);
  res.json((await findRoster(getPrisma(), month)) || emptyRoster(month));
}

/** Conflicts and coverage for a month, filterable: ?severity=critical,high&type=GAP&date=&kind=&includeAcknowledged= */
export async function analysis(req, res) {
  const month = monthOfRequest(req);
  const ws = await loadCore(getPrisma());
  const { ctx, analysis: a } = analyze(ws, month);
  const sev = req.query.severity ? String(req.query.severity).split(',') : null;
  const types = req.query.type ? String(req.query.type).split(',') : null;
  const conflicts = a.conflicts.filter((c) =>
    (!sev || sev.includes(c.severity)) && (!types || types.includes(c.type)) && (!req.query.kind || c.kind === req.query.kind) &&
    (!req.query.date || c.date === req.query.date) && (!req.query.brandId || c.brandId === req.query.brandId) &&
    (!req.query.employeeId || c.employeeIds?.includes(req.query.employeeId)) && (req.query.includeAcknowledged !== 'false' || !c.acknowledged));
  const page = paginate(conflicts, req.query, { defaultSize: 100, maxSize: 1000 });
  res.json({
    month,
    rosterStatus: a.roster.status,
    summary: a.summary,
    blocking: blockingConflicts(a).length,
    coverage: serializeCoverage(ctx, a.coverage),
    conflicts: page.data,
    pagination: page.pagination,
  });
}

/** Coverage gaps only (GAP + UNSTAFFED), with the explanation the engine wrote. */
export async function gaps(req, res) {
  const month = monthOfRequest(req);
  const ws = await loadCore(getPrisma());
  const { analysis: a } = analyze(ws, month);
  const list = a.conflicts.filter((c) => c.type === 'GAP' || c.type === 'UNSTAFFED');
  res.json({ month, total: list.length, critical: list.filter((c) => c.severity === 'critical').length, understaffed: list.filter((c) => c.severity === 'high').length, gaps: list });
}

export async function revisions(req, res) {
  res.json(await listRevisions(getPrisma(), monthOfRequest(req)));
}

export const generate = async (req, res) => res.json(await rosters.generate(getPrisma(), req.user, monthOfRequest(req)));
export const validate = async (req, res) => res.json(await rosters.validate(getPrisma(), req.user, monthOfRequest(req)));
export const publish = async (req, res) => res.json(await rosters.publish(getPrisma(), req.user, monthOfRequest(req)));
export const repair = async (req, res) => res.json(await rosters.repairOp(getPrisma(), req.user, monthOfRequest(req), req.body.dates));
export const addCover = async (req, res) => res.status(201).json(await rosters.addCoverOp(getPrisma(), req.user, monthOfRequest(req), req.body));
export const removeCover = async (req, res) => res.json(await rosters.removeCoverOp(getPrisma(), req.user, monthOfRequest(req), req.params.coverId));
export const setOverride = async (req, res) => res.json(await rosters.setOverrideOp(getPrisma(), req.user, monthOfRequest(req), req.body));
export const setWeeklyOffs = async (req, res) => res.json(await rosters.setWeeklyOffsOp(getPrisma(), req.user, monthOfRequest(req), req.body));
export const moveWeeklyOff = async (req, res) => res.json(await rosters.moveWeeklyOffOp(getPrisma(), req.user, monthOfRequest(req), req.body));
export const acknowledge = async (req, res) => res.status(201).json(await rosters.acknowledgeOp(getPrisma(), req.user, monthOfRequest(req), req.body));
export const unacknowledge = async (req, res) => res.json(await rosters.unacknowledgeOp(getPrisma(), req.user, monthOfRequest(req), req.params.key));

/** Ranked backup candidates for a gap: ?bpId=&date=&eligibleOnly=true */
export async function candidates(req, res) {
  const month = monthOfRequest(req);
  const bpId = idSchema.safeParse(req.query.bpId);
  const date = isoDate.safeParse(req.query.date);
  if (!bpId.success || !date.success) throw badRequest('bpId and date (YYYY-MM-DD) are required');
  const list = await rosters.candidates(getPrisma(), month, { bpId: bpId.data, date: date.data, includeIneligible: req.query.eligibleOnly !== 'true' });
  res.json({ bpId: bpId.data, date: date.data, inPod: list.filter((c) => c.eligible && c.samePod), crossPod: list.filter((c) => c.eligible && !c.samePod), ineligible: list.filter((c) => !c.eligible) });
}

export async function weeklyOffMoves(req, res) {
  const month = monthOfRequest(req);
  const employeeId = idSchema.safeParse(req.query.employeeId);
  const date = isoDate.safeParse(req.query.date);
  if (!employeeId.success || !date.success) throw badRequest('employeeId and date are required');
  res.json(await rosters.offMoves(getPrisma(), month, { employeeId: employeeId.data, date: date.data }));
}
