import { env } from 'cloudflare:workers';
import { serializeSigned } from 'hono/utils/cookie';
import { beforeAll, describe, expect, it } from 'vitest';
import config from '../wrangler.jsonc?raw';
import app from '../worker';
import { cookieIsSecure } from '../worker/middleware/session';
import { routes } from '../worker/routes';
import { runSeed } from './setup';

const ORIGIN = 'https://demo.test';
interface Opts { cookie?: string; body?: unknown; origin?: string | null }

function call(method: 'GET' | 'POST', path: string, opts: Opts = {}) {
  const headers = new Headers({ 'Content-Type': 'application/json' });
  if (opts.cookie) headers.set('Cookie', opts.cookie);
  const origin = opts.origin === undefined ? ORIGIN : opts.origin;
  if (origin) headers.set('Origin', origin);
  return app.request(
    ORIGIN + path,
    { method, headers, body: opts.body ? JSON.stringify(opts.body) : undefined },
    env,
  );
}
const cookieOf = (r: Response) => r.headers.get('Set-Cookie')?.split(';')[0] ?? '';
const login = async () => cookieOf(await call('POST', '/api/auth/login', { body: { code: env.ACCESS_CODE } }));
async function as(role: 'owner' | 'receptionist' | 'doctor', staffId?: string) {
  const r = await call('POST', '/api/auth/role', { cookie: await login(), body: { role, staffId } });
  expect(r.status).toBe(200);
  return cookieOf(r);
}
const codeOf = async (r: Response) => ((await r.json()) as { error: { code: string } }).error.code;
const clinicIds = async (r: Response) =>
  ((await r.json()) as { clinics: { id: string }[] }).clinics.map((c) => c.id).sort();

beforeAll(async () => {
  // A second center, to prove tenant isolation.
  await env.DB.batch(
    [
      "INSERT INTO centers VALUES ('ctr-x','other','آخر','Other')",
      "INSERT INTO clinics (id,center_id,name_ar,name_en,country,currency,timezone) VALUES ('cl-x','ctr-x','س','X','EG','EGP','Africa/Cairo')",
      "INSERT INTO staff (id,center_id,name_ar,name_en,role) VALUES ('st-x','ctr-x','س','X','doctor')",
      "INSERT INTO doctors VALUES ('st-x','ctr-x',15,0)",
    ].map((s) => env.DB.prepare(s)),
  );
});

describe('health and unknown paths', () => {
  it('answers health without a session', async () => {
    expect((await call('GET', '/api/health')).status).toBe(200);
  });
  it('returns JSON 404 for unknown API paths', async () => {
    for (const path of ['/api', '/api/nope', '/api/clinics/a/b/c']) {
      const r = await call('GET', path);
      expect(r.status).toBe(404);
      expect(r.headers.get('Content-Type')).toContain('application/json');
      expect(await codeOf(r)).toBe('NOT_FOUND');
    }
  });
  it('configures the Worker to run first for /api', () => {
    expect(config).toContain('"run_worker_first": ["/api", "/api/*"]');
  });
});

describe('login and session', () => {
  it('accepts the right code with a Secure, HttpOnly, Strict, 12h cookie', async () => {
    const r = await call('POST', '/api/auth/login', { body: { code: env.ACCESS_CODE } });
    expect(r.status).toBe(200);
    const cookie = r.headers.get('Set-Cookie') ?? '';
    for (const part of ['Secure', 'HttpOnly', 'SameSite=Strict', 'Max-Age=43200']) {
      expect(cookie).toContain(part);
    }
  });
  it('rejects a wrong code with 401', async () => {
    const r = await call('POST', '/api/auth/login', { body: { code: 'wrong' } });
    expect(r.status).toBe(401);
    expect(r.headers.get('Set-Cookie')).toBeNull();
  });
  it('rejects invalid input with 400', async () => {
    expect((await call('POST', '/api/auth/login', { body: {} })).status).toBe(400);
  });
  it('rejects a missing or foreign Origin', async () => {
    for (const origin of [null, 'https://evil.test']) {
      const r = await call('POST', '/api/auth/login', { origin, body: { code: env.ACCESS_CODE } });
      expect(await codeOf(r)).toBe('BAD_ORIGIN');
    }
  });
  it('returns 401 on every protected route without a session', async () => {
    const protectedRoutes = routes.filter((r) => r.policy !== 'public');
    expect(protectedRoutes.length).toBeGreaterThan(0);
    for (const route of protectedRoutes) {
      const r = await call(route.method, route.path.replace(':id', 'cl-ped'));
      expect(r.status, route.path).toBe(401);
    }
  });
  it('rejects tampered and expired cookies', async () => {
    const good = await login();
    const tampered = good.replace('ctr-demo', 'ctr-x');
    expect(tampered).not.toBe(good);
    expect((await call('GET', '/api/auth/me', { cookie: tampered })).status).toBe(401);
    const expired = await serializeSigned(
      'daly_session',
      JSON.stringify({ centerId: 'ctr-demo', role: 'owner', staffId: null, exp: 1 }),
      env.SESSION_SECRET,
    );
    expect((await call('GET', '/api/auth/me', { cookie: expired })).status).toBe(401);
  });
  it('drops Secure only for http localhost in development', () => {
    expect(cookieIsSecure('http://localhost:5173/', true)).toBe(false);
    expect(cookieIsSecure('http://127.0.0.1/', true)).toBe(false);
    expect(cookieIsSecure('http://localhost/', false)).toBe(true);
    expect(cookieIsSecure('https://localhost/', true)).toBe(true);
    expect(cookieIsSecure('http://192.168.1.5/', true)).toBe(true);
  });
});

