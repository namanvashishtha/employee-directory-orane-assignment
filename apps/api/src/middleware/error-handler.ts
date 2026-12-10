import { ErrorCode, toFieldErrors } from '@ed/shared';
import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ZodError } from 'zod';
import {
  AppError,
  MalformedRequestError,
  MethodNotAllowedError,
  NotFoundError,
  ValidationError,
} from '../errors/app-error';
import { mapPrismaError } from '../errors/prisma-error-mapper';
import { toProblemDetails } from '../errors/problem-details';

/** Catch-all for unknown routes; reported in the same Problem Details format. */
export const notFoundHandler: RequestHandler = (req) => {
  throw new NotFoundError(`No route matches ${req.method} ${req.path}.`);
};

/** Mounted after a route's handlers: any other method gets 405 with an `Allow` header. */
export const methodNotAllowed =
  (...allowed: string[]): RequestHandler =>
  (req, res) => {
    res.setHeader('Allow', allowed.join(', '));
    throw new MethodNotAllowedError(
      `${req.method} is not supported here. Allowed: ${allowed.join(', ')}.`,
    );
  };

/**
 * Single place where errors become HTTP responses. Express 5 forwards rejected
 * promises from async handlers here automatically.
 */
export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  // A streamed response (CSV export) failed after it started: the status line is gone, so
  // drop the connection. The client sees an incomplete download, never a silently short file.
  if (res.headersSent) {
    req.log.error({ err }, 'Error after the response started');
    res.destroy();
    return;
  }

  const error = normalise(err);

  // 4xx outcomes are already in the request log; only unexpected failures need the stack.
  if (error.status >= 500) req.log.error({ err }, 'Unhandled error');

  res
    .status(error.status)
    .type('application/problem+json')
    .json(
      toProblemDetails(error, {
        instance: req.originalUrl,
        requestId: typeof req.id === 'string' ? req.id : undefined,
      }),
    );
};

function normalise(err: unknown): AppError {
  if (err instanceof AppError) return err;

  const mapped = mapPrismaError(err);
  if (mapped) return mapped;

  if (err instanceof ZodError) return new ValidationError(toFieldErrors(err));

  // Errors raised by express.json() (body-parser) carry a `type`.
  const type = (err as { type?: unknown } | null)?.type;
  if (type === 'entity.parse.failed') {
    return new MalformedRequestError('Request body is not valid JSON.');
  }
  if (type === 'entity.too.large') {
    return new AppError(413, ErrorCode.PAYLOAD_TOO_LARGE, 'Request body is too large.');
  }

  return new AppError(
    500,
    ErrorCode.INTERNAL_ERROR,
    'An unexpected error occurred. Please try again.',
  );
}
