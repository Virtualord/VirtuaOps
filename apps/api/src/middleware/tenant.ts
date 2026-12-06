import type { RequestHandler } from 'express';
import {
  ERROR_CODES,
  hasPermission,
  permissionsForRole,
  type Permission,
  type Role,
} from '@virtuaops/shared';
import { prisma } from '@virtuaops/database';
import { AppError, forbidden, notFound, unauthorized } from '../http/errors';
import { asyncHandler } from '../http/async';

/**
 * Resolves the organization from the route and verifies the authenticated
 * user's active membership. The organization id is never trusted as
 * authorization on its own.
 */
export const attachTenant: RequestHandler = asyncHandler(async (req, _res, next) => {
  if (!req.auth) throw unauthorized();
  const organizationId =
    typeof req.params.organizationId === 'string' ? req.params.organizationId : undefined;
  if (!organizationId) throw notFound('Organization');

  const membership = await prisma.membership.findUnique({
    where: {
      organizationId_userId: {
        organizationId,
        userId: req.auth.userId,
      },
    },
    select: {
      id: true,
      role: true,
      status: true,
      organization: {
        select: { id: true, name: true, slug: true, deletedAt: true },
      },
    },
  });

  if (!membership || membership.organization.deletedAt) {
    throw notFound('Organization');
  }

  if (membership.status !== 'ACTIVE') {
    throw new AppError(
      403,
      ERROR_CODES.MEMBERSHIP_INACTIVE,
      'Your membership in this organization is not active',
    );
  }

  const role = membership.role as Role;
  req.tenant = {
    organizationId: membership.organization.id,
    organizationName: membership.organization.name,
    organizationSlug: membership.organization.slug,
    membershipId: membership.id,
    userId: req.auth.userId,
    role,
    permissions: permissionsForRole(role),
  };
  next();
});

export function requirePermission(permission: Permission): RequestHandler {
  return (req, _res, next) => {
    if (!req.tenant) {
      next(unauthorized());
      return;
    }
    if (!hasPermission(req.tenant.role, permission)) {
      next(forbidden('Your role does not allow this action'));
      return;
    }
    next();
  };
}

export function requireTenant() {
  return (req: Express.Request) => {
    if (!req.tenant) throw unauthorized();
    return req.tenant;
  };
}