describe('roles', () => {
  it('needs a role before reading clinics', async () => {
    const r = await call('GET', '/api/clinics', { cookie: await login() });
    expect(r.status).toBe(403);
  });
  it('allows settings to the owner only', async () => {
    const path = '/api/clinics/cl-ped/settings';
    expect((await call('GET', path, { cookie: await as('owner') })).status).toBe(200);
    expect((await call('GET', path, { cookie: await as('receptionist') })).status).toBe(403);
    expect((await call('GET', path, { cookie: await as('doctor', 'st-d1') })).status).toBe(403);
  });
  it('verifies the doctor staffId in the Worker', async () => {
    const cookie = await login();
    for (const staffId of ['st-rec', 'st-x', 'missing']) {
      const r = await call('POST', '/api/auth/role', { cookie, body: { role: 'doctor', staffId } });
      expect(r.status, staffId).toBe(403);
    }
    expect((await call('POST', '/api/auth/role', { cookie, body: { role: 'doctor' } })).status).toBe(400);
  });
  it('revokes a doctor who becomes inactive', async () => {
    const cookie = await as('doctor', 'st-d2');
    await env.DB.prepare("UPDATE staff SET active = 0 WHERE id = 'st-d2'").run();
    expect((await call('GET', '/api/clinics', { cookie })).status).toBe(403);
    await env.DB.prepare("UPDATE staff SET active = 1 WHERE id = 'st-d2'").run();
  });
});

describe('isolation', () => {
  it('lists clinic names from D1, scoped by role', async () => {
    const owner = await as('owner');
    expect(await clinicIds(await call('GET', '/api/clinics', { cookie: owner }))).toEqual(['cl-int', 'cl-ped']);
    const doctor = await as('doctor', 'st-d1');
    expect(await clinicIds(await call('GET', '/api/clinics', { cookie: doctor }))).toEqual(['cl-ped']);
    await env.DB.prepare("UPDATE clinics SET name_en = 'Renamed' WHERE id = 'cl-ped'").run();
    const r = await call('GET', '/api/clinics/cl-ped', { cookie: doctor });
    expect(await r.text()).toContain('Renamed');
  });
  it('returns the same 404 for foreign, other-center and missing clinics', async () => {
    const cookie = await as('doctor', 'st-d1');
    const bodies = [];
    for (const id of ['cl-int', 'cl-x', 'missing']) {
      const r = await call('GET', `/api/clinics/${id}`, { cookie });
      expect(r.status).toBe(404);
      const { error } = (await r.json()) as { error: { requestId?: string } };
      delete error.requestId;
      bodies.push(JSON.stringify(error));
    }
    expect(new Set(bodies).size).toBe(1);
  });
  it('ignores a center_id sent by the client', async () => {
    const first = await call('POST', '/api/auth/login', {
      body: { code: env.ACCESS_CODE, center_id: 'ctr-x', centerId: 'ctr-x' },
    });
    const role = await call('POST', '/api/auth/role?center_id=ctr-x', {
      cookie: cookieOf(first),
      body: { role: 'owner', center_id: 'ctr-x', centerId: 'ctr-x' },
    });
    const cookie = cookieOf(role);
    const list = await call('GET', '/api/clinics?center_id=ctr-x&centerId=ctr-x', { cookie });
    expect(await clinicIds(list)).toEqual(['cl-int', 'cl-ped']);
    expect((await call('GET', '/api/clinics/cl-x?center_id=ctr-x', { cookie })).status).toBe(404);
    expect((await call('GET', '/api/clinics/cl-x/settings?center_id=ctr-x', { cookie })).status).toBe(404);
  });
});

describe('seed', () => {
  it('is repeatable', async () => {
    await env.DB.batch(
      ["DELETE FROM doctors WHERE center_id='ctr-x'", "DELETE FROM staff WHERE center_id='ctr-x'",
       "DELETE FROM clinics WHERE center_id='ctr-x'", "DELETE FROM centers WHERE id='ctr-x'"]
        .map((s) => env.DB.prepare(s)),
    );
    await runSeed();
    await runSeed();
    const row = await env.DB.prepare('SELECT COUNT(*) AS n FROM doctors').first<{ n: number }>();
    expect(row?.n).toBe(4);
  });
});
