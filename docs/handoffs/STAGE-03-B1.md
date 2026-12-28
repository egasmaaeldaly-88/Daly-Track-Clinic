# HANDOFF — CLINIC-STAGE-03: Phase A + Phase B (الجزء 1)

**Developer:** Claude · **Baseline:** daly-clinic-v0.5-approved · **Delivery:** daly-clinic-v0.7-phaseB1-final
**الحالة:** للمراجعة. المرحلة **غير مكتملة**. **لا تُنشر بعد.**

## المنجز
- **Phase A:** البيانات (migration 0003)، API الزيارات والفواتير والدفع، الصلاحيات، seed وReset، مسارا الترقية في DEPLOY.md.
- **Phase B / 1:** شاشة الكشف، إدخال الروشتة، الزيارات السابقة والحساسية، إعادة الدخول دون ضياع النص، مقارنة النسخ عند التعارض.
- إنهاء الكشف يتطلب الشكوى أو التشخيص.

## المتبقي من Phase B
- طباعة الروشتة.
- الفواتير: قائمة وتفاصيل ودفع وطباعة («ليست فاتورة ضريبية»).
- سجل الزيارات في ملف المريض.
- مراجعة 375 و768 و1440 بالعربي والإنجليزي، والطباعة.

## التحقق
| الفحص | من شغّله | النتيجة |
|---|---|---|
| npm test | صاحبة المشروع، Windows | 63/63 |
| npm run typecheck · lint | صاحبة المشروع | بدون أخطاء |
| npm run build · db:setup · check-upgrade | صاحبة المشروع، قبل إصلاح الفاتورة المتزامنة | ناجح |
| تجربة يدوية في المتصفح | صاحبة المشروع | أفادت أن كل شيء يعمل (دون قائمة حالات مفصلة) |

لم يتأكد المطور أن أوامر typecheck وlint والبناء شُغّلت على ملفات Phase B / 1 نفسها. **على المراجع إعادتها على هذا الـ ZIP.** لم يُختبر على D1 البعيد.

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

## ملاحظات على الواجهة
- الانتقال من القائمة قبل الحفظ يفقد المكتوب (التحذير عند إغلاق الصفحة أو تحديثها فقط).
- عنصر «الكشوفات» في القائمة ما زال «قريبًا»، وقد يُلتبس بزر «الكشف» في صف الموعد. الأفضل إخفاؤه أو ربطه في Phase B / 2.
- لا تُحفظ البيانات الطبية في localStorage.

## Files changed
**Added:** migrations/0003_clinic.sql، shared/clinic.ts، worker/services/(visits، billing).ts، worker/routes/(visits، billing).ts، test/clinic.test.ts، test/fixtures/seed-stage2.sql، scripts/check-upgrade.mjs.
**Modified:** shared/(index، booking).ts، worker/services/appointments.ts، worker/routes/index.ts، seed/seed.sql، test/booking.test.ts، src/i18n/(ar، en).json، src/features/appointments/Row.tsx (حذف زر الإكمال)، docs/DEPLOY.md، HANDOFF.md.
**Deleted:** لا شيء. لا مكتبات جديدة. `wrangler.jsonc` لم يتغير.

**Phase B / 1:** features/visits/VisitPage.tsx، features/auth/ReLogin.tsx (جديدان)، وتعديل app/(App، main).tsx وapi/index.ts وAppShell.tsx وRow.tsx وi18n وworker/services/visits.ts.

## للـ PM
STATE.md وARCHITECTURE §5 و§7 و§8 تحتاج تحديثًا.
