/* Owner only. Every total is computed in SQL. Days are Cairo days; payments are stored in UTC. */
import { DEMO_TIMEZONE, type Dashboard } from '../../shared';
import { addDays, dayStartUtc, localNow } from '../../shared/time';

export async function dashboard(
  db: D1Database, centerId: string, clinicId: string | null, at: Date = new Date(),
): Promise<Dashboard> {
  const today = localNow(DEMO_TIMEZONE, at).date;
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(today, i - 6);
    return [date, dayStartUtc(date, DEMO_TIMEZONE), dayStartUtc(addDays(date, 1), DEMO_TIMEZONE)];
  });
  const counts = await db.prepare(
    `SELECT COUNT(*) FILTER (WHERE status <> 'cancelled') AS appointments,
       COUNT(*) FILTER (WHERE status IN ('arrived','completed')) AS attended,
       (SELECT currency FROM clinics WHERE center_id = ?1 LIMIT 1) AS currency
     FROM appointments WHERE center_id = ?1 AND date = ?2 AND (?3 IS NULL OR clinic_id = ?3)`,
  ).bind(centerId, today, clinicId).first<{ appointments: number; attended: number; currency: string }>();
  // Online bookings made today from /book, whatever day they are for.
  const online = await db.prepare(
    `SELECT a.id, p.full_name AS patientName, a.date, a.start_min AS startMin, a.clinic_id AS clinicId,
       COUNT(*) OVER () AS total
     FROM appointments a JOIN patients p ON p.center_id = a.center_id AND p.id = a.patient_id
     WHERE a.center_id = ?1 AND a.source = 'online' AND a.created_on = ?2 AND a.status <> 'cancelled'
       AND (?3 IS NULL OR a.clinic_id = ?3)
     ORDER BY a.date, a.start_min, a.id LIMIT 60`,
  ).bind(centerId, today, clinicId).all<Dashboard['online']['items'][number] & { total: number }>();
  const week = await db.prepare(
    `SELECT json_extract(d.value, '$[0]') AS date,
       (SELECT COALESCE(SUM(y.amount_minor), 0) FROM payments y
         JOIN invoices i ON i.center_id = y.center_id AND i.id = y.invoice_id
         WHERE y.center_id = ?1 AND y.created_at >= json_extract(d.value, '$[1]')
           AND y.created_at < json_extract(d.value, '$[2]') AND (?3 IS NULL OR i.clinic_id = ?3)) AS collectedMinor
     FROM json_each(?2) d ORDER BY d.key`,
  ).bind(centerId, JSON.stringify(days), clinicId).all<Dashboard['week'][number]>();
  return {
    appointments: counts?.appointments ?? 0,
    attended: counts?.attended ?? 0,
    currency: counts?.currency ?? 'EGP',
    online: {
      total: online.results[0]?.total ?? 0,
      items: online.results.map((r) => ({
        id: r.id, patientName: r.patientName, date: r.date, startMin: r.startMin, clinicId: r.clinicId,
      })),
    },
    week: week.results,
  };
}
