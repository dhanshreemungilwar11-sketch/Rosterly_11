import { unprocessable } from '../utils/httpError.js';

/** Parse with a Zod schema or throw 422 with field-level details. */
export function parse(schema, value, message = 'Invalid request') {
  const res = schema.safeParse(value);
  if (res.success) return res.data;
  const details = res.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
  const first = details[0];
  throw unprocessable(first ? `${message}: ${first.path ? `${first.path} — ` : ''}${first.message}` : message, details);
}
