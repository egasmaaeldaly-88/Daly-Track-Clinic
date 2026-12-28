import type { Clinic, ClinicSettings, Doctor } from '../../shared';

// Every query takes centerId from the session, never from the request.

export const findCenterId = async (db: D1Database, slug: string) =>
  (await db.prepare('SELECT id FROM centers WHERE slug = ?1').bind(slug).first<{ id: string }>())?.id ?? null;

export const listDoctors = async (db: D1Database, centerId: string) =>
  (
    await db
      .prepare(
        `SELECT s.id, s.name_ar, s.name_en FROM staff s
         JOIN doctors d ON d.center_id = s.center_id AND d.staff_id = s.id
         WHERE s.center_id = ?1 AND s.role = 'doctor' AND s.active = 1 ORDER BY s.id`,
      )
      .bind(centerId)
      .all<Doctor>()
  ).results;

export const isActiveDoctor = async (db: D1Database, centerId: string, staffId: string) =>
  !!(await db
    .prepare(
      `SELECT 1 AS ok FROM staff s
       JOIN doctors d ON d.center_id = s.center_id AND d.staff_id = s.id
       WHERE s.center_id = ?1 AND s.id = ?2 AND s.role = 'doctor' AND s.active = 1`,
    )
    .bind(centerId, staffId)
    .first());

/** doctorId limits results to that doctor's clinics; null means every clinic of the center. */
const SCOPE = `c.center_id = ?1 AND (?2 IS NULL OR EXISTS (
  SELECT 1 FROM staff_clinics sc
  WHERE sc.center_id = c.center_id AND sc.clinic_id = c.id AND sc.staff_id = ?2))`;

export const listClinics = async (db: D1Database, centerId: string, doctorId: string | null) =>
  (
    await db
      .prepare(`SELECT c.id, c.name_ar, c.name_en FROM clinics c WHERE ${SCOPE} ORDER BY c.name_en DESC`)
      .bind(centerId, doctorId)
      .all<Clinic>()
  ).results;

export const findClinic = (db: D1Database, centerId: string, doctorId: string | null, id: string) =>
  db
    .prepare(`SELECT c.id, c.name_ar, c.name_en FROM clinics c WHERE ${SCOPE} AND c.id = ?3`)
    .bind(centerId, doctorId, id)
    .first<Clinic>();

export const findSettings = (db: D1Database, centerId: string, id: string) =>
  db
    .prepare(
      `SELECT id AS clinicId, country, currency, timezone, tax_rate AS taxRate
       FROM clinics WHERE center_id = ?1 AND id = ?2`,
    )
    .bind(centerId, id)
    .first<ClinicSettings>();

/** onlyDoctorId narrows the list to that doctor. */
export const listClinicDoctors = async (
  db: D1Database, centerId: string, clinicId: string, onlyDoctorId: string | null,
) =>
  (
    await db
      .prepare(
        `SELECT s.id, s.name_ar, s.name_en, d.slot_minutes AS slotMinutes FROM staff s
         JOIN doctors d ON d.center_id = s.center_id AND d.staff_id = s.id
         JOIN staff_clinics sc ON sc.center_id = s.center_id AND sc.staff_id = s.id
         WHERE s.center_id = ?1 AND sc.clinic_id = ?2 AND s.role = 'doctor' AND s.active = 1
           AND (?3 IS NULL OR s.id = ?3) ORDER BY s.id`,
      )
      .bind(centerId, clinicId, onlyDoctorId)
      .all<Doctor>()
  ).results;
