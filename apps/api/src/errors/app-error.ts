import { ErrorCode, type FieldError } from '@ed/shared';

/**
 * An error the API knows how to describe to clients. Anything thrown that is
 * not an AppError (after mapping) becomes a generic 500 with no internals leaked.
 */
export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode,
    message: string,
    readonly errors?: FieldError[],
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class ValidationError extends AppError {
  constructor(errors: FieldError[], message = 'One or more fields are invalid.') {
    super(400, ErrorCode.VALIDATION_FAILED, message, errors);
  }
}

export class MalformedRequestError extends AppError {
  constructor(message: string) {
    super(400, ErrorCode.MALFORMED_REQUEST, message);
  }
}

export class NotFoundError extends AppError {
  constructor(message: string) {
    super(404, ErrorCode.NOT_FOUND, message);
  }
}

export class MethodNotAllowedError extends AppError {
  constructor(message: string) {
    super(405, ErrorCode.METHOD_NOT_ALLOWED, message);
  }
}

export class DuplicateValueError extends AppError {
  constructor(errors: FieldError[]) {
    super(
      409,
      ErrorCode.DUPLICATE_VALUE,
      'A record with the same unique value already exists.',
      errors,
    );
  }
}

export class RateLimitedError extends AppError {
  constructor() {
    super(429, ErrorCode.RATE_LIMITED, 'Too many requests. Please wait a moment and try again.');
  }
}

export class StaleVersionError extends AppError {
  constructor() {
    super(
      409,
      ErrorCode.STALE_VERSION,
      'This employee was changed by someone else after you opened it. Reload to get the latest version and try again.',
    );
  }
}
