import { env } from 'cloudflare:workers';
import { serializeSigned } from 'hono/utils/cookie';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import app from '../worker';
import { seedStatements } from '../worker/services/seed';

const ORIGIN = 'https://demo.test';
function call(method: 'GET' | 'POST', path: string, cookie: string, body?: unknown, key?: string) {
  const headers = new Headers({ 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: cookie });
  if (key) headers.set('Idempotency-Key', key);
  return app.request(ORIGIN + path, { method, headers, body: body ? JSON.stringify(body) : undefined }, env);
}
type Any = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const json = async (r: Response) => (await r.json()) as Any;
const code = async (r: Response) => (await json(r)).error.code as string;
const cookieOf = (r: Response) => r.headers.get('Set-Cookie')?.split(';')[0] ?? '';
async function as(role: 'owner' | 'receptionist' | 'doctor', staffId?: string) {
  const login = await call('POST', '/api/auth/login', '', { code: env.ACCESS_CODE });
  return cookieOf(await call('POST', '/api/auth/role', cookieOf(login), { role, staffId }));
}
const key = () => crypto.randomUUID();
const run = (sql: string) => env.DB.prepare(sql).run();
const one = async (sql: string) => (await env.DB.prepare(sql).first<Any>())!;
const count = async (from: string) => (await one(`SELECT COUNT(*) AS n FROM ${from}`)).n as number;

// Tuesday 10:00 in Cairo: st-d1, st-d2 and st-d4 work in cl-ped, st-d3 in cl-int.
const TODAY = '2027-01-12';
async function arrived(doctorId = 'st-d2', startMin = 660, patientId = 'pt-001', clinicId = 'cl-ped') {
  const cookie = await as('receptionist');
  const made = await call('POST', '/api/appointments', cookie,
    { clinicId, doctorId, date: TODAY, startMin, patientId }, key());
  const id = (await json(made)).appointment.id as string;
  expect((await call('POST', `/api/appointments/${id}/status`, cookie, { status: 'arrived', version: 1 })).status).toBe(200);
  return id;
}
const content = (version: number, extra: Any = {}) => ({
  version, complaint: 'شكوى سرية', diagnosis: 'تشخيص سري', notes: '', treatment: 'متابعة',
  fields: { weight: 18 }, prescription: [{ name: 'دواء تجريبي', dose: 'جرعة', frequency: 'تكرار', duration: 'مدة' }],
  ...extra,
});
const save = (cookie: string, id: string, body: unknown) => call('POST', `/api/appointments/${id}/visit`, cookie, body);
const finish = (cookie: string, id: string, body: unknown) =>
  call('POST', `/api/appointments/${id}/visit/complete`, cookie, body);
const statusOf = async (id: string) => (await one(`SELECT status, version FROM appointments WHERE id = '${id}'`));
async function completed() {
  const id = await arrived();
  expect((await finish(await as('doctor', 'st-d2'), id, content(0))).status).toBe(200);
  return id;
}
const bill = (cookie: string, body: Any, k = key()) =>
  call('POST', '/api/invoices', cookie, { clinicId: 'cl-ped', services: [], ...body }, k);
