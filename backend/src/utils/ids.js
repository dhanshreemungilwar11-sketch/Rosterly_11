import crypto from 'node:crypto';

/** Ids in the same style as the frontend's newId(): `${prefix}-${random}`. */
export function newId(prefix) {
  return `${prefix}-${Date.now().toString(36)}${crypto.randomBytes(3).toString('hex')}`;
}
