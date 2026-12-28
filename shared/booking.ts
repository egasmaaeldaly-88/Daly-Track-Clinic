import { z } from 'zod';

export const STATUSES = ['scheduled', 'confirmed', 'arrived', 'completed', 'cancelled'] as const;
export type Status = (typeof STATUSES)[number];
export const TRANSITIONS: Record<Status, readonly Status[]> = {
  scheduled: ['confirmed', 'arrived', 'cancelled'],
  confirmed: ['arrived', 'cancelled'],
  // completed is reached only by finishing the visit (POST /appointments/:id/visit/complete).
  arrived: ['cancelled'],
  completed: [],
  cancelled: [],
};
export const LIMITS = {
  phoneUpcomingOnline: 3,
  clinicOnlinePerDay: 30,
  publicDaysAhead: 30,
  loginFailures: { max: 5, windowSeconds: 600 },
  bookings: { max: 10, windowSeconds: 3600 },
  // One Reset writes about 4,500 rows of the 100,000 a day of the free plan. Counted per center, per UTC day.
  resets: { max: 5, windowSeconds: 86_400 },
} as const;

/** Egyptian numbers may be typed locally (010...). Others need a leading + or 00. */
export function toE164(input: string): string | null {
  let s = input
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[\s\-().]/g, '');
  if (s.startsWith('00')) s = `+${s.slice(2)}`;
  if (/^01\d{9}$/.test(s)) s = `+2${s}`;
  else if (/^201\d{9}$/.test(s)) s = `+${s}`;
  s = s.replace(/^\+200/, '+20');
  if (s.startsWith('+20') && s[3] === '1') return /^\+201[0125]\d{8}$/.test(s) ? s : null;
  return /^\+[1-9]\d{7,14}$/.test(s) ? s : null;
}

/** Search and matching key: ignores case, spacing, harakat and common Arabic letter variants. */
export const nameKey = (name: string) =>
  name.normalize('NFC').toLowerCase().replace(/[\u064B-\u0652\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ').trim();

const id = z.string().min(1).max(64);
export const dateSchema = z.iso.date();
const startMin = z.number().int().min(0).max(1425).multipleOf(15);
const fullName = z.string().trim().min(2).max(100);
const phone = z.string().max(30).transform((v, ctx) => {
  const e164 = toE164(v);
  if (!e164) {
    ctx.addIssue({ code: 'custom', message: 'phone' });
    return z.NEVER;
  }
  return e164;
});

// allergies is deliberately absent: z.object drops it, so these routes cannot write or clear it.
export const patientSchema = z.object({
  fullName,
  phone,
  sex: z.enum(['female', 'male']).nullable().optional(),
  birthDate: dateSchema.nullable().optional(),
});
export const allergiesSchema = z.object({ allergies: z.string().trim().max(500) });

const slot = { clinicId: id, doctorId: id, date: dateSchema, startMin };
export const appointmentSchema = z.object({ ...slot, patientId: id });
export const rescheduleSchema = z.object({ ...slot, version: z.number().int().positive() });
export const statusSchema = z.object({ status: z.enum(STATUSES), version: z.number().int().positive() });
export const bookingSchema = z.object({ ...slot, fullName, phone });
export const availabilityQuery = z.object({ clinicId: id, doctorId: id, date: dateSchema, excludeId: id.optional() });
export const dayQuery = z.object({ date: dateSchema, clinicId: id.optional() });
export const patientsQuery = z.object({
  q: z.string().max(100).default(''),
  page: z.coerce.number().int().min(1).max(1000).default(1),
});
export const DEMO_TIMEZONE = 'Africa/Cairo';
