// Typed HTTP errors. The error middleware turns these into `{ error: { code, message, details } }`.
export class HttpError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const badRequest = (message, details) => new HttpError(400, 'BAD_REQUEST', message, details);
export const unauthorized = (message = 'Authentication required') => new HttpError(401, 'UNAUTHORIZED', message);
export const forbidden = (message = 'You do not have permission to do this') => new HttpError(403, 'FORBIDDEN', message);
export const notFound = (message = 'Not found') => new HttpError(404, 'NOT_FOUND', message);
export const conflict = (message, details, code = 'CONFLICT') => new HttpError(409, code, message, details);
export const unprocessable = (message, details) => new HttpError(422, 'VALIDATION_FAILED', message, details);
export const tooMany = (message) => new HttpError(429, 'TOO_MANY_REQUESTS', message);
