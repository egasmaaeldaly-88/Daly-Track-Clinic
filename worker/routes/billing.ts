import type { Context } from 'hono';
import { clinicQuery, invoiceSchema, invoicesQuery, paymentSchema } from '../../shared';
import type { AppEnv } from '../env';
import { notFound } from '../errors';
import * as repo from '../repositories';
import * as billing from '../services/billing';
import { body, idempotencyKey, query, type Route } from './common';

async function clinicOfCenter(c: Context<AppEnv>, id: string) {
  if (!(await repo.findClinic(c.env.DB, c.get('session').centerId, null, id))) throw notFound();
}

export const billingRoutes: Route[] = [
  {
    method: 'GET', path: '/api/services', policy: 'billing:read',
    handle: async (c) => {
      const { clinicId } = query(c, clinicQuery);
      await clinicOfCenter(c, clinicId);
      return c.json({ services: await billing.listServices(c.env.DB, c.get('session').centerId, clinicId) });
    },
  },
  {
    method: 'GET', path: '/api/invoices', policy: 'billing:read',
    handle: async (c) =>
      c.json(await billing.listInvoices(c.env.DB, c.get('session').centerId, query(c, invoicesQuery))),
  },
  {
    method: 'GET', path: '/api/invoices/:id', policy: 'billing:read',
    handle: async (c) => c.json({
      invoice: await billing.invoiceDetail(c.env.DB, c.get('session').centerId, c.req.param('id') ?? ''),
    }),
  },
  {
    method: 'POST', path: '/api/invoices', policy: 'billing:write',
    handle: async (c) => {
      const input = await body(c, invoiceSchema);
      const invoice = await billing.createInvoice(c.env.DB, c.get('session').centerId, input, idempotencyKey(c));
      return c.json({ invoice }, 201);
    },
  },
  {
    method: 'POST', path: '/api/invoices/:id/payments', policy: 'billing:write',
    handle: async (c) => {
      const input = await body(c, paymentSchema);
      const { centerId, role } = c.get('session');
      const invoice = await billing.addPayment(
        c.env.DB, centerId, c.req.param('id') ?? '', input, idempotencyKey(c), role ?? '',
      );
      return c.json({ invoice }, 201);
    },
  },
];
