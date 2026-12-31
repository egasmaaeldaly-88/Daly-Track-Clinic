import { z } from 'zod';

export const ROLES = ['owner', 'doctor', 'receptionist'] as const;
export type Role = (typeof ROLES)[number];

/** Deny by default: a role can do only what is listed here. */
export const PERMISSIONS = {
  'clinics:read': ['owner', 'doctor', 'receptionist'],
  'clinics:settings': ['owner'],
  'patients:read': ['owner', 'doctor', 'receptionist'],
  'patients:write': ['owner', 'receptionist'],
  'patients:medical': ['doctor'],
  'appointments:read': ['owner', 'doctor', 'receptionist'],
  'appointments:write': ['owner', 'receptionist'],
  'appointments:status': ['owner', 'doctor', 'receptionist'],
  'visits:read': ['doctor'],
  'visits:write': ['doctor'],
  'prescriptions:read': ['doctor', 'receptionist'],
  'billing:read': ['owner', 'receptionist'],
  'billing:write': ['owner', 'receptionist'],
  'admin:reset': ['owner'],
  'dashboard:read': ['owner'],
} as const satisfies Record<string, readonly Role[]>;
export type Permission = keyof typeof PERMISSIONS;
export const can = (role: Role, p: Permission) => (PERMISSIONS[p] as readonly Role[]).includes(role);

export const ERROR_CODES = [
  'VALIDATION', 'UNAUTHENTICATED', 'INVALID_CODE', 'FORBIDDEN', 'ROLE_REQUIRED',
  'BAD_ORIGIN', 'NOT_FOUND', 'CONFIG', 'INTERNAL',
  'SLOT_TAKEN', 'STALE', 'INVALID_STATE', 'INVALID_SLOT', 'IDEMPOTENCY_MISMATCH',
  'RATE_LIMITED', 'BOOKING_LIMIT', 'CLINIC_DAY_FULL',
  'VISIT_STALE', 'VISIT_COMPLETED', 'VISIT_DRAFT', 'ALREADY_INVOICED', 'OVERPAYMENT',
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];
export interface ApiErrorBody {
  error: { code: ErrorCode; message: string; fields?: Record<string, string>; requestId: string };
}

// z.object strips unknown keys, so a client-sent center_id never reaches a service.
export const loginSchema = z.object({ code: z.string().min(1).max(200) });
export const roleSchema = z.discriminatedUnion('role', [
  z.object({ role: z.literal('owner') }),
  z.object({ role: z.literal('receptionist') }),
  z.object({ role: z.literal('doctor'), staffId: z.string().min(1).max(64) }),
]);
export type RoleInput = z.infer<typeof roleSchema>;

export interface Me { role: Role | null; staffId: string | null; expiresAt: number }
export interface Named { id: string; name_ar: string; name_en: string }
export type Clinic = Named;
export type Doctor = Named;
export interface ClinicSettings {
  clinicId: string; country: string; currency: string; timezone: string; taxRate: number;
}

export * from './booking';
export * from './clinic';
export * from './settings';
