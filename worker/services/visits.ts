import type { PrescriptionItem } from '../../shared';
import type { Template, TemplateField, VisitInput } from '../../shared';
import { ApiError, notFound } from '../errors';

/*
 * Read: a doctor of the visit's clinic who has a non-cancelled appointment with the patient.
 * Write: the appointment's doctor only.
 */
export interface VisitAppointment {
  id: string; clinicId: string; patientId: string; doctorId: string; status: string; date: string;
  specialtyId: string | null; patientName: string; fileNo: number; sex: string | null;
  birthDate: string | null; allergies: string | null;
}

const HAS_PATIENT = (patient: string) => `EXISTS (SELECT 1 FROM appointments x WHERE x.center_id = ?1
  AND x.patient_id = ${patient} AND x.doctor_id = ?3 AND x.status <> 'cancelled')`;
const IN_CLINIC = (clinic: string) => `EXISTS (SELECT 1 FROM staff_clinics sc WHERE sc.center_id = ?1
  AND sc.clinic_id = ${clinic} AND sc.staff_id = ?3)`;

/** 404 unless this doctor may read the visit of this appointment. */
export async function readableAppointment(db: D1Database, centerId: string, appointmentId: string, doctorId: string) {
  const row = await db.prepare(
    `SELECT a.id, a.clinic_id AS clinicId, a.patient_id AS patientId, a.doctor_id AS doctorId, a.status, a.date,
       c.specialty_id AS specialtyId, p.full_name AS patientName, p.file_no AS fileNo, p.sex,
       p.birth_date AS birthDate, p.allergies
     FROM appointments a
     JOIN clinics c ON c.center_id = a.center_id AND c.id = a.clinic_id
     JOIN patients p ON p.center_id = a.center_id AND p.id = a.patient_id
     WHERE a.center_id = ?1 AND a.id = ?2 AND ${IN_CLINIC('a.clinic_id')} AND ${HAS_PATIENT('a.patient_id')}`,
  ).bind(centerId, appointmentId, doctorId).first<VisitAppointment>();
  if (!row) throw notFound();
  return row;
}

interface VisitRow {
  id: string; appointmentId: string; clinicId: string; doctorId: string; doctorNameAr: string; doctorNameEn: string;
  date: string; state: 'draft' | 'completed'; version: number; templateId: string; templateVersion: number;
  complaint: string; diagnosis: string; notes: string; treatment: string;
  fieldValues: string; prescription: string; templateFields: string;
}
const SELECT = `SELECT v.id, v.appointment_id AS appointmentId, v.clinic_id AS clinicId, v.doctor_id AS doctorId,
    s.name_ar AS doctorNameAr, s.name_en AS doctorNameEn, a.date, v.state, v.version,
    v.template_id AS templateId, v.template_version AS templateVersion, v.complaint, v.diagnosis, v.notes,
    v.treatment, v.field_values_json AS fieldValues, v.prescription_json AS prescription,
    t.fields_json AS templateFields
  FROM visits v
  JOIN appointments a ON a.center_id = v.center_id AND a.id = v.appointment_id
  JOIN staff s ON s.center_id = v.center_id AND s.id = v.doctor_id
  JOIN consultation_templates t ON t.center_id = v.center_id AND t.id = v.template_id`;

const out = ({ fieldValues, prescription, templateFields, ...v }: VisitRow) => ({
  ...v,
  fields: JSON.parse(fieldValues) as Record<string, number | string>,
  prescription: JSON.parse(prescription) as VisitInput['prescription'],
  template: { id: v.templateId, version: v.templateVersion, fields: JSON.parse(templateFields) as TemplateField[] },
});

const rowByAppointment = (db: D1Database, centerId: string, appointmentId: string) =>
  db.prepare(`${SELECT} WHERE v.center_id = ?1 AND v.appointment_id = ?2`)
    .bind(centerId, appointmentId).first<VisitRow>();

export async function visitById(db: D1Database, centerId: string, id: string, doctorId: string) {
  const row = await db.prepare(
    `${SELECT} WHERE v.center_id = ?1 AND v.id = ?2 AND ${IN_CLINIC('v.clinic_id')} AND ${HAS_PATIENT('v.patient_id')}`,
  ).bind(centerId, id, doctorId).first<VisitRow>();
  if (!row) throw notFound();
  return out(row);
}

