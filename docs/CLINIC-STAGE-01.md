# Developer Task Brief — CLINIC-STAGE-01: الأساس
**Baseline:** daly-clinic-v0.0.zip · **Status:** جاهز للتسليم

## Read first
docs/: PROJECT، RULES، ARCHITECTURE، ROADMAP، STATE، HANDOFF_TEMPLATE. عند التعارض ARCHITECTURE هو المرجع.

## Included
1. مشروع واحد: Vite + React + TS strict + @cloudflare/vite-plugin، وWorker بـ Hono، وwrangler.jsonc مع D1 وSPA fallback.
2. migration أولى: centers، clinics، branches، staff، staff_clinics، doctors، specialties. باقي الجداول في مراحلها.
3. seed وهمي: مركز، عيادتا أطفال وباطنة، نحو 4 أطباء واستقبال. أمر `npm run db:setup` قابل للتكرار.
4. كود الدخول، الجلسة، تبديل الدور، middleware الصلاحيات، عزل center_id وclinic_id.
5. شكل الأخطاء الموحد، /api/health، /api/auth/*، /api/clinics.
6. مكونات UI أساسية، AppShell متجاوب، اختيار العيادة، عربي/إنجليزي مع RTL، صفحات «قريبًا» للأقسام القادمة.

## Excluded
المرضى، المواعيد، الحجز، الكشف، الفواتير، PWA، أي نشر.

## Expected files
حسب هيكل ARCHITECTURE §4، مع `.dev.vars.example` (بلا أكواد حقيقية) وREADME.

## Acceptance criteria
- `npm ci` ثم typecheck وlint وtest وbuild تنجح.
- الدخول بالكود الصحيح يعمل، والخطأ يرد 401.
- API داخلي دون جلسة يرد 401، ودور غير مسموح 403.
- الطبيب لا يصل لعيادة ليست من عياداته (مختبر).
- أسماء العيادات آتية من D1.
- تبديل اللغة يقلب الاتجاه ويبقى بعد refresh. سليم عند 375 و768 و1440.
- الـ ZIP بلا node_modules وdist وwrangler cache وsecrets.

## Tests
API: الدخول، 401/403، عزل العيادات، 404 دون تسريب. تطابق مفاتيح الترجمة. ما لم يُشغل يُكتب Not run مع السبب.

## Process
قدّم أولًا الفهم والخطة والملفات والمخاطر والاختبارات، **وانتظر الموافقة**. التسليم: ZIP كامل + HANDOFF.md + نتائج الاختبار.
إصدارات مثبتة لا يقل عمرها عن 14 يومًا.
