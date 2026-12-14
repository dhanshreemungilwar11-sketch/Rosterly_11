// Account administration (ADMIN only).
import { userMapper } from '../repositories/mappers.js';
import { hashPassword } from './authService.js';
import { logActivity } from './auditService.js';
import { conflict, notFound, unprocessable } from '../utils/httpError.js';
import { pageMeta, parsePagination } from '../utils/pagination.js';

export async function list(db, query) {
  const p = parsePagination(query, { defaultSize: 50 });
  const where = {
    ...(query.role ? { role: String(query.role) } : {}),
    ...(query.q ? { OR: [{ name: { contains: String(query.q) } }, { email: { contains: String(query.q) } }] } : {}),
  };
  const [total, rows] = await Promise.all([db.user.count({ where }), db.user.findMany({ where, orderBy: { createdAt: 'asc' }, skip: p.skip, take: p.take })]);
  return { data: rows.map(userMapper.toApi), pagination: pageMeta(total, p) };
}

export async function update(db, actor, id, input) {
  const user = await db.user.findUnique({ where: { id } });
  if (!user) throw notFound('User not found');
  if (id === actor.id && (input.role && input.role !== 'ADMIN' || input.active === false)) throw conflict('You cannot demote or deactivate your own account.', undefined, 'SELF_LOCKOUT');
  if (user.role === 'ADMIN' && ((input.role && input.role !== 'ADMIN') || input.active === false)) {
    const admins = await db.user.count({ where: { role: 'ADMIN', active: true } });
    if (admins <= 1) throw conflict('At least one active administrator is required.', undefined, 'LAST_ADMIN');
  }
  const role = input.role ?? user.role;
  const employeeId = input.employeeId === undefined ? user.employeeId : input.employeeId;
  if (role === 'EMPLOYEE' && !employeeId) throw unprocessable('Employee accounts must be linked to an employee record.');
  if (employeeId && employeeId !== user.employeeId) {
    if (!(await db.employee.findUnique({ where: { id: employeeId }, select: { id: true } }))) throw unprocessable(`Employee ${employeeId} does not exist`);
    const taken = await db.user.findUnique({ where: { employeeId } });
    if (taken && taken.id !== id) throw conflict('That employee already has an account', undefined, 'EMPLOYEE_LINKED');
  }
  const data = { name: input.name ?? user.name, role, active: input.active ?? user.active, employeeId };
  // Role, activation or password changes end the user's existing sessions.
  if (input.password) data.passwordHash = await hashPassword(input.password);
  if (input.password || data.role !== user.role || data.active !== user.active) data.tokenVersion = { increment: 1 };
  const updated = await db.user.update({ where: { id }, data });
  await logActivity(db, { type: 'users', text: `Account updated for ${updated.name}`, userId: actor.id, entity: 'users', entityId: id, meta: { role: updated.role, active: updated.active } });
  return userMapper.toApi(updated);
}
