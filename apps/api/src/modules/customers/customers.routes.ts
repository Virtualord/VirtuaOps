import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '@virtuaops/database';
import { addMoney } from '@virtuaops/shared';
import {
  customerListQuerySchema,
  createCustomerSchema,
  updateCustomerSchema,
} from '@virtuaops/validation';
import { asyncHandler } from '../../http/async';
import { conflict, notFound } from '../../http/errors';
import { paginationMeta, toPagination } from '../../lib/pagination';
import { sendCreated, sendData, sendList } from '../../http/respond';
import { getValidated, validate } from '../../http/validate';
import { requirePermission } from '../../middleware/tenant';
import { writeAudit } from '../../lib/audit';

export const customersRouter = Router({ mergeParams: true });

customersRouter.get(
  '/',
  requirePermission('customers:read'),
  validate({ query: customerListQuerySchema }),
  asyncHandler(async (req, res) => {
    const tenant = req.tenant!;
    const query = getValidated<z.infer<typeof customerListQuerySchema>>(req, 'query');
    const { skip, take, page, pageSize } = toPagination(query);
    const where = {
      organizationId: tenant.organizationId,
      deletedAt: null,
      ...(query.status ? { status: query.status } : {}),
      ...(query.tag ? { tags: { has: query.tag } } : {}),
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: 'insensitive' as const } },
              { email: { contains: query.search, mode: 'insensitive' as const } },
              { company: { contains: query.search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };

    const [customers, total] = await prisma.$transaction([
      prisma.customer.findMany({
        where,
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          company: true,
          gstin: true,
          address: true,
          status: true,
          tags: true,
          createdAt: true,
          updatedAt: true,
          _count: { select: { orders: true, tickets: true } },
        },
        orderBy:
          query.sort === 'name'
            ? { name: query.order }
            : query.sort === 'createdAt'
              ? { createdAt: query.order }
              : { updatedAt: query.order },
        skip,
        take,
      }),
      prisma.customer.count({ where }),
    ]);

    sendList(res, customers, paginationMeta(total, page, pageSize));
  }),
);

customersRouter.post(
  '/',
  requirePermission('customers:write'),
  validate({ body: createCustomerSchema }),
  asyncHandler(async (req, res) => {
    const tenant = req.tenant!;
    const input = getValidated<z.infer<typeof createCustomerSchema>>(req, 'body');
    const duplicate = await prisma.customer.findFirst({
      where: {
        organizationId: tenant.organizationId,
        email: input.email,
        deletedAt: null,
      },
      select: { id: true },
    });
    if (duplicate) throw conflict('A customer with that email already exists');

    const customer = await prisma.$transaction(async (tx) => {
      const created = await tx.customer.create({
        data: {
          organizationId: tenant.organizationId,
          name: input.name,
          email: input.email,
          phone: input.phone,
          company: input.company,
          gstin: input.gstin,
          address: input.address,
          notes: input.notes,
          status: input.status,
          tags: input.tags,
        },
      });
      await writeAudit(tx, {
        organizationId: tenant.organizationId,
        actorUserId: tenant.userId,
        action: 'customer.created',
        entityType: 'Customer',
        entityId: created.id,
        metadata: { email: created.email },
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
      return created;
    });

    sendCreated(res, customer);
  }),
);

customersRouter.get(
  '/:customerId',
  requirePermission('customers:read'),
  validate({
    params: z.object({ organizationId: z.string(), customerId: z.string().min(1).max(64) }),
  }),
  asyncHandler(async (req, res) => {
    const tenant = req.tenant!;
    const { customerId } = getValidated<{ customerId: string }>(req, 'params');
    const customer = await prisma.customer.findFirst({
      where: { id: customerId, organizationId: tenant.organizationId, deletedAt: null },
      include: {
        orders: {
          select: {
            id: true,
            orderNumber: true,
            status: true,
            total: true,
            currency: true,
            placedAt: true,
            _count: { select: { items: true, shipments: true, tickets: true } },
          },
          orderBy: { placedAt: 'desc' },
          take: 20,
        },
        tickets: {
          select: {
            id: true,
            number: true,
            subject: true,
            status: true,
            priority: true,
            createdAt: true,
          },
          orderBy: { createdAt: 'desc' },
          take: 20,
        },
      },
    });
    if (!customer) throw notFound('Customer');

    sendData(res, {
      ...customer,
      lifetimeValue: addMoney(...customer.orders.map((order) => order.total.toString())),
    });
  }),
);

customersRouter.patch(
  '/:customerId',
  requirePermission('customers:write'),
  validate({
    params: z.object({ organizationId: z.string(), customerId: z.string().min(1).max(64) }),
    body: updateCustomerSchema,
  }),
  asyncHandler(async (req, res) => {
    const tenant = req.tenant!;
    const { customerId } = getValidated<{ customerId: string }>(req, 'params');
    const input = getValidated<z.infer<typeof updateCustomerSchema>>(req, 'body');

    const existing = await prisma.customer.findFirst({
      where: { id: customerId, organizationId: tenant.organizationId, deletedAt: null },
      select: { id: true, email: true },
    });
    if (!existing) throw notFound('Customer');

    if (input.email && input.email !== existing.email) {
      const duplicate = await prisma.customer.findFirst({
        where: {
          organizationId: tenant.organizationId,
          email: input.email,
          id: { not: existing.id },
          deletedAt: null,
        },
        select: { id: true },
      });
      if (duplicate) throw conflict('A customer with that email already exists');
    }

    const customer = await prisma.$transaction(async (tx) => {
      const updated = await tx.customer.update({
        where: { id: existing.id },
        data: input,
      });
      await writeAudit(tx, {
        organizationId: tenant.organizationId,
        actorUserId: tenant.userId,
        action: 'customer.updated',
        entityType: 'Customer',
        entityId: existing.id,
        metadata: { fields: Object.keys(input) },
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
      return updated;
    });

    sendData(res, customer);
  }),
);
