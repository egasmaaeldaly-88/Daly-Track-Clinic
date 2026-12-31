import type { Context } from 'hono';
import {
  appointmentSchema, availabilityQuery, can, dayQuery, rescheduleSchema, statusSchema,
} from '../../shared';
import type { AppEnv } from '../env';
import { notFound } from '../errors';
import * as repo from '../repositories';
import * as appointments from '../services/appointments';
import { availableStarts } from '../services/availability';
import { body, doctorScope, idempotencyKey, query, type Route } from './common';

const actor = (c: Context<AppEnv>) => ({ role: c.get('session').role ?? '', staffId: c.get('session').staffId });
async function ownClinic(c: Context<AppEnv>, id: string) {
  if (!(await repo.findClinic(c.env.DB, c.get('session').centerId, doctorScope(c), id))) throw notFound();
}

export const appointmentRoutes: Route[] = [
  {
    method: 'GET', path: '/api/doctors', policy: 'appointments:read',
    handle: async (c) => {
      const clinicId = c.req.query('clinicId') ?? '';
      await ownClinic(c, clinicId);
      return c.json({
        doctors: await repo.listClinicDoctors(c.env.DB, c.get('session').centerId, clinicId, doctorScope(c)),
      });
    },
  },
  {
    method: 'GET', path: '/api/availability', policy: 'appointments:read',
    handle: async (c) => {
      const q = query(c, availabilityQuery);
      const own = doctorScope(c);
      if (own && q.doctorId !== own) throw notFound();
      return c.json({ starts: await availableStarts(
        // A new booking (no excludeId) may use a time already running; a reschedule may not.
        c.env.DB, c.get('session').centerId, q, 365, !q.excludeId,
      ) });
    },
  },
  {
    method: 'GET', path: '/api/appointments', policy: 'appointments:read',
    handle: async (c) => {
      const q = query(c, dayQuery);
      if (q.clinicId) await ownClinic(c, q.clinicId);
      const { results } = await c.env.DB.prepare(
        `SELECT a.id, a.clinic_id AS clinicId, a.doctor_id AS doctorId, a.patient_id AS patientId,
           p.full_name AS patientName, p.phone_e164 AS phone, p.is_generated AS isGenerated, a.date,
           a.start_min AS startMin, a.duration_min AS durationMin, a.status, a.source,
           a.reference_code AS reference, a.version,
           EXISTS (SELECT 1 FROM visits v WHERE v.center_id = a.center_id AND v.appointment_id = a.id
             AND v.state = 'completed' AND v.prescription_json <> '[]') AS hasPrescription
         FROM appointments a JOIN patients p ON p.center_id = a.center_id AND p.id = a.patient_id
         WHERE a.center_id = ?1 AND a.date = ?2 AND (?3 IS NULL OR a.clinic_id = ?3)
           AND (?4 IS NULL OR a.doctor_id = ?4)
         ORDER BY a.start_min, a.id LIMIT 200`,
      ).bind(c.get('session').centerId, q.date, q.clinicId ?? null, doctorScope(c))
        .all<{ isGenerated: number; hasPrescription: number }>();
      const role = c.get('session').role;
      const rx = !!role && can(role, 'prescriptions:read');
      return c.json({
        appointments: results.map(({ isGenerated, hasPrescription, ...a }) => ({
          ...a, whatsappAllowed: !isGenerated, ...(rx && { hasPrescription: !!hasPrescription }),
        })),
      });
    },
  },
  {
    method: 'POST', path: '/api/appointments', policy: 'appointments:write',
    handle: async (c) => {
      const input = await body(c, appointmentSchema);
      const key = idempotencyKey(c);
      const { centerId } = c.get('session');
      const patient = await c.env.DB.prepare('SELECT 1 AS ok FROM patients WHERE center_id = ?1 AND id = ?2')
        .bind(centerId, input.patientId).first();
      if (!patient) throw notFound();
      const saved = await appointments.createAppointment(
        c.env.DB, centerId, input, { patientId: input.patientId }, actor(c), key,
        await appointments.sha256(JSON.stringify(input)),
      );
      return c.json({ appointment: { id: saved.id, reference: saved.reference } }, 201);
    },
  },
  {
    method: 'POST', path: '/api/appointments/:id', policy: 'appointments:write',
    handle: async (c) => {
      const input = await body(c, rescheduleSchema);
      return c.json({
        appointment: await appointments.reschedule(
          c.env.DB, c.get('session').centerId, c.req.param('id') ?? '', input, actor(c),
        ),
      });
    },
  },
  {
    method: 'POST', path: '/api/appointments/:id/status', policy: 'appointments:status',
    handle: async (c) => {
      const input = await body(c, statusSchema);
      return c.json({
        appointment: await appointments.changeStatus(
          c.env.DB, c.get('session').centerId, c.req.param('id') ?? '', input, actor(c), doctorScope(c),
        ),
      });
    },
  },
];
