import type { ApiErrorBody, Clinic, ClinicSettings, Doctor, ErrorCode, Me, Named, RoleInput, Status, Template, VisitInput, CenterInfo, Dashboard, SettingsInput, InvoiceInput, PaymentInput, PaymentMethod } from '../../shared';

export interface Appointment {
  id: string; clinicId: string; doctorId: string; patientId: string; patientName: string; phone: string;
  whatsappAllowed: boolean; date: string; startMin: number; durationMin: number; status: Status;
  source: 'staff' | 'online'; reference: string; version: number; hasPrescription?: boolean;
}
export interface Patient {
  id: string; fileNo: number; fullName: string; phone: string; sex: 'female' | 'male' | null;
  birthDate: string | null; whatsappAllowed: boolean; allergies?: string | null;
}
export interface PatientInput { fullName: string; phone: string; sex: Patient['sex']; birthDate: string | null }
export interface Slot { clinicId: string; doctorId: string; date: string; startMin: number }

const qs = (o: Record<string, string | number | undefined>) =>
  new URLSearchParams(Object.entries(o).flatMap(([k, v]) => (v === undefined ? [] : [[k, String(v)]]))).toString();
const id = encodeURIComponent;
const PUBLIC = '/public/centers/demo-center';

export class RequestError extends Error {
  constructor(readonly status: number, readonly code: ErrorCode) {
    super(code);
  }
}

async function request<T>(path: string, body?: unknown, key?: string): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: body === undefined ? {} : { 'Content-Type': 'application/json', ...(key && { 'Idempotency-Key': key }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as ApiErrorBody | null;
    throw new RequestError(res.status, data?.error.code ?? 'INTERNAL');
  }
  return (await res.json()) as T;
}

export const api = {
  center: () => request<{ center: CenterInfo }>('/center'),
  allSettings: () => request<SettingsInput>('/settings'),
  saveSettings: (input: SettingsInput) => request<SettingsInput>('/settings', input),
  dashboard: (clinicId?: string) => request<Dashboard>(`/dashboard?${qs({ clinicId })}`),
  reset: (confirm: string) => request<object>('/admin/reset', { confirm }),
  me: () => request<Me>('/auth/me'),
  login: (code: string) => request<Me>('/auth/login', { code }),
  logout: () => request<{ ok: true }>('/auth/logout', {}),
  setRole: (input: RoleInput) => request<Me>('/auth/role', input),
  doctors: () => request<{ doctors: Doctor[] }>('/auth/doctors'),
  clinics: () => request<{ clinics: Clinic[] }>('/clinics'),
  settings: (id: string) => request<{ settings: ClinicSettings }>(`/clinics/${encodeURIComponent(id)}/settings`),

  clinicDoctors: (clinicId: string) => request<{ doctors: Doctor[] }>(`/doctors?${qs({ clinicId })}`),
  availability: (q: { clinicId: string; doctorId: string; date: string; excludeId?: string }) =>
    request<{ starts: number[] }>(`/availability?${qs(q)}`),
  appointments: (date: string, clinicId?: string) =>
    request<{ appointments: Appointment[] }>(`/appointments?${qs({ date, clinicId })}`),
  book: (input: Slot & { patientId: string }, key: string) =>
    request<{ appointment: { id: string } }>('/appointments', input, key),
  reschedule: (appointmentId: string, input: Slot & { version: number }) =>
    request<object>(`/appointments/${id(appointmentId)}`, input),
  setStatus: (appointmentId: string, status: Status, version: number) =>
    request<object>(`/appointments/${id(appointmentId)}/status`, { status, version }),
  patients: (q: string, page: number) =>
    request<{ patients: Patient[]; hasMore: boolean }>(`/patients?${qs({ q, page })}`),
  patient: (patientId: string) => request<{ patient: Patient }>(`/patients/${id(patientId)}`),
  savePatient: (input: PatientInput, patientId?: string) =>
    request<{ patient: Patient }>(patientId ? `/patients/${id(patientId)}` : '/patients', input),
  saveAllergies: (patientId: string, allergies: string) =>
    request<{ patient: Patient }>(`/patients/${id(patientId)}/allergies`, { allergies }),
};

export interface VisitDoc extends VisitInput { state: 'draft' | 'completed'; date: string; id: string; doctorNameAr: string; doctorNameEn: string }
export interface VisitScreen {
  appointment: { clinicId: string; patientId: string; patientName: string; allergies: string | null };
  visit: VisitDoc | null; template: Template; canWrite: boolean;
}
export const visitApi = {
  prescription: (appointmentId: string) => request<{
    patientName: string; phone: string; whatsappAllowed: boolean; date: string;
    doctor: { name_ar: string; name_en: string }; clinic: { name_ar: string; name_en: string };
    medicines: { name: string; dose: string; frequency: string; duration: string }[];
  }>(`/appointments/${id(appointmentId)}/prescription`),
  open: (appointmentId: string) => request<VisitScreen>(`/appointments/${id(appointmentId)}/visit`),
  save: (appointmentId: string, input: VisitInput, finish: boolean) =>
    request<{ visit: VisitDoc }>(`/appointments/${id(appointmentId)}/visit${finish ? '/complete' : ''}`, input),
  history: (patientId: string) => request<{ visits: VisitDoc[] }>(`/patients/${id(patientId)}/visits`),
};

export const publicApi = {
  center: () => request<{ center: CenterInfo }>(PUBLIC),
  clinics: () => request<{ clinics: Clinic[] }>(`${PUBLIC}/clinics`),
  doctors: (clinicId: string) => request<{ doctors: Doctor[] }>(`${PUBLIC}/clinics/${id(clinicId)}/doctors`),
  availability: (q: { clinicId: string; doctorId: string; date: string }) =>
    request<{ starts: number[] }>(`${PUBLIC}/availability?${qs(q)}`),
  book: (input: Slot & { fullName: string; phone: string }, key: string) =>
    request<{ booking: { reference: string; date: string; startMin: number } }>(`${PUBLIC}/bookings`, input, key),
};

export interface Invoice {
  id: string; number: number; clinicNameAr: string; clinicNameEn: string; patientName: string; createdOn: string;
  currency: string; totalMinor: number; taxMinor: number; paidMinor: number; balanceMinor: number;
  status: 'unpaid' | 'partial' | 'paid';
  lines: { lineNo: number; name_ar: string; name_en: string; qty: number; totalMinor: number }[];
  payments: { id: string; amountMinor: number; method: PaymentMethod; createdAt: string }[];
  notes: string; phone: string; whatsappAllowed: boolean;
}
export const billingApi = {
  services: (clinicId: string) =>
    request<{ services: { id: string; name_ar: string; name_en: string }[] }>(`/services?${qs({ clinicId })}`),
  list: (q: { clinicId?: string; appointmentId?: string; page?: number }) =>
    request<{ invoices: Invoice[]; hasMore: boolean }>(`/invoices?${qs(q)}`),
  get: (invoiceId: string) => request<{ invoice: Invoice }>(`/invoices/${id(invoiceId)}`),
  create: (input: InvoiceInput, key: string) => request<{ invoice: Invoice }>('/invoices', input, key),
  pay: (invoiceId: string, input: PaymentInput, key: string) =>
    request<{ invoice: Invoice }>(`/invoices/${id(invoiceId)}/payments`, input, key),
};
export const patientAppointments = (patientId: string) =>
  request<{ appointments: (Named & { id: string; date: string; startMin: number; status: Status })[] }>(
    `/patients/${id(patientId)}/appointments`);
