-- Stage 4. Additive only. The seed never deletes this table: it re-applies it after writing the demo rows.
CREATE TABLE center_settings (
  center_id TEXT PRIMARY KEY,
  data_json TEXT NOT NULL DEFAULT '{}'
);
CREATE INDEX idx_payments_day ON payments(center_id, created_at);
CREATE INDEX idx_appt_created ON appointments(center_id, source, created_on);
