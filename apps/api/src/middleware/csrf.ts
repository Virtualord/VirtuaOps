import { timingSafeEqual } from 'node:crypto';
import type { RequestHandler } from 'express';
import { ERROR_CODES } from '@virtuaops/shared';
import { AppError } from '../http/errors';
import { CSRF_COOKIE, CSRF_HEADER } from '../auth/tokens';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Double-submit CSRF protection. The cookie is readable by the app while the
 * request header must match it exactly on every mutation.
 */
export const csrfProtection: RequestHandler = (req, _res, next) => {
  if (SAFE_METHODS.has(req.method)) {
    next();
    return;
  }

  const cookieToken = req.cookies?.[CSRF_COOKIE];
  const headerToken = req.get(CSRF_HEADER);

  if (
    typeof cookieToken !== 'string' ||
    typeof headerToken !== 'string' ||
    cookieToken.length < 16 ||
    headerToken.length !== cookieToken.length
  ) {
    next(new AppError(403, ERROR_CODES.CSRF_INVALID, 'Refresh the page and try again'));
    return;
  }

  const valid = timingSafeEqual(Buffer.from(cookieToken), Buffer.from(headerToken));
  if (!valid) {
    next(new AppError(403, ERROR_CODES.CSRF_INVALID, 'Refresh the page and try again'));
    return;
  }

  next();
};
