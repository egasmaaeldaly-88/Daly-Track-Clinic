import type { Context, Hono } from 'hono';
import { can, LIMITS, loginSchema, roleSchema } from '../../shared';
import type { AppEnv } from '../env';
import { ApiError, notFound } from '../errors';
import {
  assertConfig, clearSession, nowSeconds, readSession, SESSION_SECONDS, writeSession,
} from '../middleware/session';
import * as repo from '../repositories';
import { take } from '../services/rate-limit';
import { adminRoutes } from './admin';
import { appointmentRoutes } from './appointments';
import { billingRoutes } from './billing';
import { body, doctorScope, type Route } from './common';
import { patientRoutes } from './patients';
import { publicRoutes } from './public';
import { visitRoutes } from './visits';

export type { Policy } from './common';

const digest = async (s: string) =>
  new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
async function sameSecret(a: string, b: string) {
  const [x, y] = await Promise.all([digest(a), digest(b)]);
  return x.reduce((diff, byte, i) => diff | (byte ^ (y[i] ?? 0)), 0) === 0;
}

const me = (c: Context<AppEnv>) => {
  const s = c.get('session');
  return c.json({ role: s.role, staffId: s.staffId, expiresAt: s.exp });
};
async function accessibleClinic(c: Context<AppEnv>) {
  const clinic = await repo.findClinic(
    c.env.DB, c.get('session').centerId, doctorScope(c), c.req.param('id') ?? '',
  );
  if (!clinic) throw notFound();
  return clinic;
}

export const routes: Route[] = [
  { method: 'GET', path: '/api/health', policy: 'public', handle: (c) => c.json({ ok: true }) },
  {
    method: 'POST', path: '/api/auth/login', policy: 'public',
    handle: async (c) => {
      assertConfig(c);
      const { code } = await body(c, loginSchema);
      // Reserved before the check so parallel guesses cannot pass the limit; a correct code gives it back.
      const giveBack = await take(c, 'login', LIMITS.loginFailures);
      if (!(await sameSecret(code, c.env.ACCESS_CODE))) {
        throw new ApiError(401, 'INVALID_CODE', 'Invalid access code');
      }
      await giveBack();
      const centerId = await repo.findCenterId(c.env.DB, c.env.CENTER_SLUG);
      if (!centerId) throw new ApiError(500, 'CONFIG', 'Demo center is not seeded');
      const session = { centerId, role: null, staffId: null, exp: nowSeconds() + SESSION_SECONDS };
      await writeSession(c, session);
      c.set('session', session);
      return me(c);
    },
  },
  {
    method: 'POST', path: '/api/auth/logout', policy: 'public',
    handle: (c) => {
      clearSession(c);
      return c.json({ ok: true });
    },
  },
  { method: 'GET', path: '/api/auth/me', policy: 'session', handle: me },
  {
    method: 'GET', path: '/api/auth/doctors', policy: 'session',
    handle: async (c) => c.json({ doctors: await repo.listDoctors(c.env.DB, c.get('session').centerId) }),
  },
  {
    method: 'POST', path: '/api/auth/role', policy: 'session',
    handle: async (c) => {
      const input = await body(c, roleSchema);
      const current = c.get('session');
      const staffId = input.role === 'doctor' ? input.staffId : null;
      if (staffId && !(await repo.isActiveDoctor(c.env.DB, current.centerId, staffId))) {
        throw new ApiError(403, 'FORBIDDEN', 'Not an active doctor of this center');
      }
      // Expiry is kept: switching roles never extends the 12 hours.
      const session = { ...current, role: input.role, staffId };
      await writeSession(c, session);
      c.set('session', session);
      return me(c);
    },
  },
  {
    method: 'GET', path: '/api/clinics', policy: 'clinics:read',
    handle: async (c) =>
      c.json({ clinics: await repo.listClinics(c.env.DB, c.get('session').centerId, doctorScope(c)) }),
  },
  {
    method: 'GET', path: '/api/clinics/:id', policy: 'clinics:read',
    handle: async (c) => c.json({ clinic: await accessibleClinic(c) }),
  },
  {
    method: 'GET', path: '/api/clinics/:id/settings', policy: 'clinics:settings',
    handle: async (c) => {
      const { id } = await accessibleClinic(c);
      return c.json({ settings: await repo.findSettings(c.env.DB, c.get('session').centerId, id) });
    },
  },
  ...patientRoutes,
  ...appointmentRoutes,
  ...visitRoutes,
  ...billingRoutes,
  ...publicRoutes,
  ...adminRoutes,
];

export function register(app: Hono<AppEnv>) {
  for (const route of routes) {
    app.on(route.method, route.path, async (c) => {
      if (route.policy !== 'public') {
        const session = await readSession(c);
        if (!session) throw new ApiError(401, 'UNAUTHENTICATED', 'Sign in required');
        c.set('session', session);
        if (route.policy !== 'session') {
          if (!session.role) throw new ApiError(403, 'ROLE_REQUIRED', 'Choose a role first');
          if (!can(session.role, route.policy)) throw new ApiError(403, 'FORBIDDEN', 'Not allowed');
          // Re-check on every request: a deactivated doctor loses access immediately.
          if (
            session.role === 'doctor' &&
            !(await repo.isActiveDoctor(c.env.DB, session.centerId, session.staffId ?? ''))
          ) {
            throw new ApiError(403, 'FORBIDDEN', 'Not allowed');
          }
        }
      }
      return route.handle(c);
    });
  }
}
