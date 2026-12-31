# HANDOFF — CLINIC-STAGE-04 (demo version)

**Developer:** Claude · **Baseline:** daly-clinic-v0.9-approved · **Delivery:** daly-clinic-v1.0-stage4
**Status:** ready for PM review. Not deployed.

## Done
- Owner dashboard: today's appointments, attendance (arrived + completed), online bookings (made today from /book in Cairo time, not cancelled, any appointment date; up to 60 listed), collected today, 7-day chart. Totals in SQL.
- "All clinics" filter for owner and reception (their default): home, appointments, billing.
- Settings (owner): center, clinic and doctor names (ar/en), one phone, address (ar/en). Phone and address print on prescription and invoice.
- Reset with the word `RESET` shown on screen; keeps Settings; 5 per UTC day for the whole center.
- Static FAQ on /book, "coming soon" text, web manifest and icons. No service worker, so no API response is cached.
- docs/DEMO.md, docs/DEPLOY.md (upgrade without seed, then GitHub).

## Database
`migrations/0004_settings.sql` (additive): `center_settings` table and two indexes. `seed.sql` re-applies saved names at its end (41 → 44 statements, about 4,710 rows written per Reset). `wrangler.jsonc` unchanged.

## Behaviour changes to review
- `POST /api/admin/reset` now requires `{"confirm":"RESET"}` and moved to `worker/routes/admin.ts`.
- Owner's home shows the dashboard instead of the old three counters; clinic country/currency card moved to Settings.
- Reception's counter "online bookings" is renamed "booked online" (it counts today's appointments, a different rule from the dashboard).
- Public center endpoint also returns phone and address.
- Two existing tests send the confirmation word. New: `test/stage4.test.ts` (7 tests).
- `scripts/check-upgrade.mjs` now applies 0004 before seeding.

## Verification
Command output is in `VERIFY.txt`. Also run in local Chromium: public booking → check-in → visit → invoice → payment (through the API from the page), Reset through the UI, screenshots at 375/768/1440 in ar and en for home, appointments, billing, settings, coming soon and /book with no horizontal overflow.

## Not tested
Cloudflare and remote D1, Safari/Firefox, a real phone, "Add to Home Screen" on a device, the GitHub connection steps.

## Known
- The build warns about a JS chunk over 500 kB (present in the baseline).
- After upgrading without seed, today's numbers may be empty until the owner runs Reset.
- Carried over: no UI for a service invoice without an appointment.
