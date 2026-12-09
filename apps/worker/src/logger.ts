import pino from 'pino';
import { env, isProduction } from './config';

export const logger = pino({
  level: env.LOG_LEVEL,
  base: { service: 'virtuaops-worker', environment: env.NODE_ENV },
  redact: {
    paths: [
      'password',
      'passwordHash',
      'token',
      'apiKey',
      'NVIDIA_API_KEY',
      '*.password',
      '*.token',
      '*.apiKey',
    ],
    censor: '[redacted]',
  },
  timestamp: pino.stdTimeFunctions.isoTime,
  ...(isProduction ? {} : { transport: undefined }),
});
