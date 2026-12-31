# ARCHITECTURE — Daly Track Clinic Management System
**الإصدار 1.1 · 26 ديسمبر 2026 · الحالة: معتمد للبدء (26 ديسمبر 2026)**

هذا الملف هو المرجع التقني الملزم. يحل محل قيود ARCHITECTURE.md الأولية، ومحل أقسام التخزين والتنفيذ في مقترح Stage 0.

## 1. القرارات المعتمدة
- ديمو صغير للبيع، بطريقة سهلة، على 4 مراحل.
- React + TypeScript + Vite، وWorker واحد يقدم الواجهة (Static Assets) والـ API، وقاعدة D1. **لا Pages.**
- مركز تجريبي فيه عيادتان: أطفال وباطنة. ويصلح العرض لدكتور لوحده (يُخفى اختيار العيادة).
- بيانات وهمية فقط. لا دفع حقيقي ولا إرسال WhatsApp تلقائي.
- Coming soon: المساعد الذكي، التقارير المفصلة، باقي التخصصات.

## 2. الشكل العام
```mermaid
flowchart LR
  P[Patient phone] --> W[One Worker: React assets and /api]
  R[Reception and doctor] --> W
  W --> D[(D1)]
```
Origin واحد، وDeploy واحد، بلا CORS وبلا service binding.

## 3. التقنيات
| المجال | الاختيار |
|---|---|
| Frontend | React 19، Vite 8، TypeScript 6 (strict)، React Router 8 |
| UI | Tailwind 4، design tokens، Radix primitives |
| Server state | TanStack Query |
| Forms/validation | react-hook-form + zod (الـ schemas مشتركة مع الـ API) |
| i18n | i18next + Intl |
| API | Hono على Workers |
| DB | D1 بـ SQL مباشر (prepared statements) وملفات migrations، بلا ORM |
| Tests | Vitest + @cloudflare/vitest-plugin للـ API، وفحص السيناريو يدويًا في المرحلة 4 |

Node ≥ 22.22. تُثبت الإصدارات الدقيقة في المرحلة 1 مع lockfile، ولا يقل عمر الإصدار عن 14 يومًا.
التطوير المحلي بـ @cloudflare/vite-plugin.

## 4. هيكل الملفات
```text
daly-track-clinic/
├─ docs/
├─ shared/        # types, zod schemas, permissions, error codes
├─ src/           # React: app, layouts, components/ui, features, api, i18n
├─ worker/        # index, routes, services, repositories, middleware
├─ migrations/  seed/  test/
└─ package.json · vite.config.ts · wrangler.jsonc
```
الطبقات: route (تحقق وصلاحية) ← service (قواعد العمل) ← repository (SQL).

## 5. قاعدة البيانات
**المستويات:** `center` (المشترك) ← `clinics` (العيادات). كل جدول فيه `center_id`. المواعيد والزيارات والفواتير فيها أيضًا `clinic_id`. المريض ملف واحد على مستوى المركز. الـ indexes تبدأ بـ `center_id`.

| الجدول | أهم الأعمدة |
|---|---|
| centers | slug UNIQUE، name_ar، name_en |
| staff_clinics | ربط الموظف بعياداته |
| clinics | name_ar، name_en، country، currency، timezone، tax_rate، settings_json |
| branches | name، working_hours_json |
| staff | name_ar، name_en، role، department_id، active |
| doctors | staff_id، slot_minutes، fee_minor |
| departments، specialties، services | أسماء ثنائية اللغة، price_minor للخدمة |
| doctor_specialties، doctor_schedules | الربط، ويوم وبداية ونهاية |
| consultation_templates | specialty_id، version، fields_json |
| patients | file_no، full_name، phone_e164، sex، birth_date، allergies |
| appointments | patient_id، doctor_id، specialty_id، date، start_min، duration_min، status، source، reference_code، idempotency_key، version |
| appointment_slots | appointment_id، doctor_id، date، slot_min — **UNIQUE(center_id, doctor_id, date, slot_min)** |
| appointment_events | من حالة، إلى حالة، المنفذ، الوقت |
| visits | appointment_id UNIQUE، template_id، template_version، complaint، diagnosis، notes، treatment، field_values_json، state |
| invoices، invoice_lines | number UNIQUE لكل عيادة، visit_id، مبالغ integer، لقطة الضريبة |
| payments | invoice_id، amount_minor، method، simulated=1 |
| faq_entries | سؤال وجواب ثنائي اللغة، published |

- المال integers بالقرش أو الهللة. تاريخ ووقت الموعد محليان للعيادة، وحقول التدقيق UTC.
- الديمو مركز مصري واحد. البلد والعملة والمنطقة الزمنية إعدادات، وملف سعودي جاهز مؤجل.

