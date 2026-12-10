import { actorSchema, ANONYMOUS_ACTOR } from '@ed/shared';
import type { Request } from 'express';
import { ValidationError } from '../errors/app-error';

/** Who is making a change and in which request: recorded with every audit event. */
export interface RequestContext {
  actor: string;
  requestId: string | null;
}

/**
 * Builds the audit context for a request.
 *
 * There is no sign-in yet, so the caller names itself in the `X-Actor` header (an internal
 * tool for one trusted role; see the README). Once SSO exists, `actor` becomes the
 * authenticated user's id and the header is ignored. Nothing else changes.
 */
export function requestContext(req: Request): RequestContext {
  const header = req.get('x-actor');
  let actor = ANONYMOUS_ACTOR;
  if (header !== undefined) {
    const parsed = actorSchema.safeParse(header);
    if (!parsed.success) {
      throw new ValidationError([
        { field: 'X-Actor', message: parsed.error.issues[0]?.message ?? 'X-Actor is not valid' },
      ]);
    }
    actor = parsed.data;
  }
  return { actor, requestId: typeof req.id === 'string' ? req.id : null };
}
