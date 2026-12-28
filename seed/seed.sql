-- Fictional demo data only. Safe to run repeatedly.
-- Used by `npm run db:setup` and by the owner's Reset. No semicolons inside strings.
-- date('now','+2 hours') is "today"; the Worker replaces it with the exact Africa/Cairo date.
DELETE FROM payments WHERE center_id = 'ctr-demo';
DELETE FROM invoice_lines WHERE center_id = 'ctr-demo';
DELETE FROM invoices WHERE center_id = 'ctr-demo';
DELETE FROM visits WHERE center_id = 'ctr-demo';
DELETE FROM consultation_templates WHERE center_id = 'ctr-demo';
DELETE FROM services WHERE center_id = 'ctr-demo';
DELETE FROM appointment_events WHERE center_id = 'ctr-demo';
DELETE FROM appointment_slots WHERE center_id = 'ctr-demo';
DELETE FROM appointments WHERE center_id = 'ctr-demo';
DELETE FROM patients WHERE center_id = 'ctr-demo';
DELETE FROM doctor_schedules WHERE center_id = 'ctr-demo';
DELETE FROM doctor_specialties WHERE center_id = 'ctr-demo';
DELETE FROM doctors WHERE center_id = 'ctr-demo';
DELETE FROM staff_clinics WHERE center_id = 'ctr-demo';
DELETE FROM specialties WHERE center_id = 'ctr-demo';
DELETE FROM staff WHERE center_id = 'ctr-demo';
DELETE FROM branches WHERE center_id = 'ctr-demo';
DELETE FROM clinics WHERE center_id = 'ctr-demo';
DELETE FROM centers WHERE id = 'ctr-demo';
-- Rate limit counters survive a reset; only expired ones are removed.
DELETE FROM rate_limits WHERE expires_at <= unixepoch();
INSERT INTO centers VALUES ('ctr-demo','demo-center','مركز دالي التجريبي','Daly Demo Center');
INSERT INTO clinics (id,center_id,name_ar,name_en,country,currency,timezone,tax_rate,specialty_id) VALUES
 ('cl-ped','ctr-demo','عيادة الأطفال','Pediatrics Clinic','EG','EGP','Africa/Cairo',0,'sp-ped'),
 ('cl-int','ctr-demo','عيادة الباطنة','Internal Medicine Clinic','EG','EGP','Africa/Cairo',0,'sp-int');
INSERT INTO branches (id,center_id,clinic_id,name) VALUES
 ('br-ped','ctr-demo','cl-ped','Main'),
 ('br-int','ctr-demo','cl-int','Main');
INSERT INTO staff (id,center_id,name_ar,name_en,role) VALUES
 ('st-owner','ctr-demo','مدير المركز (تجريبي)','Center Owner (demo)','owner'),
 ('st-rec','ctr-demo','سلمى فؤاد','Salma Fouad','receptionist'),
 ('st-d1','ctr-demo','د. منى الشريف','Dr. Mona Elsherif','doctor'),
 ('st-d2','ctr-demo','د. كريم نبيل','Dr. Karim Nabil','doctor'),
 ('st-d3','ctr-demo','د. هالة مراد','Dr. Hala Mourad','doctor'),
 ('st-d4','ctr-demo','د. طارق سليم','Dr. Tarek Selim','doctor');
INSERT INTO staff_clinics (center_id,staff_id,clinic_id) VALUES
 ('ctr-demo','st-rec','cl-ped'),('ctr-demo','st-rec','cl-int'),
 ('ctr-demo','st-d1','cl-ped'),('ctr-demo','st-d2','cl-ped'),
 ('ctr-demo','st-d3','cl-int'),
 ('ctr-demo','st-d4','cl-int'),('ctr-demo','st-d4','cl-ped');
INSERT INTO doctors (staff_id,center_id,slot_minutes,fee_minor) VALUES
 ('st-d1','ctr-demo',15,30000),('st-d2','ctr-demo',30,35000),
 ('st-d3','ctr-demo',30,40000),('st-d4','ctr-demo',15,40000);
INSERT INTO specialties VALUES
 ('sp-ped','ctr-demo','طب الأطفال','Pediatrics'),
 ('sp-int','ctr-demo','الباطنة','Internal Medicine');
INSERT INTO doctor_specialties (center_id,doctor_id,specialty_id) VALUES
 ('ctr-demo','st-d1','sp-ped'),('ctr-demo','st-d2','sp-ped'),
 ('ctr-demo','st-d3','sp-int'),('ctr-demo','st-d4','sp-int');
