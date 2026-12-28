import { LIMITS, nameKey, TRANSITIONS, type Status } from '../../shared';
import { ApiError, notFound } from '../errors';
import { checkSlot, type Slot } from './availability';
import { localNow, units } from '../../shared/time';

export interface Actor { role: string; staffId: string | null }
export interface Current {
  id: string; status: Status; version: number; date: string; timezone: string;
}

const referenceCode = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 32]).join('');

export async function sha256(text: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
}

const slotTaken = (e: unknown) => e instanceof Error && e.message.includes('UNIQUE constraint failed: appointment_slots');
const taken = () => new ApiError(409, 'SLOT_TAKEN', 'This time was just taken');
const stale = () => new ApiError(409, 'STALE', 'The appointment changed, reload it');

export interface Saved { id: string; reference: string; date: string; startMin: number; requestHash: string }
export const findByKey = (db: D1Database, centerId: string, clinicId: string, key: string) =>
  db.prepare(
    `SELECT id, reference_code AS reference, date, start_min AS startMin, request_hash AS requestHash
     FROM appointments WHERE center_id = ?1 AND clinic_id = ?2 AND idempotency_key = ?3`,
  ).bind(centerId, clinicId, key).first<Saved>();

export function replay(saved: Saved, hash: string) {
  if (saved.requestHash !== hash) {
    throw new ApiError(409, 'IDEMPOTENCY_MISMATCH', 'Key already used for a different request');
  }
  return saved;
}

type Who = { patientId: string } | { fullName: string; phone: string };

