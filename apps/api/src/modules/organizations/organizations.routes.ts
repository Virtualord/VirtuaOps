import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '@virtuaops/database';
import { ERROR_CODES, canManageRole, slugify, type Role } from '@virtuaops/shared';
import {
  createOrganizationSchema,
  inviteMemberSchema,
  updateMemberSchema,
  updateOrganizationSchema,
} from '@virtuaops/validation';
import { asyncHandler } from '../../http/async';
import { conflict, forbidden, notFound } from '../../http/errors';
import { sendCreated, sendData } from '../../http/respond';
import { getValidated, validate } from '../../http/validate';
import { requireAuth } from '../../middleware/auth';
import { attachTenant, requirePermission } from '../../middleware/tenant';
import { loadSessionForUser } from '../../auth/session';
import { createInvitationToken, invitationLink } from '../../auth/invitations';
import { writeAudit } from '../../lib/audit';
import { notify } from '../../lib/notifications';
import { emitOrganizationEvent } from '../../realtime';

export const organizationsRouter = Router();

const idParams = z.object({ organizationId: z.string().min(1).max(64) });

organizationsRouter.get(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const session = await loadSessionForUser(req.auth!.userId);
    sendData(res, session.organizations);
  }),
);

organizationsRouter.post(
  '/',
  requireAuth,
  validate({ body: createOrganizationSchema }),
  asyncHandler(async (req, res) => {
    const input = getValidated<z.infer<typeof createOrganizationSchema>>(req, 'body');
    const generated = slugify(input.name);
    const slug = input.slug ?? (generated.length >= 2 ? generated : 'workspace');
    const existing = await prisma.organization.findUnique({
      where: { slug },
      select: { id: true },
    });
    if (existing) {
      throw conflict('That organization URL is already in use', ERROR_CODES.SLUG_TAKEN);
    }

    const organization = await prisma.$transaction(async (tx) => {
      const created = await tx.organization.create({
        data: {
          name: input.name,
          slug,
          timezone: input.timezone,
          locale: input.locale,
          currency: input.currency,
          country: input.country,
          settings: {
            supportEmail: req.auth!.email,
            aiInvestigationEnabled: true,
            approvalThreshold: '10000.00',
          },
        },
        select: { id: true, name: true, slug: true },
      });
      await tx.membership.create({
        data: {
          organizationId: created.id,
          userId: req.auth!.userId,
          role: 'OWNER',
          status: 'ACTIVE',
          title: 'Owner',
        },
      });
      await writeAudit(tx, {
        organizationId: created.id,
        actorUserId: req.auth!.userId,
        action: 'organization.created',
        entityType: 'Organization',
        entityId: created.id,
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
      return created;
    });

    sendCreated(res, {
      id: organization.id,
      name: organization.name,
      slug: organization.slug,
      role: 'OWNER',
      memberCount: 1,
    });
  }),
);

organizationsRouter.use(
  '/:organizationId',
  requireAuth,
  validate({ params: idParams, query: z.object({}) }),
  attachTenant,
);

organizationsRouter.get(
  '/:organizationId',
  asyncHandler(async (req, res) => {
    const tenant = req.tenant!;
    const organization = await prisma.organization.findUnique({
      where: { id: tenant.organizationId },
      select: {
        id: true,
        name: true,
        slug: true,
        logoUrl: true,
        plan: true,
        timezone: true,
        locale: true,
        currency: true,
        country: true,
        gstin: true,
        billingState: true,
        billingAddress: true,
        isDemo: true,
        settings: true,
        createdAt: true,
        _count: {
          select: { memberships: true, customers: true, orders: true, tickets: true },
        },
      },
    });
    if (!organization) throw notFound('Organization');
    sendData(res, { ...organization, role: tenant.role, permissions: tenant.permissions });
  }),
);

organizationsRouter.patch(
  '/:organizationId',
  requirePermission('organization:manage'),
  validate({ body: updateOrganizationSchema }),
  asyncHandler(async (req, res) => {
    const tenant = req.tenant!;
    const input = getValidated<z.infer<typeof updateOrganizationSchema>>(req, 'body');

    const updated = await prisma.$transaction(async (tx) => {
      const current = await tx.organization.findUnique({
        where: { id: tenant.organizationId },
        select: { settings: true },
      });
      const settings =
        input.settings && typeof current?.settings === 'object' && current.settings !== null
          ? { ...(current.settings as Record<string, unknown>), ...input.settings }
          : input.settings;

      const organization = await tx.organization.update({
        where: { id: tenant.organizationId },
        data: {
          ...(input.name ? { name: input.name } : {}),
          ...(input.timezone ? { timezone: input.timezone } : {}),
          ...(input.locale ? { locale: input.locale } : {}),
          ...(input.currency ? { currency: input.currency } : {}),
          ...(input.country ? { country: input.country } : {}),
          ...(input.gstin !== undefined ? { gstin: input.gstin } : {}),
          ...(input.billingState !== undefined ? { billingState: input.billingState } : {}),
          ...(settings ? { settings } : {}),
        },
        select: {
          id: true,
          name: true,
          slug: true,
          timezone: true,
          locale: true,
          currency: true,
          country: true,
          gstin: true,
          billingState: true,
          settings: true,
        },
      });

      await writeAudit(tx, {
        organizationId: tenant.organizationId,
        actorUserId: tenant.userId,
        action: 'organization.updated',
        entityType: 'Organization',
        entityId: tenant.organizationId,
        metadata: { fields: Object.keys(input) },
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
      return organization;
    });

    sendData(res, { ...updated, role: tenant.role });
  }),
);

organizationsRouter.get(
  '/:organizationId/members',
  asyncHandler(async (req, res) => {
    const tenant = req.tenant!;
    const members = await prisma.membership.findMany({
      where: { organizationId: tenant.organizationId },
      select: {
        id: true,
        role: true,
        status: true,
        title: true,
        createdAt: true,
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            avatarUrl: true,
            title: true,
            lastLoginAt: true,
          },
        },
      },
      orderBy: [{ role: 'asc' }, { createdAt: 'asc' }],
    });
    sendData(res, members);
  }),
);

organizationsRouter.patch(
  '/:organizationId/members/:membershipId',
  requirePermission('team:manage'),
  validate({
    body: updateMemberSchema,
    params: idParams.extend({ membershipId: z.string().min(1).max(64) }),
  }),
  asyncHandler(async (req, res) => {
    const tenant = req.tenant!;
    const { membershipId } = getValidated<{ membershipId: string }>(req, 'params');
    const input = getValidated<z.infer<typeof updateMemberSchema>>(req, 'body');

    const target = await prisma.membership.findFirst({
      where: { id: membershipId, organizationId: tenant.organizationId },
      select: {
        id: true,
        userId: true,
        role: true,
        status: true,
        user: { select: { name: true } },
      },
    });
    if (!target) throw notFound('Team member');
    if (target.userId === tenant.userId) {
      throw forbidden('You cannot change your own membership');
    }
    if (target.role === 'OWNER') {
      throw forbidden('Ownership changes require a dedicated transfer flow');
    }
    if (!canManageRole(tenant.role, target.role as Role)) {
      throw forbidden('Your role cannot manage this member');
    }
    if (input.role && !canManageRole(tenant.role, input.role as Role)) {
      throw forbidden('Your role cannot assign that role');
    }

    const membership = await prisma.$transaction(async (tx) => {
      const updated = await tx.membership.update({
        where: { id: target.id },
        data: {
          ...(input.role ? { role: input.role } : {}),
          ...(input.status ? { status: input.status } : {}),
        },
        select: {
          id: true,
          role: true,
          status: true,
          title: true,
          createdAt: true,
          user: { select: { id: true, name: true, email: true, avatarUrl: true } },
        },
      });

      await writeAudit(tx, {
        organizationId: tenant.organizationId,
        actorUserId: tenant.userId,
        action: 'membership.updated',
        entityType: 'Membership',
        entityId: target.id,
        metadata: { changes: input, targetUserId: target.userId },
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });

      await notify(tx, {
        organizationId: tenant.organizationId,
        userId: target.userId,
        type: 'TEAM_UPDATED',
        title: 'Your team access changed',
        body: `An administrator updated your role or status in ${tenant.organizationName}.`,
        entityType: 'Membership',
        entityId: target.id,
      });

      return updated;
    });

    await emitOrganizationEvent(tenant.organizationId, 'notification.created', {
      entityType: 'Membership',
      entityId: target.id,
    });
    sendData(res, membership);
  }),
);

organizationsRouter.get(
  '/:organizationId/invitations',
  requirePermission('team:manage'),
  asyncHandler(async (req, res) => {
    const tenant = req.tenant!;
    const invitations = await prisma.invitation.findMany({
      where: {
        organizationId: tenant.organizationId,
        status: 'PENDING',
        expiresAt: { gt: new Date() },
      },
      select: {
        id: true,
        email: true,
        role: true,
        status: true,
        expiresAt: true,
        createdAt: true,
        invitedBy: { select: { name: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    sendData(res, invitations);
  }),
);

organizationsRouter.post(
  '/:organizationId/invitations',
  requirePermission('team:manage'),
  validate({ body: inviteMemberSchema }),
  asyncHandler(async (req, res) => {
    const tenant = req.tenant!;
    const input = getValidated<z.infer<typeof inviteMemberSchema>>(req, 'body');
    if (!canManageRole(tenant.role, input.role as Role)) {
      throw forbidden('Your role cannot invite that role');
    }

    const existingUser = await prisma.user.findUnique({
      where: { email: input.email },
      select: {
        id: true,
        memberships: {
          where: { organizationId: tenant.organizationId },
          select: { status: true },
        },
      },
    });
    if (existingUser?.memberships.some((membership) => membership.status === 'ACTIVE')) {
      throw conflict('That person is already a member of this organization');
    }

    const { token, tokenHash } = createInvitationToken();
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1_000);

    const invitation = await prisma.$transaction(async (tx) => {
      const existingInvite = await tx.invitation.findFirst({
        where: {
          organizationId: tenant.organizationId,
          email: input.email,
          status: 'PENDING',
        },
        select: { id: true },
      });

      const record = existingInvite
        ? await tx.invitation.update({
            where: { id: existingInvite.id },
            data: { tokenHash, role: input.role, expiresAt, invitedById: tenant.userId },
            select: { id: true, email: true, role: true, status: true, expiresAt: true },
          })
        : await tx.invitation.create({
            data: {
              organizationId: tenant.organizationId,
              email: input.email,
              role: input.role,
              tokenHash,
              invitedById: tenant.userId,
              expiresAt,
            },
            select: { id: true, email: true, role: true, status: true, expiresAt: true },
          });

      await writeAudit(tx, {
        organizationId: tenant.organizationId,
        actorUserId: tenant.userId,
        action: existingInvite ? 'invitation.resent' : 'invitation.created',
        entityType: 'Invitation',
        entityId: record.id,
        metadata: { email: input.email, role: input.role },
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
      return record;
    });

    sendCreated(res, { ...invitation, inviteUrl: invitationLink(token) });
  }),
);

organizationsRouter.delete(
  '/:organizationId/invitations/:invitationId',
  requirePermission('team:manage'),
  validate({ params: idParams.extend({ invitationId: z.string().min(1).max(64) }) }),
  asyncHandler(async (req, res) => {
    const tenant = req.tenant!;
    const { invitationId } = getValidated<{ invitationId: string }>(req, 'params');
    const invitation = await prisma.invitation.findFirst({
      where: {
        id: invitationId,
        organizationId: tenant.organizationId,
        status: 'PENDING',
      },
      select: { id: true, email: true },
    });
    if (!invitation) throw notFound('Invitation');

    await prisma.$transaction(async (tx) => {
      await tx.invitation.update({
        where: { id: invitation.id },
        data: { status: 'REVOKED' },
      });
      await writeAudit(tx, {
        organizationId: tenant.organizationId,
        actorUserId: tenant.userId,
        action: 'invitation.revoked',
        entityType: 'Invitation',
        entityId: invitation.id,
        metadata: { email: invitation.email },
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
    });

    res.status(204).end();
  }),
);
