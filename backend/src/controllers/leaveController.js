import { getPrisma } from '../config/database.js';
import * as leaves from '../services/leaveService.js';
import { getItem, isStaff } from '../services/collectionService.js';
import { forbidden, notFound } from '../utils/httpError.js';

export const list = async (req, res) => res.json(await leaves.list(getPrisma(), req.user, req.query));
export const pending = async (req, res) => res.json(await leaves.list(getPrisma(), req.user, { ...req.query, status: 'pending' }));
export const submit = async (req, res) => res.status(201).json(await leaves.submit(getPrisma(), req.user, req.body));
export const approve = async (req, res) => res.json(await leaves.decide(getPrisma(), req.user, req.params.id, 'approved', req.body));
export const reject = async (req, res) => res.json(await leaves.decide(getPrisma(), req.user, req.params.id, 'rejected', { note: req.body.note }));
export const cancel = async (req, res) => res.json(await leaves.cancel(getPrisma(), req.user, req.params.id, req.body || {}));
export const impact = async (req, res) => res.json(await leaves.impact(getPrisma(), req.params.id));
export const stats = async (req, res) => res.json(await leaves.stats(getPrisma(), req.query.month));

export async function get(req, res) {
  const leave = await getItem(getPrisma(), 'leaves', req.params.id);
  if (!leave) throw notFound('Leave request not found');
  if (!isStaff(req.user) && leave.employeeId !== req.user.employeeId) throw forbidden();
  res.json(leave);
}