INSERT INTO consultation_templates (id,center_id,specialty_id,version,fields_json) VALUES
 ('tpl-ped-1','ctr-demo','sp-ped',1,'[{"key":"weight","label_ar":"الوزن","label_en":"Weight","type":"number","unit_ar":"كجم","unit_en":"kg"},{"key":"height","label_ar":"الطول","label_en":"Height","type":"number","unit_ar":"سم","unit_en":"cm"},{"key":"head_circumference","label_ar":"محيط الرأس","label_en":"Head circumference","type":"number","unit_ar":"سم","unit_en":"cm"}]'),
 ('tpl-int-1','ctr-demo','sp-int',1,'[{"key":"blood_pressure","label_ar":"ضغط الدم","label_en":"Blood pressure","type":"text","unit_ar":"مم زئبق","unit_en":"mmHg"},{"key":"pulse","label_ar":"النبض","label_en":"Pulse","type":"number","unit_ar":"نبضة/د","unit_en":"bpm"},{"key":"temperature","label_ar":"الحرارة","label_en":"Temperature","type":"number","unit_ar":"°م","unit_en":"°C"},{"key":"blood_sugar","label_ar":"سكر الدم","label_en":"Blood sugar","type":"number","unit_ar":"مجم/دل","unit_en":"mg/dL"},{"key":"chronic_conditions","label_ar":"أمراض مزمنة","label_en":"Chronic conditions","type":"text"}]');
INSERT INTO services (id,center_id,clinic_id,name_ar,name_en,price_minor) VALUES
 ('srv-ped-neb','ctr-demo','cl-ped','جلسة استنشاق','Nebulizer session',10000),
 ('srv-ped-vac','ctr-demo','cl-ped','خدمة تطعيم','Vaccination service',15000),
 ('srv-int-ecg','ctr-demo','cl-int','رسم قلب','ECG',20000),
 ('srv-int-sugar','ctr-demo','cl-int','قياس سكر','Glucose test',5000);

-- Weekdays: 0 = Sunday. Every clinic has at least one doctor every day.
INSERT INTO doctor_schedules (center_id,doctor_id,clinic_id,weekday,start_min,end_min)
WITH r(doctor_id,clinic_id,days) AS (VALUES
 ('st-d1','cl-ped','012346'),('st-d2','cl-ped','012345'),('st-d3','cl-int','012346'),
 ('st-d4','cl-int','0156'),('st-d4','cl-ped','23')),
 w(d) AS (VALUES (0),(1),(2),(3),(4),(5),(6))
SELECT 'ctr-demo', r.doctor_id, r.clinic_id, w.d, 540, 1020 FROM r JOIN w ON instr(r.days, CAST(w.d AS TEXT)) > 0;

INSERT INTO patients (id,center_id,file_no,full_name,name_key,phone_e164,sex,birth_date,allergies,is_generated)
WITH RECURSIVE n(i) AS (SELECT 0 UNION ALL SELECT i + 1 FROM n WHERE i < 39),
 f(k,name,sex) AS (VALUES (0,'ليلى','female'),(1,'عمر','male'),(2,'نور','female'),(3,'يوسف','male'),
  (4,'مريم','female'),(5,'آدم','male'),(6,'سارة','female'),(7,'حسن','male')),
 l(k,name) AS (VALUES (0,'عبد الله'),(1,'منصور'),(2,'السيد'),(3,'فاروق'),(4,'الجمال')),
 p AS (SELECT n.i, f.name || ' ' || l.name AS full_name, f.sex FROM n
  JOIN f ON f.k = n.i % 8 JOIN l ON l.k = n.i % 5)
SELECT printf('pt-%03d', i), 'ctr-demo', 1001 + i, full_name,
 replace(replace(replace(replace(replace(full_name,'أ','ا'),'إ','ا'),'آ','ا'),'ة','ه'),'ى','ي'),
 printf('+2010000000%02d', i), sex,
 date('now','+2 hours', '-' || CASE WHEN i < 20 THEN 1 + i % 12 ELSE i + 5 END || ' years'),
 CASE WHEN i % 9 = 0 THEN 'بنسلين' END, 1
FROM p;

