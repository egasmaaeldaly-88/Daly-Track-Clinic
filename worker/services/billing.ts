/*
 * Owner and reception only. Nothing in this file reads a medical column: from a visit it takes the id alone.
 */
import type { InvoiceInput, PaymentInput } from '../../shared';
import { localNow } from '../../shared/time';
import { ApiError, notFound } from '../errors';
import { sha256 } from './appointments';

const PAGE = 20;
const mismatch = () => new ApiError(409, 'IDEMPOTENCY_MISMATCH', 'Key already used for a different request');
const invoiced = () => new ApiError(409, 'ALREADY_INVOICED', 'This appointment already has an invoice');

const HEAD = `SELECT i.id, i.number, i.clinic_id AS clinicId, c.name_ar AS clinicNameAr, c.name_en AS clinicNameEn,
    i.patient_id AS patientId, p.full_name AS patientName, p.phone_e164 AS phone, p.is_generated AS isGenerated, i.notes, p.file_no AS fileNo, i.appointment_id AS appointmentId,
    i.created_on AS createdOn, i.currency, i.subtotal_minor AS subtotalMinor, i.tax_rate AS taxRate,
    i.tax_minor AS taxMinor, i.total_minor AS totalMinor,
    (SELECT COALESCE(SUM(y.amount_minor), 0) FROM payments y
      WHERE y.center_id = i.center_id AND y.invoice_id = i.id) AS paidMinor
  FROM invoices i
  JOIN clinics c ON c.center_id = i.center_id AND c.id = i.clinic_id
  JOIN patients p ON p.center_id = i.center_id AND p.id = i.patient_id`;

interface Head { isGenerated: number; totalMinor: number; paidMinor: number; [k: string]: unknown }
const withBalance = ({ isGenerated, ...h }: Head) => ({
  ...h,
  whatsappAllowed: !isGenerated,
  balanceMinor: h.totalMinor - h.paidMinor,
  status: h.paidMinor >= h.totalMinor ? 'paid' : h.paidMinor > 0 ? 'partial' : 'unpaid',
});

export async function invoiceDetail(db: D1Database, centerId: string, id: string) {
  const head = await db.prepare(`${HEAD} WHERE i.center_id = ?1 AND i.id = ?2`).bind(centerId, id).first<Head>();
  if (!head) throw notFound();
  const lines = await db.prepare(
    `SELECT line_no AS lineNo, kind, name_ar, name_en, qty, unit_minor AS unitMinor, total_minor AS totalMinor
     FROM invoice_lines WHERE center_id = ?1 AND invoice_id = ?2 ORDER BY line_no`,
  ).bind(centerId, id).all();
  const payments = await db.prepare(
    `SELECT id, amount_minor AS amountMinor, method, simulated, created_at AS createdAt
     FROM payments WHERE center_id = ?1 AND invoice_id = ?2 ORDER BY created_at, rowid`,
  ).bind(centerId, id).all();
  return { ...withBalance(head), lines: lines.results, payments: payments.results };
}

export async function listInvoices(
  db: D1Database, centerId: string,
  q: { clinicId?: string; patientId?: string; appointmentId?: string; page: number },
) {
  const { results } = await db.prepare(
    `${HEAD} WHERE i.center_id = ?1 AND (?2 IS NULL OR i.clinic_id = ?2) AND (?3 IS NULL OR i.patient_id = ?3)
       AND (?4 IS NULL OR i.appointment_id = ?4)
     ORDER BY i.created_on DESC, i.created_at DESC, i.number DESC, i.id LIMIT ?5 OFFSET ?6`,
  ).bind(centerId, q.clinicId ?? null, q.patientId ?? null, q.appointmentId ?? null, PAGE + 1, (q.page - 1) * PAGE)
    .all<Head>();
  return { invoices: results.slice(0, PAGE).map(withBalance), page: q.page, hasMore: results.length > PAGE };
}

export const listServices = async (db: D1Database, centerId: string, clinicId: string) =>
  (await db.prepare(
    `SELECT id, name_ar, name_en, price_minor AS priceMinor FROM services
     WHERE center_id = ?1 AND clinic_id = ?2 AND active = 1 ORDER BY id`,
  ).bind(centerId, clinicId).all<{ id: string; name_ar: string; name_en: string; priceMinor: number }>()).results;

interface Line {
  serviceId: string | null; kind: 'consultation' | 'service'; name_ar: string; name_en: string;
  qty: number; unitMinor: number;
}