/** Creates the appointment, its slot rows and first event in one transaction. */
export async function createAppointment(
  db: D1Database, centerId: string, input: Slot, who: Who, actor: Actor, key: string, hash: string,
) {
  const online = 'phone' in who;
  const existing = await findByKey(db, centerId, input.clinicId, key);
  if (existing) return replay(existing, hash);

  const doctor = await checkSlot(db, centerId, input, online ? LIMITS.publicDaysAhead : 365, !online);
  const id = crypto.randomUUID();
  const reference = referenceCode();
  const statements: D1PreparedStatement[] = [];

  // Online caps are part of the write itself, so parallel requests cannot exceed them.
  // ?1 center, ?2 clinic, ?3 today, ?4 phone, ?5 minutes now
  const caps = `(SELECT COUNT(*) FROM appointments x WHERE x.center_id = ?1 AND x.clinic_id = ?2
       AND x.source = 'online' AND x.created_on = ?3) < ${LIMITS.clinicOnlinePerDay}
     AND (SELECT COUNT(*) FROM appointments x JOIN patients p ON p.center_id = x.center_id AND p.id = x.patient_id
       WHERE x.center_id = ?1 AND p.phone_e164 = ?4 AND x.source = 'online'
       AND x.status IN ('scheduled','confirmed','arrived')
       AND (x.date > ?3 OR (x.date = ?3 AND x.start_min > ?5))) < ${LIMITS.phoneUpcomingOnline}`;
  const capArgs = online ? [centerId, input.clinicId, doctor.today, who.phone, doctor.now.minutes] : [];

  if (online) {
    statements.push(db.prepare(
      `INSERT INTO patients (id, center_id, file_no, full_name, name_key, phone_e164)
       SELECT ?6, ?1, (SELECT COALESCE(MAX(file_no), 1000) + 1 FROM patients WHERE center_id = ?1), ?7, ?8, ?4
       WHERE ${caps} AND NOT EXISTS (SELECT 1 FROM patients WHERE center_id = ?1 AND phone_e164 = ?4 AND name_key = ?8)`,
    ).bind(...capArgs, crypto.randomUUID(), who.fullName, nameKey(who.fullName)));
  }

  const values = [id, input.doctorId, doctor.specialty_id, input.date, input.startMin,
    doctor.slot_minutes, reference, key, hash];
  const columns = `INSERT INTO appointments (center_id, clinic_id, created_on, id, doctor_id, specialty_id, date,
    start_min, duration_min, reference_code, idempotency_key, request_hash, patient_id, status, source)`;
  statements.push(online
    ? db.prepare(
        `${columns} SELECT ?1, ?2, ?3, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14,
           (SELECT id FROM patients WHERE center_id = ?1 AND phone_e164 = ?4 AND name_key = ?15 ORDER BY file_no LIMIT 1),
           'scheduled', 'online' WHERE ${caps}`,
      ).bind(...capArgs, ...values, nameKey(who.fullName))
    : db.prepare(`${columns} VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, 'scheduled', 'staff')`)
        .bind(centerId, input.clinicId, doctor.today, ...values, who.patientId));
  const insertAt = statements.length - 1;

  const created = 'EXISTS (SELECT 1 FROM appointments WHERE center_id = ?1 AND id = ?2)';
  statements.push(
    db.prepare(
      `INSERT INTO appointment_slots (center_id, appointment_id, doctor_id, date, slot_min)
       SELECT ?1, ?2, ?3, ?4, value FROM json_each(?5) WHERE ${created}`,
    ).bind(centerId, id, input.doctorId, input.date, JSON.stringify(units(input.startMin, doctor.slot_minutes))),
    db.prepare(
      `INSERT INTO appointment_events (center_id, appointment_id, to_status, actor_role, actor_staff_id)
       SELECT ?1, ?2, 'scheduled', ?3, ?4 WHERE ${created}`,
    ).bind(centerId, id, actor.role, actor.staffId),
  );

  try {
    const results = await db.batch(statements);
    if (online && !results[insertAt]?.meta.changes) {
      const day = await db.prepare(
        `SELECT COUNT(*) AS n FROM appointments
         WHERE center_id = ?1 AND clinic_id = ?2 AND source = 'online' AND created_on = ?3`,
      ).bind(centerId, input.clinicId, doctor.today).first<{ n: number }>();
      throw (day?.n ?? 0) >= LIMITS.clinicOnlinePerDay
        ? new ApiError(429, 'CLINIC_DAY_FULL', 'Online booking is full for today')
        : new ApiError(429, 'BOOKING_LIMIT', 'Online booking limit reached');
    }
  } catch (e) {
    if (e instanceof ApiError) throw e;
    // A double press that raced the first request: answer with what that one saved.
    const winner = await findByKey(db, centerId, input.clinicId, key);
    if (winner) return replay(winner, hash);
    if (slotTaken(e)) throw taken();
    throw e;
  }
  return { id, reference, date: input.date, startMin: input.startMin, requestHash: hash };
}

/** doctorId limits access to that doctor's own appointments. */
export async function findAppointment(db: D1Database, centerId: string, id: string, doctorId: string | null) {
  const row = await db.prepare(
    `SELECT a.id, a.status, a.version, a.date, c.timezone FROM appointments a
     JOIN clinics c ON c.center_id = a.center_id AND c.id = a.clinic_id
     WHERE a.center_id = ?1 AND a.id = ?2 AND (?3 IS NULL OR a.doctor_id = ?3)`,
  ).bind(centerId, id, doctorId).first<Current>();
  if (!row) throw notFound();
  return row;
}

// Every statement of an edit repeats this guard: D1 does not abort a batch when a row is not matched.
const GUARD = 'EXISTS (SELECT 1 FROM appointments WHERE center_id = ?1 AND id = ?2 AND version = ?3)';

