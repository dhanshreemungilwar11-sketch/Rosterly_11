import { getPrisma } from '../config/database.js';
import { verifyToken } from '../services/authService.js';
import { forbidden, unauthorized } from '../utils/httpError.js';

/** Requires `Authorization: Bearer <token>`; sets req.user and req.tokenPayload. */
export async function authenticate(req, _res, next) {
  const header = req.get('authorization') || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) return next(unauthorized());
  try {
    const { user, payload } = await verifyToken(getPrisma(), token);
    req.user = { id: user.id, email: user.email, name: user.name, role: user.role, employeeId: user.employeeId, preferences: user.preferences };
    req.tokenPayload = payload;
    next();
  } catch (e) {
    next(e);
  }
}

/** Like authenticate, but anonymous requests continue with req.user = null. */
export async function optionalAuth(req, res, next) {
  if (!req.get('authorization')) {
    req.user = null;
    return next();
  }
  return authenticate(req, res, next);
}

export const requireRoles = (...roles) => (req, _res, next) => {
  if (!req.user) return next(unauthorized());
  if (!roles.includes(req.user.role)) return next(forbidden(`This needs one of these roles: ${roles.join(', ').toLowerCase()}`));
  next();
};
