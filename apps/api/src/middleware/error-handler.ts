import type { ErrorRequestHandler, RequestHandler } from 'express';
import multer from 'multer';
import { Prisma } from '@virtuaops/database';
import { ZodError } from 'zod';
import { ERROR_CODES } from '@virtuaops/shared';
import { AppError } from '../http/errors';
import { isTest } from '../config';
import { logger } from '../logger';

export const notFoundHandler: RequestHandler = (req, res) => {
  res.status(404).json({
    error: {
      code: ERROR_CODES.NOT_FOUND,
      message: `No route matches ${req.method} ${req.originalUrl}`,
      requestId: String(req.id ?? 'unknown'),
    },
  });
};

function prismaError(error: Prisma.PrismaClientKnownRequestError): AppError | null {
  if (error.code === 'P2002') {
    return new AppError(409, ERROR_CODES.CONFLICT, 'That value is already in use');
  }
  if (error.code === 'P2025') {
    return new AppError(404, ERROR_CODES.NOT_FOUND, 'Resource not found');
  }
  if (error.code === 'P2003') {
    return new AppError(409, ERROR_CODES.CONFLICT, 'A related record prevents this change');
  }
  return null;
}

export const errorHandler: ErrorRequestHandler = (error, req, res, _next) => {
  const requestId = String(req.id ?? 'unknown');

  let normalized: AppError;

  if (error instanceof AppError) {
    normalized = error;
  } else if (error instanceof ZodError) {
    normalized = new AppError(
      422,
      ERROR_CODES.VALIDATION_ERROR,
      'The request contains invalid data',
      error.issues,
    );
  } else if (error instanceof multer.MulterError) {
    normalized = new AppError(
      422,
      ERROR_CODES.VALIDATION_ERROR,
      error.code === 'LIMIT_FILE_SIZE'
        ? 'The file is larger than the 10 MB limit'
        : 'The file could not be uploaded',
    );
  } else if (error instanceof SyntaxError && 'body' in error) {
    normalized = new AppError(400, ERROR_CODES.VALIDATION_ERROR, 'Request body is not valid JSON');
  } else if (error instanceof Prisma.PrismaClientKnownRequestError) {
    normalized =
      prismaError(error) ??
      new AppError(500, ERROR_CODES.INTERNAL_ERROR, 'The database request failed');
  } else {
    console.error(error);
    normalized = new AppError(500, ERROR_CODES.INTERNAL_ERROR, 'Something went wrong on our side');
  }

  if (normalized.status >= 500) {
    (isTest ? logger : req.log).error({ err: error, requestId }, 'request failed');
  }

  if (res.headersSent) {
    return;
  }

  res.status(normalized.status).json({
    error: {
      code: normalized.code,
      message: normalized.message,
      ...(normalized.details !== undefined ? { details: normalized.details } : {}),
      requestId,
    },
  });
};
