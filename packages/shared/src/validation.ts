import type { z } from 'zod';
import type { FieldError } from './api.types';

/** Flattens a ZodError into `{ field, message }` pairs (one per issue) for API responses and forms. */
export function toFieldErrors(error: z.ZodError): FieldError[] {
  return error.issues.flatMap((issue): FieldError[] => {
    if (issue.code === 'unrecognized_keys') {
      return issue.keys.map((key) => ({ field: key, message: `Unknown field "${key}"` }));
    }
    const field = issue.path.map(String).join('.') || '_root';
    return [{ field, message: issue.message }];
  });
}
