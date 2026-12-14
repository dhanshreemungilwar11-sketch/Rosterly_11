import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { userMapper } from '../repositories/mappers.js';
import { conflict, forbidden, unauthorized, unprocessable, tooMany } from '../utils/httpError.js';
import { logActivity } from './auditService.js';

// A fixed hash to compare against when the email is unknown, so response time doesn't
// reveal which emails have accounts.
const DUMMY_HASH = bcrypt.hashSync('rosterly-timing-equaliser', 10);

export const hashPassword = (pw) => bcrypt.hash(pw, env.bcryptRounds);

export function issueToken(user) {
  const jti = crypto.randomUUID();
  const token = jwt.sign({ sub: user.id, role: user.role, tv: user.tokenVersion, jti }, env.jwtSecret, { expiresIn: env.jwtExpiresIn, algorithm: 'HS256' });
  const { exp } = jwt.decode(token);
  return { token, expiresAt: exp * 1000 };
}

/** Verify a bearer token and return the active user it belongs to. */
export async function verifyToken(db, token) {
  let payload;
  try {
    payload = jwt.verify(token, env.jwtSecret, { algorithms: ['HS256'] });
  } catch (e) {
    throw unauthorized(e.name === 'TokenExpiredError' ? 'Your session has expired. Sign in again.' : 'Invalid token');
  }
  const [user, revoked] = await Promise.all([
    db.user.findUnique({ where: { id: payload.sub } }),
    db.revokedToken.findUnique({ where: { jti: payload.jti || '' }, select: { jti: true } }),
  ]);
  if (!user || !user.active) throw unauthorized('This account is not active');
  if (revoked || user.tokenVersion !== payload.tv) throw unauthorized('This session has ended. Sign in again.');
  return { user, payload };
}

// ------------------------------------------------------------------ login throttling (in memory, per process)

const attempts = new Map();
function throttleKey(email, ip) {
  return `${String(email).toLowerCase()}|${ip}`;
}
function checkThrottle(key) {
  const now = Date.now();
  const rec = attempts.get(key);
  if (rec && rec.until > now && rec.count >= env.loginMaxAttempts) {
    throw tooMany(`Too many failed sign-in attempts. Try again in ${Math.ceil((rec.until - now) / 60000)} minute(s).`);
  }
}
function recordFailure(key) {
  const now = Date.now();
  const rec = attempts.get(key);
  if (!rec || rec.until < now) attempts.set(key, { count: 1, until: now + env.loginWindowMinutes * 60000 });
  else rec.count++;
  if (attempts.size > 10000) for (const [k, v] of attempts) if (v.until < now) attempts.delete(k);
}
export function resetThrottle() {
  attempts.clear();
}

export async function login(db, { email, password }, ip = '') {
  const key = throttleKey(email, ip);
  checkThrottle(key);
  const user = await db.user.findUnique({ where: { email: email.toLowerCase() } });
  const ok = await bcrypt.compare(password, user?.passwordHash || DUMMY_HASH);
  if (!user || !ok) {
    recordFailure(key);
    throw unauthorized('Incorrect email or password');
  }
  if (!user.active) throw forbidden('This account has been deactivated');
  attempts.delete(key);
  await db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  return { ...issueToken(user), user: userMapper.toApi(user) };
}

/**
 * Registration.
 *   - An ADMIN (authenticated) can create any role.
 *   - Self-registration (if ALLOW_SELF_REGISTRATION) creates an EMPLOYEE account and only for
 *     an email that belongs to an existing active employee record, which it is linked to.
 */
export async function register(db, input, actor) {
  const email = input.email.toLowerCase();
  if (await db.user.findUnique({ where: { email } })) throw conflict('An account with this email already exists', undefined, 'EMAIL_TAKEN');
  let role = 'EMPLOYEE';
  let employeeId = null;
  if (actor?.role === 'ADMIN') {
    role = input.role || 'EMPLOYEE';
    employeeId = input.employeeId || null;
    if (role === 'EMPLOYEE' && !employeeId) {
      const emp = await db.employee.findUnique({ where: { email }, select: { id: true } });
      employeeId = emp?.id ?? null;
    }
    if (role === 'EMPLOYEE' && !employeeId) throw unprocessable('Employee accounts must be linked to an employee record (employeeId).');
  } else {
    if (!env.allowSelfRegistration) throw forbidden('Self-registration is disabled. Ask an administrator for an account.');
    if (input.role && input.role !== 'EMPLOYEE') throw forbidden('Only an administrator can create admin or manager accounts.');
    const emp = await db.employee.findUnique({ where: { email }, select: { id: true, status: true } });
    if (!emp || emp.status !== 'active') throw forbidden('Use the work email on your employee record to register.');
    employeeId = emp.id;
  }
  if (employeeId) {
    if (!(await db.employee.findUnique({ where: { id: employeeId }, select: { id: true } }))) throw unprocessable(`Employee ${employeeId} does not exist`);
    if (await db.user.findUnique({ where: { employeeId } })) throw conflict('That employee already has an account', undefined, 'EMPLOYEE_LINKED');
  }
  const user = await db.user.create({ data: { email, name: input.name, passwordHash: await hashPassword(input.password), role, employeeId } });
  await logActivity(db, { type: 'users', text: `Account created for ${user.name} (${role.toLowerCase()})`, userId: actor?.id ?? user.id, entity: 'users', entityId: user.id });
  return userMapper.toApi(user);
}

export async function logout(db, user, payload) {
  if (!payload?.jti) return;
  await db.revokedToken.upsert({ where: { jti: payload.jti }, create: { jti: payload.jti, userId: user.id, expiresAt: new Date(payload.exp * 1000) }, update: {} });
  // Housekeeping: drop revocations whose tokens have expired anyway.
  await db.revokedToken.deleteMany({ where: { expiresAt: { lt: new Date() } } });
}

export async function changePassword(db, user, { currentPassword, newPassword }) {
  const row = await db.user.findUnique({ where: { id: user.id } });
  if (!(await bcrypt.compare(currentPassword, row.passwordHash))) throw unauthorized('Current password is incorrect');
  if (currentPassword === newPassword) throw unprocessable('Choose a password you have not just used');
  const updated = await db.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(newPassword), tokenVersion: { increment: 1 } } });
  await logActivity(db, { type: 'users', text: `${user.name} changed their password`, userId: user.id, entity: 'users', entityId: user.id });
  // Every earlier token is now invalid; hand back a fresh one for this session.
  return { ...issueToken(updated), user: userMapper.toApi(updated) };
}
