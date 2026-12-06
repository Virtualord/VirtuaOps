import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '@virtuaops/database';
import { ERROR_CODES, slugify } from '@virtuaops/shared';
import { loginSchema, registerSchema } from '@virtuaops/validation';
import { asyncHandler } from '../../http/async';
import { conflict, notFound, unauthorized } from '../../http/errors';
import { sendData } from '../../http/respond';
import { validate, getValidated } from '../../http/validate';
import { requireAuth } from '../../middleware/auth';
import { authRateLimit } from '../../middleware/security';
import { hashPassword, verifyPassword } from '../../auth/password';
import {
  clearSessionCookies,
  ensureCsrfCookie,
  hashToken,
  readRefreshToken,
} from '../../auth/tokens';
import {
  loadSessionForUser,
  revokeRefreshToken,
  rotateSession,
  startSession,
} from '../../auth/session';

export const authRouter = Router();

authRouter.use(authRateLimit);

authRouter.get('/csrf', (req, res) => {
  const token = ensureCsrfCookie(req, res);
  res.set('cache-control', 'no-store');
  sendData(res, { token });
});

authRouter.post(
  '/register',
  validate({ body: registerSchema }),
  asyncHandler(async (req, res) => {
    const input = getValidated<z.infer<typeof registerSchema>>(req, 'body');
    const existingUser = await prisma.user.findUnique({
      where: { email: input.email },
      select: { id: true },
    });
    if (existingUser) {
      throw conflict('An account already exists for that email', ERROR_CODES.EMAIL_TAKEN);
    }

    const generatedSlug = slugify(input.organizationName);
    const slug =
      input.organizationSlug ?? (generatedSlug.length >= 2 ? generatedSlug : 'workspace');
    const existingOrg = await prisma.organization.findUnique({
      where: { slug },
      select: { id: true },
    });
    if (existingOrg) {
      throw conflict('That organization URL is already in use', ERROR_CODES.SLUG_TAKEN);
    }

    const passwordHash = await hashPassword(input.password);

    const user = await prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          name: input.name,
          email: input.email,
          passwordHash,
          emailVerifiedAt: new Date(),
        },
        select: { id: true },
      });

      const organization = await tx.organization.create({
        data: {
          name: input.organizationName,
          slug,
          settings: {
            supportEmail: input.email,
            aiInvestigationEnabled: true,
            approvalThresholdCents: 10_000,
          },
        },
        select: { id: true },
      });

      await tx.membership.create({
        data: {
          organizationId: organization.id,
          userId: created.id,
          role: 'OWNER',
          status: 'ACTIVE',
          title: 'Owner',
        },
      });

      await tx.auditLog.create({
        data: {
          organizationId: organization.id,
          actorType: 'USER',
          actorUserId: created.id,
          action: 'organization.created',
          entityType: 'Organization',
          entityId: organization.id,
          metadata: { source: 'self_serve_registration' },
        },
      });

      return created;
    });

    const session = await startSession(res, user.id, {
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
    });
    ensureCsrfCookie(req, res);
    sendData(res, session, 201);
  }),
);

authRouter.post(
  '/login',
  validate({ body: loginSchema }),
  asyncHandler(async (req, res) => {
    const input = getValidated<z.infer<typeof loginSchema>>(req, 'body');
    const user = await prisma.user.findUnique({
      where: { email: input.email },
      select: { id: true, passwordHash: true, isActive: true },
    });

    if (!user || !user.isActive) {
      await hashPassword(input.password);
      throw unauthorized('Email or password is incorrect', ERROR_CODES.INVALID_CREDENTIALS);
    }

    const valid = await verifyPassword(user.passwordHash, input.password);
    if (!valid) {
      throw unauthorized('Email or password is incorrect', ERROR_CODES.INVALID_CREDENTIALS);
    }

    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    const session = await startSession(res, user.id, {
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
    });
    ensureCsrfCookie(req, res);
    sendData(res, session);
  }),
);

authRouter.post(
  '/refresh',
  asyncHandler(async (req, res) => {
    const refreshToken = readRefreshToken(req);
    if (!refreshToken) {
      throw unauthorized('Your session has expired', ERROR_CODES.SESSION_EXPIRED);
    }
    const session = await rotateSession(req, res, refreshToken);
    ensureCsrfCookie(req, res);
    sendData(res, session);
  }),
);

authRouter.post(
  '/logout',
  asyncHandler(async (req, res) => {
    const refreshToken = readRefreshToken(req);
    if (refreshToken) await revokeRefreshToken(refreshToken);
    clearSessionCookies(res);
    res.status(204).end();
  }),
);

authRouter.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const session = await loadSessionForUser(req.auth!.userId);
    sendData(res, session);
  }),
);

authRouter.post(
  '/invitations/:token/accept',
  requireAuth,
  validate({ params: z.object({ token: z.string().min(16).max(256) }) }),
  asyncHandler(async (req, res) => {
    const { token } = getValidated<{ token: string }>(req, 'params');
    const invitation = await prisma.invitation.findUnique({
      where: { tokenHash: hashToken(token) },
      include: {
        organization: { select: { id: true, name: true, slug: true, deletedAt: true } },
      },
    });

    if (
      !invitation ||
      invitation.status !== 'PENDING' ||
      invitation.expiresAt.getTime() <= Date.now() ||
      invitation.organization.deletedAt
    ) {
      throw notFound('Invitation');
    }

    const user = await prisma.user.findUnique({
      where: { id: req.auth!.userId },
      select: { id: true, email: true },
    });
    if (!user || user.email.toLowerCase() !== invitation.email.toLowerCase()) {
      throw unauthorized(
        'Sign in with the email address that was invited',
        ERROR_CODES.INVITATION_INVALID,
      );
    }

    await prisma.$transaction(async (tx) => {
      const existing = await tx.membership.findUnique({
        where: {
          organizationId_userId: {
            organizationId: invitation.organizationId,
            userId: user.id,
          },
        },
        select: { id: true },
      });

      if (existing) {
        await tx.membership.update({
          where: { id: existing.id },
          data: { status: 'ACTIVE', role: invitation.role },
        });
      } else {
        await tx.membership.create({
          data: {
            organizationId: invitation.organizationId,
            userId: user.id,
            role: invitation.role,
            status: 'ACTIVE',
          },
        });
      }

      await tx.invitation.update({
        where: { id: invitation.id },
        data: { status: 'ACCEPTED', acceptedAt: new Date() },
      });

      await tx.auditLog.create({
        data: {
          organizationId: invitation.organizationId,
          actorType: 'USER',
          actorUserId: user.id,
          action: 'invitation.accepted',
          entityType: 'Invitation',
          entityId: invitation.id,
          metadata: { role: invitation.role },
        },
      });
    });

    const session = await loadSessionForUser(user.id);
    sendData(res, session);
  }),
);
