import type { Context } from 'hono';
import { pageQuery, visitSchema } from '../../shared';
import type { AppEnv } from '../env';
import * as visits from '../services/visits';
import { body, doctorScope, query, type Route } from './common';

// Every visit route is doctor only (see PERMISSIONS), so staffId is set. The prescription one also serves reception.
const who = (c: Context<AppEnv>) => {
  const s = c.get('session');
  return { centerId: s.centerId, doctorId: s.staffId ?? '' };
};
const param = (c: Context<AppEnv>) => c.req.param('id') ?? '';

const save = (finish: boolean) => async (c: Context<AppEnv>) => {
  const input = await body(c, visitSchema);
  const { centerId, doctorId } = who(c);
  return c.json({ visit: await visits.saveVisit(c.env.DB, centerId, param(c), doctorId, input, finish) });
};

export const visitRoutes: Route[] = [
  {
    method: 'GET', path: '/api/appointments/:id/prescription', policy: 'prescriptions:read',
    handle: async (c) =>
      c.json(await visits.prescription(c.env.DB, c.get('session').centerId, param(c), doctorScope(c))),
  },
  {
    method: 'GET', path: '/api/appointments/:id/visit', policy: 'visits:read',
    handle: async (c) => c.json(await visits.openVisit(c.env.DB, who(c).centerId, param(c), who(c).doctorId)),
  },
  { method: 'POST', path: '/api/appointments/:id/visit', policy: 'visits:write', handle: save(false) },
  { method: 'POST', path: '/api/appointments/:id/visit/complete', policy: 'visits:write', handle: save(true) },
  {
    method: 'GET', path: '/api/visits/:id', policy: 'visits:read',
    handle: async (c) =>
      c.json({ visit: await visits.visitById(c.env.DB, who(c).centerId, param(c), who(c).doctorId) }),
  },
  {
    method: 'GET', path: '/api/patients/:id/visits', policy: 'visits:read',
    handle: async (c) => {
      const { page } = query(c, pageQuery);
      return c.json(await visits.patientVisits(c.env.DB, who(c).centerId, param(c), who(c).doctorId, page));
    },
  },
];
