import seed from '../../seed/seed.sql?raw';
import { localNow } from '../../shared/time';

export const DEMO_CENTER_ID = 'ctr-demo';

export function seedStatements(at: Date = new Date()) {
  const today = localNow('Africa/Cairo', at).date;
  return seed
    .replace(/^\s*--.*$/gm, '')
    .replaceAll("date('now','+2 hours'", `date('${today}'`)
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean);
}

export async function resetDemo(db: D1Database) {
  const results = await db.batch(seedStatements().map((s) => db.prepare(s)));
  return {
    statements: results.length,
    rowsWritten: results.reduce((n, r) => n + (r.meta.rows_written ?? 0), 0),
  };
}