export async function reschedule(
  db: D1Database, centerId: string, id: string, input: Slot & { version: number }, actor: Actor,
) {
  const current = await findAppointment(db, centerId, id, null);
  if (current.version !== input.version) throw stale();
  if (current.status !== 'scheduled' && current.status !== 'confirmed') {
    throw new ApiError(409, 'INVALID_STATE', 'Only upcoming appointments can be moved');
  }
  const doctor = await checkSlot(db, centerId, input);
  const guard = [centerId, id, input.version] as const;
  try {
    const results = await db.batch([
      db.prepare(`DELETE FROM appointment_slots WHERE center_id = ?1 AND appointment_id = ?2 AND ${GUARD}`)
        .bind(...guard),
      db.prepare(
        `INSERT INTO appointment_slots (center_id, appointment_id, doctor_id, date, slot_min)
         SELECT ?1, ?2, ?4, ?5, value FROM json_each(?6) WHERE ${GUARD}`,
      ).bind(...guard, input.doctorId, input.date, JSON.stringify(units(input.startMin, doctor.slot_minutes))),
      db.prepare(
        `INSERT INTO appointment_events (center_id, appointment_id, from_status, to_status, actor_role, actor_staff_id)
         SELECT ?1, ?2, ?4, ?4, ?5, ?6 WHERE ${GUARD}`,
      ).bind(...guard, current.status, actor.role, actor.staffId),
      db.prepare(
        `UPDATE appointments SET clinic_id = ?4, doctor_id = ?5, specialty_id = ?6, date = ?7, start_min = ?8,
           duration_min = ?9, version = version + 1 WHERE center_id = ?1 AND id = ?2 AND version = ?3`,
      ).bind(...guard, input.clinicId, input.doctorId, doctor.specialty_id, input.date, input.startMin,
        doctor.slot_minutes),
    ]);
    if (!results[3]?.meta.changes) throw stale();
  } catch (e) {
    if (slotTaken(e)) throw taken();
    throw e;
  }
  return { id, version: input.version + 1 };
}

export async function changeStatus(
  db: D1Database, centerId: string, id: string, input: { status: Status; version: number },
  actor: Actor, doctorId: string | null,
) {
  const current = await findAppointment(db, centerId, id, doctorId);
  if (current.version !== input.version) throw stale();
  if (!TRANSITIONS[current.status].includes(input.status)) {
    throw new ApiError(409, 'INVALID_STATE', 'Status change not allowed');
  }
  if ((input.status === 'arrived' || input.status === 'completed') && current.date > localNow(current.timezone).date) {
    throw new ApiError(409, 'INVALID_STATE', 'This appointment is in the future');
  }
  const guard = [centerId, id, input.version] as const;
  // Part of the write itself: a draft saved between the check and the batch still blocks a cancel.
  const hasVisit = () => db.prepare('SELECT 1 AS ok FROM visits WHERE center_id = ?1 AND appointment_id = ?2')
    .bind(centerId, id).first();
  const draftBlocks = () => new ApiError(409, 'VISIT_DRAFT', 'This appointment has a draft visit');
  if (input.status === 'cancelled' && (await hasVisit())) throw draftBlocks();
  const where = input.status === 'cancelled'
    ? `${GUARD} AND NOT EXISTS (SELECT 1 FROM visits v WHERE v.center_id = ?1 AND v.appointment_id = ?2)`
    : GUARD;
  const statements = [
    db.prepare(
      `INSERT INTO appointment_events (center_id, appointment_id, from_status, to_status, actor_role, actor_staff_id)
       SELECT ?1, ?2, ?4, ?5, ?6, ?7 WHERE ${where}`,
    ).bind(...guard, current.status, input.status, actor.role, actor.staffId),
  ];
  if (input.status === 'cancelled') {
    statements.push(
      db.prepare(`DELETE FROM appointment_slots WHERE center_id = ?1 AND appointment_id = ?2 AND ${where}`)
        .bind(...guard),
    );
  }
  statements.push(
    db.prepare(
      `UPDATE appointments SET status = ?4, version = version + 1
       WHERE center_id = ?1 AND id = ?2 AND version = ?3 AND ${where}`,
    ).bind(...guard, input.status),
  );
  const results = await db.batch(statements);
  if (!results[statements.length - 1]?.meta.changes) {
    if (input.status === 'cancelled' && (await hasVisit())) throw draftBlocks();
    throw stale();
  }
  return { id, status: input.status, version: input.version + 1 };
}

