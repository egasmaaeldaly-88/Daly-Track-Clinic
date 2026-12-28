import type { Context } from 'hono';
import { allergiesSchema, nameKey, patientSchema, patientsQuery, toE164 } from '../../shared';
import type { AppEnv } from '../env';
import { notFound } from '../errors';
import { body, doctorScope, query, type Route } from './common';

const PAGE = 20;
const FIELDS = `p.id, p.file_no AS fileNo, p.full_name AS fullName, p.phone_e164 AS phone, p.sex,
  p.birth_date AS birthDate, p.is_generated AS isGenerated`;
/** A doctor's patients are those with a non-cancelled appointment with that doctor. ?1 center, ?2 doctor */
const SCOPE = `p.center_id = ?1 AND (?2 IS NULL OR EXISTS (SELECT 1 FROM appointments a
  WHERE a.center_id = p.center_id AND a.patient_id = p.id AND a.doctor_id = ?2 AND a.status <> 'cancelled'))`;

interface Row { isGenerated: number; [k: string]: unknown }
const out = ({ isGenerated, ...p }: Row) => ({ ...p, whatsappAllowed: !isGenerated });

/** allergies is selected only for a doctor, so it never reaches owner or reception responses. */
async function find(c: Context<AppEnv>, id: string) {
  const doctor = doctorScope(c);
  const row = await c.env.DB.prepare(
    `SELECT ${FIELDS}${doctor ? ', p.allergies' : ''} FROM patients p WHERE ${SCOPE} AND p.id = ?3`,
  ).bind(c.get('session').centerId, doctor, id).first<Row>();
  if (!row) throw notFound();
  return out(row);
}

export const patientRoutes: Route[] = [
  {
    method: 'GET', path: '/api/patients', policy: 'patients:read',
    handle: async (c) => {
      const { q, page } = query(c, patientsQuery);
      const term = nameKey(q);
      const like = `%${term.replace(/[\\%_]/g, '\\$&')}%`;
      const { results } = await c.env.DB.prepare(
        `SELECT ${FIELDS} FROM patients p WHERE ${SCOPE}
         AND (?3 = '' OR p.name_key LIKE ?4 ESCAPE '\\' OR p.phone_e164 = ?5 OR CAST(p.file_no AS TEXT) = ?3)
         ORDER BY p.file_no DESC LIMIT ?6 OFFSET ?7`,
      ).bind(c.get('session').centerId, doctorScope(c), term, like, toE164(q) ?? '', PAGE + 1, (page - 1) * PAGE)
        .all<Row>();
      return c.json({ patients: results.slice(0, PAGE).map(out), page, hasMore: results.length > PAGE });
    },
  },
  {
    method: 'GET', path: '/api/patients/:id', policy: 'patients:read',
    handle: async (c) => c.json({ patient: await find(c, c.req.param('id') ?? '') }),
  },
  {
    method: 'GET', path: '/api/patients/:id/appointments', policy: 'appointments:read',
    handle: async (c) => {
      const id = c.req.param('id') ?? '';
      await find(c, id); // 404 outside the doctor's own patients
      const { results } = await c.env.DB.prepare(
        `SELECT a.id, a.date, a.start_min AS startMin, a.status, s.name_ar, s.name_en
         FROM appointments a JOIN staff s ON s.center_id = a.center_id AND s.id = a.doctor_id
         WHERE a.center_id = ?1 AND a.patient_id = ?3 AND (?2 IS NULL OR a.doctor_id = ?2)
         ORDER BY a.date DESC, a.start_min DESC LIMIT 20`,
      ).bind(c.get('session').centerId, doctorScope(c), id).all();
      return c.json({ appointments: results });
    },
  },
  {
    method: 'POST', path: '/api/patients', policy: 'patients:write',
    handle: async (c) => {
      const p = await body(c, patientSchema);
      const id = crypto.randomUUID();
      const centerId = c.get('session').centerId;
      await c.env.DB.prepare(
        `INSERT INTO patients (id, center_id, file_no, full_name, name_key, phone_e164, sex, birth_date)
         SELECT ?1, ?2, COALESCE(MAX(file_no), 1000) + 1, ?3, ?4, ?5, ?6, ?7 FROM patients WHERE center_id = ?2`,
      ).bind(id, centerId, p.fullName, nameKey(p.fullName), p.phone, p.sex ?? null, p.birthDate ?? null).run();
      return c.json({ patient: await find(c, id) }, 201);
    },
  },
  {
    method: 'POST', path: '/api/patients/:id', policy: 'patients:write',
    handle: async (c) => {
      const p = await body(c, patientSchema);
      const id = c.req.param('id') ?? '';
      // Omitted optional fields keep their value; null clears them.
      const result = await c.env.DB.prepare(
        `UPDATE patients SET full_name = ?3, name_key = ?4, phone_e164 = ?5,
           sex = CASE WHEN ?6 THEN ?7 ELSE sex END, birth_date = CASE WHEN ?8 THEN ?9 ELSE birth_date END
         WHERE center_id = ?1 AND id = ?2`,
      ).bind(c.get('session').centerId, id, p.fullName, nameKey(p.fullName), p.phone,
        p.sex !== undefined, p.sex ?? null, p.birthDate !== undefined, p.birthDate ?? null).run();
      if (!result.meta.changes) throw notFound();
      return c.json({ patient: await find(c, id) });
    },
  },
  {
    method: 'POST', path: '/api/patients/:id/allergies', policy: 'patients:medical',
    handle: async (c) => {
      const { allergies } = await body(c, allergiesSchema);
      const id = c.req.param('id') ?? '';
      await find(c, id); // 404 unless this is the doctor's patient
      await c.env.DB.prepare('UPDATE patients SET allergies = ?3 WHERE center_id = ?1 AND id = ?2')
        .bind(c.get('session').centerId, id, allergies || null).run();
      return c.json({ patient: await find(c, id) });
    },
  },
];
