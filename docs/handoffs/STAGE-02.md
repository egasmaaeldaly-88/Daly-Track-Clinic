# HANDOFF — CLINIC-STAGE-02 (Phase A + B)

**Developer:** Claude · **Baseline:** daly-clinic-v0_3 (المسمى في المهمة v0.3-approved) · **Delivery:** daly-clinic-v0.5 · **Date:** 2026-12-26
**الحالة:** Phase A معتمدة، Phase B بانتظار المراجعة. لم يُنشر شيء.

## Summary
API الحجز (Phase A) وواجهته (Phase B): المرضى (قائمة، بحث، إضافة، تعديل، ملف)، المواعيد (عرض يوم وقائمة، إنشاء، تعديل، إلغاء، حالات)، /book، مواعيد اليوم في الرئيسية مع تحديث كل 30 ثانية، رابط WhatsApp، وbottom bar على الموبايل.

## Phase B — قواعد أضيفت
- arrived وcompleted لمواعيد اليوم أو الماضي فقط.
- الاستقبال والمالك يحجزان وقتًا بدأ اليوم ولم ينتهِ (الحجز الجديد فقط، لا تغيير الموعد). العام: القادم فقط.

## Phase B — اختلافات للمراجعة
- من docs/design: البطاقات والصفوف. بطاقات الأعداد (مواعيد، وصلوا، أونلاين) محسوبة من مواعيد اليوم. «تحصيل النهارده» و«في الانتظار» بالدقائق و«ابدأ الكشف» خارج النطاق.
- مواعيد اليوم تظهر للمالك أيضًا فوق الإعدادات.
- فلتر «كل العيادات» غير موجود؛ العرض للعيادة المختارة.
- ملف المريض لا يعرض سجل مواعيده.
- الأوقات في الواجهة بتوقيت ثابت Africa/Cairo.
- لا زر Reset في الواجهة؛ الـ API موجود، وDEPLOY يعيد البيانات بأمر.
- bottom bar: أول ثلاثة أقسام و«المزيد» للباقي.

## API (كلها تحت /api)
| المسار | الوصول |
|---|---|
| GET /patients?q=&page= · GET /patients/:id | الكل (الطبيب: مرضاه) |
| POST /patients · POST /patients/:id | المالك والاستقبال |
| POST /patients/:id/allergies `{allergies}` | طبيب المريض فقط |
| GET /doctors?clinicId= · GET /availability?clinicId=&doctorId=&date=&excludeId= | حسب الدور |
| GET /appointments?date=&clinicId= | حسب الدور (حد 200) |
| POST /appointments + `Idempotency-Key` `{clinicId,doctorId,date,startMin,patientId}` | المالك والاستقبال |
| POST /appointments/:id `{clinicId,doctorId,date,startMin,version}` | المالك والاستقبال |
| POST /appointments/:id/status `{status,version}` | الكل (الطبيب: مواعيده) |
| POST /admin/reset | المالك |
| GET /public/centers/:slug · /clinics · /clinics/:id/doctors · /availability | عام |
| POST /public/centers/:slug/bookings + `Idempotency-Key` `{clinicId,doctorId,date,startMin,fullName,phone}` | عام |

أكواد جديدة: SLOT_TAKEN، STALE، INVALID_STATE، INVALID_SLOT، IDEMPOTENCY_MISMATCH، RATE_LIMITED، BOOKING_LIMIT، CLINIC_DAY_FULL.
`startMin` دقائق من منتصف الليل بتوقيت العيادة.

## Reset وحدود Free
- **28 استعلامًا** (batch واحدة)، بلا bound parameters. التواريخ تحسب داخل SQL، والـ Worker يحدد تاريخ اليوم بتوقيت القاهرة فقط.
- **rows_written:** ‏3256–3257 مقاسة على D1 المحلي. الرقم الفعلي على Cloudflare يقاس بعد النشر (يرجعه الـ API).
- **CPU (10ms): لا يتأكد إلا بعد النشر.**
- البيانات: 40 مريضًا، نحو 150 موعدًا (154 في تشغيل الاختبار).
- rate_limits لا يمسح؛ تحذف السجلات المنتهية فقط.

## القرارات المطبقة
- allergies: لا يُقرأ من قاعدة البيانات إلا لطلب طبيب. مسارات المالك والاستقبال تتجاهله في الكتابة دون مسح، ومسار الحساسية يرد 403 لهما.
- مريض الطبيب = له معه موعد غير ملغي.
- rate limit: عداد D1 ونافذة ثابتة، والمفتاح HMAC للـ IP بـ SESSION_SECRET (بسياق منفصل). الدخول: يُحجز المكان قبل فحص الكود ويُعاد إن كان صحيحًا، فتحسب الأخطاء فقط.
- الهاتف E.164، والأرقام المحلية 01… تعتبر مصرية، وتقبل الأرقام العربية.

## Tests performed
| Test | Result |
|---|---|
| npm ci، typecheck، lint، build (نسخة نظيفة من الـ ZIP) | Pass |
| Vitest: ‏45/45 | Pass |
| Playwright (Chromium) محليًا: 375/768/1440 بالعربي والإنجليزي، بلا تمرير أفقي ولا أخطاء console | Pass |
| Playwright: حجز من /book يظهر للاستقبال، إنشاء بمريض جديد، تغيير، تأكيد، إلغاء، حساسية الطبيب، «المزيد» | Pass |
| db:setup مرتين، وتشغيل vite محلي: دخول وReset وقائمة مواعيد | Pass |
| D1 منشور، CPU، تزامن فعلي على Cloudflare | Not run — لا نشر |
| موبايل حقيقي، Safari، Firefox، قارئ شاشة | Not run |
| خطوات DEPLOY.md على حساب فعلي | Not run — لا نشر |

## Known issues / للمراجعة
- حد 3 مواعيد للهاتف يكشف لمن يعرف الرقم أن له 3 حجوزات أونلاين قادمة.
- لا يُحجز وقت انتهى.
- تعديل ملف المريض بلا version (آخر كتابة تفوز).
- تغيير هاتف مريض مولد يبقي WhatsApp معطلًا له.
- النافذة الثابتة تسمح بضعف الحد عند حدود النافذة.
- db:setup المحلي يحسب اليوم بـ UTC+2؛ في الصيف قد يتأخر يومًا بين 00:00 و01:00. الـ Reset دقيق.
- من Stage 1: أي حامل للكود يختار أي دور، والجلسة stateless.
- STATE.md وARCHITECTURE §14 يحتاجان تحديث الـ PM.

## Files changed
**Added:** migrations/0002_booking.sql، shared/booking.ts، worker/services/ (appointments، availability، rate-limit، seed)، worker/routes/ (common، patients، appointments، public)، test/booking.test.ts، shared/time.ts، src/features/(appointments، patients، booking)، src/features/clinics/Today.tsx، src/lib/format.ts، docs/DEPLOY.md، docs/CLINIC-STAGE-02.md، docs/handoffs/STAGE-01.md.
**Modified:** shared/index.ts، worker/routes/index.ts، worker/repositories/index.ts، seed/seed.sql، test/setup.ts، README.md، HANDOFF.md، src/(api، app، layouts، components/ui، i18n)، index.html.
**Deleted:** لا شيء. لا مكتبات جديدة.

## Next
مراجعة Phase B. النشر قرار المالكة (docs/DEPLOY.md).