## 6. منع الحجز المزدوج
قيد التعارض هو UNIQUE(center_id, doctor_id, date, slot_min)، فلا يُحجز الطبيب في عيادتين في نفس الوقت.

1. الموعد يشغل صفوفًا بوحدة 15 دقيقة في `appointment_slots`، ومدد المواعيد من مضاعفاتها.
2. إدراج الموعد وصفوفه في `db.batch()` واحدة (transaction). أي تعارض في UNIQUE يلغي الكل، فيرد الـ API بـ `409 SLOT_TAKEN`.
3. الإلغاء يحذف الصفوف، والتعديل يحذف ويضيف في نفس الـ batch.
4. التعديل المتزامن: عمود `version`. كل جملة في الـ batch مشروطة بالإصدار المتوقع، وإلا `409 STALE`.
5. الضغط المزدوج على «احجز»: `Idempotency-Key` فريد لكل عيادة.
6. الأوقات المتاحة يحسبها الـ API: جدول الطبيب ناقص الصفوف المشغولة والوقت الماضي بتوقيت العيادة. الواجهة تعيد الجلب بعد أي حجز أو 409.

## 7. API
JSON تحت `/api`، والخطأ موحد: `{ error: { code, message, fields?, requestId } }`.

| المسار | الوصول |
|---|---|
| GET /health، /public/centers/:slug وما تحته (عيادات، أطباء، أوقات) | عام |
| POST /public/centers/:slug/bookings | عام ومحدود |
| POST /auth/login (كود)، /auth/role، /auth/logout، GET /auth/me | كود / جلسة |
| /patients، /appointments | طاقم المركز حسب الدور |
| /visits، /prescriptions | طبيب العيادة فقط |
| /invoices، /payments | المالك والاستقبال |
| /settings، /dashboard، /admin/reset | المالك (Dashboard تشغيلي للبقية) |

zod لكل مدخل، صفحات للقوائم، ولا تسريب SQL ولا بيانات مرضى في logs.

## 8. الدخول والصلاحيات (ديمو)
- **كود دخول واحد** (Worker secret) برابط أو QR، ثم اختيار الدور والتبديل من الداخل. أي حامل للكود يستطيع اختيار أي دور، وهذا مقبول للبيانات الوهمية فقط. بلا الكود لا وصول للـ API الداخلي.
- جلسة موقعة HMAC في Cookie (HttpOnly، Secure، SameSite=Strict) مع فحص Origin.
- الصلاحيات تُفحص في الـ Worker (deny by default). `center_id` من الجلسة، وكل `clinic_id` مطلوب يُتحقق من أنه ضمن عيادات المستخدم.

| | المالك | الطبيب | الاستقبال |
|---|---|---|---|
| العيادات | الكل | عياداته | الكل |
| المرضى والمواعيد | الكل | مرضاه ومواعيده | الكل |
| البيانات الطبية | لا | عياداته | لا |
| الفواتير | الكل | لا | إنشاء وتحصيل |

لاحقًا: مستخدمون حقيقيون بدل الكود مع بقاء نفس فحص الصلاحيات.

## 9. الحجز العام
- أقل بيانات: الاسم والهاتف، مع تنبيه «نسخة تجريبية، لا تدخل بيانات حقيقية».
- الموعد يُحفظ `scheduled` بمصدر `online` ويحجز الوقت فورًا، والاستقبال تؤكد.
- الرد لا يكشف وجود ملف سابق للهاتف. التأكيد يعرض رقم مرجع فقط.
- الحماية: حد للمواعيد القادمة لكل هاتف (3)، وسقف يومي للحجز العام لكل عيادة، وrate limiting (يتحقق المطور من إتاحته في Free في المرحلة 2). Turnstile لا يضاف إلا بموافقة.
- شاشة الاستقبال تعيد الجلب كل 30 ثانية وهي ظاهرة. بلا WebSockets.

## 10. بيانات الديمو والتخصيص
- مركز بعيادتين، ونحو 4 أطباء و40 مريضًا و150 موعدًا، بتواريخ نسبية لليوم. Reset للمالك.
- اسم المركز والدكتور وبيانات الروشتة من الإعدادات.
- قالبا كشف: أطفال (وزن، طول، محيط رأس) وباطنة (ضغط، نبض، حرارة، سكر، أمراض مزمنة). القالب بيانات، فيُضاف تخصص جديد دون تغيير النظام. لا محرر قوالب للعميل، ولا تفسير طبي.
- روشتة للطباعة (إضافة معتمدة).
- لا تُرسل رسائل لأرقام السجلات المولدة.