/** Prices always come from the database; the client sends only ids and quantities. */
export async function createInvoice(db: D1Database, centerId: string, input: InvoiceInput, key: string) {
  // An empty note is left out, so a request first sent to the previous version still matches.
  const hash = await sha256(JSON.stringify({ ...input, notes: input.notes || undefined }));
  const replay = async () => {
    const saved = await db.prepare(
      `SELECT id, request_hash AS hash FROM invoices WHERE center_id = ?1 AND clinic_id = ?2 AND idempotency_key = ?3`,
    ).bind(centerId, input.clinicId, key).first<{ id: string; hash: string }>();
    if (saved && saved.hash !== hash) throw mismatch();
    return saved?.id;
  };
  const before = await replay();
  if (before) return invoiceDetail(db, centerId, before);

  const clinic = await db.prepare(
    'SELECT currency, timezone, tax_rate AS taxRate FROM clinics WHERE center_id = ?1 AND id = ?2',
  ).bind(centerId, input.clinicId).first<{ currency: string; timezone: string; taxRate: number }>();
  if (!clinic) throw notFound();

  const lines: Line[] = [];
  let patientId = input.patientId ?? '';
  let visitId: string | null = null;
  if (input.appointmentId) {
    const a = await db.prepare(
      `SELECT a.patient_id AS patientId, a.status, d.fee_minor AS feeMinor,
         (SELECT v.id FROM visits v WHERE v.center_id = a.center_id AND v.appointment_id = a.id) AS visitId,
         (SELECT 1 FROM invoices i WHERE i.center_id = a.center_id AND i.appointment_id = a.id) AS billed
       FROM appointments a JOIN doctors d ON d.center_id = a.center_id AND d.staff_id = a.doctor_id
       WHERE a.center_id = ?1 AND a.id = ?2 AND a.clinic_id = ?3`,
    ).bind(centerId, input.appointmentId, input.clinicId)
      .first<{ patientId: string; status: string; feeMinor: number; visitId: string | null; billed: number | null }>();
    if (!a) throw notFound();
    if (a.billed) throw invoiced();
    if (a.status !== 'completed') throw new ApiError(409, 'INVALID_STATE', 'The visit is not finished');
    patientId = a.patientId;
    visitId = a.visitId;
    lines.push({
      serviceId: null, kind: 'consultation', name_ar: 'كشف', name_en: 'Consultation', qty: 1, unitMinor: a.feeMinor,
    });
  } else if (!(await db.prepare('SELECT 1 AS ok FROM patients WHERE center_id = ?1 AND id = ?2')
    .bind(centerId, patientId).first())) {
    throw notFound();
  }

  const catalogue = await listServices(db, centerId, input.clinicId);
  for (const { serviceId, qty } of input.services) {
    const s = catalogue.find((x) => x.id === serviceId);
    if (!s) throw notFound();
    lines.push({ serviceId, kind: 'service', name_ar: s.name_ar, name_en: s.name_en, qty, unitMinor: s.priceMinor });
  }

  const subtotal = lines.reduce((sum, l) => sum + l.qty * l.unitMinor, 0);
  const tax = Math.round(subtotal * clinic.taxRate);
  const id = crypto.randomUUID();
  try {
    await db.batch([
      db.prepare(
        `INSERT INTO invoices (id, center_id, clinic_id, patient_id, appointment_id, visit_id, number, currency,
           subtotal_minor, tax_rate, tax_minor, total_minor, idempotency_key, request_hash, created_on, notes)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6,
           (SELECT COALESCE(MAX(number), 0) + 1 FROM invoices WHERE center_id = ?2 AND clinic_id = ?3),
           ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15)`,
      ).bind(id, centerId, input.clinicId, patientId, input.appointmentId ?? null, visitId, clinic.currency,
        subtotal, clinic.taxRate, tax, subtotal + tax, key, hash, localNow(clinic.timezone).date, input.notes ?? ''),
      db.prepare(
        `INSERT INTO invoice_lines (center_id, invoice_id, line_no, service_id, kind, name_ar, name_en, qty,
           unit_minor, total_minor)
         SELECT ?1, ?2, key + 1, json_extract(value, '$.serviceId'), json_extract(value, '$.kind'),
           json_extract(value, '$.name_ar'), json_extract(value, '$.name_en'), json_extract(value, '$.qty'),
           json_extract(value, '$.unitMinor'), json_extract(value, '$.qty') * json_extract(value, '$.unitMinor')
         FROM json_each(?3)`,
      ).bind(centerId, id, JSON.stringify(lines)),
    ]);
  } catch (e) {
    const winner = await replay();
    if (winner) return invoiceDetail(db, centerId, winner);
    // Ask the database, not the error text: two unique keys fail here and SQLite names only one of them.
    if (input.appointmentId && (await db.prepare('SELECT 1 AS ok FROM invoices WHERE center_id = ?1 AND appointment_id = ?2')
      .bind(centerId, input.appointmentId).first())) throw invoiced();
    throw e;
  }
  return invoiceDetail(db, centerId, id);
}

/** The balance test is inside the INSERT, so parallel payments cannot exceed the total. */
export async function addPayment(
  db: D1Database, centerId: string, invoiceId: string, input: PaymentInput, key: string, role: string,
) {
  await invoiceDetail(db, centerId, invoiceId); // 404 before anything else
  const hash = await sha256(JSON.stringify(input));
  const replayed = async () => {
    const saved = await db.prepare(
      'SELECT request_hash AS hash FROM payments WHERE center_id = ?1 AND invoice_id = ?2 AND idempotency_key = ?3',
    ).bind(centerId, invoiceId, key).first<{ hash: string }>();
    if (saved && saved.hash !== hash) throw mismatch();
    return !!saved;
  };
  if (!(await replayed())) {
    const result = await db.prepare(
      `INSERT INTO payments (id, center_id, invoice_id, amount_minor, method, idempotency_key, request_hash, actor_role)
       SELECT ?1, i.center_id, i.id, ?4, ?5, ?6, ?7, ?8 FROM invoices i
       WHERE i.center_id = ?2 AND i.id = ?3 AND ?4 <= i.total_minor -
         (SELECT COALESCE(SUM(amount_minor), 0) FROM payments WHERE center_id = ?2 AND invoice_id = ?3)
       ON CONFLICT (center_id, invoice_id, idempotency_key) DO NOTHING`,
    ).bind(crypto.randomUUID(), centerId, invoiceId, input.amountMinor, input.method, key, hash, role).run();
    // No row: either a twin request saved it first, or the amount is more than what is left.
    if (!result.meta.changes && !(await replayed())) {
      throw new ApiError(409, 'OVERPAYMENT', 'The amount is more than the balance');
    }
  }
  return invoiceDetail(db, centerId, invoiceId);
}
