// An expected error whose message is safe to show to the client.
export class AppError extends Error {
  constructor(statusCode, code, message, { details, retryAfter } = {}) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.retryAfter = retryAfter; // seconds
  }
}
