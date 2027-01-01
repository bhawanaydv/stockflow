// The one error type that pages deal with. `fields` maps an input name to its message.
export class ApiError extends Error {
  constructor(code, message, { fields = {}, retryAfter = 0 } = {}) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.fields = fields;
    this.retryAfter = retryAfter; // seconds
  }
}

// These codes belong to one input. The message continues its label: "Email is already registered".
const FIELD_CODES = {
  EMAIL_TAKEN: { email: 'is already registered' },
  WRONG_PASSWORD: { currentPassword: 'is not correct' },
  SAME_PASSWORD: { newPassword: 'must be different from the current one' },
  CATEGORY_TAKEN: { name: 'is already used by another category' },
  WAREHOUSE_TAKEN: { code: 'is already used by another warehouse' },
  INVALID_WAREHOUSE: { warehouseId: 'must be an active warehouse' },
  INVALID_CATEGORY: { categoryId: 'must be an active category' },
  // The first variant is part of the product form, where its inputs start with "variant.".
  SKU_TAKEN: { sku: 'is already in use', 'variant.sku': 'is already in use' },
};

export function toApiError(err) {
  if (err instanceof ApiError) return err;

  const { response } = err;
  if (!response) {
    const timedOut = err.code === 'ECONNABORTED' || err.code === 'ETIMEDOUT';
    return timedOut
      ? new ApiError('TIMEOUT', 'The server took too long to answer. Your request may still have worked.')
      : new ApiError('NETWORK', 'Could not reach the server. Check your connection and try again.');
  }

  const error = response.data?.error;
  if (!error?.code) {
    // Not from our API, for example a proxy error page.
    return new ApiError('UNKNOWN', 'Something went wrong. Please try again.');
  }
  const fields = { ...FIELD_CODES[error.code] };
  for (const { field, message } of error.details ?? []) fields[field] ??= message;
  return new ApiError(error.code, error.message, {
    fields,
    retryAfter: Number(response.headers?.['retry-after']) || 0,
  });
}
