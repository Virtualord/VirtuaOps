import type { Prisma } from '@prisma/client';
import { prisma } from './index';

export interface TenantContext {
  organizationId: string;
  userId: string;
  role: string;
}

/**
 * A transaction helper that also makes the tenant visible to PostgreSQL for
 * optional RLS policies. Application code must still scope every query.
 */
export async function withTenantTransaction<T>(
  tenant: Pick<TenantContext, 'organizationId'>,
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.organization_id', ${tenant.organizationId}, true)`;
    return fn(tx);
  });
}

export function tenantWhere(tenant: Pick<TenantContext, 'organizationId'>) {
  return { organizationId: tenant.organizationId } as const;
}
