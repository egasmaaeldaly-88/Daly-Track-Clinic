# HANDOFF — CLINIC-STAGE-03: Phase A + Phase B

**Developer:** Claude · **Baseline:** daly-clinic-v0.5-approved · **Delivery:** daly-clinic-v0.8-phaseB2
**الحالة:** للمراجعة. المرحلة **غير مكتملة**. **لا تُنشر بعد.**

## المنجز
- Phase A وPhase B/1 (معتمدتان).
- **Phase B/2:** طباعة الروشتة (بعد إنهاء الكشف)، قائمة الفواتير وتفاصيلها والدفع والطباعة، زر الفاتورة في الموعد المكتمل، المواعيد والزيارات السابقة في ملف المريض، إخفاء «الكشوفات»، تحذير المغادرة (التنقل، الرجوع، تبديل الدور، الخروج، التحديث).
- API جديد: GET `/patients/:id/appointments` (الطبيب يرى مواعيده فقط، وآخر 20).
- `main.tsx` صار يستخدم data router (`createBrowserRouter`) لأن `useBlocker` يتطلبه.

## لم يتم
- إنشاء فاتورة خدمات بلا موعد من الواجهة (متاح في الـ API فقط).

## التحقق (Phase B/2)
- المطور: اختبارات المحاكي 64/64 وفحص صياغة ملفات src فقط. لم يكن npm متاحًا، ولم يُفتح متصفح.
- صاحبة المشروع: بعد استلام خطوات الأوامر والتجربة اليدوية (ومنها المقاسات واللغتان والطباعة) أفادت أن «كل حاجة تمام». لم ترسل مخرجات الأوامر ولا صورًا.
- **على المراجع:** إعادة npm ci وtypecheck وlint وtest وbuild على هذا الـ ZIP. لم يُختبر على D1 البعيد.

## قائمة المراجعة اليدوية (375 · 768 · 1440، عربي وإنجليزي)
- الكشف، الفواتير (قائمة، تفاصيل، دفع، نافذة الإصدار)، ملف المريض: بلا تمرير أفقي.
- معاينة طباعة الروشتة والفاتورة: اللوجو ظاهر، العربي متصل ومن اليمين، ولا تظهر القائمة.
- اكتب في الكشف ثم: القائمة، زر الرجوع، تبديل الدور، الخروج.

## API (تحت /api)
| المسار | الوصول |
|---|---|
| GET `/appointments/:id/visit` ← appointment (مع الحساسية)، visit أو null، template، canWrite | طبيب (قاعدة القراءة) |
| POST `/appointments/:id/visit` (مسودة) · `/visit/complete` (إنهاء) | طبيب الموعد |
| GET `/visits/:id` · `/patients/:id/visits?page=` | طبيب (قاعدة القراءة) |
| GET `/services?clinicId=` · `/invoices?clinicId=&patientId=&appointmentId=&page=` · `/invoices/:id` | المالك والاستقبال |
| POST `/invoices` + `Idempotency-Key` `{clinicId, appointmentId \| patientId, services:[{serviceId,qty}]}` | المالك والاستقبال |
| POST `/invoices/:id/payments` + `Idempotency-Key` `{amountMinor, method}` | المالك والاستقبال |

جسم الزيارة: `{version, complaint, diagnosis, notes, treatment, fields, prescription:[{name,dose,frequency,duration}]}`. كل الأجزاء مطلوبة، و`version: 0` لأول حفظ.

أكواد جديدة: VISIT_STALE، VISIT_COMPLETED، VISIT_DRAFT، ALREADY_INVOICED، OVERPAYMENT.

## القرارات المطبقة
- القراءة: طبيب من عيادة الزيارة وله مع المريض موعد غير ملغي. الكتابة: طبيب الموعد.
- الإكمال بإنهاء الزيارة فقط. إلغاء موعد له مسودة مرفوض في الـ API، وداخل جملة الكتابة نفسها.
- القالب حسب `clinics.specialty_id`، والزيارة تحتفظ بإصدار القالب الذي بدأت به.
- المسودة: التعارض وانتهاء الجلسة لا يكتبان شيئًا. إعادة نفس الطلب بعد ضياع الرد تنجح دون كتابة ثانية.
- الفاتورة: موعد مكتمل (يضاف رسم الكشف تلقائيًا) أو خدمات لمريض. الأسعار من القاعدة. فاتورة واحدة لكل موعد. لا تعديل ولا إلغاء.

## اختيارات للمراجعة
- الطبيب الزميل المستوفي لقاعدة القراءة يرى المسودة أيضًا.
- فواتير الخدمات بلا موعد يمكن تكرارها (الحماية من الضغط المزدوج بالمفتاح فقط).
- أسماء الخدمات تظهر على الفاتورة (مثل «رسم قلب»): لا تشخيص، لكنها قد تلمّح لنوع الكشف.
- `tax_rate` يُفترض كسرًا (0.14 = ‏14%). قيمته الحالية 0.
- أسعار الخدمات وأسماؤها وحدود الإدخال أرقام تجريبية.

## Seed وReset
41 استعلامًا (كانت 28، والحد 50). `rows_written` على D1 المحلي: 4510–4568 حسب الاختبار (كان 3256 في المرحلة 2)، أي نحو 20 عملية Reset يوميًا ضمن حد Free.

## ملاحظات
- لا تُحفظ البيانات الطبية في localStorage.
- لم تُعدّل STATE.md ولا ARCHITECTURE.md، ولم يُنشر شيء.

## Files changed
**Added:** migrations/0003_clinic.sql، shared/clinic.ts، worker/services/(visits، billing).ts، worker/routes/(visits، billing).ts، test/clinic.test.ts، test/fixtures/seed-stage2.sql، scripts/check-upgrade.mjs.
**Modified:** shared/(index، booking).ts، worker/services/appointments.ts، worker/routes/index.ts، seed/seed.sql، test/booking.test.ts، src/i18n/(ar، en).json، src/features/appointments/Row.tsx (حذف زر الإكمال)، docs/DEPLOY.md، HANDOFF.md.
**Deleted:** لا شيء. لا مكتبات جديدة. `wrangler.jsonc` لم يتغير.

**Phase B / 1:** features/visits/VisitPage.tsx، features/auth/ReLogin.tsx (جديدان)، وتعديل app/(App، main).tsx وapi/index.ts وAppShell.tsx وRow.tsx وi18n وworker/services/visits.ts.

**Phase B / 2:** components/PrintSheet.tsx، lib/unsaved.ts، features/billing/Billing.tsx، features/patients/PatientHistory.tsx (جديدة)، وتعديل styles.css وmain.tsx وVisitPage.tsx وRow.tsx وPatientsPage.tsx وAppShell.tsx وapi وi18n وworker/routes/patients.ts وtest/clinic.test.ts.

## للـ PM
STATE.md وARCHITECTURE §5 و§7 و§8 تحتاج تحديثًا.
