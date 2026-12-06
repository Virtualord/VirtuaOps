import { randomUUID } from 'node:crypto';
import type { Request, Response } from 'express';
import type { AuthUser, OrganizationSummary } from '@virtuaops/shared';
import { ERROR_CODES } from '@virtuaops/shared';
import { prisma } from '@virtuaops/database';
import { env } from '../config';
import { unauthorized } from '../http/errors';
import {
  generateOpaqueToken,
  hashToken,
  setSessionCookies,
  signAccessToken,
  verifyAccessToken,
} from './tokens';

export interface SessionPayload {
  user: AuthUser;
  organizations: OrganizationSummary[];
}

interface SessionMeta {
  ipAddress?: string | undefined;
  userAgent?: string | undefined;
}

async function loadSession(userId: string): Promise<SessionPayload> {
  const user = await prisma.user.findFirst({
    where: { id: userId, isActive: true },
    select: {
      id: true,
      name: true,
      email: true,
      avatarUrl: true,
      title: true,
      memberships: {
        where: { status: 'ACTIVE', organization: { deletedAt: null } },
        select: {
          role: true,
          organization: {
            select: {
              id: true,
              name: true,
              slug: true,
              _count: { select: { memberships: { where: { status: 'ACTIVE' } } } },
            },
          },
        },
        orderBy: { createdAt: 'asc' },
      },
    },
  });

  if (!user) throw unauthorized('Your account is not active');

  return {
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      avatarUrl: user.avatarUrl,
      title: user.title,
    },
    organizations: user.memberships.map((membership) => ({
      id: membership.organization.id,
      name: membership.organization.name,
      slug: membership.organization.slug,
      role: membership.role,
      memberCount: membership.organization._count.memberships,
    })),
  };
}

async function createRefreshToken(
  userId: string,
  meta: SessionMeta,
  familyId: string = randomUUID(),
): Promise<{ rawToken: string; tokenId: string }> {
  const rawToken = generateOpaqueToken(32);
  const token = await prisma.refreshToken.create({
    data: {
      userId,
      familyId,
      tokenHash: hashToken(rawToken),
      expiresAt: new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1_000),
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent?.slice(0, 300),
    },
    select: { id: true },
  });
  return { rawToken, tokenId: token.id };
}

export async function startSession(
  res: Response,
  userId: string,
  meta: SessionMeta,
): Promise<SessionPayload> {
  const session = await loadSession(userId);
  const [{ rawToken }, accessToken] = await Promise.all([
    createRefreshToken(userId, meta),
    signAccessToken(userId),
  ]);
  await setSessionCookies(res, accessToken, rawToken);
  return session;
}

export async function rotateSession(
  req: Request,
  res: Response,
  rawRefreshToken: string,
): Promise<SessionPayload> {
  const tokenHash = hashToken(rawRefreshToken);
  const existing = await prisma.refreshToken.findUnique({
    where: { tokenHash },
    select: {
      id: true,
      userId: true,
      familyId: true,
      revokedAt: true,
      expiresAt: true,
    },
  });

  if (!existing) {
    throw unauthorized('Your session is no longer valid', ERROR_CODES.SESSION_EXPIRED);
  }

  if (existing.revokedAt) {
    await revokeFamily(existing.familyId, 'reuse_detected');
    throw unauthorized(
      'This session was already rotated. Sign in again.',
      ERROR_CODES.TOKEN_REUSED,
    );
  }

  if (existing.expiresAt.getTime() <= Date.now()) {
    throw unauthorized('Your session has expired', ERROR_CODES.SESSION_EXPIRED);
  }

  const session = await loadSession(existing.userId);
  const rawToken = generateOpaqueToken(32);
  const accessToken = await signAccessToken(existing.userId);

  try {
    await prisma.$transaction(async (tx) => {
      const created = await tx.refreshToken.create({
        data: {
          userId: existing.userId,
          familyId: existing.familyId,
          tokenHash: hashToken(rawToken),
          expiresAt: new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1_000),
          ipAddress: req.ip,
          userAgent: req.get('user-agent')?.slice(0, 300),
        },
        select: { id: true },
      });

      const rotated = await tx.refreshToken.updateMany({
        where: { id: existing.id, revokedAt: null },
        data: {
          revokedAt: new Date(),
          revokedReason: 'rotated',
          replacedByTokenId: created.id,
        },
      });

      if (rotated.count !== 1) {
        throw new Error('refresh_rotation_race');
      }
    });
  } catch (error) {
    if (error instanceof Error && error.message === 'refresh_rotation_race') {
      await revokeFamily(existing.familyId, 'concurrent_rotation');
      throw unauthorized(
        'This session was already rotated. Sign in again.',
        ERROR_CODES.TOKEN_REUSED,
      );
    }
    throw error;
  }

  await setSessionCookies(res, accessToken, rawToken);
  return session;
}

export async function revokeRefreshToken(rawToken: string): Promise<void> {
  const token = await prisma.refreshToken.findUnique({
    where: { tokenHash: hashToken(rawToken) },
    select: { familyId: true },
  });
  if (token) await revokeFamily(token.familyId, 'logout');
}

export async function revokeFamily(familyId: string, reason: string): Promise<void> {
  await prisma.refreshToken.updateMany({
    where: { familyId, revokedAt: null },
    data: { revokedAt: new Date(), revokedReason: reason },
  });
}

export async function loadSessionForUser(userId: string): Promise<SessionPayload> {
  return loadSession(userId);
}

export async function authenticateAccessToken(token: string): Promise<{ userId: string }> {
  return verifyAccessToken(token);
}
