import { z } from 'zod';

export const RESET_WORD = 'RESET';
export const resetSchema = z.object({ confirm: z.literal(RESET_WORD) });

const name = z.string().trim().min(2).max(80);
const named = z.object({ id: z.string().min(1).max(64), name_ar: name, name_en: name });
export const settingsSchema = z.object({
  center: z.object({
    name_ar: name,
    name_en: name,
    phone: z.string().trim().max(30).regex(/^[0-9+() -]*$/),
    address_ar: z.string().trim().max(160),
    address_en: z.string().trim().max(160),
  }),
  clinics: z.array(named).max(10),
  doctors: z.array(named).max(20),
});
export type SettingsInput = z.infer<typeof settingsSchema>;
export type CenterInfo = SettingsInput['center'];

export interface Dashboard {
  appointments: number;
  attended: number;
  currency: string;
  online: { total: number; items: { id: string; patientName: string; date: string; startMin: number; clinicId: string }[] };
  /** Oldest first; the last entry is today. */
  week: { date: string; collectedMinor: number }[];
}
