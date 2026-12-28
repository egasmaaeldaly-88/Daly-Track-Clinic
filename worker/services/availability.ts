import { ApiError, notFound } from '../errors';
import { addDays, localNow, openStarts, weekday, type Shift } from '../../shared/time';

export interface DoctorAt { slot_minutes: number; specialty_id: string | null; timezone: string }

/** An active doctor who works in this clinic of this center, otherwise 404. */
export async function doctorAt(db: D1Database, centerId: string, clinicId: string, doctorId: string) {
  const row = await db.prepare(
    `SELECT d.slot_minutes, c.timezone,
       (SELECT specialty_id FROM doctor_specialties x WHERE x.center_id = d.center_id AND x.doctor_id = d.staff_id
        ORDER BY specialty_id LIMIT 1) AS specialty_id
     FROM doctors d
     JOIN staff s ON s.center_id = d.center_id AND s.id = d.staff_id AND s.active = 1 AND s.role = 'doctor'
     JOIN staff_clinics sc ON sc.center_id = d.center_id AND sc.staff_id = d.staff_id AND sc.clinic_id = ?2
     JOIN clinics c ON c.center_id = d.center_id AND c.id = sc.clinic_id
     WHERE d.center_id = ?1 AND d.staff_id = ?3`,
  ).bind(centerId, clinicId, doctorId).first<DoctorAt>();
  if (!row) throw notFound();
  return row;
}

const shifts = async (db: D1Database, centerId: string, clinicId: string, doctorId: string, date: string) =>
  (await db.prepare(
    `SELECT start_min, end_min FROM doctor_schedules
     WHERE center_id = ?1 AND doctor_id = ?2 AND weekday = ?3 AND clinic_id = ?4 ORDER BY start_min`,
  ).bind(centerId, doctorId, weekday(date), clinicId).all<Shift>()).results;

export interface Slot { clinicId: string; doctorId: string; date: string; startMin: number }

export async function availableStarts(
  db: D1Database, centerId: string, q: Omit<Slot, 'startMin'> & { excludeId?: string }, daysAhead = 365, walkIn = false,
) {
  const doctor = await doctorAt(db, centerId, q.clinicId, q.doctorId);
  const now = localNow(doctor.timezone);
  if (q.date > addDays(now.date, daysAhead)) return [];
  const taken = await db.prepare(
    `SELECT slot_min FROM appointment_slots
     WHERE center_id = ?1 AND doctor_id = ?2 AND date = ?3 AND appointment_id <> ?4`,
  ).bind(centerId, q.doctorId, q.date, q.excludeId ?? '').all<{ slot_min: number }>();
  return openStarts(
    await shifts(db, centerId, q.clinicId, q.doctorId, q.date),
    doctor.slot_minutes, q.date, now, new Set(taken.results.map((r) => r.slot_min)), walkIn,
  );
}

/** Schedule and clock check only. Conflicts are left to the UNIQUE key, so races cannot slip through. */
export async function checkSlot(db: D1Database, centerId: string, slot: Slot, daysAhead = 365, walkIn = false) {
  const doctor = await doctorAt(db, centerId, slot.clinicId, slot.doctorId);
  const now = localNow(doctor.timezone);
  const starts = openStarts(
    await shifts(db, centerId, slot.clinicId, slot.doctorId, slot.date), doctor.slot_minutes, slot.date, now,
    new Set(), walkIn,
  );
  if (slot.date > addDays(now.date, daysAhead) || !starts.includes(slot.startMin)) {
    throw new ApiError(400, 'INVALID_SLOT', 'Time is not bookable');
  }
  return { ...doctor, today: now.date, now };
}
