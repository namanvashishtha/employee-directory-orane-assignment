import { toFieldErrors } from '@ed/shared';
import type { z } from 'zod';
import { ValidationError } from '../errors/app-error';

/**
 * Validates untrusted input (body, query, params) against a shared schema.
 * Returns the parsed, normalised value or throws a 400 with per-field messages.
 */
export function parseOrThrow<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const result = schema.safeParse(input);
  if (!result.success) throw new ValidationError(toFieldErrors(result.error));
  return result.data;
}
