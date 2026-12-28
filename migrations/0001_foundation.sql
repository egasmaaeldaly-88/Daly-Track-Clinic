CREATE TABLE centers (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name_ar TEXT NOT NULL,
  name_en TEXT NOT NULL
);
CREATE TABLE clinics (
  id TEXT PRIMARY KEY,
  center_id TEXT NOT NULL REFERENCES centers(id),
  name_ar TEXT NOT NULL,
  name_en TEXT NOT NULL,
  country TEXT NOT NULL,
  currency TEXT NOT NULL,
  timezone TEXT NOT NULL,
  tax_rate REAL NOT NULL DEFAULT 0,
  settings_json TEXT NOT NULL DEFAULT '{}',
  UNIQUE (center_id, id)
);
CREATE TABLE branches (
  id TEXT PRIMARY KEY,
  center_id TEXT NOT NULL,
  clinic_id TEXT NOT NULL,
  name TEXT NOT NULL,
  working_hours_json TEXT NOT NULL DEFAULT '{}',
  FOREIGN KEY (center_id, clinic_id) REFERENCES clinics(center_id, id)
);
CREATE INDEX idx_branches_center ON branches(center_id, clinic_id);
CREATE TABLE staff (
  id TEXT PRIMARY KEY,
  center_id TEXT NOT NULL REFERENCES centers(id),
  name_ar TEXT NOT NULL,
  name_en TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('owner','doctor','receptionist')),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  UNIQUE (center_id, id)
);
CREATE TABLE staff_clinics (
  center_id TEXT NOT NULL,
  staff_id TEXT NOT NULL,
  clinic_id TEXT NOT NULL,
  PRIMARY KEY (center_id, staff_id, clinic_id),
  FOREIGN KEY (center_id, staff_id) REFERENCES staff(center_id, id),
  FOREIGN KEY (center_id, clinic_id) REFERENCES clinics(center_id, id)
);
CREATE TABLE doctors (
  staff_id TEXT NOT NULL,
  center_id TEXT NOT NULL,
  slot_minutes INTEGER NOT NULL CHECK (slot_minutes > 0 AND slot_minutes % 15 = 0),
  fee_minor INTEGER NOT NULL CHECK (fee_minor >= 0),
  PRIMARY KEY (center_id, staff_id),
  FOREIGN KEY (center_id, staff_id) REFERENCES staff(center_id, id)
);
CREATE TABLE specialties (
  id TEXT PRIMARY KEY,
  center_id TEXT NOT NULL REFERENCES centers(id),
  name_ar TEXT NOT NULL,
  name_en TEXT NOT NULL,
  UNIQUE (center_id, id)
);
CREATE TABLE doctor_specialties (
  center_id TEXT NOT NULL,
  doctor_id TEXT NOT NULL,
  specialty_id TEXT NOT NULL,
  PRIMARY KEY (center_id, doctor_id, specialty_id),
  FOREIGN KEY (center_id, doctor_id) REFERENCES doctors(center_id, staff_id),
  FOREIGN KEY (center_id, specialty_id) REFERENCES specialties(center_id, id)
);
