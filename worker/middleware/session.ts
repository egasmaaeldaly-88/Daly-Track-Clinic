import type { Context } from 'hono';
import { deleteCookie, getSignedCookie, setSignedCookie } from 'hono/cookie';
import { z } from 'zod';
import { ROLES } from '../../shared';
import type { AppEnv, Session } from '../env';
import { ApiError } from '../errors';

export const COOKIE = 'daly_session';
export const SESSION_SECONDS = 12 * 60 * 60;
export const nowSeconds = () => Math.floor(Date.now() / 1000);

const sessionSchema = z.object({
  centerId: z.string(),
  role: z.enum(ROLES).nullable(),
  staffId: z.string().nullable(),
  exp: z.number(),
});

/** Secure always; the only exception is http on localhost in a development build. */
export function cookieIsSecure(url: string, dev: boolean): boolean {
  const { protocol, hostname } = new URL(url);
  const local = hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
  return !(dev && protocol === 'http:' && local);
}

export function assertConfig(c: Context<AppEnv>) {
  if ((c.env.ACCESS_CODE?.length ?? 0) < 12 || (c.env.SESSION_SECRET?.length ?? 0) < 32) {
    throw new ApiError(500, 'CONFIG', 'Server secrets are missing or too short');
  }
}

const options = (c: Context<AppEnv>) => ({
  path: '/',
  httpOnly: true,
  sameSite: 'Strict' as const,
  secure: cookieIsSecure(c.req.url, import.meta.env.DEV),
});

export async function writeSession(c: Context<AppEnv>, s: Session) {
  await setSignedCookie(c, COOKIE, JSON.stringify(s), c.env.SESSION_SECRET, {
    ...options(c),
    maxAge: Math.max(0, s.exp - nowSeconds()),
  });
}
export const clearSession = (c: Context<AppEnv>) => deleteCookie(c, COOKIE, options(c));

export async function readSession(c: Context<AppEnv>): Promise<Session | null> {
  assertConfig(c);
  const raw = await getSignedCookie(c, c.env.SESSION_SECRET, COOKIE);
  if (!raw) return null;
  try {
    const parsed = sessionSchema.parse(JSON.parse(raw));
    return parsed.exp > nowSeconds() ? parsed : null;
  } catch {
    return null;
  }
}