async function latestTemplate(db: D1Database, centerId: string, specialtyId: string | null): Promise<Template> {
  const row = await db.prepare(
    `SELECT id, version, fields_json AS fields FROM consultation_templates
     WHERE center_id = ?1 AND specialty_id = ?2 ORDER BY version DESC LIMIT 1`,
  ).bind(centerId, specialtyId).first<{ id: string; version: number; fields: string }>();
  if (!row) throw new ApiError(500, 'CONFIG', 'This clinic has no consultation template');
  return { id: row.id, version: row.version, fields: JSON.parse(row.fields) as TemplateField[] };
}

/** The exam screen: the patient, the template and the visit if one was saved. */
export async function openVisit(db: D1Database, centerId: string, appointmentId: string, doctorId: string) {
  const appointment = await readableAppointment(db, centerId, appointmentId, doctorId);
  const row = await rowByAppointment(db, centerId, appointmentId);
  const visit = row ? out(row) : null;
  return {
    appointment,
    visit,
    template: visit?.template ?? (await latestTemplate(db, centerId, appointment.specialtyId)),
    canWrite: appointment.doctorId === doctorId && (visit ? visit.state === 'draft' : appointment.status === 'arrived'),
  };
}

export async function patientVisits(db: D1Database, centerId: string, patientId: string, doctorId: string, page: number) {
  const allowed = await db.prepare(
    `SELECT 1 AS ok FROM patients p WHERE p.center_id = ?1 AND p.id = ?2 AND ${HAS_PATIENT('p.id')}`,
  ).bind(centerId, patientId, doctorId).first();
  if (!allowed) throw notFound();
  const size = 10;
  const { results } = await db.prepare(
    `${SELECT} WHERE v.center_id = ?1 AND v.patient_id = ?2 AND ${IN_CLINIC('v.clinic_id')}
     ORDER BY a.date DESC, a.start_min DESC, v.id LIMIT ?4 OFFSET ?5`,
  ).bind(centerId, patientId, doctorId, size + 1, (page - 1) * size).all<VisitRow>();
  return { visits: results.slice(0, size).map(out), page, hasMore: results.length > size };
}

/** Template order, empty values dropped, unknown keys and wrong types refused. */
function fieldValues(template: Template, input: VisitInput['fields']) {
  const errors: Record<string, string> = {};
  for (const key of Object.keys(input)) {
    if (!template.fields.some((f) => f.key === key)) errors[`fields.${key}`] = 'unknown';
  }
  const clean: Record<string, number | string> = {};
  for (const f of template.fields) {
    const value = input[f.key];
    if (value === undefined || value === '') continue;
    if (typeof value !== (f.type === 'number' ? 'number' : 'string')) errors[`fields.${f.key}`] = 'invalid_type';
    else clean[f.key] = value;
  }
  if (Object.keys(errors).length) throw new ApiError(400, 'VALIDATION', 'Invalid request', errors);
  return JSON.stringify(clean);
}

const contentOf = (input: VisitInput, fields: string) =>
  [input.complaint, input.diagnosis, input.notes, input.treatment, fields, JSON.stringify(input.prescription)];
const sameContent = (row: VisitRow, content: string[]) =>
  [row.complaint, row.diagnosis, row.notes, row.treatment, row.fieldValues, row.prescription]
    .every((value, i) => value === content[i]);

/**
 * Saves the draft, or saves and finishes in one batch. Nothing is written on a conflict, so the
 * caller keeps its text. Repeating a request whose answer was lost succeeds without writing again.
 */
