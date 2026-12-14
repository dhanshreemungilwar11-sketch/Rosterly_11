// Central error handling: consistent JSON, correct status codes, no internals leaked in production.
import { Prisma } from '@prisma/client';
import { env } from '../config/env.js';
import { HttpError } from '../utils/httpError.js';

export function notFoundHandler(req, res) {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: `No route for ${req.method} ${req.originalUrl}` } });
}

function fromPrisma(err) {
  if (!(err instanceof Prisma.PrismaClientKnownRequestError)) return null;
  const target = err.meta?.target || err.meta?.constraint || err.meta?.field_name || err.meta?.driverAdapterError?.cause?.constraint;
  const field = Array.isArray(target) ? target.join(', ') : typeof target === 'object' && target ? JSON.stringify(target) : target;
  switch (err.code) {
    case 'P2002':
      return new HttpError(409, 'DUPLICATE', `A record with the same ${field || 'unique value'} already exists`);
    case 'P2003':
      return new HttpError(409, 'REFERENCE_ERROR', `This change refers to a record that does not exist, or the record is still in use${field ? ` (${field})` : ''}`);
    case 'P2025':
      return new HttpError(404, 'NOT_FOUND', 'Record not found');
    case 'P2028':
      return new HttpError(503, 'BUSY', 'The database is busy. Please retry.');
    default:
      return null;
  }
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, _next) {
  let e = err instanceof HttpError ? err : fromPrisma(err);
  if (!e && err?.type === 'entity.parse.failed') e = new HttpError(400, 'BAD_JSON', 'The request body is not valid JSON');
  if (!e && err?.type === 'entity.too.large') e = new HttpError(413, 'TOO_LARGE', 'The request body is too large');
  if (!e && err?.message === 'Not allowed by CORS') e = new HttpError(403, 'CORS', 'This origin is not allowed');
  if (!e) {
    // Unexpected: log everything server-side, return a generic message.
    console.error(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl}`, err);
    e = new HttpError(500, 'INTERNAL', 'Something went wrong on the server');
    if (!env.isProduction) e.details = { message: err?.message, stack: err?.stack?.split('\n').slice(0, 6) };
  }
  const body = { error: { code: e.code, message: e.message } };
  if (e.details !== undefined) body.error.details = e.details;
  res.status(e.status).json(body);
}
