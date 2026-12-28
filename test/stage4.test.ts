import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Dashboard, SettingsInput } from '../shared';
import { addDays, dayStartUtc, localNow, weekday } from '../shared/time';
import app from '../worker';
import { dashboard } from '../worker/services/dashboard';
import { seedStatements } from '../worker/services/seed';

const ORIGIN = 'https://demo.test';
const call = (method: 'GET' | 'POST', path: string, cookie = '', body?: unknown, key?: string) =>
  app.request(ORIGIN + path, {
    method,
    headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: cookie, ...(key && { 'Idempotency-Key': key }) },
    body: body ? JSON.stringify(body) : undefined,
  }, env);
const cookieOf = (r: Response) => r.headers.get('Set-Cookie')?.split(';')[0] ?? '';
async function as(role: 'owner' | 'receptionist' | 'doctor', staffId?: string) {
  const login = await call('POST', '/api/auth/login', '', { code: env.ACCESS_CODE });
  return cookieOf(await call('POST', '/api/auth/role', cookieOf(login), { role, staffId }));
}
const n = async (sql: string) => (await env.DB.prepare(sql).first<{ n: number }>())!.n;
const reseed = (at?: Date) => env.DB.batch(seedStatements(at).map((s) => env.DB.prepare(s)));
const read = async (cookie: string, query = '') =>
  (await (await call('GET', `/api/dashboard${query}`, cookie)).json()) as Dashboard;
const today = () => localNow('Africa/Cairo').date;

beforeEach(async () => {
  await env.DB.batch(['DELETE FROM rate_limits', 'DELETE FROM center_settings'].map((s) => env.DB.prepare(s)));
  await reseed();
});

describe('dashboard', () => {
  it('matches the rows, per clinic and for all clinics', async () => {
    const owner = await as('owner');
    const all = await read(owner);
    const where = `FROM appointments WHERE date = '${today()}'`;
    expect(all.appointments).toBe(await n(`SELECT COUNT(*) AS n ${where} AND status <> 'cancelled'`));
    expect(all.attended).toBe(await n(`SELECT COUNT(*) AS n ${where} AND status IN ('arrived','completed')`));
    const parts = [await read(owner, '?clinicId=cl-ped'), await read(owner, '?clinicId=cl-int')];
    expect(parts[0]!.appointments + parts[1]!.appointments).toBe(all.appointments);
    all.week.forEach((d, i) =>
      expect(parts[0]!.week[i]!.collectedMinor + parts[1]!.week[i]!.collectedMinor).toBe(d.collectedMinor));
    // Every seeded payment of the last 7 days is counted once.
    expect(all.week.reduce((s, d) => s + d.collectedMinor, 0)).toBe(await n(
      `SELECT SUM(amount_minor) AS n FROM payments WHERE substr(created_at,1,10) BETWEEN '${addDays(today(), -6)}' AND '${today()}'`));
  });

  it('has money on each of the last 7 days, whatever weekday the seed runs', async () => {
    for (let i = 0; i < 7; i++) {
      const at = new Date(Date.UTC(2027, 0, 3 + i, 12));
      await reseed(at);
      const { week } = await dashboard(env.DB, 'ctr-demo', null, at);
      expect(week.filter((d) => d.collectedMinor > 0)).toHaveLength(7);
    }
  });

  it('cuts days at Cairo midnight, in winter and in summer', async () => {
    expect(dayStartUtc('2027-01-10', 'Africa/Cairo')).toBe('2027-01-09 22:00:00');
    expect(dayStartUtc('2027-07-10', 'Africa/Cairo')).toBe('2027-07-09 21:00:00');
    const invoice = (await env.DB.prepare('SELECT id FROM invoices LIMIT 1').first<{ id: string }>())!.id;
    await env.DB.prepare('DELETE FROM payments').run();
    await env.DB.batch([['a', 100, '2027-01-09 21:59:59'], ['b', 200, '2027-01-09 22:00:00']].map(([id, amount, at]) =>
      env.DB.prepare(`INSERT INTO payments (id, center_id, invoice_id, amount_minor, method, actor_role, created_at)
        VALUES (?1, 'ctr-demo', ?2, ?3, 'cash', 'seed', ?4)`).bind(id, invoice, amount, at)));
    const { week } = await dashboard(env.DB, 'ctr-demo', null, new Date('2027-01-10T10:00:00Z'));
    expect(week.slice(-2).map((d) => d.collectedMinor)).toEqual([100, 200]);
  });

  it('counts online bookings made today, for any day, without cancelled ones', async () => {
    const owner = await as('owner');
    expect((await read(owner)).online.total).toBe(0);
    let date = addDays(today(), 10);
    while (weekday(date) !== 0) date = addDays(date, 1);
    const booked = await call('POST', '/api/public/centers/demo-center/bookings', '',
      { clinicId: 'cl-ped', doctorId: 'st-d2', date, startMin: 600, fullName: 'اسم تجريبي', phone: '01012345678' },
      crypto.randomUUID());
    expect(booked.status).toBe(201);
    const after = await read(owner);
    expect(after.online.total).toBe(1);
    expect(after.online.items[0]).toMatchObject({ date, startMin: 600 });
    await env.DB.prepare(`UPDATE appointments SET status = 'cancelled' WHERE id = ?1`).bind(after.online.items[0]!.id).run();
    expect((await read(owner)).online.total).toBe(0);
  });
});

describe('settings and reset', () => {
  const changed: SettingsInput = {
    center: { name_ar: 'مركز النور', name_en: 'Nour Center', phone: '0100 000 0000', address_ar: 'الجيزة', address_en: 'Giza' },
    clinics: [{ id: 'cl-ped', name_ar: 'أطفال النور', name_en: 'Nour Kids' }],
    doctors: [{ id: 'st-d1', name_ar: 'د. ندى', name_en: 'Dr. Nada' }],
  };

  it('refuses everyone but the owner', async () => {
    for (const cookie of [await as('receptionist'), await as('doctor', 'st-d1')]) {
      expect((await call('GET', '/api/settings', cookie)).status).toBe(403);
      expect((await call('POST', '/api/settings', cookie, changed)).status).toBe(403);
      expect((await call('GET', '/api/dashboard', cookie)).status).toBe(403);
      expect((await call('POST', '/api/admin/reset', cookie, { confirm: 'RESET' })).status).toBe(403);
    }
  });

  it('keeps saved settings through Reset, and needs the word', async () => {
    const owner = await as('owner');
    expect((await call('POST', '/api/settings', owner, changed)).status).toBe(200);
    expect((await call('POST', '/api/admin/reset', owner, { confirm: 'yes' })).status).toBe(400);
    expect((await call('POST', '/api/admin/reset', owner, { confirm: 'RESET' })).status).toBe(200);
    const saved = (await (await call('GET', '/api/settings', owner)).json()) as SettingsInput;
    expect(saved.center).toEqual(changed.center);
    expect(saved.clinics).toContainEqual(changed.clinics[0]);
    expect(saved.doctors).toContainEqual(changed.doctors[0]);
    expect(saved.doctors).toHaveLength(4);
    const open = await (await call('GET', '/api/public/centers/demo-center')).json();
    expect(open).toMatchObject({ center: { phone: '0100 000 0000' } });
  });

  it('allows five Resets a day', async () => {
    const owner = await as('owner');
    const status: number[] = [];
    for (let i = 0; i < 6; i++) status.push((await call('POST', '/api/admin/reset', owner, { confirm: 'RESET' })).status);
    expect(status).toEqual([200, 200, 200, 200, 200, 429]);
  });
});
