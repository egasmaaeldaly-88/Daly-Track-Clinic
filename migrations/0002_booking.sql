CREATE TABLE patients (
  id TEXT PRIMARY KEY,
  center_id TEXT NOT NULL REFERENCES centers(id),
  file_no INTEGER NOT NULL,
  full_name TEXT NOT NULL,
  name_key TEXT NOT NULL,
  phone_e164 TEXT NOT NULL,
  sex TEXT CHECK (sex IN ('female','male')),
  birth_date TEXT,
  allergies TEXT,
  is_generated INTEGER NOT NULL DEFAULT 0,
  UNIQUE (center_id, id),
  UNIQUE (center_id, file_no)
);
CREATE INDEX idx_patients_phone ON patients(center_id, phone_e164, name_key);

CREATE TABLE doctor_schedules (
  center_id TEXT NOT NULL,
  doctor_id TEXT NOT NULL,
  clinic_id TEXT NOT NULL,
  weekday INTEGER NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  start_min INTEGER NOT NULL,
  end_min INTEGER NOT NULL CHECK (end_min > start_min),
  PRIMARY KEY (center_id, doctor_id, weekday, start_min),
  FOREIGN KEY (center_id, doctor_id, clinic_id) REFERENCES staff_clinics(center_id, staff_id, clinic_id)
);

CREATE TABLE appointments (
  id TEXT PRIMARY KEY,
  center_id TEXT NOT NULL,
  clinic_id TEXT NOT NULL,
  patient_id TEXT NOT NULL,
  doctor_id TEXT NOT NULL,
  specialty_id TEXT,
  date TEXT NOT NULL,
  start_min INTEGER NOT NULL,
  duration_min INTEGER NOT NULL CHECK (duration_min > 0 AND duration_min % 15 = 0),
  status TEXT NOT NULL CHECK (status IN ('scheduled','confirmed','arrived','completed','cancelled')),
  source TEXT NOT NULL CHECK (source IN ('staff','online')),
  reference_code TEXT NOT NULL,
  idempotency_key TEXT,
  request_hash TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  created_on TEXT NOT NULL,
  UNIQUE (center_id, id),
  UNIQUE (center_id, reference_code),
  UNIQUE (center_id, clinic_id, idempotency_key),
  FOREIGN KEY (center_id, clinic_id) REFERENCES clinics(center_id, id),
  FOREIGN KEY (center_id, patient_id) REFERENCES patients(center_id, id),
  FOREIGN KEY (center_id, doctor_id) REFERENCES doctors(center_id, staff_id)
);
CREATE INDEX idx_appt_day ON appointments(center_id, date, clinic_id);
CREATE INDEX idx_appt_doctor ON appointments(center_id, doctor_id, date);
CREATE INDEX idx_appt_patient ON appointments(center_id, patient_id, date);

CREATE TABLE appointment_slots (
  center_id TEXT NOT NULL,
  appointment_id TEXT NOT NULL,
  doctor_id TEXT NOT NULL,
  date TEXT NOT NULL,
  slot_min INTEGER NOT NULL,
  PRIMARY KEY (center_id, doctor_id, date, slot_min),
  FOREIGN KEY (center_id, appointment_id) REFERENCES appointments(center_id, id)
) WITHOUT ROWID;
CREATE INDEX idx_slots_appt ON appointment_slots(center_id, appointment_id);

CREATE TABLE appointment_events (
  id INTEGER PRIMARY KEY,
  center_id TEXT NOT NULL,
  appointment_id TEXT NOT NULL,
  from_status TEXT,
  to_status TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  actor_staff_id TEXT,
  at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (center_id, appointment_id) REFERENCES appointments(center_id, id)
);
CREATE INDEX idx_events_appt ON appointment_events(center_id, appointment_id);

CREATE TABLE rate_limits (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
) WITHOUT ROWID;
CREATE INDEX idx_rate_expiry ON rate_limits(expires_at);