-- About 150 appointments over 13 days around today, with no overlaps.
INSERT INTO appointments (id,center_id,clinic_id,patient_id,doctor_id,specialty_id,date,start_min,duration_min,status,source,reference_code,created_on)
WITH RECURSIVE n(i) AS (SELECT 0 UNION ALL SELECT i + 1 FROM n WHERE i < 175),
 a AS (SELECT i, 'st-d' || (1 + i % 4) AS doctor_id, ((i / 4) % 13) - 6 AS off,
  540 + ((i / 4) / 13) * 90 + ((i / 4) % 3) * 30 AS start_min FROM n),
 b AS (SELECT a.*, date('now','+2 hours', off || ' days') AS day FROM a)
SELECT printf('ap-%03d', b.i), 'ctr-demo', s.clinic_id,
 printf('pt-%03d', CASE s.clinic_id WHEN 'cl-ped' THEN b.i % 20 ELSE 20 + b.i % 20 END),
 b.doctor_id, sp.specialty_id, b.day, b.start_min, d.slot_minutes,
 CASE
  WHEN b.off < 0 THEN CASE WHEN b.i % 7 = 0 THEN 'cancelled' ELSE 'completed' END
  WHEN b.off = 0 THEN CASE (b.i / 4) / 13 WHEN 0 THEN 'completed' WHEN 1 THEN 'arrived' WHEN 2 THEN 'confirmed' ELSE 'scheduled' END
  ELSE CASE WHEN b.i % 11 = 0 THEN 'cancelled' WHEN b.i % 2 = 0 THEN 'confirmed' ELSE 'scheduled' END
 END,
 CASE WHEN b.i % 5 = 0 THEN 'online' ELSE 'staff' END,
 printf('DEMO%04d', b.i), date('now','+2 hours','-7 days')
FROM b
JOIN doctor_schedules s ON s.center_id = 'ctr-demo' AND s.doctor_id = b.doctor_id
 AND s.weekday = CAST(strftime('%w', b.day) AS INTEGER)
JOIN doctors d ON d.center_id = 'ctr-demo' AND d.staff_id = b.doctor_id
JOIN doctor_specialties sp ON sp.center_id = 'ctr-demo' AND sp.doctor_id = b.doctor_id;

INSERT INTO appointment_slots (center_id,appointment_id,doctor_id,date,slot_min)
WITH k(n) AS (VALUES (0),(1),(2),(3))
SELECT a.center_id, a.id, a.doctor_id, a.date, a.start_min + k.n * 15
FROM appointments a JOIN k ON k.n * 15 < a.duration_min
WHERE a.center_id = 'ctr-demo' AND a.status <> 'cancelled';

INSERT INTO appointment_events (center_id,appointment_id,from_status,to_status,actor_role)
SELECT center_id, id, NULL, 'scheduled', 'seed' FROM appointments WHERE center_id = 'ctr-demo';
INSERT INTO appointment_events (center_id,appointment_id,from_status,to_status,actor_role)
SELECT center_id, id, 'scheduled', status, 'seed' FROM appointments WHERE center_id = 'ctr-demo' AND status <> 'scheduled';

-- Fictional history: one completed visit for every completed appointment.
INSERT INTO visits (id,center_id,clinic_id,appointment_id,patient_id,doctor_id,template_id,template_version,
 complaint,diagnosis,treatment,field_values_json,prescription_json,state,created_at,updated_at,completed_at)
SELECT 'vs-' || a.id, a.center_id, a.clinic_id, a.id, a.patient_id, a.doctor_id, t.id, t.version,
 'شكوى تجريبية', 'تشخيص تجريبي', 'خطة متابعة تجريبية',
 CASE a.clinic_id WHEN 'cl-ped' THEN '{"weight":18,"height":105,"head_circumference":50}'
  ELSE '{"blood_pressure":"120/80","pulse":76,"temperature":37,"blood_sugar":95}' END,
 '[{"name":"دواء تجريبي","dose":"جرعة تجريبية","frequency":"تكرار تجريبي","duration":"مدة تجريبية"}]',
 'completed', a.date || ' 12:00:00', a.date || ' 12:00:00', a.date || ' 12:00:00'
FROM appointments a
JOIN clinics c ON c.center_id = a.center_id AND c.id = a.clinic_id
JOIN consultation_templates t ON t.center_id = a.center_id AND t.specialty_id = c.specialty_id AND t.version = 1
WHERE a.center_id = 'ctr-demo' AND a.status = 'completed';

-- Some completed appointments stay without an invoice, some invoices stay unpaid or part paid.
INSERT INTO invoices (id,center_id,clinic_id,patient_id,appointment_id,visit_id,number,currency,
 subtotal_minor,tax_rate,tax_minor,total_minor,created_on)
