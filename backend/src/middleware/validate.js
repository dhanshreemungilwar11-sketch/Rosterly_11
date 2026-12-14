import { parse } from '../validators/parse.js';
import { month as monthSchema } from '../validators/schemas.js';
import { badRequest } from '../utils/httpError.js';

/** Validates and replaces req.body (or req.query) with the parsed value. */
export const validate = (schema, where = 'body') => (req, _res, next) => {
  try {
    const value = parse(schema, req[where] ?? {}, where === 'body' ? 'Invalid request body' : 'Invalid query');
    if (where === 'query') Object.defineProperty(req, 'validQuery', { value });
    else req[where] = value;
    next();
  } catch (e) {
    next(e);
  }
};

export function currentMonth() {
  return new Date().toISOString().slice(0, 7);
}

/** Month from :month or ?month=, defaulting to the current month. */
export function monthOfRequest(req) {
  const m = req.params.month || req.query.month || currentMonth();
  if (!monthSchema.safeParse(m).success) throw badRequest('month must be YYYY-MM');
  return m;
}
