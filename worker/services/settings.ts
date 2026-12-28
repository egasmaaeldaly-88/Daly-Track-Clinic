import type { CenterInfo, Named, SettingsInput } from '../../shared';
import { notFound } from '../errors';
import * as repo from '../repositories';

export async function centerInfo(db: D1Database, centerId: string): Promise<CenterInfo> {
  const row = await db.prepare(
    `SELECT c.name_ar, c.name_en,
       COALESCE(json_extract(s.data_json, '$.center.phone'), '') AS phone,
       COALESCE(json_extract(s.data_json, '$.center.address_ar'), '') AS address_ar,
       COALESCE(json_extract(s.data_json, '$.center.address_en'), '') AS address_en
     FROM centers c LEFT JOIN center_settings s ON s.center_id = c.id WHERE c.id = ?1`,
  ).bind(centerId).first<CenterInfo>();
  if (!row) throw notFound();
  return row;
}

export const readSettings = async (db: D1Database, centerId: string): Promise<SettingsInput> => ({
  center: await centerInfo(db, centerId),
  clinics: await repo.listClinics(db, centerId, null),
  doctors: await repo.listDoctors(db, centerId),
});

const byId = (rows: Named[]) =>
  Object.fromEntries(rows.map((r) => [r.id, { name_ar: r.name_ar, name_en: r.name_en }]));

export async function saveSettings(db: D1Database, centerId: string, input: SettingsInput) {
  const current = await readSettings(db, centerId);
  const known = (sent: Named[], rows: Named[]) => sent.every((s) => rows.some((r) => r.id === s.id));
  if (!known(input.clinics, current.clinics) || !known(input.doctors, current.doctors)) throw notFound();
  // Rows not sent keep what they have now.
  const data = {
    center: input.center,
    clinics: { ...byId(current.clinics), ...byId(input.clinics) },
    doctors: { ...byId(current.doctors), ...byId(input.doctors) },
  };
  const rename = (table: 'clinics' | 'staff', r: Named) =>
    db.prepare(`UPDATE ${table} SET name_ar = ?3, name_en = ?4 WHERE center_id = ?1 AND id = ?2`)
      .bind(centerId, r.id, r.name_ar, r.name_en);
  await db.batch([
    db.prepare(
      `INSERT INTO center_settings (center_id, data_json) VALUES (?1, ?2)
       ON CONFLICT(center_id) DO UPDATE SET data_json = excluded.data_json`,
    ).bind(centerId, JSON.stringify(data)),
    db.prepare('UPDATE centers SET name_ar = ?2, name_en = ?3 WHERE id = ?1')
      .bind(centerId, input.center.name_ar, input.center.name_en),
    ...input.clinics.map((r) => rename('clinics', r)),
    ...input.doctors.map((r) => rename('staff', r)),
  ]);
  return readSettings(db, centerId);
}
