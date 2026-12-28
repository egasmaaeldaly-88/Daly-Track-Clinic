-- Stage 3: consultations, services, invoices and simulated payments. Additive only.
ALTER TABLE clinics ADD COLUMN specialty_id TEXT;
UPDATE clinics SET specialty_id = 'sp-ped' WHERE center_id = 'ctr-demo' AND id = 'cl-ped';
UPDATE clinics SET specialty_id = 'sp-int' WHERE center_id = 'ctr-demo' AND id = 'cl-int';

-- A changed template is a new row with a higher version. Old rows stay as they are.
CREATE TABLE consultation_templates (
  id TEXT PRIMARY KEY,
  center_id TEXT NOT NULL,
  specialty_id TEXT NOT NULL,
  version INTEGER NOT NULL CHECK (version > 0),
  fields_json TEXT NOT NULL,
  UNIQUE (center_id, id),
  UNIQUE (center_id, specialty_id, version),
  FOREIGN KEY (center_id, specialty_id) REFERENCES specialties(center_id, id)
);

CREATE TABLE services (
  id TEXT PRIMARY KEY,
  center_id TEXT NOT NULL,
  clinic_id TEXT NOT NULL,
  name_ar TEXT NOT NULL,
  name_en TEXT NOT NULL,
  price_minor INTEGER NOT NULL CHECK (typeof(price_minor) = 'integer' AND price_minor >= 0),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  UNIQUE (center_id, id),
  FOREIGN KEY (center_id, clinic_id) REFERENCES clinics(center_id, id)
);
CREATE INDEX idx_services_clinic ON services(center_id, clinic_id);

CREATE TABLE visits (
  id TEXT PRIMARY KEY,
  center_id TEXT NOT NULL,
  clinic_id TEXT NOT NULL,
  appointment_id TEXT NOT NULL,
  patient_id TEXT NOT NULL,
  doctor_id TEXT NOT NULL,
  template_id TEXT NOT NULL,
  template_version INTEGER NOT NULL,
  complaint TEXT NOT NULL DEFAULT '',
  diagnosis TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  treatment TEXT NOT NULL DEFAULT '',
  field_values_json TEXT NOT NULL DEFAULT '{}',
  prescription_json TEXT NOT NULL DEFAULT '[]',
  state TEXT NOT NULL CHECK (state IN ('draft','completed')),
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at TEXT,
  UNIQUE (center_id, id),
  UNIQUE (center_id, appointment_id),
  FOREIGN KEY (center_id, clinic_id) REFERENCES clinics(center_id, id),
  FOREIGN KEY (center_id, appointment_id) REFERENCES appointments(center_id, id),
  FOREIGN KEY (center_id, patient_id) REFERENCES patients(center_id, id),
  FOREIGN KEY (center_id, doctor_id) REFERENCES doctors(center_id, staff_id),
  FOREIGN KEY (center_id, template_id) REFERENCES consultation_templates(center_id, id)
);
CREATE INDEX idx_visits_patient ON visits(center_id, patient_id, clinic_id);

-- Invoices carry no medical column on purpose. They are never edited or cancelled.
CREATE TABLE invoices (
  id TEXT PRIMARY KEY,
  center_id TEXT NOT NULL,
  clinic_id TEXT NOT NULL,
  patient_id TEXT NOT NULL,
  appointment_id TEXT,
  visit_id TEXT,
  number INTEGER NOT NULL,
  currency TEXT NOT NULL,
  subtotal_minor INTEGER NOT NULL CHECK (typeof(subtotal_minor) = 'integer' AND subtotal_minor >= 0),
  tax_rate REAL NOT NULL,
  tax_minor INTEGER NOT NULL CHECK (typeof(tax_minor) = 'integer' AND tax_minor >= 0),
  total_minor INTEGER NOT NULL CHECK (typeof(total_minor) = 'integer' AND total_minor >= 0),
  idempotency_key TEXT,
  request_hash TEXT,
  created_on TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (center_id, id),
  UNIQUE (center_id, clinic_id, number),
  UNIQUE (center_id, appointment_id),
  UNIQUE (center_id, visit_id),
  UNIQUE (center_id, clinic_id, idempotency_key),
  FOREIGN KEY (center_id, clinic_id) REFERENCES clinics(center_id, id),
  FOREIGN KEY (center_id, patient_id) REFERENCES patients(center_id, id),
  FOREIGN KEY (center_id, appointment_id) REFERENCES appointments(center_id, id),
  FOREIGN KEY (center_id, visit_id) REFERENCES visits(center_id, id)
);
CREATE INDEX idx_invoices_patient ON invoices(center_id, patient_id);
CREATE INDEX idx_invoices_day ON invoices(center_id, created_on);