SELECT 'inv-' || a.id, a.center_id, a.clinic_id, a.patient_id, a.id, 'vs-' || a.id,
 ROW_NUMBER() OVER (PARTITION BY a.clinic_id ORDER BY a.date, a.start_min, a.id), c.currency,
 d.fee_minor + COALESCE(s.price_minor, 0), 0, 0, d.fee_minor + COALESCE(s.price_minor, 0), a.date
FROM appointments a
JOIN clinics c ON c.center_id = a.center_id AND c.id = a.clinic_id
JOIN doctors d ON d.center_id = a.center_id AND d.staff_id = a.doctor_id
LEFT JOIN services s ON s.center_id = a.center_id AND CAST(substr(a.id, 4) AS INTEGER) % 4 = 0
 AND s.id = CASE a.clinic_id WHEN 'cl-ped' THEN 'srv-ped-neb' ELSE 'srv-int-ecg' END
WHERE a.center_id = 'ctr-demo' AND a.status = 'completed' AND CAST(substr(a.id, 4) AS INTEGER) % 6 <> 1;

INSERT INTO invoice_lines (center_id,invoice_id,line_no,kind,name_ar,name_en,qty,unit_minor,total_minor)
SELECT i.center_id, i.id, 1, 'consultation', 'كشف', 'Consultation', 1, d.fee_minor, d.fee_minor
FROM invoices i
JOIN appointments a ON a.center_id = i.center_id AND a.id = i.appointment_id
JOIN doctors d ON d.center_id = a.center_id AND d.staff_id = a.doctor_id
WHERE i.center_id = 'ctr-demo';
INSERT INTO invoice_lines (center_id,invoice_id,line_no,service_id,kind,name_ar,name_en,qty,unit_minor,total_minor)
SELECT i.center_id, i.id, 2, s.id, 'service', s.name_ar, s.name_en, 1, s.price_minor, s.price_minor
FROM invoices i
JOIN services s ON s.center_id = i.center_id
 AND s.id = CASE i.clinic_id WHEN 'cl-ped' THEN 'srv-ped-neb' ELSE 'srv-int-ecg' END
WHERE i.center_id = 'ctr-demo' AND CAST(substr(i.appointment_id, 4) AS INTEGER) % 4 = 0;

INSERT INTO payments (id,center_id,invoice_id,amount_minor,method,actor_role,created_at)
SELECT 'pay-' || i.id, i.center_id, i.id,
 CASE CAST(substr(i.appointment_id, 4) AS INTEGER) % 5 WHEN 1 THEN i.total_minor / 2 ELSE i.total_minor END,
 CASE CAST(substr(i.appointment_id, 4) AS INTEGER) % 3 WHEN 0 THEN 'cash' WHEN 1 THEN 'card' ELSE 'wallet' END,
 'seed', i.created_on || ' 12:30:00'
FROM invoices i
WHERE i.center_id = 'ctr-demo' AND CAST(substr(i.appointment_id, 4) AS INTEGER) % 5 <> 0;

-- Names the owner saved in Settings win over the demo names. Keep these last.
UPDATE centers SET name_ar = COALESCE((SELECT json_extract(x.data_json, '$.center.' || 'name_ar') FROM center_settings x WHERE x.center_id = 'ctr-demo'), name_ar), name_en = COALESCE((SELECT json_extract(x.data_json, '$.center.' || 'name_en') FROM center_settings x WHERE x.center_id = 'ctr-demo'), name_en)
WHERE id = 'ctr-demo';
UPDATE clinics SET name_ar = COALESCE((SELECT json_extract(x.data_json, '$.clinics."' || clinics.id || '".' || 'name_ar') FROM center_settings x WHERE x.center_id = 'ctr-demo'), name_ar), name_en = COALESCE((SELECT json_extract(x.data_json, '$.clinics."' || clinics.id || '".' || 'name_en') FROM center_settings x WHERE x.center_id = 'ctr-demo'), name_en)
WHERE center_id = 'ctr-demo';
UPDATE staff SET name_ar = COALESCE((SELECT json_extract(x.data_json, '$.doctors."' || staff.id || '".' || 'name_ar') FROM center_settings x WHERE x.center_id = 'ctr-demo'), name_ar), name_en = COALESCE((SELECT json_extract(x.data_json, '$.doctors."' || staff.id || '".' || 'name_en') FROM center_settings x WHERE x.center_id = 'ctr-demo'), name_en)
WHERE center_id = 'ctr-demo' AND role = 'doctor';
