# Daly Track Clinic — المرحلة 2 (الحجز)

> **الديمو نظام صلاحيات تجريبي وليس مصادقة آمنة:** كود دخول واحد، وأي حامل له يختار دور الطبيب. لا يستخدم مع بيانات مرضى حقيقية.

ديمو ببيانات وهمية فقط. لا يُنشر قبل موافقة المالكة.

## التشغيل محليًا (Node 22.22 أو أحدث، بدون حساب Cloudflare)

1. `npm ci`
2. انسخ `.dev.vars.example` إلى `.dev.vars` واملأ:
   - `ACCESS_CODE`: ‏12 حرفًا عشوائيًا على الأقل.
   - `SESSION_SECRET`: ‏32 حرفًا على الأقل.
3. `npm run db:setup` (محلي فقط، ويمكن تكراره. يعيد كتابة بيانات الديمو.)
4. `npm run dev`

## الفحص

`npm run typecheck && npm run lint && npm test && npm run build`

لتجربة نسخة البناء: `npx vite preview` (أعد البناء بعد تغيير `.dev.vars`).
مجلد `dist` يحتوي نسخة من `.dev.vars` بعد البناء، فلا تشاركه.

## الهيكل

`worker/routes` التحقق والصلاحية، و`worker/repositories` الاستعلامات. وقواعد الحجز والأوقات وrate limiting والـ Reset في `worker/services`. بيانات الديمو كلها في `seed/seed.sql`، ويستخدمها `db:setup` والـ Reset.
كل مسار API يُسجل في جدول واحد ومعه `policy`، وصلاحيات الأدوار في `shared/index.ts`.
