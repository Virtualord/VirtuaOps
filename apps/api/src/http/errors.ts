import { ERROR_CODES, type ErrorCode } from '@virtuaops/shared';

export class AppError extends Error {
  readonly status: number;
  readonly code: ErrorCode;
  readonly details: unknown;

  constructor(status: number, code: ErrorCode, message: string, details?: unknown) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const badRequest = (message: string, details?: unknown) =>
  new AppError(400, ERROR_CODES.VALIDATION_ERROR, message, details);

export const unauthorized = (
  message = 'Sign in to continue',
  code: ErrorCode = ERROR_CODES.UNAUTHORIZED,
) => new AppError(401, code, message);

export const forbidden = (message = 'You do not have permission to do that') =>
  new AppError(403, ERROR_CODES.FORBIDDEN, message);

export const notFound = (entity = 'Resource') =>
  new AppError(404, ERROR_CODES.NOT_FOUND, `${entity} not found`);

export const conflict = (
  message: string,
  code: ErrorCode = ERROR_CODES.CONFLICT,
  details?: unknown,
) => new AppError(409, code, message, details);

export const unprocessable = (message: string, details?: unknown) =>
  new AppError(422, ERROR_CODES.VALIDATION_ERROR, message, details);
