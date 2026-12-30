import { AppError } from '../utils/AppError.js';

// Usage: validate({ body: schema, query: schema, params: schema })
// Controllers read the checked values from req.valid, never from req.body directly.
export function validate(schemas) {
  return (req, res, next) => {
    const valid = {};
    const details = [];
    for (const [part, schema] of Object.entries(schemas)) {
      const result = schema.safeParse(req[part] ?? {});
      if (result.success) valid[part] = result.data;
      // Field names and messages only: values could contain a password.
      else details.push(...result.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })));
    }
    if (details.length > 0) {
      return next(new AppError(400, 'VALIDATION_ERROR', 'Some fields are not valid', { details }));
    }
    req.valid = valid;
    next();
  };
}
