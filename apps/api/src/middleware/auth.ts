import type { RequestHandler } from 'express';
import { prisma } from '@virtuaops/database';
import { unauthorized } from '../http/errors';
import { asyncHandler } from '../http/async';
import { readAccessToken, verifyAccessToken } from '../auth/tokens';

export const requireAuth: RequestHandler = asyncHandler(async (req, _res, next) => {
  const token = readAccessToken(req);
  if (!token) throw unauthorized();

  const { userId } = await verifyAccessToken(token);
  const user = await prisma.user.findFirst({
    where: { id: userId, isActive: true },
    select: { id: true, email: true, name: true },
  });
  if (!user) throw unauthorized('Your account is not active');

  req.auth = { userId: user.id, email: user.email, name: user.name };
  next();
});
