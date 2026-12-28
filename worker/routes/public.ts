import type { Context } from 'hono';
import { availabilityQuery, bookingSchema, LIMITS, nameKey } from '../../shared';
import type { AppEnv } from '../env';
import { notFound } from '../errors';
import { assertConfig } from '../middleware/session';
import * as repo from '../repositories';
import * as appointments from '../services/appointments';
import { availableStarts } from '../services/availability';
import { centerInfo } from '../services/settings';
import { take } from '../services/rate-limit';
import { body, idempotencyKey, query, type Route } from './common';

async function center(c: Context<AppEnv>) {
  const id = await repo.findCenterId(c.env.DB, c.req.param('slug') ?? '');
  if (!id) throw notFound();
  return id;
}

const BASE = '/api/public/centers/:slug';

export const publicRoutes: Route[] = [
  {
    method: 'GET', path: BASE, policy: 'public',
    handle: async (c) => {
      return c.json({ center: await centerInfo(c.env.DB, await center(c)) });
    },
  },
  {
    method: 'GET', path: `${BASE}/clinics`, policy: 'public',
    handle: async (c) => c.json({ clinics: await repo.listClinics(c.env.DB, await center(c), null) }),
  },
  {
    method: 'GET', path: `${BASE}/clinics/:id/doctors`, policy: 'public',
    handle: async (c) => {
      const centerId = await center(c);
      const clinicId = c.req.param('id') ?? '';
      if (!(await repo.findClinic(c.env.DB, centerId, null, clinicId))) throw notFound();
      return c.json({ doctors: await repo.listClinicDoctors(c.env.DB, centerId, clinicId, null) });
    },
  },
  {
    method: 'GET', path: `${BASE}/availability`, policy: 'public',
    handle: async (c) => {
      const { clinicId, doctorId, date } = query(c, availabilityQuery);
      return c.json({
        starts: await availableStarts(
          c.env.DB, await center(c), { clinicId, doctorId, date }, LIMITS.publicDaysAhead,
        ),
      });
    },
  },
  {
    method: 'POST', path: `${BASE}/bookings`, policy: 'public',
    handle: async (c) => {
      assertConfig(c);
      const input = await body(c, bookingSchema);
      const key = idempotencyKey(c);
      const centerId = await center(c);
      const hash = await appointments.sha256(JSON.stringify({ ...input, fullName: nameKey(input.fullName) }));
      // A repeat of a saved booking is answered without using up the limit.
      const existing = await appointments.findByKey(c.env.DB, centerId, input.clinicId, key);
      if (!existing) await take(c, 'book', LIMITS.bookings);
      const saved = existing
        ? appointments.replay(existing, hash)
        : await appointments.createAppointment(
            c.env.DB, centerId, input, { fullName: input.fullName, phone: input.phone },
            { role: 'public', staffId: null }, key, hash,
          );
      // Reference only: nothing here tells whether the phone had a file already.
      return c.json({ booking: { reference: saved.reference, date: saved.date, startMin: saved.startMin } }, 201);
    },
  },
];
