# Daly Track Clinic Management System — Master Brief

## Product vision
One configurable Clinic Management System under Daly Track for clinics and small/medium medical centers in Egypt and Saudi Arabia: single-doctor, multi-doctor, multi-specialty, and future multi-branch. Do not build separate apps per specialty.

## Demo objective
A polished interactive sales demo using fictional data only. Demonstrate: register/edit patient → book appointment → update status → consultation/visit → complaint, diagnosis, notes and treatment fields → invoice → simulated payment → updated dashboard/reports. This is a demo, not a production clinical system.

## Markets and localization
- Egypt and Saudi Arabia.
- Arabic and English with full RTL/LTR behavior.
- Configurable country, currency, timezone, contact details and working hours.
- Keep Daly Track brand name unchanged.
- Use fictional clinic, staff and patient records only.

## Core modules
1. Dashboard & Analytics
2. Patients
3. Appointments & Scheduling
4. Visits & Medical Records
5. Doctors & Staff
6. Departments & Specialties
7. Finance, Billing & Simulated Payments
8. Reports
9. Patient-facing Online Booking
10. WhatsApp message shortcuts (prefilled only; user sends manually)
11. FAQ assistant grounded in clinic information only
12. Clinic Settings

## Specialty configuration
Use configurable metadata and consultation templates, not separate applications. Initial examples:
- Pediatrics: weight, height, growth measurements.
- Dermatology: skin condition and follow-up.
- Dentistry: teeth chart and treatment plan.
- General Practice: symptoms, diagnosis and treatment.
- Gynecology: relevant follow-up fields.

## Demo roles
- Clinic Owner/Admin
- Doctor
- Receptionist
- Patient-facing booking experience

Role switching is for demonstration only. Do not represent client-side demo permissions as production security.

## Scope boundaries
In scope: functional demo forms, filters, appointment calendar, patient profiles, visit templates, invoices, simulated payments, reports, online booking, WhatsApp deep links, FAQ assistant, responsive PWA experience.
Out of scope: real payment gateway, WhatsApp API/automatic sending, lab/radiology/insurance integrations, AI diagnosis/treatment advice, advanced hospital management, real patient records, a production-grade backend before a customer is secured (the Workers + D1 backend is demo scope only).

## Preferred technology direction
React + TypeScript + Vite served by a single Cloudflare Worker (static assets + API) with Cloudflare D1 from the start (owner decision, 2026-12-26). Fictional demo data only. See ARCHITECTURE.md. Keep data access separated from UI for later API integration and tenant isolation. Avoid paid services and unnecessary dependencies.

## Quality bar
Premium commercial healthcare SaaS, not an empty generic admin template. Meaningful fictional data, polished tables/charts/statuses/forms/filters, coherent navigation, desktop/tablet/mobile, Arabic/English and RTL/LTR. Light/dark only if both are implemented consistently.

## Delivery rules
Every developer task has clear scope, acceptance criteria, exclusions and tests. Developer submits a plan and waits for approval before coding. Every delivery includes a complete ZIP and HANDOFF.md. Preserve completed work. No secrets or real patient data. No deployment without owner approval.


## Demo scope (owner decision, 2026-12-26)
One demo center with two clinics (pediatrics, internal medicine); printable prescription added. Coming soon: assistant, detailed reports, other specialty templates. ARCHITECTURE.md and ROADMAP.md override the lists above where they differ.
