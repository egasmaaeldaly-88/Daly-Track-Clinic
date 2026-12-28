import { LIMITS, resetSchema, settingsSchema } from '../../shared';
import { ApiError, notFound } from '../errors';
import * as repo from '../repositories';
import { dashboard } from '../services/dashboard';
import { take } from '../services/rate-limit';
import { DEMO_CENTER_ID, resetDemo } from '../services/seed';
import { centerInfo, readSettings, saveSettings } from '../services/settings';
import { body, type Route } from './common';

export const adminRoutes: Route[] = [
  {
    method: 'GET', path: '/api/center', policy: 'clinics:read',
    handle: async (c) => c.json({ center: await centerInfo(c.env.DB, c.get('session').centerId) }),
  },
  {
    method: 'GET', path: '/api/settings', policy: 'clinics:settings',
    handle: async (c) => c.json(await readSettings(c.env.DB, c.get('session').centerId)),
  },
  {
    method: 'POST', path: '/api/settings', policy: 'clinics:settings',
    handle: async (c) =>
      c.json(await saveSettings(c.env.DB, c.get('session').centerId, await body(c, settingsSchema))),
  },
  {
    method: 'GET', path: '/api/dashboard', policy: 'dashboard:read',
    handle: async (c) => {
      const { centerId } = c.get('session');
      const clinicId = c.req.query('clinicId') ?? null;
      if (clinicId && !(await repo.findClinic(c.env.DB, centerId, null, clinicId))) throw notFound();
      return c.json(await dashboard(c.env.DB, centerId, clinicId));
    },
  },
  {
    method: 'POST', path: '/api/admin/reset', policy: 'admin:reset',
    handle: async (c) => {
      if (c.get('session').centerId !== DEMO_CENTER_ID) {
        throw new ApiError(403, 'FORBIDDEN', 'Reset is for the demo center only');
      }
      await body(c, resetSchema);
      await take(c, 'reset', LIMITS.resets, DEMO_CENTER_ID);
      return c.json(await resetDemo(c.env.DB));
    },
  },
];
