import { z } from 'zod';

export const PAYMENT_METHODS = ['cash', 'card', 'wallet'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export interface TemplateField {
  key: string; label_ar: string; label_en: string; type: 'number' | 'text'; unit_ar?: string; unit_en?: string;
}
export interface Template { id: string; version: number; fields: TemplateField[] }

const id = z.string().min(1).max(64);
const text = (max: number) => z.string().trim().max(max);

/** Typed by the doctor as written text. Nothing here is suggested, calculated or interpreted. */
export const prescriptionItemSchema = z.object({
  name: text(120).min(1), dose: text(80), frequency: text(80), duration: text(80),
});
export type PrescriptionItem = z.infer<typeof prescriptionItemSchema>;

/**
 * A save replaces the whole draft, so every part is required: a missing one is an error,
 * never a silent erase. version 0 means "no draft yet".
 */
export const visitSchema = z.object({
  version: z.number().int().min(0),
  complaint: text(1000),
  diagnosis: text(1000),
  notes: text(2000),
  treatment: text(2000),
  fields: z.record(z.string().max(40), z.union([z.number().min(0).max(100_000), text(200)])),
  prescription: z.array(prescriptionItemSchema).max(20),
});
export type VisitInput = z.infer<typeof visitSchema>;

export const invoiceSchema = z.object({
  clinicId: id,
  appointmentId: id.optional(),
  patientId: id.optional(),
  services: z.array(z.object({ serviceId: id, qty: z.number().int().min(1).max(20) })).max(20)
    .refine((list) => new Set(list.map((s) => s.serviceId)).size === list.length, 'duplicate'),
  notes: z.string().trim().max(500).optional(),
})
  .refine((v) => !v.appointmentId !== !v.patientId, { path: ['appointmentId'], message: 'one_of' })
  .refine((v) => v.appointmentId || v.services.length > 0, { path: ['services'], message: 'empty' });
export type InvoiceInput = z.infer<typeof invoiceSchema>;

export const paymentSchema = z.object({
  amountMinor: z.number().int().positive().max(100_000_000),
  method: z.enum(PAYMENT_METHODS),
});
export type PaymentInput = z.infer<typeof paymentSchema>;

const page = z.coerce.number().int().min(1).max(1000).default(1);
export const pageQuery = z.object({ page });
export const clinicQuery = z.object({ clinicId: id });
export const invoicesQuery = z.object({
  clinicId: id.optional(), patientId: id.optional(), appointmentId: id.optional(), page,
});
