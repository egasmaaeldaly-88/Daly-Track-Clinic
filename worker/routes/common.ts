import type { Context } from 'hono';
import type { z } from 'zod';
import type { Permission } from '../../shared';
import type { AppEnv } from '../env';
import { ApiError } from '../errors';

/** public: no session. session: any signed-in visitor, role optional. Otherwise a permission. */
export type Policy = 'public' | 'session' | Permission;
export interface Route {
  method: 'GET' | 'POST';
  path: string;
  policy: Policy;
  handle: (c: Context<AppEnv>) => Response | Promise<Response>;
}

export function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  const fields = Object.fromEntries(result.error.issues.map((i) => [i.path.join('.') || 'body', i.code]));
  throw new ApiError(400, 'VALIDATION', 'Invalid request', fields);
}
export const body = async <T>(c: Context<AppEnv>, schema: z.ZodType<T>) =>
  parse(schema, await c.req.json().catch(() => null));
export const query = <T>(c: Context<AppEnv>, schema: z.ZodType<T>) => parse(schema, c.req.query());

export function idempotencyKey(c: Context<AppEnv>) {
  const key = c.req.header('Idempotency-Key') ?? '';
  if (!/^[A-Za-z0-9_-]{16,100}$/.test(key)) {
    throw new ApiError(400, 'VALIDATION', 'Invalid request', { 'Idempotency-Key': 'invalid_format' });
  }
  return key;
}

export const doctorScope = (c: Context<AppEnv>) => {
  const s = c.get('session');
  return s.role === 'doctor' ? s.staffId : null;
};
