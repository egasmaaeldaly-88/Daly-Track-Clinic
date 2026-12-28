import type { Context } from 'hono';
import type { AppEnv } from '../env';
import { ApiError } from '../errors';

interface Rule { max: number; windowSeconds: number }

/** The stored key holds an HMAC of the IP, never the address itself. */
async function keyFor(c: Context<AppEnv>, scope: string, rule: Rule, who?: string) {
  const enc = new TextEncoder();
  const hmac = await crypto.subtle.importKey(
    'raw', enc.encode(c.env.SESSION_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'],
  );
  const ip = who ?? c.req.header('CF-Connecting-IP') ?? 'local';
  const sig = await crypto.subtle.sign('HMAC', hmac, enc.encode(`rate-limit-ip:${ip}`));
  const hash = Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, '0')).join('');
  const window = Math.floor(Date.now() / 1000 / rule.windowSeconds);
  return { key: `${scope}:${hash}:${window}`, expires: (window + 1) * rule.windowSeconds };
}

/** Takes one unit in a fixed window. A refused request writes nothing. */
/** who replaces the caller address, for a limit shared by everyone. */
export async function take(c: Context<AppEnv>, scope: string, rule: Rule, who?: string) {
  const { key, expires } = await keyFor(c, scope, rule, who);
  const result = await c.env.DB.prepare(
    `INSERT INTO rate_limits (key, count, expires_at) VALUES (?1, 1, ?2)
     ON CONFLICT(key) DO UPDATE SET count = count + 1 WHERE count < ?3`,
  ).bind(key, expires, rule.max).run();
  if (!result.meta.changes) throw new ApiError(429, 'RATE_LIMITED', 'Too many attempts, try later');
  /** Gives the unit back, used when a login turns out to be correct. */
  return async () => {
    await c.env.DB.prepare('UPDATE rate_limits SET count = count - 1 WHERE key = ?1').bind(key).run();
  };
}
