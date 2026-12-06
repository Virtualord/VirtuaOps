import type { RequestHandler } from 'express';
import type { ZodType } from 'zod';
import { unprocessable } from './errors';

export interface ValidationSchemas {
  body?: ZodType;
  query?: ZodType;
  params?: ZodType;
}

export function validate(schemas: ValidationSchemas): RequestHandler {
  return (req, _res, next) => {
    try {
      const body = schemas.body ? schemas.body.parse(req.body ?? {}) : undefined;
      const query = schemas.query ? schemas.query.parse(req.query) : undefined;
      const params = schemas.params ? schemas.params.parse(req.params) : undefined;
      req.validated = { body, query, params };
      next();
    } catch (error) {
      const issues =
        error && typeof error === 'object' && 'issues' in error
          ? (error as { issues: unknown }).issues
          : undefined;
      next(unprocessable('The request contains invalid data', issues));
    }
  };
}

export function getValidated<T>(req: Express.Request, key: 'body' | 'query' | 'params'): T {
  return req.validated[key] as T;
}