CREATE TABLE invoice_lines (
  center_id TEXT NOT NULL,
  invoice_id TEXT NOT NULL,
  line_no INTEGER NOT NULL,
  service_id TEXT,
  kind TEXT NOT NULL CHECK (kind IN ('consultation','service')),
  name_ar TEXT NOT NULL,
  name_en TEXT NOT NULL,
  qty INTEGER NOT NULL CHECK (qty > 0),
  unit_minor INTEGER NOT NULL CHECK (typeof(unit_minor) = 'integer' AND unit_minor >= 0),
  total_minor INTEGER NOT NULL CHECK (total_minor = qty * unit_minor),
  PRIMARY KEY (center_id, invoice_id, line_no),
  FOREIGN KEY (center_id, invoice_id) REFERENCES invoices(center_id, id)
) WITHOUT ROWID;

CREATE TABLE payments (
  id TEXT PRIMARY KEY,
  center_id TEXT NOT NULL,
  invoice_id TEXT NOT NULL,
  amount_minor INTEGER NOT NULL CHECK (typeof(amount_minor) = 'integer' AND amount_minor > 0),
  method TEXT NOT NULL CHECK (method IN ('cash','card','wallet')),
  simulated INTEGER NOT NULL DEFAULT 1 CHECK (simulated = 1),
  idempotency_key TEXT,
  request_hash TEXT,
  actor_role TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (center_id, invoice_id, idempotency_key),
  FOREIGN KEY (center_id, invoice_id) REFERENCES invoices(center_id, id)
);
CREATE INDEX idx_payments_invoice ON payments(center_id, invoice_id);

-- Catalogue rows for a database that already has the demo center. The seed writes the same rows.
INSERT INTO consultation_templates (id,center_id,specialty_id,version,fields_json)
 SELECT 'tpl-ped-1', center_id, id, 1, '[{"key":"weight","label_ar":"الوزن","label_en":"Weight","type":"number","unit_ar":"كجم","unit_en":"kg"},{"key":"height","label_ar":"الطول","label_en":"Height","type":"number","unit_ar":"سم","unit_en":"cm"},{"key":"head_circumference","label_ar":"محيط الرأس","label_en":"Head circumference","type":"number","unit_ar":"سم","unit_en":"cm"}]'
 FROM specialties WHERE center_id = 'ctr-demo' AND id = 'sp-ped';
INSERT INTO consultation_templates (id,center_id,specialty_id,version,fields_json)
 SELECT 'tpl-int-1', center_id, id, 1, '[{"key":"blood_pressure","label_ar":"ضغط الدم","label_en":"Blood pressure","type":"text","unit_ar":"مم زئبق","unit_en":"mmHg"},{"key":"pulse","label_ar":"النبض","label_en":"Pulse","type":"number","unit_ar":"نبضة/د","unit_en":"bpm"},{"key":"temperature","label_ar":"الحرارة","label_en":"Temperature","type":"number","unit_ar":"°م","unit_en":"°C"},{"key":"blood_sugar","label_ar":"سكر الدم","label_en":"Blood sugar","type":"number","unit_ar":"مجم/دل","unit_en":"mg/dL"},{"key":"chronic_conditions","label_ar":"أمراض مزمنة","label_en":"Chronic conditions","type":"text"}]'
 FROM specialties WHERE center_id = 'ctr-demo' AND id = 'sp-int';
INSERT INTO services (id,center_id,clinic_id,name_ar,name_en,price_minor)
 SELECT 'srv-ped-neb', center_id, id, 'جلسة استنشاق', 'Nebulizer session', 10000
 FROM clinics WHERE center_id = 'ctr-demo' AND id = 'cl-ped';
INSERT INTO services (id,center_id,clinic_id,name_ar,name_en,price_minor)
 SELECT 'srv-ped-vac', center_id, id, 'خدمة تطعيم', 'Vaccination service', 15000
 FROM clinics WHERE center_id = 'ctr-demo' AND id = 'cl-ped';
INSERT INTO services (id,center_id,clinic_id,name_ar,name_en,price_minor)
 SELECT 'srv-int-ecg', center_id, id, 'رسم قلب', 'ECG', 20000
 FROM clinics WHERE center_id = 'ctr-demo' AND id = 'cl-int';
INSERT INTO services (id,center_id,clinic_id,name_ar,name_en,price_minor)
 SELECT 'srv-int-sugar', center_id, id, 'قياس سكر', 'Glucose test', 5000
 FROM clinics WHERE center_id = 'ctr-demo' AND id = 'cl-int';
