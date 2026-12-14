import { getPrisma } from '../config/database.js';
import * as auth from '../services/authService.js';
import * as users from '../services/userService.js';
import { userMapper } from '../repositories/mappers.js';
import { userSettings } from '../repositories/settingsRepository.js';
import { notFound } from '../utils/httpError.js';

export async function register(req, res) {
  const user = await auth.register(getPrisma(), req.body, req.user);
  // Self-registration signs the new user in; an admin creating an account does not switch sessions.
  if (!req.user) {
    const session = await auth.login(getPrisma(), { email: req.body.email, password: req.body.password }, req.ip);
    return res.status(201).json(session);
  }
  res.status(201).json({ user });
}

export async function login(req, res) {
  res.json(await auth.login(getPrisma(), req.body, req.ip));
}

export async function me(req, res) {
  const u = await getPrisma().user.findUnique({ where: { id: req.user.id }, include: { employee: { select: { id: true, name: true, podId: true, code: true } } } });
  res.json({ user: { ...userMapper.toApi(u), employee: u.employee }, settings: userSettings(u) });
}

export async function logout(req, res) {
  await auth.logout(getPrisma(), req.user, req.tokenPayload);
  res.status(204).end();
}

export async function changePassword(req, res) {
  res.json(await auth.changePassword(getPrisma(), req.user, req.body));
}

// ------------------------------------------------------------------ users (admin)

export async function listUsers(req, res) {
  res.json(await users.list(getPrisma(), req.query));
}

export async function getUser(req, res) {
  const u = await getPrisma().user.findUnique({ where: { id: req.params.id } });
  if (!u) throw notFound('User not found');
  res.json(userMapper.toApi(u));
}

export async function updateUser(req, res) {
  res.json(await users.update(getPrisma(), req.user, req.params.id, req.body));
}

export async function deactivateUser(req, res) {
  await users.update(getPrisma(), req.user, req.params.id, { active: false });
  res.status(204).end();
}
