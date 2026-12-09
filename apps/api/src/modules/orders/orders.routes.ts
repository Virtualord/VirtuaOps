import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '@virtuaops/database';
import {
  addMoney,
  calculateInclusiveGst,
  DEMO_INVOICE_NOTICE,
  multiplyMoney,
} from '@virtuaops/shared';
import {
  createOrderSchema,
  createProductSchema,
  orderListQuerySchema,
  productListQuerySchema,
  shipmentListQuerySchema,
  updateProductSchema,
} from '@virtuaops/validation';
import { asyncHandler } from '../../http/async';
import { conflict, notFound } from '../../http/errors';
import { paginationMeta, toPagination } from '../../lib/pagination';
import { sendCreated, sendData, sendList } from '../../http/respond';
import { getValidated, validate } from '../../http/validate';
import { requirePermission } from '../../middleware/tenant';
import { writeAudit } from '../../lib/audit';
import { enqueueOutbox } from '../../lib/outbox';
import { emitOrganizationEvent } from '../../realtime';

const entityParams = z.object({
  organizationId: z.string(),
  orderId: z.string().min(1).max(64),
});
const productParams = z.object({
  organizationId: z.string(),
  productId: z.string().min(1).max(64),
});
const shipmentParams = z.object({
  organizationId: z.string(),
  shipmentId: z.string().min(1).max(64),
});

export const productsRouter = Router({ mergeParams: true });

productsRouter.get(
  '/',
  requirePermission('orders:read'),
  validate({ query: productListQuerySchema }),
  asyncHandler(async (req, res) => {
    const tenant = req.tenant!;
    const query = getValidated<z.infer<typeof productListQuerySchema>>(req, 'query');
    const { skip, take, page, pageSize } = toPagination(query);
    const where = {
      organizationId: tenant.organizationId,
      ...(query.active ? { active: query.active === 'true' } : {}),
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: 'insensitive' as const } },
              { sku: { contains: query.search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };
    const [products, total] = await prisma.$transaction([
      prisma.product.findMany({
        where,
        include: { _count: { select: { orderItems: true } } },
        orderBy: { name: query.order },
        skip,
        take,
      }),
      prisma.product.count({ where }),
    ]);
    sendList(res, products, paginationMeta(total, page, pageSize));
  }),
);

