# Developer Task Brief — CLINIC-STAGE-02: الحجز
**Baseline:** daly-clinic-v0.3-approved.zip · **Status:** جاهز

## Read first
docs/: ARCHITECTURE (§5، §6، §7، §9)، STATE، ROADMAP، RULES، handoffs/STAGE-01، design/.

## Phase A: الـ API والبيانات (تسليم ومراجعة قبل B)
- migrations: patients، appointments، appointment_slots، appointment_events.
- seed وهمي بتواريخ نسبية لليوم (نحو 40 مريضًا و150 موعدًا)، وReset للمالك. قياس rows_written.
- APIs المرضى والمواعيد والأوقات المتاحة والحالات (scheduled، confirmed، arrived، completed، cancelled).
- منع الحجز المزدوج حسب §6 (UNIQUE + batch + version + Idempotency-Key).
- public APIs للحجز حسب §9، وrate limiting للدخول والحجز (يتحقق من المتاح في Free).

## Phase B: الواجهة
- المرضى: قائمة وبحث وإضافة وتعديل وملف.
- المواعيد: عرض يوم وقائمة، إنشاء وتعديل وإلغاء وتغيير الحالة.
- حجز المريض /book للموبايل: عيادة ← طبيب ← وقت ← اسم وهاتف ← تأكيد، مع تنبيه البيانات التجريبية.
- رئيسية الاستقبال والطبيب: مواعيد اليوم، وتحديث كل 30 ثانية.
- زر WhatsApp (رابط فقط، ولا يفتح أرقام السجلات المولدة).
- bottom bar على الموبايل حسب التصميم.
- docs/DEPLOY.md: خطوات نشر مبسطة لمالكة غير مبرمجة (حساب، D1، secrets، migrations، deploy). لا تنشر.

## Excluded
الكشف، الروشتة، الفواتير، Dashboard التحليلي، المساعد، تقويم شهري.

## Acceptance
- npm ci وtypecheck وlint وtest وbuild تنجح.
- طلبان متزامنان لنفس الوقت: ينجح واحد، والآخر 409.
- الإلغاء والتعديل يحدثان الأوقات المتاحة.
- حجز من صفحة /book يظهر للاستقبال.
- الطبيب يرى مواعيده فقط، وعزل العيادات مختبر.
- الرد العام لا يكشف وجود مريض بنفس الهاتف.
- عربي وإنجليزي عند 375 و768 و1440.

## Process
فهم وخطة، ثم انتظار الموافقة. التسليم: ZIP كامل + HANDOFF.md + نتائج الاختبار.
