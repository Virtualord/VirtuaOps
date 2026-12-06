import { Router } from 'express';
import { authRouter } from './modules/auth/auth.routes';
import { organizationsRouter } from './modules/organizations/organizations.routes';
import { ticketsRouter } from './modules/tickets/tickets.routes';
import { customersRouter } from './modules/customers/customers.routes';
import { ordersRouter, productsRouter, shipmentsRouter } from './modules/orders/orders.routes';
import { approvalsRouter, aiRunsRouter } from './modules/approvals/approvals.routes';
import { knowledgeRouter } from './modules/knowledge/knowledge.routes';
import {
  analyticsRouter,
  auditRouter,
  integrationsRouter,
  notificationsRouter,
} from './modules/insights/insights.routes';
import { attachTenant } from './middleware/tenant';
import { requireAuth } from './middleware/auth';

export const apiRouter = Router();

apiRouter.use('/auth', authRouter);

/**
 * Every tenant-scoped module is mounted behind one membership check. The
 * organization id in the URL is verified against the authenticated user's
 * active membership before any handler runs.
 */
const tenantRouter = Router({ mergeParams: true });
tenantRouter.use(requireAuth, attachTenant);

tenantRouter.use('/tickets', ticketsRouter);
tenantRouter.use('/customers', customersRouter);
tenantRouter.use('/products', productsRouter);
tenantRouter.use('/orders', ordersRouter);
tenantRouter.use('/shipments', shipmentsRouter);
tenantRouter.use('/approvals', approvalsRouter);
tenantRouter.use('/ai-runs', aiRunsRouter);
tenantRouter.use('/knowledge', knowledgeRouter);
tenantRouter.use('/analytics', analyticsRouter);
tenantRouter.use('/audit', auditRouter);
tenantRouter.use('/notifications', notificationsRouter);
tenantRouter.use('/integrations', integrationsRouter);

apiRouter.use('/organizations/:organizationId', tenantRouter);
apiRouter.use('/organizations', organizationsRouter);
