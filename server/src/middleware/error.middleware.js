import { AppError } from '../utils/AppError.js';
import { isDatabaseUnavailable, logError } from '../utils/safeError.js';

// Requests that Express or express.json() could not read, by the status they report.
const UNREADABLE_REQUEST = {
  400: ['BAD_REQUEST', 'Request could not be read'],
  413: ['BODY_TOO_LARGE', 'Request body is too large'],
  415: ['UNSUPPORTED_MEDIA_TYPE', 'Request body encoding is not supported'],
};

function toAppError(err) {
  if (err instanceof AppError) return err;
  // express.json() reports malformed JSON with this type.
  if (err?.type === 'entity.parse.failed') {
    return new AppError(400, 'INVALID_JSON', 'Request body is not valid JSON');
  }
  if (UNREADABLE_REQUEST[err?.status]) {
    return new AppError(err.status, ...UNREADABLE_REQUEST[err.status]);
  }
  // Anything else is our problem: log it, but do not leak details to the client.
  logError('Request failed', err);
  if (isDatabaseUnavailable(err)) {
    return new AppError(503, 'SERVICE_UNAVAILABLE', 'Please try again in a moment');
  }
  return new AppError(500, 'INTERNAL_ERROR', 'Something went wrong');
}

export function notFoundHandler(req, res, next) {
  next(new AppError(404, 'NOT_FOUND', `Route not found: ${req.method} ${req.path}`));
}

// Express recognises error middleware by its four parameters, so keep `next`.
export function errorHandler(err, req, res, next) {
  if (res.headersSent) {
    // Too late for an error response. Express's own handler would log the full error message.
    logError('Response interrupted', err);
    return res.destroy();
  }

  const { statusCode, code, message, details, retryAfter } = toAppError(err);
  if (retryAfter) res.set('Retry-After', String(retryAfter));
  res.status(statusCode).json({ success: false, error: { code, message, details } });
}
