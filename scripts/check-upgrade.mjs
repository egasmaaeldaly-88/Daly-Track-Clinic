// Upgrade check on an in-memory SQLite: stage 2 database with data, then migrations 0003, 0004 and 0005.
// Run: node scripts/check-upgrade.mjs   (Node 22.22+, no packages needed)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const script = (p) => read(p).replace(/^\s*--.*$/gm, '');
const open = (...files) => {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  for (const f of files) db.exec(script(f));
  return db;
};
const all = (db, sql) => db.prepare(sql).all().map((r) => ({ ...r }));
const OLD = ['centers', 'staff', 'patients', 'appointments', 'appointment_slots', 'appointment_events'];
const snapshot = (db) => OLD.map((t) => all(db, `SELECT * FROM ${t} ORDER BY 1, 2`));
const catalogue = (db) => [
  all(db, 'SELECT * FROM consultation_templates ORDER BY id'),
  all(db, 'SELECT * FROM services ORDER BY id'),
  all(db, 'SELECT id, specialty_id FROM clinics ORDER BY id'),
];

const base = ['migrations/0001_foundation.sql', 'migrations/0002_booking.sql'];
const db = open(...base, 'test/fixtures/seed-stage2.sql');
// Data the owner added on the live demo after seeding.
db.exec(`INSERT INTO patients (id,center_id,file_no,full_name,name_key,phone_e164)
  VALUES ('pt-live','ctr-demo',2000,'مريض أضيف لاحقا','x','+201012345678')`);
const before = snapshot(db);
db.exec(script('migrations/0003_clinic.sql'));
assert.deepEqual(snapshot(db), before, 'migration 0003 changed existing rows');
assert.equal(all(db, 'PRAGMA foreign_key_check').length, 0);
db.exec(script('migrations/0004_settings.sql'));
assert.deepEqual(snapshot(db), before, 'migration 0004 changed existing rows');

db.exec(script('migrations/0005_invoice_notes.sql'));
assert.deepEqual(snapshot(db), before, 'migration 0005 changed existing rows');

const fresh = open(...base, 'migrations/0003_clinic.sql', 'migrations/0004_settings.sql',
  'migrations/0005_invoice_notes.sql', 'seed/seed.sql');
assert.deepEqual(catalogue(db), catalogue(fresh), 'upgraded and fresh catalogues differ');

// Main path: seed over the upgraded database, twice (that is also what Reset does).
db.exec(script('seed/seed.sql'));
db.exec(script('seed/seed.sql'));
assert.equal(all(db, 'PRAGMA foreign_key_check').length, 0);
assert.equal(all(db, "SELECT 1 FROM patients WHERE id = 'pt-live'").length, 0);
// Rollback: the v1.0 insert names no notes column and must keep working.
db.exec(`INSERT INTO invoices (id, center_id, clinic_id, patient_id, appointment_id, visit_id, number, currency,
    subtotal_minor, tax_rate, tax_minor, total_minor, idempotency_key, request_hash, created_on)
  SELECT 'inv-old', center_id, clinic_id, patient_id, NULL, NULL, number + 1000, currency,
    subtotal_minor, tax_rate, tax_minor, total_minor, 'rollback-check-key-0001', request_hash, created_on
  FROM invoices LIMIT 1`);
assert.equal(all(db, "SELECT notes FROM invoices WHERE id = 'inv-old'")[0].notes, '');
console.log('upgrade check: OK');