export async function saveVisit(
  db: D1Database, centerId: string, appointmentId: string, doctorId: string, input: VisitInput, finish: boolean,
) {
  const appointment = await readableAppointment(db, centerId, appointmentId, doctorId);
  if (appointment.doctorId !== doctorId) throw new ApiError(403, 'FORBIDDEN', 'Only the appointment doctor writes');
  if (finish && !input.complaint && !input.diagnosis) {
    throw new ApiError(400, 'VALIDATION', 'Invalid request', { diagnosis: 'required' });
  }
  const state = finish ? 'completed' : 'draft';
  const existing = await rowByAppointment(db, centerId, appointmentId);
  const template = existing ? out(existing).template : await latestTemplate(db, centerId, appointment.specialtyId);
  const fields = fieldValues(template, input.fields);
  const content = contentOf(input, fields);

  /** The answer when this request cannot write. */
  const refused = (row: VisitRow | null) => {
    if (row && row.state === state && sameContent(row, content)) return out(row);
    if (row?.state === 'completed') throw new ApiError(409, 'VISIT_COMPLETED', 'A finished visit cannot change');
    if (row && row.version !== input.version) throw new ApiError(409, 'VISIT_STALE', 'The visit changed elsewhere');
    throw new ApiError(409, 'INVALID_STATE', 'This appointment is not open for a visit');
  };
  if (existing && (existing.state === 'completed' || existing.version !== input.version)) return refused(existing);
  if (appointment.status !== 'arrived') return refused(existing);
  if (!existing && input.version !== 0) throw new ApiError(409, 'VISIT_STALE', 'The draft no longer exists');

  const arrived = `EXISTS (SELECT 1 FROM appointments a WHERE a.center_id = ?1 AND a.id = ?2
    AND a.doctor_id = ?3 AND a.status = 'arrived')`;
  const write = existing
    ? db.prepare(
        `UPDATE visits SET complaint = ?4, diagnosis = ?5, notes = ?6, treatment = ?7, field_values_json = ?8,
           prescription_json = ?9, state = ?10, version = version + 1, updated_at = datetime('now'),
           completed_at = CASE WHEN ?10 = 'completed' THEN datetime('now') END
         WHERE center_id = ?1 AND appointment_id = ?2 AND doctor_id = ?3 AND state = 'draft' AND version = ?11
           AND ${arrived}`,
      ).bind(centerId, appointmentId, doctorId, ...content, state, input.version)
    : db.prepare(
        `INSERT INTO visits (center_id, appointment_id, doctor_id, complaint, diagnosis, notes, treatment,
           field_values_json, prescription_json, state, completed_at, id, clinic_id, patient_id,
           template_id, template_version)
         SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, CASE WHEN ?10 = 'completed' THEN datetime('now') END,
           ?11, ?12, ?13, ?14, ?15
         WHERE ${arrived}
         ON CONFLICT (center_id, appointment_id) DO NOTHING`,
      ).bind(centerId, appointmentId, doctorId, ...content, state, crypto.randomUUID(), appointment.clinicId,
        appointment.patientId, template.id, template.version);

  const statements = [write];
  if (finish) {
    // Both follow the visit write: they run only if it is now completed at the version we wrote.
    const finished = `status = 'arrived' AND EXISTS (SELECT 1 FROM visits v WHERE v.center_id = ?1
      AND v.appointment_id = ?2 AND v.state = 'completed' AND v.version = ?3)`;
    const next = input.version + 1;
    statements.push(
      db.prepare(
        `INSERT INTO appointment_events (center_id, appointment_id, from_status, to_status, actor_role, actor_staff_id)
         SELECT center_id, id, 'arrived', 'completed', 'doctor', ?4 FROM appointments
         WHERE center_id = ?1 AND id = ?2 AND ${finished}`,
      ).bind(centerId, appointmentId, next, doctorId),
      db.prepare(
        `UPDATE appointments SET status = 'completed', version = version + 1
         WHERE center_id = ?1 AND id = ?2 AND ${finished}`,
      ).bind(centerId, appointmentId, next),
    );
  }
  const results = await db.batch(statements);
  const saved = await rowByAppointment(db, centerId, appointmentId);
  if (!results[0]?.meta.changes) return refused(saved);
  return out(saved!);
}

/** The approved prescription alone. No other column of the visit or the patient is selected. */
export async function prescription(db: D1Database, centerId: string, appointmentId: string, doctorId: string | null) {
  const row = await db.prepare(
    `SELECT p.full_name AS patientName, p.phone_e164 AS phone, p.is_generated AS isGenerated, s.name_ar AS doctorAr,
       s.name_en AS doctorEn, c.name_ar AS clinicAr, c.name_en AS clinicEn, a.date, v.prescription_json AS medicines
     FROM visits v
     JOIN appointments a ON a.center_id = v.center_id AND a.id = v.appointment_id
     JOIN patients p ON p.center_id = a.center_id AND p.id = a.patient_id
     JOIN clinics c ON c.center_id = a.center_id AND c.id = a.clinic_id
     JOIN staff s ON s.center_id = v.center_id AND s.id = v.doctor_id
     WHERE v.center_id = ?1 AND v.appointment_id = ?2 AND v.state = 'completed' AND v.prescription_json <> '[]'
       AND (?3 IS NULL OR (${IN_CLINIC('a.clinic_id')} AND ${HAS_PATIENT('a.patient_id')}))`,
  ).bind(centerId, appointmentId, doctorId).first<Record<string, string> & { isGenerated: number }>();
  if (!row) throw notFound();
  return {
    patientName: row.patientName, phone: row.phone, whatsappAllowed: !row.isGenerated,
    doctor: { name_ar: row.doctorAr, name_en: row.doctorEn }, clinic: { name_ar: row.clinicAr, name_en: row.clinicEn },
    date: row.date,
    medicines: (JSON.parse(row.medicines ?? '[]') as PrescriptionItem[])
      .map(({ name, dose, frequency, duration }) => ({ name, dose, frequency, duration })),
  };
}
