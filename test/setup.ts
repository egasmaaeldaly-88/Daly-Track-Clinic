import { applyD1Migrations } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { beforeAll } from 'vitest';
import { seedStatements } from '../worker/services/seed';

export const runSeed = () => env.DB.batch(seedStatements().map((s) => env.DB.prepare(s)));

beforeAll(async () => {
  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
  await runSeed();
});
