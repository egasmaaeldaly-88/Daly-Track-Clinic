import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toE164 } from '../shared';
import app from '../worker';
import { seedStatements } from '../worker/services/seed';
import { addDays, localNow, weekday } from '../shared/time';

const ORIGIN = 'https://demo.test';
const PUBLIC = '/api/public/centers/demo-center';
interface Opts { cookie?: string; body?: unknown; key?: string; ip?: string }
function call(method: 'GET' | 'POST', path: string, o: Opts = {}) {
  const headers = new Headers({ 'Content-Type': 'application/json', Origin: ORIGIN });
  if (o.cookie) headers.set('Cookie', o.cookie);
  if (o.key) headers.set('Idempotency-Key', o.key);
  if (o.ip) headers.set('CF-Connecting-IP', o.ip);
  return app.request(ORIGIN + path, { method, headers, body: o.body ? JSON.stringify(o.body) : undefined }, env);
}
const json = async <T = Record<string, never>>(r: Response) => (await r.json()) as T;
const code = async (r: Response) => (await json<{ error: { code: string } }>(r)).error.code;
const cookieOf = (r: Response) => r.headers.get('Set-Cookie')?.split(';')[0] ?? '';
async function as(role: 'owner' | 'receptionist' | 'doctor', staffId?: string) {
  const login = await call('POST', '/api/auth/login', { body: { code: env.ACCESS_CODE } });
  return cookieOf(await call('POST', '/api/auth/role', { cookie: cookieOf(login), body: { role, staffId } }));
}
const key = () => crypto.randomUUID();
const count = async (sql: string) => (await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${sql}`).first<{ n: number }>())!.n;
const reseed = (at?: Date) => env.DB.batch(seedStatements(at).map((s) => env.DB.prepare(s)));

/** A Sunday well past the seeded range: st-d2 (30 min) works that day in cl-ped. */
function sunday(from = 14) {
  let d = addDays(localNow('Africa/Cairo').date, from);
  while (weekday(d) !== 0) d = addDays(d, 1);
  return d;
}
const at = (startMin: number, date = sunday()) => ({ clinicId: 'cl-ped', doctorId: 'st-d2', date, startMin });
const staffBook = (cookie: string, startMin: number, k = key(), patientId = 'pt-001') =>
  call('POST', '/api/appointments', { cookie, key: k, body: { ...at(startMin), patientId } });
const book = (startMin: number, phone = '01012345678', o: Opts & { name?: string } = {}) =>
  call('POST', `${PUBLIC}/bookings`, {
    key: o.key ?? key(), ip: o.ip, body: { ...at(startMin), fullName: o.name ?? 'أحمد سمير', phone },
  });
const starts = async (date = sunday()) =>
  (await json<{ starts: number[] }>(
    await call('GET', `${PUBLIC}/availability?clinicId=cl-ped&doctorId=st-d2&date=${date}`),
  )).starts;

beforeEach(async () => {
  await env.DB.prepare('DELETE FROM rate_limits').run();
  await reseed();
});
afterEach(() => vi.useRealTimers());

describe('double booking', () => {
  it('lets one of two concurrent staff requests win, the other gets 409', async () => {
    const cookie = await as('receptionist');
    const res = await Promise.all([staffBook(cookie, 600), staffBook(cookie, 600, key(), 'pt-002')]);
    expect(res.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await code(res.find((r) => r.status === 409)!)).toBe('SLOT_TAKEN');
    expect(await count(`appointment_slots WHERE date = '${sunday()}'`)).toBe(2);
  });
  it('does the same for public bookings and leaves no orphan patient', async () => {
    const before = await count('patients');
    const res = await Promise.all([book(600, '01011111111'), book(600, '01022222222')]);
    expect(res.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await count('patients')).toBe(before + 1);
  });
  it('answers a double press with the same reference and refuses a reused key', async () => {
    const k = key();
    const res = await Promise.all([book(600, undefined, { key: k }), book(600, undefined, { key: k })]);
    expect(res.map((r) => r.status)).toEqual([201, 201]);
    const [a, b] = await Promise.all(res.map((r) => json<{ booking: { reference: string } }>(r)));
    expect(a!.booking.reference).toBe(b!.booking.reference);
    expect(await count(`appointments WHERE date = '${sunday()}'`)).toBe(1);
    expect(await code(await book(630, undefined, { key: k }))).toBe('IDEMPOTENCY_MISMATCH');
  });
  it('rejects times off the schedule, in the past, or without a key', async () => {
    expect(await code(await book(615))).toBe('INVALID_SLOT');
    expect(await code(await book(1020))).toBe('INVALID_SLOT');
    const past = await call('POST', `${PUBLIC}/bookings`, {
      key: key(), body: { ...at(600, '2020-01-05'), fullName: 'اسم', phone: '01012345678' },
    });
    expect(await code(past)).toBe('INVALID_SLOT');
    const noKey = await call('POST', `${PUBLIC}/bookings`, {
      body: { ...at(600), fullName: 'اسم', phone: '01012345678' },
    });
    expect(noKey.status).toBe(400);
  });
});

describe('edit, cancel and versions', () => {
  const make = async (cookie: string, startMin: number) =>
    (await json<{ appointment: { id: string } }>(await staffBook(cookie, startMin))).appointment.id;
  const move = (cookie: string, id: string, startMin: number, version: number) =>
    call('POST', `/api/appointments/${id}`, { cookie, body: { ...at(startMin), version } });
  const setStatus = (cookie: string, id: string, status: string, version: number) =>
    call('POST', `/api/appointments/${id}/status`, { cookie, body: { status, version } });

  it('frees and takes times on reschedule and cancel', async () => {
    const cookie = await as('receptionist');
    const id = await make(cookie, 600);
    expect(await starts()).not.toContain(600);
    expect((await move(cookie, id, 660, 1)).status).toBe(200);
    expect(await starts()).toContain(600);
    expect(await starts()).not.toContain(660);
    expect((await setStatus(cookie, id, 'cancelled', 2)).status).toBe(200);
    expect(await starts()).toContain(660);
    expect(await count(`appointment_events WHERE appointment_id = '${id}'`)).toBe(3);
    expect(await code(await setStatus(cookie, id, 'confirmed', 3))).toBe('INVALID_STATE');
    expect(await code(await move(cookie, id, 600, 3))).toBe('INVALID_STATE');
  });
  it('rejects a stale version without touching slots', async () => {
    const cookie = await as('owner');
    const id = await make(cookie, 600);
    const res = await Promise.all([move(cookie, id, 660, 1), move(cookie, id, 720, 1)]);
    expect(res.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await code(res.find((r) => r.status === 409)!)).toBe('STALE');
    expect(await count(`appointment_slots WHERE appointment_id = '${id}'`)).toBe(2);
    expect(await code(await setStatus(cookie, id, 'cancelled', 1))).toBe('STALE');
    expect(await count(`appointment_slots WHERE appointment_id = '${id}'`)).toBe(2);
  });
  it('keeps the old time when the new one is taken', async () => {
    const cookie = await as('owner');
    const id = await make(cookie, 600);
    await make(cookie, 660);
    expect(await code(await move(cookie, id, 660, 1))).toBe('SLOT_TAKEN');
    expect(await count(`appointment_slots WHERE appointment_id = '${id}' AND slot_min IN (600, 615)`)).toBe(2);
    expect(await count(`appointments WHERE id = '${id}' AND version = 1`)).toBe(1);
  });
  it('shows a public booking to reception', async () => {
    await book(600);
    const cookie = await as('receptionist');
    const r = await call('GET', `/api/appointments?date=${sunday()}&clinicId=cl-ped`, { cookie });
    expect((await json<{ appointments: unknown[] }>(r)).appointments).toMatchObject([
      { startMin: 600, source: 'online', status: 'scheduled', whatsappAllowed: true },
    ]);
  });
});

describe('access', () => {
  it('limits a doctor to own appointments and patients', async () => {
    const reception = await as('receptionist');
    const { appointment } = await json<{ appointment: { id: string } }>(await staffBook(reception, 600));
    const other = await as('doctor', 'st-d3');
    const list = await json<{ appointments: unknown[] }>(
      await call('GET', `/api/appointments?date=${sunday()}`, { cookie: other }),
    );
    expect(list.appointments).toEqual([]);
    const status = await call('POST', `/api/appointments/${appointment.id}/status`, {
      cookie: other, body: { status: 'confirmed', version: 1 },
    });
    expect(status.status).toBe(404);
    expect((await call('GET', '/api/patients/pt-001', { cookie: other })).status).toBe(404);
    expect((await call('GET', '/api/appointments?date=2027-01-01&clinicId=cl-ped', { cookie: other })).status).toBe(404);
    const mine = await as('doctor', 'st-d2');
    expect((await call('GET', '/api/patients/pt-001', { cookie: mine })).status).toBe(200);
    expect((await staffBook(mine, 660)).status).toBe(403);
  });
  it('isolates another center', async () => {
    await env.DB.batch([
      "INSERT OR IGNORE INTO centers VALUES ('ctr-x','other','آخر','Other')",
      "INSERT OR IGNORE INTO patients (id,center_id,file_no,full_name,name_key,phone_e164) VALUES ('pt-x','ctr-x',1,'X','x','+201099999999')",
    ].map((s) => env.DB.prepare(s)));
    const cookie = await as('owner');
    expect((await call('GET', '/api/patients/pt-x', { cookie })).status).toBe(404);
    expect((await staffBook(cookie, 600, key(), 'pt-x')).status).toBe(404);
    await reseed();
    expect(await count("patients WHERE id = 'pt-x'")).toBe(1);
  });
  it('gives allergies to the patient\'s doctor only, and others cannot erase them', async () => {
    const stored = () => env.DB.prepare("SELECT allergies FROM patients WHERE id = 'pt-000'").first('allergies');
    const doctorId = (await env.DB.prepare(
      "SELECT doctor_id FROM appointments WHERE patient_id = 'pt-000' AND status <> 'cancelled'",
    ).first<string>('doctor_id'))!;
    const doctor = await as('doctor', doctorId);
    const path = '/api/patients/pt-000';
    const set = await call('POST', `${path}/allergies`, { cookie: doctor, body: { allergies: 'لاكتوز' } });
    expect(set.status).toBe(200);
    expect(await (await call('GET', path, { cookie: doctor })).text()).toContain('لاكتوز');
    for (const role of ['owner', 'receptionist'] as const) {
      const cookie = await as(role);
      for (const url of [path, '/api/patients', `/api/appointments?date=${localNow('Africa/Cairo').date}`]) {
        expect(await (await call('GET', url, { cookie })).text()).not.toMatch(/allergies|لاكتوز/);
      }
      expect((await call('POST', `${path}/allergies`, { cookie, body: { allergies: '' } })).status).toBe(403);
      const edit = await call('POST', path, {
        cookie, body: { fullName: 'ليلى عبد الله', phone: '01000000000', allergies: null },
      });
      expect(edit.status).toBe(200);
      expect(await edit.text()).not.toContain('allergies');
      expect(await stored()).toBe('لاكتوز');
    }
  });
});

describe('phones and public privacy', () => {
  it('normalizes local, international and Arabic-digit forms to E.164', () => {
    for (const input of ['01012345678', '+201012345678', '00201012345678', '201012345678',
      '+20 010 1234-5678', '٠١٠١٢٣٤٥٦٧٨']) {
      expect(toE164(input), input).toBe('+201012345678');
    }
    for (const bad of ['123', '0101234567', '+2010123456789', 'abc']) expect(toE164(bad), bad).toBeNull();
  });
  it('matches one file for both forms and answers the same for a known or new phone', async () => {
    const first = await book(600, '01012345678');
    const before = await count('patients');
    const second = await book(630, '+201012345678');
    expect(await count('patients')).toBe(before);
    const sibling = await book(660, '01012345678', { name: 'سلمى أحمد' });
    expect(await count('patients')).toBe(before + 1);
    for (const r of [first, second, sibling]) {
      expect(r.status).toBe(201);
      expect(Object.keys((await json<{ booking: object }>(r)).booking)).toEqual(['reference', 'date', 'startMin']);
    }
  });
  it('caps upcoming online bookings per phone, also in parallel', async () => {
    const res = await Promise.all([600, 630, 660, 690, 720].map((m) => book(m)));
    expect(res.map((r) => r.status).sort()).toEqual([201, 201, 201, 429, 429]);
    expect(await code(res.find((r) => r.status === 429)!)).toBe('BOOKING_LIMIT');
  });
  it('caps online bookings per clinic per day', async () => {
    const today = localNow('Africa/Cairo').date;
    await env.DB.prepare(
      `UPDATE appointments SET created_on = ?1, source = 'online' WHERE id IN
       (SELECT id FROM appointments WHERE clinic_id = 'cl-ped' LIMIT 30)`,
    ).bind(today).run();
    expect(await code(await book(600))).toBe('CLINIC_DAY_FULL');
  });
});

describe('rate limits', () => {
  // Start of an hour, so a fixed window cannot roll over in the middle of a test.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Math.ceil(Date.now() / 3_600_000) * 3_600_000 + 1000);
  });
  const login = (accessCode: string, ip = '203.0.113.7') =>
    call('POST', '/api/auth/login', { ip, body: { code: accessCode } });
  it('counts wrong codes only and stores no plain IP', async () => {
    for (let i = 0; i < 8; i++) expect((await login(env.ACCESS_CODE)).status).toBe(200);
    for (let i = 0; i < 5; i++) expect((await login('wrong')).status).toBe(401);
    expect((await login('wrong')).status).toBe(429);
    expect((await login(env.ACCESS_CODE)).status).toBe(429);
    expect((await login(env.ACCESS_CODE, '203.0.113.8')).status).toBe(200);
    const { results } = await env.DB.prepare('SELECT * FROM rate_limits').all();
    expect(JSON.stringify(results)).not.toContain('203.0.113');
  });
  it('limits public bookings per IP without writing for refused ones', async () => {
    for (let i = 0; i < 10; i++) await book(600, '01012345678', { ip: '198.51.100.1' });
    const r = await book(630, '01012345678', { ip: '198.51.100.1' });
    expect(await code(r)).toBe('RATE_LIMITED');
    expect(await env.DB.prepare('SELECT MAX(count) AS n FROM rate_limits').first('n')).toBe(10);
  });
});

describe('Cairo time and daylight saving', () => {
  it('uses +2 in winter and +3 in summer', () => {
    const t = (iso: string) => localNow('Africa/Cairo', new Date(iso));
    expect(t('2027-04-29T07:30:00Z')).toEqual({ date: '2027-04-29', minutes: 570 });
    expect(t('2027-04-30T07:30:00Z')).toEqual({ date: '2027-04-30', minutes: 630 });
    expect(t('2027-10-28T07:30:00Z')).toEqual({ date: '2027-10-28', minutes: 630 });
    expect(t('2027-10-29T07:30:00Z')).toEqual({ date: '2027-10-29', minutes: 570 });
  });
  it.each([
    ['2027-04-29', 600], ['2027-04-30', 660], ['2027-10-28', 660], ['2027-10-29', 600],
  ])('offers no past time on %s', async (date, first) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(`${date}T07:30:00Z`));
    expect((await starts(date))[0]).toBe(first);
    const early = await call('POST', `${PUBLIC}/bookings`, {
      key: key(), body: { ...at(first - 30, date), fullName: 'اسم تجريبي', phone: '01012345678' },
    });
    expect(await code(early)).toBe('INVALID_SLOT');
  });
});

describe('seed and reset', () => {
  it('stays within D1 Free limits and keeps live rate limit rows', async () => {
    await env.DB.batch([
      "INSERT INTO rate_limits VALUES ('old', 1, 1)",
      "INSERT INTO rate_limits VALUES ('live', 1, 4000000000)",
    ].map((s) => env.DB.prepare(s)));
    const cookie = await as('owner');
    const r = await call('POST', '/api/admin/reset', { cookie, body: { confirm: 'RESET' } });
    expect(r.status).toBe(200);
    const out = await json<{ statements: number; rowsWritten: number }>(r);
    console.log('RESET', JSON.stringify(out), 'patients', await count('patients'),
      'appointments', await count('appointments'), 'slots', await count('appointment_slots'),
      'events', await count('appointment_events'));
    expect(out.statements).toBeLessThanOrEqual(45);
    expect(await count("rate_limits WHERE key = 'live'")).toBe(1);
    expect(await count("rate_limits WHERE key = 'old'")).toBe(0);
    expect(await count('appointments')).toBeGreaterThan(130);
    expect((await call('POST', '/api/admin/reset', { cookie: await as('receptionist') })).status).toBe(403);
  });
  it('works on every weekday, with a doctor in each clinic each day', async () => {
    for (let i = 0; i < 7; i++) await reseed(new Date(Date.UTC(2027, 0, 3 + i, 12)));
    for (const clinic of ['cl-ped', 'cl-int']) {
      expect(await count(`(SELECT DISTINCT weekday FROM doctor_schedules WHERE clinic_id = '${clinic}')`)).toBe(7);
    }
  });
});

describe('arrived, completed and walk-ins', () => {
  // Fixed clock: Sunday 2027-01-10, 10:10 in Cairo. st-d2 has 30-minute slots from 09:00.
  const TODAY = '2027-01-10';
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2027-01-10T08:10:00Z'));
    await reseed(new Date());
    await env.DB.batch(
      ['payments', 'invoice_lines', 'invoices', 'visits', 'appointment_events', 'appointment_slots', 'appointments'].map((t) => env.DB.prepare(`DELETE FROM ${t}`)),
    );
  });
  const make = (cookie: string, date: string, startMin: number) =>
    call('POST', '/api/appointments', { cookie, key: key(), body: { ...at(startMin, date), patientId: 'pt-001' } });

  it('allows arrived and completed only today or earlier', async () => {
    const cookie = await as('receptionist');
    const set = (id: string, status: string, version: number) =>
      call('POST', `/api/appointments/${id}/status`, { cookie, body: { status, version } });
    const idOf = async (r: Response) => (await json<{ appointment: { id: string } }>(r)).appointment.id;
    const tomorrow = await idOf(await make(cookie, '2027-01-11', 600));
    expect(await code(await set(tomorrow, 'arrived', 1))).toBe('INVALID_STATE');
    expect((await set(tomorrow, 'confirmed', 1)).status).toBe(200);
    expect(await code(await set(tomorrow, 'arrived', 2))).toBe('INVALID_STATE');
    const today = await idOf(await make(cookie, TODAY, 660));
    expect((await set(today, 'arrived', 1)).status).toBe(200);
    // completed is reached only by finishing the visit: see clinic.test.ts
    expect(await code(await set(today, 'completed', 2))).toBe('INVALID_STATE');
    await env.DB.prepare("UPDATE appointments SET date = '2027-01-09' WHERE id = ?1").bind(tomorrow).run();
    expect((await set(tomorrow, 'arrived', 2)).status).toBe(200);
  });
  it('lets staff, not the public, book a time that started and has not ended', async () => {
    for (const role of ['receptionist', 'owner'] as const) {
      const cookie = await as(role);
      const list = await json<{ starts: number[] }>(
        await call('GET', `/api/availability?clinicId=cl-ped&doctorId=st-d2&date=${TODAY}`, { cookie }),
      );
      expect(list.starts).not.toContain(570);
      expect(await code(await make(cookie, TODAY, 570))).toBe('INVALID_SLOT');
    }
    expect((await starts(TODAY))[0]).toBe(630);
    const online = await call('POST', `${PUBLIC}/bookings`, {
      key: key(), body: { ...at(600, TODAY), fullName: 'اسم تجريبي', phone: '01012345678' },
    });
    expect(await code(online)).toBe('INVALID_SLOT');
    expect((await make(await as('owner'), TODAY, 600)).status).toBe(201);
  });
});