const pay = (cookie: string, id: string, amountMinor: number, k = key(), method = 'cash') =>
  call('POST', `/api/invoices/${id}/payments`, cookie, { amountMinor, method }, k);

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${TODAY}T08:00:00Z`));
  await run('DELETE FROM rate_limits');
  await env.DB.batch(seedStatements(new Date()).map((s) => env.DB.prepare(s)));
  await env.DB.batch(
    ['payments', 'invoice_lines', 'invoices', 'visits', 'appointment_events', 'appointment_slots', 'appointments']
      .map((t) => env.DB.prepare(`DELETE FROM ${t}`)),
  );
});
afterEach(() => vi.useRealTimers());

describe('arrive, examine, prescribe, invoice, pay', () => {
  it('runs end to end', async () => {
    const id = await arrived();
    const doctor = await as('doctor', 'st-d2');
    const open = await json(await call('GET', `/api/appointments/${id}/visit`, doctor));
    expect(open.visit).toBe(null);
    expect(open.canWrite).toBe(true);
    expect((await save(doctor, id, content(0))).status).toBe(200);
    expect((await statusOf(id)).status).toBe('arrived');
    const done = await json(await finish(doctor, id, content(1)));
    expect(done.visit.state).toBe('completed');
    expect(done.visit.templateVersion).toBe(1);
    expect((await statusOf(id)).status).toBe('completed');
    expect(await count(`appointment_events WHERE appointment_id = '${id}' AND to_status = 'completed'`)).toBe(1);

    const desk = await as('receptionist');
    const made = await bill(desk, { appointmentId: id, services: [{ serviceId: 'srv-ped-neb', qty: 2 }] });
    expect(made.status).toBe(201);
    const { invoice } = await json(made);
    expect(invoice.totalMinor).toBe(35000 + 2 * 10000);
    const part = await json(await pay(desk, invoice.id, 20000));
    expect(part.invoice.status).toBe('partial');
    const full = await json(await pay(desk, invoice.id, 35000, key(), 'wallet'));
    expect(full.invoice.status).toBe('paid');
    expect(full.invoice.balanceMinor).toBe(0);
  });
});

describe('medical access', () => {
  it('never reaches owner or reception', async () => {
    const id = await completed();
    const visit = await one(`SELECT id FROM visits WHERE appointment_id = '${id}'`);
    for (const role of ['owner', 'receptionist'] as const) {
      const cookie = await as(role);
      for (const path of [`/api/appointments/${id}/visit`, `/api/visits/${visit.id}`, '/api/patients/pt-001/visits']) {
        expect((await call('GET', path, cookie)).status).toBe(403);
      }
      expect((await save(cookie, id, content(1))).status).toBe(403);
      expect((await finish(cookie, id, content(1))).status).toBe(403);
      const made = await bill(cookie, { patientId: 'pt-001', services: [{ serviceId: 'srv-ped-neb', qty: 1 }] });
      const texts = [
        await made.text(),
        await (await call('GET', '/api/invoices', cookie)).text(),
        await (await call('GET', '/api/patients/pt-001', cookie)).text(),
        await (await call('GET', `/api/appointments?date=${TODAY}`, cookie)).text(),
      ];
      expect(texts.join('')).not.toContain('سري');
      expect(texts.join('')).not.toContain('allergies');
    }
  });
  it('hides the visit from another clinic and from a colleague without the patient', async () => {
    const id = await completed();
    const visit = await one(`SELECT id FROM visits WHERE appointment_id = '${id}'`);
    for (const staffId of ['st-d3', 'st-d1']) {
      const cookie = await as('doctor', staffId);
      for (const path of [`/api/appointments/${id}/visit`, `/api/visits/${visit.id}`, '/api/patients/pt-001/visits']) {
        expect((await call('GET', path, cookie)).status).toBe(404);
      }
      expect((await save(cookie, id, content(1))).status).toBe(404);
    }
    // A patient of st-d3 in the other clinic still shows nothing from pediatrics.
    await arrived('st-d3', 660, 'pt-001', 'cl-int');
    const other = await as('doctor', 'st-d3');
    expect((await call('GET', `/api/visits/${visit.id}`, other)).status).toBe(404);
    expect((await json(await call('GET', '/api/patients/pt-001/visits', other))).visits).toEqual([]);
  });
  it('lets a colleague of the clinic with the patient read but not write', async () => {
    const id = await arrived();
    await save(await as('doctor', 'st-d2'), id, content(0));
    await arrived('st-d1', 720);
    const colleague = await as('doctor', 'st-d1');
    expect((await call('GET', `/api/appointments/${id}/visit`, colleague)).status).toBe(200);
    expect((await save(colleague, id, content(1))).status).toBe(403);
    expect((await finish(colleague, id, content(1))).status).toBe(403);
  });
  it('refuses billing to a doctor', async () => {
    const doctor = await as('doctor', 'st-d2');
    expect((await call('GET', '/api/invoices', doctor)).status).toBe(403);
    expect((await bill(doctor, { patientId: 'pt-001' })).status).toBe(403);
  });
});

describe('templates', () => {
  it('follow the clinic, not the doctor specialty', async () => {
    const id = await arrived('st-d4', 660);
    const doctor = await as('doctor', 'st-d4');
    const open = await json(await call('GET', `/api/appointments/${id}/visit`, doctor));
    expect(open.template.id).toBe('tpl-ped-1');
    expect(await code(await save(doctor, id, content(0, { fields: { pulse: 70 } })))).toBe('VALIDATION');
  });
  it('keeps the version a draft started with', async () => {
    const id = await arrived();
    const doctor = await as('doctor', 'st-d2');
    await save(doctor, id, content(0));
    await run(`INSERT INTO consultation_templates VALUES ('tpl-ped-2','ctr-demo','sp-ped',2,'[]')`);
    expect((await json(await save(doctor, id, content(1)))).visit.templateVersion).toBe(1);
  });
});

describe('appointment status', () => {
  it('completes only through the visit and keeps a drafted appointment', async () => {
    const id = await arrived();
    const desk = await as('receptionist');
    const set = (status: string) => call('POST', `/api/appointments/${id}/status`, desk, { status, version: 2 });
    expect(await code(await set('completed'))).toBe('INVALID_STATE');
    await save(await as('doctor', 'st-d2'), id, content(0));
    for (const cookie of [desk, await as('owner'), await as('doctor', 'st-d2')]) {
      const r = await call('POST', `/api/appointments/${id}/status`, cookie, { status: 'cancelled', version: 2 });
      expect(await code(r)).toBe('VISIT_DRAFT');
    }
    expect((await statusOf(id)).status).toBe('arrived');
    expect(await count(`appointment_slots WHERE appointment_id = '${id}'`)).toBe(2);
  });
  it('never leaves a cancelled appointment with a draft when both race', async () => {
    const id = await arrived();
    const desk = await as('receptionist');
    const doctor = await as('doctor', 'st-d2');
    await Promise.all([
      call('POST', `/api/appointments/${id}/status`, desk, { status: 'cancelled', version: 2 }),
      save(doctor, id, content(0)),
    ]);
    const cancelled = (await statusOf(id)).status === 'cancelled';
    expect(await count(`visits WHERE appointment_id = '${id}'`)).toBe(cancelled ? 0 : 1);
  });
});

describe('not losing a draft', () => {
  it('refuses a stale version without writing, and accepts a repeat of the saved request', async () => {
    const id = await arrived();
    const doctor = await as('doctor', 'st-d2');
    await save(doctor, id, content(0));
    await save(doctor, id, content(1, { notes: 'الأحدث' }));
    expect(await code(await save(doctor, id, content(1, { notes: 'قديم' })))).toBe('VISIT_STALE');
    expect(await code(await finish(doctor, id, content(1, { notes: 'قديم' })))).toBe('VISIT_STALE');
    expect((await statusOf(id)).status).toBe('arrived');
    const again = await json(await save(doctor, id, content(1, { notes: 'الأحدث' })));
    expect(again.visit.version).toBe(2);
  });
  it('writes nothing for an expired session', async () => {
    const id = await arrived();
    await save(await as('doctor', 'st-d2'), id, content(0));
    const expired = (await serializeSigned('daly_session',
      JSON.stringify({ centerId: 'ctr-demo', role: 'doctor', staffId: 'st-d2', exp: 1 }), env.SESSION_SECRET))
      .split(';')[0]!;
    expect(await code(await save(expired, id, content(1, { notes: 'x' })))).toBe('UNAUTHENTICATED');
    expect((await one(`SELECT notes, version FROM visits WHERE appointment_id = '${id}'`)).version).toBe(1);
  });
  it('rejects a partial document instead of erasing the rest', async () => {
    const id = await arrived();
    const doctor = await as('doctor', 'st-d2');
    await save(doctor, id, content(0));
    expect(await code(await save(doctor, id, { version: 1, notes: 'x' }))).toBe('VALIDATION');
  });
  it('never changes a finished visit', async () => {
    const id = await completed();
    const doctor = await as('doctor', 'st-d2');
    const before = await one(`SELECT * FROM visits WHERE appointment_id = '${id}'`);
    expect(await code(await save(doctor, id, content(1, { notes: 'x' })))).toBe('VISIT_COMPLETED');
    expect(await code(await finish(doctor, id, content(1, { notes: 'x' })))).toBe('VISIT_COMPLETED');
    expect((await finish(doctor, id, content(0))).status).toBe(200); // lost answer, sent again
    expect(await one(`SELECT * FROM visits WHERE appointment_id = '${id}'`)).toEqual(before);
    expect((await statusOf(id)).version).toBe(3);
  });
});

describe('invoices and payments', () => {
  it('bills an appointment once, only after the visit', async () => {
    const desk = await as('receptionist');
    const open = await arrived('st-d2', 720);
    expect(await code(await bill(desk, { appointmentId: open }))).toBe('INVALID_STATE');
    const id = await completed();
    const res = await Promise.all([bill(desk, { appointmentId: id }), bill(desk, { appointmentId: id })]);
    expect(res.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await code(res.find((r) => r.status === 409)!)).toBe('ALREADY_INVOICED');
    expect(await count('invoice_lines')).toBe(1);
  });
  it('repeats safely with the same key and refuses the key for something else', async () => {
    const desk = await as('receptionist');
    const k = key();
    const body = { patientId: 'pt-001', services: [{ serviceId: 'srv-ped-neb', qty: 1 }] };
    const first = await json(await bill(desk, body, k));
    expect((await json(await bill(desk, body, k))).invoice.id).toBe(first.invoice.id);
    expect(await code(await bill(desk, { ...body, patientId: 'pt-002' }, k))).toBe('IDEMPOTENCY_MISMATCH');
    const p = key();
    await pay(desk, first.invoice.id, 4000, p);
    await pay(desk, first.invoice.id, 4000, p);
    expect(await count('payments')).toBe(1);
    expect(await code(await pay(desk, first.invoice.id, 5000, p))).toBe('IDEMPOTENCY_MISMATCH');
  });
  it('takes no foreign service, price or fraction', async () => {
    const desk = await as('owner');
    const foreign = { patientId: 'pt-001', services: [{ serviceId: 'srv-int-ecg', qty: 1 }] };
    expect((await bill(desk, foreign)).status).toBe(404);
    const priced = { patientId: 'pt-001', services: [{ serviceId: 'srv-ped-neb', qty: 1, priceMinor: 1 }] };
    const { invoice } = await json(await bill(desk, priced));
    expect(invoice.totalMinor).toBe(10000);
    expect(await code(await pay(desk, invoice.id, 10.5))).toBe('VALIDATION');
  });
  it('never takes more than the balance, even in parallel', async () => {
    const desk = await as('receptionist');
    const { invoice } = await json(await bill(desk,
      { patientId: 'pt-001', services: [{ serviceId: 'srv-ped-neb', qty: 1 }] }));
    expect(await code(await pay(desk, invoice.id, 10001))).toBe('OVERPAYMENT');
    const res = await Promise.all([pay(desk, invoice.id, 7000), pay(desk, invoice.id, 7000)]);
    expect(res.map((r) => r.status).sort()).toEqual([201, 409]);
    expect((await one('SELECT SUM(amount_minor) AS n FROM payments')).n).toBe(7000);
  });
});

describe('patient appointments', () => {
  it('shows a doctor only their own, and never another patient', async () => {
    await arrived('st-d2', 660);
    await arrived('st-d1', 720);
    const list = async (cookie: string) => call('GET', '/api/patients/pt-001/appointments', cookie);
    expect((await json(await list(await as('receptionist')))).appointments.length).toBe(2);
    expect((await json(await list(await as('doctor', 'st-d2')))).appointments.length).toBe(1);
    expect((await list(await as('doctor', 'st-d3'))).status).toBe(404);
  });
});

describe('seeded history', () => {
  it('is consistent and fits one Reset', async () => {
    await env.DB.batch(seedStatements(new Date()).map((s) => env.DB.prepare(s)));
    const r = await call('POST', '/api/admin/reset', await as('owner'), { confirm: 'RESET' });
    expect(r.status).toBe(200);
    const out = await json(r);
    console.log('RESET', JSON.stringify(out), 'visits', await count('visits'), 'invoices', await count('invoices'));
    expect(out.statements).toBeLessThanOrEqual(45);
    expect(await count('visits')).toBe(await count("appointments WHERE status = 'completed'"));
    expect(await count('invoices')).toBeGreaterThan(0);
    expect(await count('invoices')).toBeLessThan(await count('visits'));
    expect(await count(`invoices i WHERE i.total_minor <>
      (SELECT SUM(total_minor) FROM invoice_lines l WHERE l.invoice_id = i.id)`)).toBe(0);
    expect(await count(`invoices i WHERE i.total_minor <
      (SELECT COALESCE(SUM(amount_minor),0) FROM payments p WHERE p.invoice_id = i.id)`)).toBe(0);
  });
});

describe('documents', () => {
  it('gives reception and owner nothing medical beyond the approved drug list', async () => {
    const id = await arrived();
    const doctor = await as('doctor', 'st-d2');
    const desk = await as('receptionist');
    const owner = await as('owner');
    await run("UPDATE patients SET allergies = 'ZZALG' WHERE id = 'pt-001'");
    const secret = content(0, { complaint: 'ZZC', diagnosis: 'ZZD', notes: 'ZZN', treatment: 'ZZT', fields: { weight: 77 } });
    const draft = await json(await call('POST', `/api/appointments/${id}/visit`, doctor, secret));
    const rx = `/api/appointments/${id}/prescription`;
    expect((await call('GET', rx, desk)).status).toBe(404);
    expect((await call('POST', `/api/appointments/${id}/visit/complete`, doctor,
      { ...secret, version: draft.visit.version })).status).toBe(200);

    const shown = await json(await call('GET', rx, desk));
    expect(Object.keys(shown).sort()).toEqual(
      ['clinic', 'date', 'doctor', 'medicines', 'patientName', 'phone', 'whatsappAllowed']);
    expect(Object.keys(shown.medicines[0]).sort()).toEqual(['dose', 'duration', 'frequency', 'name']);
    expect((await call('GET', rx, owner)).status).toBe(403);
    expect((await call('GET', `/api/appointments/${id}/visit`, desk)).status).toBe(403);
    expect((await call('POST', `/api/appointments/${id}/visit`, desk, secret)).status).toBe(403);
    expect((await call('POST', `/api/appointments/${id}/visit/complete`, desk, secret)).status).toBe(403);

    const bill = await call('POST', '/api/invoices', desk,
      { clinicId: 'cl-ped', appointmentId: id, services: [], notes: 'ملاحظة' }, key());
    const invoice = (await json(bill)).invoice;
    expect(invoice.notes).toBe('ملاحظة');
    const paths = [`/api/appointments?date=${TODAY}`, '/api/patients', '/api/patients/pt-001',
      '/api/patients/pt-001/appointments', '/api/invoices', `/api/invoices/${invoice.id}`, rx];
    for (const cookie of [desk, owner]) {
      for (const path of paths) {
        const text = await (await call('GET', path, cookie)).text();
        expect(text, path).not.toMatch(/ZZ(C|D|N|T|ALG)|"fields"|"weight"/);
      }
    }
    expect(JSON.stringify(invoice)).not.toContain('دواء تجريبي');
    const list = await (await call('GET', `/api/appointments?date=${TODAY}`, owner)).text();
    expect(list).not.toContain('hasPrescription');
  });
});
