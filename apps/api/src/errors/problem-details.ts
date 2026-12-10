import type { ProblemDetails } from '@ed/shared';
import type { AppError } from './app-error';

const TITLES: Record<number, string> = {
  400: 'Bad Request',
  404: 'Not Found',
  405: 'Method Not Allowed',
  409: 'Conflict',
  413: 'Payload Too Large',
  429: 'Too Many Requests',
  500: 'Internal Server Error',
};

/** Builds an RFC 9457 Problem Details body for an AppError. */
export function toProblemDetails(
  error: AppError,
  context: { instance: string; requestId?: string },
): ProblemDetails {
  return {
    type: `https://employee-directory.local/problems/${error.code.toLowerCase().replaceAll('_', '-')}`,
    title: TITLES[error.status] ?? 'Error',
    status: error.status,
    detail: error.message,
    code: error.code,
    instance: context.instance,
    ...(context.requestId ? { requestId: context.requestId } : {}),
    ...(error.errors?.length ? { errors: error.errors } : {}),
  };
}