## 11. حدود Cloudflare Free (رُوجعت 26 ديسمبر 2026)
| الحد | القيمة | أثره على التصميم |
|---|---|---|
| Worker requests | 100,000 يوميًا | مشترك على مستوى الحساب. Polling كل 30 ثانية يساوي نحو 960 طلبًا لجهاز في 8 ساعات |
| CPU لكل طلب | 10ms | لا حسابات ثقيلة، والتجميع داخل SQL |
| ملفات ثابتة | مجانية | |
| D1 rows read | 5 ملايين يوميًا | indexes وصفحات |
| D1 rows written | 100,000 يوميًا | تقدير الـ Reset نحو 6,000، أي نحو 16 مرة يوميًا. يُقاس في المرحلة 1 |
| D1 storage | 500MB للقاعدة، 5GB للحساب، 10 قواعد | أكثر من كاف |
| استعلامات D1 لكل طلب | 50 | seed بإدراج متعدد الصفوف |
| Bound parameters | 100 للاستعلام | تقسيم الإدراج |
| Time Travel | 7 أيام | استرجاع محدود |

الحدود اليومية تتصفر 00:00 UTC. تجاوزها يوقف الطلبات حتى التصفير ولا يولد فاتورة. خطة Workers Paid من 5 دولارات شهريًا إن لزمت، ولا تفعل دون موافقة.

المصادر: developers.cloudflare.com/workers/platform/pricing و developers.cloudflare.com/d1/platform/limits.

## 12. النشر
local للتطوير دون حساب. النشر على Cloudflare تنفذه المالكة من حسابها بعد موافقتها، وأول نشر تجريبي بعد المرحلة 2. القاعدة في أقرب منطقة أوروبية متاحة.

## 13. حدود صريحة
ديمو ببيانات وهمية فقط. لا ادعاء بالجاهزية الإنتاجية أو الامتثال. الإنتاج يتطلب مراجعة أمنية وقانونية مستقلة: هوية حقيقية، سجل تدقيق، نسخ احتياطي، وإقامة البيانات لكل دولة. الـ PWA لا تخزن ردود API التي فيها بيانات مرضى.

## 14. الواجهة (سارية)
عربي وإنجليزي مع RTL/LTR بـ logical properties. تقويم ميلادي وأرقام لاتينية افتراضيًا. Light فقط. حسب مرجع التصميم المعتمد وخط IBM Plex Sans Arabic محلي. مخطط الأسنان لا ينعكس. حالات loading وempty وerror لكل قائمة. مقاسات 375 و768 و1440.

### مرجع التصميم (معتمد من المالكة، 26 ديسمبر 2026)
`docs/design/reception-reference.html` و`docs/design/logo.svg`. مرجع للشكل وليس للكود أو البيانات.
sidebar #425C5B · خلفية #E2ECED · accent #CB9D2E · نص #1F2D2B · ثانوي #4F6261. النص على الذهبي غامق. كروت بحواف 24–32px، أزرار pill، تبويب نشط منحنٍ، بطاقة المستخدم أعلى الـ sidebar. في LTR يُعكس. على الموبايل bottom bar.
- صورة المستخدم: أيقونة شخص، بلا حروف أولى من الاسم (طلب المالكة).

### ملاحظات اعتماد المرحلة 1
- @cloudflare/vite-plugin ‏1.72.2 وwrangler ‏4.171.0 معتمدان. لا ترقية إلى 2.x أثناء الديمو.

### قواعد المرحلة 3 (تكمل §5 و§7 و§8)
- قراءة الزيارة: طبيب من عيادة الزيارة وله مع المريض موعد غير ملغي (يشمل المسودة). الكتابة: طبيب الموعد. الإكمال بإنهاء الزيارة فقط.
- الفواتير والدفع للمالك والاستقبال دون أي حقل طبي، ولا تعديل أو إلغاء للفاتورة. أسماء الخدمات تظهر عليها.
- القالب حسب clinics.specialty_id.

### المرحلة 4
- center_settings يحفظ تعديلات المالك، ويعيد الـ seed تطبيقها. Reset يتطلب كلمة RESET، وبحد 5 يوميًا.
- لا service worker، فلا يُخزن أي رد API.

## تعديل معتمد من المالكة (29 ديسمبر 2026): الروشتة المعتمدة
استثناء وحيد من «البيانات الطبية للطبيب فقط»: الاستقبال يقرأ **الروشتة المعتمدة** (زيارة completed) للطباعة وPDF والمشاركة. المالك بصفته مالكًا لا يقرأها. باقي البيانات الطبية كما هي. التنفيذ: CLINIC-STAGE-05.
التنبيه: الأدوار **نظام صلاحيات تجريبي وليس مصادقة آمنة**، ولا يصلح لبيانات مرضى حقيقية. الاستقبال لا يحصل على بيانات الكشف من أي API، والفاتورة لا تحمل أيًا منها.