productsRouter.post(
  '/',
  requirePermission('orders:write'),
  validate({ body: createProductSchema }),
  asyncHandler(async (req, res) => {
    const tenant = req.tenant!;
    const input = getValidated<z.infer<typeof createProductSchema>>(req, 'body');
    const duplicate = await prisma.product.findUnique({
      where: {
        organizationId_sku: { organizationId: tenant.organizationId, sku: input.sku },
      },
      select: { id: true },
    });
    if (duplicate) throw conflict('A product with that SKU already exists');

    const product = await prisma.$transaction(async (tx) => {
      const created = await tx.product.create({
        data: { ...input, organizationId: tenant.organizationId },
      });
      await writeAudit(tx, {
        organizationId: tenant.organizationId,
        actorUserId: tenant.userId,
        action: 'product.created',
        entityType: 'Product',
        entityId: created.id,
        metadata: { sku: created.sku },
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
      return created;
    });
    sendCreated(res, product);
  }),
);

productsRouter.patch(
  '/:productId',
  requirePermission('orders:write'),
  validate({ params: productParams, body: updateProductSchema }),
  asyncHandler(async (req, res) => {
    const tenant = req.tenant!;
    const { productId } = getValidated<{ productId: string }>(req, 'params');
    const input = getValidated<z.infer<typeof updateProductSchema>>(req, 'body');
    const existing = await prisma.product.findFirst({
      where: { id: productId, organizationId: tenant.organizationId },
      select: { id: true },
    });
    if (!existing) throw notFound('Product');

    const product = await prisma.$transaction(async (tx) => {
      const updated = await tx.product.update({ where: { id: existing.id }, data: input });
      await writeAudit(tx, {
        organizationId: tenant.organizationId,
        actorUserId: tenant.userId,
        action: 'product.updated',
        entityType: 'Product',
        entityId: existing.id,
        metadata: { fields: Object.keys(input) },
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
      return updated;
    });
    sendData(res, product);
  }),
);

export const ordersRouter = Router({ mergeParams: true });

ordersRouter.get(
  '/',
  requirePermission('orders:read'),
  validate({ query: orderListQuerySchema }),
  asyncHandler(async (req, res) => {
    const tenant = req.tenant!;
    const query = getValidated<z.infer<typeof orderListQuerySchema>>(req, 'query');
    const { skip, take, page, pageSize } = toPagination(query);
    const where = {
      organizationId: tenant.organizationId,
      ...(query.status ? { status: query.status } : {}),
      ...(query.customerId ? { customerId: query.customerId } : {}),
      ...(query.search
        ? {
            OR: [
              { orderNumber: { contains: query.search, mode: 'insensitive' as const } },
              {
                customer: {
                  OR: [
                    { name: { contains: query.search, mode: 'insensitive' as const } },
                    { email: { contains: query.search, mode: 'insensitive' as const } },
                  ],
                },
              },
            ],
          }
        : {}),
    };

    const [orders, total] = await prisma.$transaction([
      prisma.order.findMany({
        where,
        include: {
          customer: { select: { id: true, name: true, email: true } },
          _count: { select: { items: true, shipments: true, tickets: true } },
        },
        orderBy: query.sort === 'total' ? { total: query.order } : { placedAt: query.order },
        skip,
        take,
      }),
      prisma.order.count({ where }),
    ]);
    sendList(res, orders, paginationMeta(total, page, pageSize));
  }),
);

ordersRouter.post(
  '/',
  requirePermission('orders:write'),
  validate({ body: createOrderSchema }),
  asyncHandler(async (req, res) => {
    const tenant = req.tenant!;
    const input = getValidated<z.infer<typeof createOrderSchema>>(req, 'body');

    const customer = await prisma.customer.findFirst({
      where: {
        id: input.customerId,
        organizationId: tenant.organizationId,
        deletedAt: null,
      },
      select: { id: true, name: true },
    });
    if (!customer) throw notFound('Customer');

    const duplicate = await prisma.order.findUnique({
      where: {
        organizationId_orderNumber: {
          organizationId: tenant.organizationId,
          orderNumber: input.orderNumber,
        },
      },
      select: { id: true },
    });
    if (duplicate) throw conflict('An order with that number already exists');

    const quantities = new Map<string, number>();
    for (const item of input.items) {
      quantities.set(item.productId, (quantities.get(item.productId) ?? 0) + item.quantity);
    }
    const productIds = [...quantities.keys()];
    const products = await prisma.product.findMany({
      where: { organizationId: tenant.organizationId, id: { in: productIds } },
    });
    if (products.length !== productIds.length) throw notFound('Product');
    if (products.some((product) => !product.active)) {
      throw conflict('One or more products are not available for new orders');
    }

    const currency = products[0]?.currency ?? 'INR';
    if (products.some((product) => product.currency !== currency)) {
      throw conflict('All items in an order must use the same currency');
    }
    const organization = await prisma.organization.findUnique({
      where: { id: tenant.organizationId },
      select: { billingState: true, gstin: true },
    });

    const items = products.map((product) => {
      const quantity = quantities.get(product.id) ?? 0;
      return {
        productId: product.id,
        nameSnapshot: product.name,
        skuSnapshot: product.sku,
        quantity,
        unitPrice: product.price,
        hsnCode: product.hsnCode,
        gstRate: product.gstRate,
      };
    });
    const total = addMoney(
      ...items.map((item) => multiplyMoney(item.unitPrice.toString(), item.quantity)),
    );

    const placeOfSupply = input.placeOfSupply ?? input.shippingAddress.state;
    const gst = calculateInclusiveGst(
      items.map((item) => ({
        unitPrice: item.unitPrice.toString(),
        quantity: item.quantity,
        gstRate: item.gstRate.toString(),
      })),
      organization?.billingState ?? placeOfSupply,
      placeOfSupply,
    );

    const order = await prisma.$transaction(async (tx) => {
      const created = await tx.order.create({
        data: {
          organizationId: tenant.organizationId,
          customerId: customer.id,
          orderNumber: input.orderNumber,
          status: input.status,
          placedAt: input.placedAt ? new Date(input.placedAt) : new Date(),
          total,
          currency,
          placeOfSupply,
          shippingAddress: input.shippingAddress,
          notes: input.notes,
          items: { create: items },
          invoice: {
            create: {
              organizationId: tenant.organizationId,
              invoiceNumber: `INV-${input.orderNumber}`,
              invoiceDate: input.placedAt ? new Date(input.placedAt) : new Date(),
              placeOfSupply,
              gstin: organization?.gstin ?? null,
              taxableAmount: gst.taxableAmount,
              cgst: gst.cgst,
              sgst: gst.sgst,
              igst: gst.igst,
              totalTax: gst.totalTax,
              totalAmount: gst.totalAmount,
              currency,
              billingAddress: input.shippingAddress,
              shippingAddress: input.shippingAddress,
              notice: DEMO_INVOICE_NOTICE,
              isDemo: true,
            },
          },
        },
        include: {
          items: true,
          invoice: true,
          customer: { select: { id: true, name: true, email: true } },
        },
      });

      await writeAudit(tx, {
        organizationId: tenant.organizationId,
        actorUserId: tenant.userId,
        action: 'order.created',
        entityType: 'Order',
        entityId: created.id,
        metadata: {
          orderNumber: created.orderNumber,
          customerId: customer.id,
          total,
        },
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
      await enqueueOutbox(tx, {
        organizationId: tenant.organizationId,
        type: 'order.created',
        aggregateType: 'Order',
        aggregateId: created.id,
        payload: { orderId: created.id, orderNumber: created.orderNumber },
      });
      return created;
    });

    await emitOrganizationEvent(tenant.organizationId, 'order.updated', {
      reason: 'order.created',
      orderId: order.id,
    });
    sendCreated(res, order);
  }),
);

ordersRouter.get(
  '/:orderId',
  requirePermission('orders:read'),
  validate({ params: entityParams }),
  asyncHandler(async (req, res) => {
    const tenant = req.tenant!;
    const { orderId } = getValidated<{ orderId: string }>(req, 'params');
    const order = await prisma.order.findFirst({
      where: { id: orderId, organizationId: tenant.organizationId },
      include: {
        customer: true,
        items: { include: { product: { select: { id: true, sku: true, name: true } } } },
        payments: { orderBy: { createdAt: 'desc' } },
        invoice: true,
        shipments: { orderBy: { createdAt: 'desc' } },
        tickets: {
          select: { id: true, number: true, subject: true, status: true, createdAt: true },
          orderBy: { createdAt: 'desc' },
        },
      },
    });
    if (!order) throw notFound('Order');
    sendData(res, order);
  }),
);

export const shipmentsRouter = Router({ mergeParams: true });

shipmentsRouter.get(
  '/',
  requirePermission('shipments:read'),
  validate({ query: shipmentListQuerySchema }),
  asyncHandler(async (req, res) => {
    const tenant = req.tenant!;
    const query = getValidated<z.infer<typeof shipmentListQuerySchema>>(req, 'query');
    const { skip, take, page, pageSize } = toPagination(query);
    const where = {
      organizationId: tenant.organizationId,
      ...(query.status ? { status: query.status } : {}),
      ...(query.orderId ? { orderId: query.orderId } : {}),
      ...(query.search
        ? {
            OR: [
              { trackingNumber: { contains: query.search, mode: 'insensitive' as const } },
              { carrier: { contains: query.search, mode: 'insensitive' as const } },
              {
                order: {
                  orderNumber: { contains: query.search, mode: 'insensitive' as const },
                },
              },
            ],
          }
        : {}),
    };

    const [shipments, total] = await prisma.$transaction([
      prisma.shipment.findMany({
        where,
        include: {
          order: {
            select: {
              id: true,
              orderNumber: true,
              customer: { select: { id: true, name: true, email: true } },
            },
          },
        },
        orderBy: { createdAt: query.order },
        skip,
        take,
      }),
      prisma.shipment.count({ where }),
    ]);
    sendList(res, shipments, paginationMeta(total, page, pageSize));
  }),
);

shipmentsRouter.get(
  '/:shipmentId',
  requirePermission('shipments:read'),
  validate({ params: shipmentParams }),
  asyncHandler(async (req, res) => {
    const tenant = req.tenant!;
    const { shipmentId } = getValidated<{ shipmentId: string }>(req, 'params');
    const shipment = await prisma.shipment.findFirst({
      where: { id: shipmentId, organizationId: tenant.organizationId },
      include: {
        order: {
          include: {
            customer: true,
            items: true,
          },
        },
      },
    });
    if (!shipment) throw notFound('Shipment');
    sendData(res, shipment);
  }),
);
